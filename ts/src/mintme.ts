
//  ---------------------------------------------------------------------------

import Exchange from './abstract/mintme.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, ExchangeError, ExchangeNotAvailable, InsufficientFunds, InvalidAddress, InvalidOrder, NotSupported, OrderNotFound, PermissionDenied, RateLimitExceeded } from './base/errors.js';
import { TICK_SIZE } from './base/functions/number.js';
import type { BalanceAccount, Balances, Bool, Currencies, Currency, DepositAddress, Dict, Endpoint, Int, int, List, Market, NullableDict, Num, OHLCV, Order, OrderBook, OrderRequest, OrderSide, OrderType, Str, Strings, Ticker, Tickers, Trade, TradingFees, Transaction } from './base/types.js';

//  ---------------------------------------------------------------------------

/**
 * @class mintme
 * @augments Exchange
 */
export default class mintme extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'mintme',
            'name': 'MintMe',
            'countries': [ 'BZ' ], // Belize
            'version': 'v2',
            'rateLimit': 200,
            'certified': false,
            'pro': false,
            'has': {
                'CORS': undefined,
                'spot': true,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'cancelAllOrders': false,
                'cancelOrder': true,
                'cancelOrders': true,
                'createDepositAddress': false,
                'createMarketOrder': true,
                'createOrder': true,
                'createOrders': true,
                'createPostOnlyOrder': false,
                'createReduceOnlyOrder': false,
                'createStopLimitOrder': false,
                'createStopMarketOrder': false,
                'createStopOrder': false,
                'createTriggerOrder': false,
                'fetchBalance': true,
                'fetchClosedOrders': false,
                'fetchCurrencies': true,
                'fetchDepositAddress': true,
                'fetchDepositAddresses': true,
                'fetchDeposits': true,
                'fetchDepositsWithdrawals': true,
                'fetchMarkets': true,
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenOrders': true,
                'fetchOrder': false,
                'fetchOrderBook': true,
                'fetchOrders': false,
                'fetchStatus': false,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': false,
                'fetchTrades': true,
                'fetchTradingFee': false,
                'fetchTradingFees': true,
                'fetchWithdrawals': true,
                'transfer': false,
                'withdraw': true,
            },
            'timeframes': {
                '1m': '1m',
                '5m': '5m',
                '15m': '15m',
                '1h': '1h',
                '4h': '4h',
                '1d': '1d',
                '1w': '1w',
            },
            'urls': {
                'logo': 'https://avatars.githubusercontent.com/u/38435289?v=4',
                'api': {
                    'public': 'https://www.mintme.com/dev/api/v2',
                    'private': 'https://www.mintme.com/dev/api/v2',
                },
                'www': 'https://www.mintme.com',
                'doc': 'https://www.mintme.com/dev/documentation/v2',
                'fees': 'https://www.mintme.com/kb/Trading-fees',
            },
            'api': {
                'public': {
                    'get': {
                        'open/assets/': { 'cost': 1 } as Endpoint<Dict>,
                        'open/candles': { 'cost': 1 } as Endpoint<List>,
                        'open/orderbook/{base_quote}': { 'cost': 1 } as Endpoint<Dict>,
                        'open/summary/': { 'cost': 1 } as Endpoint<List>,
                        'open/ticker/': { 'cost': 1 } as Endpoint<Dict>,
                        'open/trades/{market_pair}': { 'cost': 1 } as Endpoint<List>,
                        'open/coingecko/pairs': { 'cost': 1 } as Endpoint<List>,
                        'open/coingecko/tickers': { 'cost': 1 } as Endpoint<List>,
                        'open/coingecko/orderbook': { 'cost': 1 } as Endpoint<Dict>,
                        'open/coingecko/historical_trades': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'get': {
                        'auth/currencies': { 'cost': 1 } as Endpoint<List>,
                        'auth/currencies/{name}': { 'cost': 1 } as Endpoint<Dict>,
                        'auth/markets': { 'cost': 1 } as Endpoint<List>,
                        'auth/markets/{base}/{quote}': { 'cost': 1 } as Endpoint<Dict>,
                        'auth/orders/active': { 'cost': 1 } as Endpoint<List>,
                        'auth/orders/finished': { 'cost': 1 } as Endpoint<List>,
                        'auth/user/orders/active': { 'cost': 1 } as Endpoint<List>,
                        'auth/user/orders/finished': { 'cost': 1 } as Endpoint<List>,
                        'auth/user/wallet/addresses': { 'cost': 1 } as Endpoint<Dict>,
                        'auth/user/wallet/balances': { 'cost': 1 } as Endpoint<Dict>,
                        'auth/user/wallet/history': { 'cost': 1 } as Endpoint<List>,
                        'auth/user/websocket/hash': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'post': {
                        // placing and canceling share one limit, 1 request per second
                        'auth/user/orders': { 'cost': 5 } as Endpoint<Dict>,
                        'auth/user/orders/batch': { 'cost': 5 } as Endpoint<List>,
                        'auth/user/wallet/withdraw': { 'cost': 5 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'auth/user/orders/{id}': { 'cost': 5 } as Endpoint<Dict>,
                        'auth/user/orders/batch': { 'cost': 5 } as Endpoint<List>,
                    },
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
            },
            'fees': {
                'trading': {
                    'tierBased': false,
                    'percentage': true,
                    'feeSide': 'get',
                    'maker': this.parseNumber ('0.005'),
                    'taker': this.parseNumber ('0.005'),
                },
            },
            'options': {
                'networks': {
                    'MINTME': 'MINTME',
                    'BTC': 'BTC',
                    'ERC20': 'ETH',
                    'BEP20': 'BNB',
                    'CRC20': 'CRO',
                    'POLYGON': 'POL',
                    'MATIC': 'POL',
                    'SOL': 'SOL',
                    'AVAXC': 'AVAX',
                    'ARBITRUM': 'ARB',
                    'BASE': 'BASE',
                    'ROBINHOOD': 'ROBINHOOD',
                },
                'networksById': {
                    'MINTME': 'MINTME',
                    'BTC': 'BTC',
                    'ETH': 'ERC20',
                    'BNB': 'BEP20',
                    'CRO': 'CRC20',
                    'POL': 'MATIC',
                    'SOL': 'SOL',
                    'AVAX': 'AVAXC',
                    'ARB': 'ARBITRUM',
                    'BASE': 'BASE',
                    'ROBINHOOD': 'ROBINHOOD',
                },
                // the API does not return the networks of the coins, the other coins are only available on their own network
                'networkIdsByCoin': {
                    'ETH': [ 'ETH', 'ARB', 'BASE', 'ROBINHOOD' ],
                    'USDC': [ 'ETH', 'BNB' ],
                    'USDT': [ 'ETH', 'BNB' ],
                },
                'tokenTypes': {}, // the types of the tokens by currency id, filled by loadTokenType
            },
            'precisionMode': TICK_SIZE,
            'features': {
                'spot': {
                    'sandbox': false,
                    'createOrder': {
                        'marginMode': false,
                        'triggerPrice': false,
                        'triggerPriceType': undefined,
                        'triggerDirection': false,
                        'stopLossPrice': false,
                        'takeProfitPrice': false,
                        'attachedStopLossTakeProfit': undefined,
                        'timeInForce': {
                            'IOC': false,
                            'FOK': false,
                            'PO': false,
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
                        'max': 5,
                    },
                    'fetchMyTrades': {
                        'marginMode': false,
                        'limit': 101,
                        'daysBack': undefined,
                        'untilDays': undefined,
                        'symbolRequired': false,
                    },
                    'fetchOrder': undefined,
                    'fetchOpenOrders': {
                        'marginMode': false,
                        'limit': 101,
                        'trigger': false,
                        'trailing': false,
                        'symbolRequired': false,
                    },
                    'fetchOrders': undefined,
                    'fetchClosedOrders': undefined,
                    'fetchOHLCV': {
                        'limit': 1000,
                    },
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
            'httpExceptions': {
                '400': BadRequest,
                '403': PermissionDenied,
                '404': BadRequest,
            },
            'exceptions': {
                'exact': {
                    'Unauthorized': AuthenticationError,
                    'Service unavailable': ExchangeNotAvailable,
                },
                'broad': {
                    'Insufficient Balance': InsufficientFunds, // {"result":3,"orderId":null,"message":"Insufficient Balance"}
                    'Insufficient balance': InsufficientFunds,
                    'You do not have enough': InsufficientFunds, // {"message":"You do not have enough ETH"}, the balance for the withdrawal fee
                    'Minimum order value': InvalidOrder, // {"result":11,"orderId":null,"message":"Minimum order value needs to be worth 0.1 USD. At this moment it's 0.000002068 BTC."}
                    'Order has failed': InvalidOrder, // {"result":2,"orderId":null,"message":"Order has failed. Try again later"}
                    'Please wait at least': RateLimitExceeded, // {"message":"Please wait at least 1 seconds before placing a new order"}
                    'add phone number': PermissionDenied, // {"message":"you need to add phone number in your profile"}
                    'Access denied': PermissionDenied, // {"message":"Order ID 4, Access denied"}
                    'Market not found': BadSymbol, // {"message":"Order ID 4, Market not found"}
                    'Currency not found': BadRequest,
                    'only available for deployed tokens': BadSymbol, // {"message":"API is only available for deployed tokens"}
                    'not found': BadSymbol, // {"message":"FOO or BTC not found"}
                    'Order ID': OrderNotFound, // {"message":"Order ID 4, Invalid request"}
                    'Invalid address': InvalidAddress,
                    'Invalid BTC address': InvalidAddress,
                    'Invalid ETH address': InvalidAddress,
                    'Invalid BNB address': InvalidAddress,
                    'Invalid SOL address': InvalidAddress,
                    'Invalid CRO address': InvalidAddress,
                    'Invalid AVAX address': InvalidAddress,
                    'Invalid ARB address': InvalidAddress,
                    'Invalid BASE address': InvalidAddress,
                    'Invalid ROBINHOOD address': InvalidAddress,
                    'Invalid MINTME address': InvalidAddress, // {"message":"Invalid MINTME address"}
                    'Invalid POL address': InvalidAddress,
                    'Allowed digits': BadRequest, // {"message":"Allowed digits is 4"}
                },
            },
        });
    }

    /**
     * @method
     * @name mintme#fetchMarkets
     * @description retrieves data on all markets for mintme
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const summaryPromise = this.publicGetOpenSummary (this.allMarketsRequest (params));
        const assetsPromise = this.publicGetOpenAssets ();
        const [ summary, assets ] = await Promise.all ([ summaryPromise, assetsPromise ]);
        //
        // summary
        //
        //     [
        //         {
        //             "trading_pairs": "MINTME_USDT",
        //             "type": "spot",
        //             "last_price": "0.001062",
        //             "base_currency": "MINTME",
        //             "quote_currency": "USDT",
        //             "lowest_ask": "0.001062000000000000",
        //             "highest_bid": "0.000950000000000000",
        //             "base_volume": "302.8248",
        //             "quote_volume": "0.3215999376",
        //             "price_change_percent_24h": 0,
        //             "highest_price_24h": "0.001062",
        //             "lowest_price_24h": "0.001062"
        //         }
        //     ]
        //
        // assets, see fetchCurrencies
        //
        const entries: Dict[] = this.toArray (summary);
        const result: Market[] = [];
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const baseId = this.safeString (entry, 'base_currency', '');
            const quoteId = this.safeString (entry, 'quote_currency', '');
            const baseAsset = this.safeDict (assets, baseId);
            const quoteAsset = this.safeDict (assets, quoteId);
            if ((baseAsset === undefined) || (quoteAsset === undefined)) {
                continue; // a token that is not deployed yet, orders are not accepted
            }
            const market = this.parseMarket (this.extend (entry, {
                'base_asset': baseAsset,
                'quote_asset': quoteAsset,
            }));
            result.push (market);
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name mintme#allMarketsRequest
     * @description builds a request for the list of all markets, without offset and limit the endpoint leaves out the markets that had no trades in the last 30 days
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the request
     */
    allMarketsRequest (params: Dict = {}): Dict {
        return this.extend ({
            'offset': 0,
            'limit': 10000,
        }, params);
    }

    override parseMarket (market: Dict): Market {
        const marketId = this.safeString (market, 'trading_pairs');
        const baseId = this.safeString (market, 'base_currency');
        const quoteId = this.safeString (market, 'quote_currency');
        const base = this.safeCurrencyCode (baseId);
        const quote = this.safeCurrencyCode (quoteId);
        if ((base === undefined) || (quote === undefined)) {
            return undefined;
        }
        const baseAsset = this.safeDict (market, 'base_asset', {});
        const quoteAsset = this.safeDict (market, 'quote_asset', {});
        return this.safeMarketStructure ({
            'id': marketId,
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
            'active': true,
            'contract': false,
            'linear': undefined,
            'inverse': undefined,
            'taker': this.safeNumber (baseAsset, 'taker_fee'),
            'maker': this.safeNumber (baseAsset, 'maker_fee'),
            'percentage': true,
            'tierBased': false,
            'feeSide': 'get',
            'contractSize': undefined,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                // min_withdraw is the smallest unit of an asset, orders with more digits are rejected with "Allowed digits is 8"
                // the order book of a token can contain finer prices from the website
                'amount': this.safeNumber (baseAsset, 'min_withdraw'),
                'price': this.safeNumber (quoteAsset, 'min_withdraw'),
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': undefined,
                    'max': this.parseNumber ('99999999.9999'),
                },
                'price': {
                    'min': undefined,
                    'max': this.parseNumber ('99999999.9999'),
                },
                'cost': {
                    'min': undefined, // 0.1 USD converted to the quote currency at the time of the order
                    'max': undefined,
                },
            },
            'created': undefined,
            'info': this.omit (market, [ 'base_asset', 'quote_asset' ]),
        });
    }

    /**
     * @method
     * @name mintme#fetchCurrencies
     * @description fetches all available currencies on an exchange
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an associative dictionary of currencies
     */
    override async fetchCurrencies (params: Dict = {}): Promise<Currencies> {
        const response = await this.publicGetOpenAssets (params);
        //
        //     {
        //         "MINTME": {
        //             "name": "mintme coin",
        //             "can_withdraw": true,
        //             "can_deposit": true,
        //             "min_withdraw": "0.0001",
        //             "maker_fee": "0.005",
        //             "taker_fee": "0.005",
        //             "unified_cryptoasset_id": 3361
        //         },
        //         "Dance and music": {
        //             "name": "dance and music",
        //             "type_of_token": "mintme",
        //             "can_withdraw": true,
        //             "can_deposit": true,
        //             "min_withdraw": "0.0001",
        //             "max_withdraw": 10000000,
        //             "maker_fee": "0.005",
        //             "taker_fee": "0.005",
        //             "token_address": "0x381911b21E0Cd8C3F4A57B332adCcfC0a64E26c5",
        //             "contractAddress": "0x381911b21E0Cd8C3F4A57B332adCcfC0a64E26c5"
        //         }
        //     }
        //
        const data: Dict = response;
        const ids = Object.keys (data);
        const assets: Dict[] = [];
        for (let i = 0; i < ids.length; i++) {
            const currencyId = ids[i];
            assets.push (this.extend (this.safeDict (data, currencyId, {}), { 'id': currencyId }));
        }
        return this.parseCurrencies (assets);
    }

    override parseCurrency (rawCurrency: Dict): Currency {
        const currencyId = this.safeString (rawCurrency, 'id');
        const code = this.safeCurrencyCode (currencyId);
        if (code === undefined) {
            return undefined;
        }
        const deposit = this.safeBool (rawCurrency, 'can_deposit');
        const withdraw = this.safeBool (rawCurrency, 'can_withdraw');
        const precision = this.safeNumber (rawCurrency, 'min_withdraw');
        const limits: Dict = {
            'withdraw': {
                'min': undefined,
                'max': this.safeNumber (rawCurrency, 'max_withdraw'),
            },
            'deposit': {
                'min': undefined,
                'max': undefined,
            },
        };
        // the main network of a token
        const tokenNetworkId = this.safeStringUpper (rawCurrency, 'type_of_token');
        let networkIds: string[] = [];
        if (tokenNetworkId !== undefined) {
            networkIds = [ tokenNetworkId ];
        } else {
            const networkIdsByCoin = this.safeDict (this.options, 'networkIdsByCoin', {});
            networkIds = this.safeList (networkIdsByCoin, code, [ currencyId ]) as string[];
        }
        const networks: Dict = {};
        for (let i = 0; i < networkIds.length; i++) {
            const networkId = networkIds[i];
            const networkCode = this.networkIdToCode (networkId) as string;
            networks[networkCode] = {
                'info': rawCurrency,
                'id': networkId,
                'network': networkCode,
                'active': undefined,
                'deposit': deposit,
                'withdraw': withdraw,
                'fee': undefined,
                'precision': precision,
                'limits': limits,
            };
        }
        return this.safeCurrencyStructure ({
            'info': rawCurrency,
            'id': currencyId,
            'code': code,
            'name': this.safeString (rawCurrency, 'name'),
            'type': 'crypto',
            'active': undefined,
            'deposit': deposit,
            'withdraw': withdraw,
            'fee': undefined,
            'precision': precision,
            'limits': limits,
            'networks': networks,
        });
    }

    /**
     * @method
     * @name mintme#fetchTradingFees
     * @description fetch the trading fees for multiple markets
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [fee structures]{@link https://docs.ccxt.com/?id=fee-structure} indexed by market symbols
     */
    override async fetchTradingFees (params: Dict = {}): Promise<TradingFees> {
        await this.loadMarkets ();
        const response = await this.publicGetOpenAssets (params);
        //
        //     {
        //         "MINTME": {
        //             "name": "mintme coin",
        //             "can_withdraw": true,
        //             "can_deposit": true,
        //             "min_withdraw": "0.0001",
        //             "maker_fee": "0.005",
        //             "taker_fee": "0.005",
        //             "unified_cryptoasset_id": 3361
        //         }
        //     }
        //
        const result: Dict = {};
        const symbols = this.symbols;
        for (let i = 0; i < symbols.length; i++) {
            const symbol = symbols[i];
            const market = this.market (symbol);
            const baseId = this.safeString (market, 'baseId', '');
            const asset = this.safeDict (response, baseId, {});
            result[symbol] = {
                'info': asset,
                'symbol': symbol,
                'maker': this.safeNumber (asset, 'maker_fee'),
                'taker': this.safeNumber (asset, 'taker_fee'),
                'percentage': true,
                'tierBased': false,
            };
        }
        return result;
    }

    /**
     * @method
     * @name mintme#fetchTicker
     * @description fetches a price ticker, a statistical calculation with the information calculated over the past 24 hours for a specific market
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market to fetch the ticker for
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTicker (symbol: string, params: Dict = {}): Promise<Ticker> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const marketSymbol = this.safeString (market, 'symbol', '');
        const tickers = await this.fetchTickers ([ marketSymbol ], params);
        const ticker = this.safeDict (tickers, marketSymbol);
        if (ticker === undefined) {
            throw new BadSymbol (this.id + ' fetchTicker() could not find a ticker for ' + marketSymbol);
        }
        return ticker as Ticker;
    }

    /**
     * @method
     * @name mintme#fetchTickers
     * @description fetches price tickers for multiple markets, statistical information calculated over the past 24 hours for each market
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string[]|undefined} symbols unified symbols of the markets to fetch the ticker for, all market tickers are returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [ticker structures]{@link https://docs.ccxt.com/?id=ticker-structure}
     */
    override async fetchTickers (symbols: Strings = undefined, params: Dict = {}): Promise<Tickers> {
        await this.loadMarkets ();
        const response = await this.publicGetOpenSummary (this.allMarketsRequest (params));
        //
        //     [
        //         {
        //             "trading_pairs": "MINTME_USDT",
        //             "type": "spot",
        //             "last_price": "0.001062",
        //             "base_currency": "MINTME",
        //             "quote_currency": "USDT",
        //             "lowest_ask": "0.001062000000000000",
        //             "highest_bid": "0.000950000000000000",
        //             "base_volume": "302.8248",
        //             "quote_volume": "0.3215999376",
        //             "price_change_percent_24h": 0,
        //             "highest_price_24h": "0.001062",
        //             "lowest_price_24h": "0.001062"
        //         }
        //     ]
        //
        const entries: Dict[] = this.toArray (response);
        const tickers: Dict[] = [];
        for (let i = 0; i < entries.length; i++) {
            const marketId = this.safeString (entries[i], 'trading_pairs');
            // leave out the tokens that are not deployed yet, see fetchMarkets
            if (this.safeList (this.markets_by_id, marketId as string) !== undefined) {
                tickers.push (entries[i]);
            }
        }
        return this.parseTickers (tickers, symbols);
    }

    override parseTicker (ticker: Dict, market: Market = undefined): Ticker {
        const marketId = this.safeString (ticker, 'trading_pairs');
        const marketResolved = this.safeMarket (marketId, market, '_');
        const last = this.omitZero (this.safeString (ticker, 'last_price'));
        return this.safeTicker ({
            'symbol': this.safeString (marketResolved, 'symbol'),
            'timestamp': undefined,
            'datetime': undefined,
            'high': this.omitZero (this.safeString (ticker, 'highest_price_24h')),
            'low': this.omitZero (this.safeString (ticker, 'lowest_price_24h')),
            'bid': this.omitZero (this.safeString (ticker, 'highest_bid')),
            'bidVolume': undefined,
            'ask': this.omitZero (this.safeString (ticker, 'lowest_ask')),
            'askVolume': undefined,
            'vwap': undefined,
            'open': undefined,
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': this.safeString (ticker, 'price_change_percent_24h'),
            'average': undefined,
            'baseVolume': this.safeString (ticker, 'base_volume'),
            'quoteVolume': this.safeString (ticker, 'quote_volume'),
            'info': ticker,
        }, marketResolved);
    }

    /**
     * @method
     * @name mintme#fetchOrderBook
     * @description fetches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market to fetch the order book for
     * @param {int} [limit] the maximum amount of order book entries to return, 100 max, the full order book is returned if not assigned
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order book structure]{@link https://docs.ccxt.com/?id=order-book-structure}
     */
    override async fetchOrderBook (symbol: string, limit: Int = undefined, params: Dict = {}): Promise<OrderBook> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'base_quote': market['id'],
        };
        if (limit !== undefined) {
            request['depth'] = Math.min (limit, 100);
        }
        let query = params;
        const level = this.safeInteger (params, 'level');
        if (level === 1) {
            // the best bid and ask come as flat arrays with level 1, the same data in the common format is level 2 with a depth of 1
            query = this.omit (params, 'level');
            request['depth'] = 1;
        }
        const response = await this.publicGetOpenOrderbookBaseQuote (this.extend (request, query));
        //
        //     {
        //         "bids": [["0.000950000000000000","1500.000000000000000000"]],
        //         "asks": [["0.001062000000000000","5203.910100000000000000"]],
        //         "timestamp": 1798139494017
        //     }
        //
        const timestamp = this.safeInteger (response, 'timestamp');
        return this.parseOrderBook (response, market['symbol'], timestamp);
    }

    /**
     * @method
     * @name mintme#fetchTrades
     * @description get the list of most recent trades for a particular symbol
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market to fetch trades for
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum amount of trades to fetch
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchTrades (symbol: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'market_pair': market['id'],
        };
        const response = await this.publicGetOpenTradesMarketPair (this.extend (request, params));
        //
        // all trades of the last 24 hours, but at least the latest 100
        //
        //     [
        //         {
        //             "trade_id": 1082508,
        //             "price": "0.000000016000000000",
        //             "base_volume": "328.125000000000000000",
        //             "quote_volume": "0.000005250000000000",
        //             "timestamp": 1798066171000,
        //             "type": "buy"
        //         }
        //     ]
        //
        return this.parseTrades (response, market, since, limit);
    }

    override parseTrade (trade: Dict, market: Market = undefined): Trade {
        //
        // fetchTrades (public)
        //
        //     {
        //         "trade_id": 1082508,
        //         "price": "0.000000016000000000",
        //         "base_volume": "328.125000000000000000",
        //         "quote_volume": "0.000005250000000000",
        //         "timestamp": 1798066171000,
        //         "type": "buy"
        //     }
        //
        // fetchMyTrades (private)
        //
        //     {
        //         "dealOrderId": 2,
        //         "orderId": 3,
        //         "isDonation": false,
        //         "id": 2,
        //         "timestamp": 1798139701,
        //         "createdTimestamp": null,
        //         "side": 2,
        //         "amount": "4.000000000000000000",
        //         "fee": "0.008000000000000000",
        //         "market": {
        //             "base": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME", "assetMoneySymbol": "MINTME", "blockchainMoneySymbol": "MINTME" },
        //             "quote": { "id": 2, "name": "Bitcoin", "symbol": "BTC", "assetMoneySymbol": "BTC", "blockchainMoneySymbol": "BTC" }
        //         },
        //         "price": "0.0001"
        //     }
        //
        const publicId = this.safeString (trade, 'trade_id');
        const marketResolved = this.safeMarket (this.parseMarketId (trade), market, '_');
        let timestamp: Int = undefined;
        let side: Str = undefined;
        let fee: NullableDict = undefined;
        if (publicId !== undefined) {
            timestamp = this.safeInteger (trade, 'timestamp');
            side = this.safeString (trade, 'type');
        } else {
            timestamp = this.safeTimestamp (trade, 'timestamp');
            side = this.parseOrderSide (this.safeString (trade, 'side'));
            // the fee is taken from the received currency
            const feeCurrency = (side === 'sell') ? this.safeString (marketResolved, 'quote') : this.safeString (marketResolved, 'base');
            fee = {
                'cost': this.safeString (trade, 'fee'),
                'currency': feeCurrency,
            };
        }
        return this.safeTrade ({
            'info': trade,
            'id': this.safeString (trade, 'id', publicId),
            'order': this.safeString (trade, 'orderId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'symbol': this.safeString (marketResolved, 'symbol'),
            'type': undefined,
            'side': side,
            'takerOrMaker': undefined,
            'price': this.safeString (trade, 'price'),
            'amount': this.safeString2 (trade, 'base_volume', 'amount'),
            'cost': this.safeString (trade, 'quote_volume'),
            'fee': fee,
        }, marketResolved);
    }

    /**
     * @ignore
     * @method
     * @name mintme#parseMarketId
     * @description reads the market id from an order or a private trade
     * @param {object} entry the raw order or trade
     * @returns {string|undefined} the market id
     */
    parseMarketId (entry: Dict): Str {
        const market = this.safeDict (entry, 'market');
        if (market === undefined) {
            return undefined;
        }
        const base = this.safeDict (market, 'base', {});
        const quote = this.safeDict (market, 'quote', {});
        return this.safeString (base, 'symbol', '') + '_' + this.safeString (quote, 'symbol', '');
    }

    /**
     * @ignore
     * @method
     * @name mintme#parseOrderSide
     * @description parses the side of an order or a private trade
     * @param {string} side the exchange-specific side
     * @returns {string|undefined} the unified side
     */
    parseOrderSide (side: Str): Str {
        const sides: Dict = {
            '1': 'sell',
            '2': 'buy',
        };
        return this.safeString (sides, side);
    }

    /**
     * @method
     * @name mintme#fetchOHLCV
     * @description fetches historical candlestick data containing the open, high, low, and close price, and the volume of a market
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market to fetch OHLCV data for
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum amount of candles to fetch, 1000 max
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.until] timestamp in ms of the latest candle to fetch
     * @param {boolean} [params.paginate] default false, when true will automatically paginate by calling this endpoint multiple times
     * @returns {int[][]} a list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (symbol: string, timeframe: string = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        await this.loadMarkets ();
        const paginate = this.safeBool (params, 'paginate', false);
        if (paginate) {
            return await this.fetchPaginatedCallDeterministic ('fetchOHLCV', symbol, since, limit, timeframe, this.omit (params, 'paginate'), 1000) as OHLCV[];
        }
        const market = this.market (symbol);
        const request: Dict = {
            'market': market['id'],
            'interval': this.safeString (this.timeframes, timeframe, timeframe),
        };
        if (since !== undefined) {
            request['start'] = this.parseToInt (Math.ceil (since / 1000));
        }
        if (limit !== undefined) {
            request['limit'] = Math.min (limit, 1000);
        }
        const until = this.safeInteger2 (params, 'until', 'till');
        const query = this.omit (params, [ 'until', 'till' ]);
        if (until !== undefined) {
            request['end'] = this.parseToInt (until / 1000);
        }
        const response = await this.publicGetOpenCandles (this.extend (request, query));
        //
        //     [
        //         [1798063200,"0.000000011","0.000000016","0.000000011","0.000000016","662.6065","0.0000091792965"]
        //     ]
        //
        return this.parseOHLCVs (response, market, timeframe, since, limit);
    }

    override parseOHLCV (ohlcv: List, market: Market = undefined): OHLCV {
        return [
            this.safeTimestamp (ohlcv, 0),
            this.safeNumber (ohlcv, 1),
            this.safeNumber (ohlcv, 2),
            this.safeNumber (ohlcv, 3),
            this.safeNumber (ohlcv, 4),
            this.safeNumber (ohlcv, 5),
        ];
    }

    /**
     * @method
     * @name mintme#fetchBalance
     * @description query for balance and get the amount of funds available for trading or funds locked in orders
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure]{@link https://docs.ccxt.com/?id=balance-structure}
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.loadMarkets ();
        const response = await this.privateGetAuthUserWalletBalances (params);
        //
        //     {
        //         "MINTME": {
        //             "available": "103.992000000000000000",
        //             "freeze": "0.000000000000000000"
        //         },
        //         "BTC": {
        //             "available": "99.999450000000000000",
        //             "freeze": "0.000150000000000000"
        //         }
        //     }
        //
        return this.parseBalance (response);
    }

    override parseBalance (response: Dict): Balances {
        const result: Dict = {
            'info': response,
        };
        const currencyIds = Object.keys (response);
        for (let i = 0; i < currencyIds.length; i++) {
            const currencyId = currencyIds[i];
            const code = this.safeCurrencyCode (currencyId);
            if (code === undefined) {
                continue;
            }
            const balance = this.safeDict (response, currencyId, {});
            const account: BalanceAccount = this.account ();
            account['free'] = this.safeString (balance, 'available');
            account['used'] = this.safeString (balance, 'freeze');
            result[code] = account;
        }
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name mintme#createOrder
     * @description create a trade order
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency, the part of a market order that exceeds the order book stays open at the last matched price
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrder (symbol: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<Order> {
        await this.loadMarkets ();
        const market = this.market (symbol);
        await this.loadTokenType (symbol);
        const request = this.createOrderRequest (symbol, type, side, amount, price, params);
        const response = await this.privatePostAuthUserOrders (request);
        //
        //     {
        //         "result": 1,
        //         "orderId": 4,
        //         "message": "Order Created"
        //     }
        //
        return this.parseOrder (response, market);
    }

    /**
     * @method
     * @name mintme#createOrders
     * @description create a list of trade orders, 5 max
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async createOrders (orders: OrderRequest[], params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const ordersRequests: Dict[] = [];
        const symbols: string[] = [];
        for (let i = 0; i < orders.length; i++) {
            const rawOrder = this.safeDict (orders, i, {});
            const symbol = this.safeString (rawOrder, 'symbol', '');
            const orderType = this.safeString (rawOrder, 'type', '');
            const side = this.safeString (rawOrder, 'side', '');
            const amount = this.safeNumber (rawOrder, 'amount');
            const price = this.safeNumber (rawOrder, 'price');
            const orderParams = this.safeDict (rawOrder, 'params', {});
            await this.loadTokenType (symbol);
            ordersRequests.push (this.createOrderRequest (symbol, orderType, side, amount, price, orderParams));
            symbols.push (symbol);
        }
        const request: Dict = {
            'orders': ordersRequests,
        };
        const response = await this.privatePostAuthUserOrdersBatch (this.extend (request, params));
        //
        //     [
        //         { "result": 1, "orderId": 5, "message": "Order Created" },
        //         { "result": 3, "orderId": null, "message": "Insufficient Balance" }
        //     ]
        //
        const rows: Dict[] = this.toArray (response);
        const result: Order[] = [];
        for (let i = 0; i < rows.length; i++) {
            const market = this.market (this.safeString (symbols, i, ''));
            result.push (this.parseOrder (rows[i], market));
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name mintme#loadTokenType
     * @description loads the type of the base token of a market once, the public endpoints do not tell the tokens that are traded on a bonding curve from the other tokens
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} symbol unified symbol of the market
     * @returns {string|undefined} the type of the token, undefined for a coin
     */
    async loadTokenType (symbol: string): Promise<Str> {
        const market = this.market (symbol);
        const baseId = this.safeString (market, 'baseId', '');
        const baseCurrency = this.currency (this.safeString (market, 'base', ''));
        const info = this.safeDict (baseCurrency, 'info', {});
        const isToken = (this.safeString (info, 'type_of_token') !== undefined);
        if (!isToken) {
            return undefined;
        }
        const tokenTypes = this.safeDict (this.options, 'tokenTypes', {});
        const cachedType = this.safeString (tokenTypes, baseId);
        if (cachedType !== undefined) {
            return cachedType;
        }
        const response = await this.privateGetAuthCurrenciesName ({ 'name': baseId });
        //
        //     {
        //         "id": 3,
        //         "name": "BITCORN",
        //         "symbol": "BITCORN",
        //         "type": "common", // or bonding-curve
        //         "networks": [ "MINTME" ]
        //     }
        //
        const tokenType = this.safeString (response, 'type');
        if (tokenType === undefined) {
            throw new ExchangeError (this.id + ' createOrder() could not load the type of the token ' + baseId);
        }
        this.lockId ();
        const updatedTypes = this.extend (this.safeDict (this.options, 'tokenTypes', {}), {});
        updatedTypes[baseId] = tokenType;
        this.options['tokenTypes'] = updatedTypes;
        this.unlockId ();
        return tokenType;
    }

    /**
     * @ignore
     * @method
     * @name mintme#createOrderRequest
     * @description builds the request of a single order
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how much of currency you want to trade in units of base currency
     * @param {float} [price] the price at which the order is to be fulfilled, in units of the quote currency, ignored in market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the request
     */
    createOrderRequest (symbol: string, type: OrderType, side: OrderSide, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        const market = this.market (symbol);
        const isMarketOrder = (type === 'market');
        if (!isMarketOrder && (type !== 'limit')) {
            throw new InvalidOrder (this.id + ' createOrder() does not support ' + type + ' orders, only limit and market orders are supported');
        }
        const baseId = this.safeString (market, 'baseId', '');
        const tokenTypes = this.safeDict (this.options, 'tokenTypes', {});
        const isBondingCurve = (this.safeString (tokenTypes, baseId) === 'bonding-curve');
        if (isBondingCurve && !(isMarketOrder && (side === 'sell'))) {
            // the exchange ignores the price and reads the amount of a buy order as the amount of the quote currency to spend
            throw new NotSupported (this.id + ' createOrder() only supports market sell orders for ' + baseId + ', the token is traded on a bonding curve');
        }
        const triggerPrice = this.safeStringN (params, [ 'triggerPrice', 'stopPrice', 'stopLossPrice', 'takeProfitPrice' ]);
        if (triggerPrice !== undefined) {
            throw new NotSupported (this.id + ' createOrder() does not support trigger, stop loss and take profit orders');
        }
        const postOnly = this.isPostOnly (isMarketOrder, false, params);
        const timeInForce = this.safeStringUpper (params, 'timeInForce', 'GTC');
        if (postOnly || (timeInForce !== 'GTC')) {
            throw new NotSupported (this.id + ' createOrder() only supports the GTC timeInForce');
        }
        const query = this.omit (params, [ 'timeInForce', 'postOnly' ]);
        // the exchange requires all of the fields below, a market order has to be sent with a zero price
        const request: Dict = {
            'base': market['baseId'],
            'quote': market['quoteId'],
            'action': side,
            'amountInput': this.amountToPrecision (symbol, amount),
            'priceInput': '0',
            'marketPrice': isMarketOrder,
            'donationAmount': '',
        };
        if (!isMarketOrder) {
            if (price === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price argument for a ' + type + ' order');
            }
            request['priceInput'] = this.priceToPrecision (symbol, price);
        }
        return this.extend (request, query);
    }

    /**
     * @method
     * @name mintme#cancelOrder
     * @description cancels an open order
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} id order id
     * @param {string} symbol unified symbol of the market the order was made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrder (id: string, symbol: Str = undefined, params: Dict = {}): Promise<Order> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrder() requires a symbol argument');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const request: Dict = {
            'id': id,
            'base': market['baseId'],
            'quote': market['quoteId'],
        };
        const response = await this.privateDeleteAuthUserOrdersId (this.extend (request, params));
        //
        //     {
        //         "message": "Order successfully removed",
        //         "orderId": 4
        //     }
        //
        const order = this.parseOrder (response, market);
        return this.extend (order, { 'status': 'canceled' }) as Order;
    }

    /**
     * @method
     * @name mintme#cancelOrders
     * @description cancel multiple orders, 5 max
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string[]} ids order ids
     * @param {string} symbol unified symbol of the market the orders were made in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async cancelOrders (ids: string[], symbol: Str = undefined, params: Dict = {}): Promise<Order[]> {
        if (symbol === undefined) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires a symbol argument');
        }
        await this.loadMarkets ();
        const market = this.market (symbol);
        const orders: Dict[] = [];
        for (let i = 0; i < ids.length; i++) {
            orders.push ({
                'id': ids[i],
                'base': market['baseId'],
                'quote': market['quoteId'],
            });
        }
        const request: Dict = {
            'orders': orders,
        };
        const response = await this.privateDeleteAuthUserOrdersBatch (this.extend (request, params));
        //
        //     [
        //         { "message": "Order successfully removed", "orderId": 5 },
        //         { "message": "Order successfully removed", "orderId": 6 }
        //     ]
        //
        return this.parseOrders (response, market, undefined, undefined, { 'status': 'canceled' });
    }

    /**
     * @method
     * @name mintme#fetchOpenOrders
     * @description fetch all unfilled currently open orders
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch open orders for
     * @param {int} [limit] the maximum number of open order structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.offset] the number of the most recent orders to skip
     * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
     */
    override async fetchOpenOrders (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Order[]> {
        await this.loadMarkets ();
        const market = this.marketOrNull (symbol);
        const request = this.pageRequest (symbol, since, limit);
        const response = await this.privateGetAuthUserOrdersActive (this.extend (request, params));
        //
        //     [
        //         {
        //             "id": 2,
        //             "timestamp": 1798139701,
        //             "createdTimestamp": 1798139697,
        //             "side": 1,
        //             "amount": "2.000000000000000000",
        //             "fee": "0.002000000000000000",
        //             "market": {
        //                 "base": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME", "assetMoneySymbol": "MINTME", "blockchainMoneySymbol": "MINTME" },
        //                 "quote": { "id": 2, "name": "Bitcoin", "symbol": "BTC", "assetMoneySymbol": "BTC", "blockchainMoneySymbol": "BTC" }
        //             },
        //             "price": "0.0001"
        //         }
        //     ]
        //
        return this.parseOrders (response, market, since, limit);
    }

    /**
     * @ignore
     * @method
     * @name mintme#pageRequest
     * @description builds the offset and limit of an endpoint that returns the entries of all markets or currencies, the limit is only sent when nothing has to be filtered out from the response
     * @param {string} [code] unified market symbol or currency code to filter by
     * @param {int} [since] timestamp in ms to filter by
     * @param {int} [limit] the maximum number of entries to return
     * @returns {object} the request
     */
    pageRequest (code: Str = undefined, since: Int = undefined, limit: Int = undefined): Dict {
        // both arguments are required by the exchange
        const maxLimit = 101;
        const request: Dict = {
            'offset': 0,
            'limit': maxLimit,
        };
        if ((limit !== undefined) && (code === undefined) && (since === undefined)) {
            request['limit'] = Math.min (limit, maxLimit);
        }
        return request;
    }

    override parseOrder (order: Dict, market: Market = undefined): Order {
        //
        // createOrder, createOrders
        //
        //     { "result": 1, "orderId": 4, "message": "Order Created" }
        //
        // cancelOrder, cancelOrders
        //
        //     { "message": "Order successfully removed", "orderId": 4 }
        //
        // fetchOpenOrders
        //
        //     {
        //         "id": 2,
        //         "timestamp": 1798139701,
        //         "createdTimestamp": 1798139697,
        //         "side": 1,
        //         "amount": "2.000000000000000000", // the remaining amount
        //         "fee": "0.002000000000000000", // the fee rate
        //         "market": {
        //             "base": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME", "assetMoneySymbol": "MINTME", "blockchainMoneySymbol": "MINTME" },
        //             "quote": { "id": 2, "name": "Bitcoin", "symbol": "BTC", "assetMoneySymbol": "BTC", "blockchainMoneySymbol": "BTC" }
        //         },
        //         "price": "0.0001"
        //     }
        //
        const marketResolved = this.safeMarket (this.parseMarketId (order), market, '_');
        const timestamp = this.safeTimestamp (order, 'createdTimestamp');
        const result = this.safeString (order, 'result');
        let status: Str = undefined;
        let orderType: Str = undefined;
        if (timestamp !== undefined) {
            status = 'open';
            orderType = 'limit';
        } else if ((result !== undefined) && (result !== '1')) {
            status = 'rejected';
        }
        return this.safeOrder ({
            'info': order,
            'id': this.safeString2 (order, 'id', 'orderId'),
            'clientOrderId': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': this.safeTimestamp (order, 'timestamp'),
            'symbol': this.safeString (marketResolved, 'symbol'),
            'type': orderType,
            'timeInForce': undefined,
            'postOnly': undefined,
            'side': this.parseOrderSide (this.safeString (order, 'side')),
            'price': this.safeString (order, 'price'),
            'triggerPrice': undefined,
            'amount': undefined,
            'cost': undefined,
            'average': undefined,
            'filled': undefined,
            'remaining': this.safeString (order, 'amount'),
            'status': status,
            'fee': undefined,
            'trades': undefined,
        }, marketResolved);
    }

    /**
     * @method
     * @name mintme#fetchMyTrades
     * @description fetch all trades made by the user
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} [symbol] unified market symbol
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.offset] the number of the most recent trades to skip
     * @returns {object[]} a list of [trade structures]{@link https://docs.ccxt.com/?id=trade-structure}
     */
    override async fetchMyTrades (symbol: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Trade[]> {
        await this.loadMarkets ();
        const market = this.marketOrNull (symbol);
        const request = this.pageRequest (symbol, since, limit);
        const response = await this.privateGetAuthUserOrdersFinished (this.extend (request, params));
        //
        //     [
        //         {
        //             "dealOrderId": 2,
        //             "orderId": 3,
        //             "isDonation": false,
        //             "id": 2,
        //             "timestamp": 1798139701,
        //             "createdTimestamp": null,
        //             "side": 2,
        //             "amount": "4.000000000000000000",
        //             "fee": "0.008000000000000000",
        //             "market": {
        //                 "base": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME", "assetMoneySymbol": "MINTME", "blockchainMoneySymbol": "MINTME" },
        //                 "quote": { "id": 2, "name": "Bitcoin", "symbol": "BTC", "assetMoneySymbol": "BTC", "blockchainMoneySymbol": "BTC" }
        //             },
        //             "price": "0.0001"
        //         }
        //     ]
        //
        return this.parseTrades (response, market, since, limit);
    }

    /**
     * @method
     * @name mintme#fetchDepositAddress
     * @description fetch the deposit address for a currency associated with this account
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} code unified currency code
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.network] unified network code, required for the currencies that are available on multiple networks and are not the native coin of one of them
     * @returns {object} an [address structure]{@link https://docs.ccxt.com/?id=address-structure}
     */
    override async fetchDepositAddress (code: string, params: Dict = {}): Promise<DepositAddress> {
        await this.loadMarkets ();
        const currency = this.currency (code);
        const [ networkCode, query ] = this.handleNetworkCodeAndParams (params);
        const networkId = this.selectNetworkId ('fetchDepositAddress', code, networkCode);
        const response = await this.privateGetAuthUserWalletAddresses (query);
        //
        //     {
        //         "MINTME": "0xda60fef80cba9356f6800c11de2ae01cd03ddc33",
        //         "BTC": "bc1q7svfqp5fund9rwrhgm8a74qxafs7gu289kfg78",
        //         "ETH": "0xda60fef80cba9356f6800c11de2ae01cd03ddc33",
        //         "SOL": "Hz1fRdRRgSbgKRtXHhDPtALFVCuR79baqsczpvLPxfze"
        //     }
        //
        const address = this.safeString (response, networkId);
        if (address === undefined) {
            throw new InvalidAddress (this.id + ' fetchDepositAddress() could not find an address for ' + code);
        }
        const depositAddress = this.parseDepositAddress ({ 'network': networkId, 'address': address }, currency);
        return this.extend (depositAddress, { 'info': response }) as DepositAddress;
    }

    /**
     * @ignore
     * @method
     * @name mintme#selectNetworkId
     * @description selects the network of a deposit or a withdrawal, the default is the native network of a coin or the only network of a currency
     * @param {string} methodName the name of the calling method, for the error message
     * @param {string} code unified currency code
     * @param {string} [networkCode] unified network code
     * @returns {string} the exchange-specific network id
     */
    selectNetworkId (methodName: string, code: string, networkCode: Str = undefined): string {
        const currency = this.currency (code);
        const currencyId = this.safeString (currency, 'id', '');
        const networks: Dict = this.safeDict (currency, 'networks', {});
        const networkCodes = Object.keys (networks);
        const numNetworks = networkCodes.length;
        let selectedCode = this.networkIdToCode (currencyId);
        if (networkCode !== undefined) {
            selectedCode = this.networkIdToCode (this.networkCodeToId (networkCode));
        } else if (numNetworks === 1) {
            selectedCode = this.safeString (networkCodes, 0);
        }
        const network = this.safeDict (networks, selectedCode as string);
        if (network === undefined) {
            throw new BadRequest (this.id + ' ' + methodName + '() requires a params["network"] argument for ' + code + ', one of ' + networkCodes.join (', '));
        }
        return this.safeString (network, 'id', '');
    }

    /**
     * @method
     * @name mintme#fetchDepositAddresses
     * @description fetch deposit addresses for multiple currencies, one address per native coin of each network
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string[]|undefined} codes list of unified currency codes, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a list of [address structures]{@link https://docs.ccxt.com/?id=address-structure}
     */
    override async fetchDepositAddresses (codes: Strings = undefined, params: Dict = {}): Promise<DepositAddress[]> {
        await this.loadMarkets ();
        const response = await this.privateGetAuthUserWalletAddresses (params);
        //
        //     {
        //         "MINTME": "0xda60fef80cba9356f6800c11de2ae01cd03ddc33",
        //         "BTC": "bc1q7svfqp5fund9rwrhgm8a74qxafs7gu289kfg78",
        //         "ETH": "0xda60fef80cba9356f6800c11de2ae01cd03ddc33",
        //         "SOL": "Hz1fRdRRgSbgKRtXHhDPtALFVCuR79baqsczpvLPxfze"
        //     }
        //
        const data: Dict = response;
        const networkIds = Object.keys (data);
        const addresses: Dict[] = [];
        for (let i = 0; i < networkIds.length; i++) {
            const networkId = networkIds[i];
            if (this.safeDict (this.currencies_by_id, networkId) === undefined) {
                continue; // a network without a coin of its own, for example BASE
            }
            addresses.push ({ 'network': networkId, 'address': this.safeString (data, networkId) });
        }
        return this.parseDepositAddresses (addresses, codes, false);
    }

    override parseDepositAddress (depositAddress: Dict, currency: Currency = undefined): DepositAddress {
        //
        //     { "network": "ETH", "address": "0xda60fef80cba9356f6800c11de2ae01cd03ddc33" }
        //
        const networkId = this.safeString (depositAddress, 'network');
        const address = this.safeString (depositAddress, 'address');
        this.checkAddress (address);
        const code = (currency === undefined) ? this.safeCurrencyCode (networkId) : this.safeString (currency, 'code');
        return {
            'info': depositAddress,
            'currency': code,
            'network': this.networkIdToCode (networkId),
            'address': address,
            'tag': undefined,
        } as DepositAddress;
    }

    /**
     * @method
     * @name mintme#fetchDepositsWithdrawals
     * @description fetch history of deposits and withdrawals
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} [code] unified currency code for the currency of the deposit/withdrawals, default is undefined
     * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
     * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.offset] the number of the most recent transactions to skip
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDepositsWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        await this.loadMarkets ();
        const currency = (code === undefined) ? undefined : this.currency (code);
        const request = this.pageRequest (code, since, limit);
        const response = await this.privateGetAuthUserWalletHistory (this.extend (request, params));
        //
        //     [
        //         {
        //             "date": "2025-02-05T04:07:22+01:00",
        //             "hash": null,
        //             "blockchain": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME" },
        //             "amount": "3.000000000000000000",
        //             "fee": "0.100000000000000000",
        //             "tradable": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME" },
        //             "status": { "statusCode": "paid" },
        //             "type": { "typeCode": "withdraw" },
        //             "isBonus": false,
        //             "address": "0xa54a326a46940997ad86244318f9d174aae90811",
        //             "feeCurrency": "MINTME"
        //         }
        //     ]
        //
        return this.parseTransactions (response, currency, since, limit);
    }

    /**
     * @method
     * @name mintme#fetchDeposits
     * @description fetch all deposits made to an account
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch deposits for
     * @param {int} [limit] the maximum number of deposits structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchDeposits (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        const transactions = await this.fetchDepositsWithdrawals (code, since, undefined, params);
        const deposits = this.filterBy (transactions, 'type', 'deposit');
        return this.filterByCurrencySinceLimit (deposits, code, since, limit) as Transaction[];
    }

    /**
     * @method
     * @name mintme#fetchWithdrawals
     * @description fetch all withdrawals made from an account
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} [code] unified currency code
     * @param {int} [since] the earliest time in ms to fetch withdrawals for
     * @param {int} [limit] the maximum number of withdrawals structures to retrieve
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async fetchWithdrawals (code: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<Transaction[]> {
        const transactions = await this.fetchDepositsWithdrawals (code, since, undefined, params);
        const withdrawals = this.filterBy (transactions, 'type', 'withdrawal');
        return this.filterByCurrencySinceLimit (withdrawals, code, since, limit) as Transaction[];
    }

    override parseTransaction (transaction: Dict, currency: Currency = undefined): Transaction {
        //
        // fetchDepositsWithdrawals
        //
        //     {
        //         "date": "2025-02-05T04:07:22+01:00",
        //         "hash": null,
        //         "blockchain": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME" },
        //         "amount": "3.000000000000000000",
        //         "fee": "0.100000000000000000",
        //         "tradable": { "id": 1, "name": "MintMe Coin", "symbol": "MINTME" },
        //         "status": { "statusCode": "paid" },
        //         "type": { "typeCode": "withdraw" },
        //         "isBonus": false,
        //         "address": "0xa54a326a46940997ad86244318f9d174aae90811",
        //         "feeCurrency": "MINTME"
        //     }
        //
        // withdraw
        //
        //     { "message": "Your transaction has been successfully processed and queued to be sent." }
        //
        const tradable = this.safeDict (transaction, 'tradable', {});
        const code = this.safeCurrencyCode (this.safeString (tradable, 'symbol'), currency);
        const blockchain = this.safeDict (transaction, 'blockchain', {});
        const statusEntry = this.safeDict (transaction, 'status', {});
        const typeEntry = this.safeDict (transaction, 'type', {});
        const types: Dict = {
            'deposit': 'deposit',
            'withdraw': 'withdrawal',
        };
        const timestamp = this.parse8601 (this.safeString (transaction, 'date'));
        const address = this.safeString (transaction, 'address');
        const feeCost = this.safeNumber (transaction, 'fee');
        let fee: NullableDict = undefined;
        if (feeCost !== undefined) {
            const feeCurrencyId = this.safeString (transaction, 'feeCurrency');
            // TOK stands for the token itself
            const feeCurrency = (feeCurrencyId === 'TOK') ? code : this.safeCurrencyCode (feeCurrencyId);
            fee = {
                'cost': feeCost,
                'currency': feeCurrency,
            };
        }
        return {
            'info': transaction,
            'id': undefined,
            'txid': this.safeString (transaction, 'hash'),
            'type': this.safeString (types, this.safeString (typeEntry, 'typeCode')),
            'currency': code,
            'network': this.networkIdToCode (this.safeString (blockchain, 'symbol')),
            'amount': this.safeNumber (transaction, 'amount'),
            'status': this.parseTransactionStatus (this.safeString (statusEntry, 'statusCode')),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'address': address,
            'addressFrom': undefined,
            'addressTo': address,
            'tag': undefined,
            'tagFrom': undefined,
            'tagTo': undefined,
            'updated': undefined,
            'internal': undefined,
            'comment': undefined,
            'fee': fee,
        } as Transaction;
    }

    /**
     * @ignore
     * @method
     * @name mintme#parseTransactionStatus
     * @description parses the status of a transaction
     * @param {string} status the exchange-specific status
     * @returns {string|undefined} the unified status
     */
    parseTransactionStatus (status: Str): Str {
        const statuses: Dict = {
            'paid': 'ok',
            'pending': 'pending',
            'min-deposit-pending': 'pending',
            'confirmation': 'pending',
            'disabled': 'pending',
            'error': 'failed',
        };
        return this.safeString (statuses, status, status);
    }

    /**
     * @method
     * @name mintme#withdraw
     * @description make a withdrawal
     * @see https://www.mintme.com/dev/documentation/v2
     * @param {string} code unified currency code
     * @param {float} amount the amount to withdraw
     * @param {string} address the address to withdraw to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.network] unified network code, default is the native network of a coin or the main network of a token, required for USDC and USDT
     * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
     */
    override async withdraw (code: string, amount: number, address: string, params: Dict = {}): Promise<Transaction> {
        this.checkAddress (address);
        await this.loadMarkets ();
        const currency = this.currency (code);
        const [ networkCode, query ] = this.handleNetworkCodeAndParams (params);
        // the exchange validates the network, a token can be available on more networks than the one in open/assets
        let networkId = this.networkCodeToId (networkCode);
        if (networkId === undefined) {
            networkId = this.selectNetworkId ('withdraw', code);
        }
        const request: Dict = {
            'currency': currency['id'],
            'amount': this.currencyToPrecision (code, amount),
            'address': address,
            'network': networkId,
        };
        const response = await this.privatePostAuthUserWalletWithdraw (this.extend (request, query));
        //
        //     {
        //         "message": "Your transaction has been successfully processed and queued to be sent."
        //     }
        //
        return this.parseTransaction (response, currency);
    }

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiName = api[0];
        const baseUrl = this.safeString (this.urls['api'], apiName);
        if (baseUrl === undefined) {
            throw new NotSupported (this.id + ' does not have a URL for ' + apiName + ' endpoints');
        }
        // the names of the tokens can contain spaces
        const implodedPath = this.implodeParams (path, params);
        const encodedPath = implodedPath.split (' ').join ('%20');
        const query = this.omit (params, this.extractParams (path));
        let url = baseUrl + '/' + encodedPath;
        let requestHeaders: NullableDict = undefined;
        let requestBody: Str = undefined;
        const hasJsonBody = (method === 'POST') || (path === 'auth/user/orders/batch');
        if (hasJsonBody) {
            requestBody = this.json (query);
        } else if (Object.keys (query).length > 0) {
            url += '?' + this.urlencode (query);
        }
        if (apiName === 'private') {
            this.checkRequiredCredentials ();
            requestHeaders = {
                'X-API-ID': this.apiKey,
                'X-API-KEY': this.secret,
            };
            if (hasJsonBody) {
                requestHeaders['Content-Type'] = 'application/json';
            }
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if ((response === undefined) || Array.isArray (response)) {
            return undefined; // fallback to default error handler
        }
        //
        //     {"code":401,"message":"Unauthorized"}
        //     {"message":"Please wait at least 1 seconds before placing a new order"}
        //     {"error":"Minimum withdrawal amount is 10 MINTME"}
        //     {"result":3,"orderId":null,"message":"Insufficient Balance"}
        //
        const result = this.safeString (response, 'result');
        const isRejected = (result !== undefined) && (result !== '1');
        const message = this.safeString2 (response, 'message', 'error');
        // the withdrawal endpoint can return an error with the http status 200
        const isUnverified = (message !== undefined) && (message.indexOf ('add phone number') >= 0);
        if (isRejected || isUnverified || (code >= 400)) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], message, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
            if (isRejected) {
                throw new ExchangeError (feedback); // unknown message
            }
        }
        return undefined;
    }
}
