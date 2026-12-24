import { keccak_256 as keccak } from '@noble/hashes/sha3.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import Exchange from '../abstract/prediction/predictfun.js';
import { ecdsa } from '../base/functions/crypto.js';
import { Precise } from '../base/Precise.js';
import { ArrayCacheByOutcomeById } from '../base/ws/Cache.js';
import { TRUNCATE, DECIMAL_PLACES } from '../base/functions/number.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, ExchangeError, InsufficientFunds, InvalidOrder, MarketClosed, NetworkError, NotSupported, OrderNotFound } from '../base/errors.js';
import type { Bool, Dict, Dictionary, Endpoint, fetchEventsParams, Fee, Int, int, Market, Num, NullableDict, OrderSide, OrderType, PredictionEvent, PredictionOrder, PredictionOrderBook, PredictionOutcome, PredictionPosition, PredictionTicker, PredictionTrade, Str, Strings, List } from '../base/types.js';
import type Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';

// ---------------------------------------------------------------------------

/**
 * @class predictfun
 * @augments Exchange
 */
export default class predictfun extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'predictfun',
            'name': 'predict.fun',
            'countries': [],
            'rateLimit': 250,
            'version': 'v1',
            'certified': false,
            'pro': true,
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'approve': true,
                'cancelAllOrders': false,
                'cancelOrder': true,
                'cancelOrders': true,
                'createMarketBuyOrderWithCost': false,
                'createOrder': true,
                'createOrders': false,
                'fetchBalance': false,
                'fetchClosedOrders': true, // only limit orders
                'fetchCurrencies': false,
                'fetchDeposits': false,
                'fetchEvent': true,
                'fetchEvents': true,
                'fetchLedger': false,
                'fetchMarkets': true,
                'fetchMyTrades': true,
                'fetchOHLCV': false,
                'fetchOpenInterest': false,
                'fetchOpenOrders': true, // only limit orders
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': false,
                'fetchOrderTrades': false,
                'fetchPosition': true,
                'fetchPositions': true,
                'fetchStatus': false,
                'fetchTicker': true,
                'fetchTickers': false,
                'fetchTime': false,
                'fetchTrades': true,
                'fetchTradingFee': false,
                'fetchWithdrawals': false,
                'prediction': true,         // Prediction market support
                'unWatchMyTrades': true,
                'unWatchOrderBook': true,
                'unWatchOrders': true,
                'watchMyTrades': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': false,
                'watchTrades': false,
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/9fb5dccf-faa3-4b5a-b144-81d6994bc598',
                'api': {
                    'predictfun': 'https://api.predict.fun',
                    // the socket authenticates on the handshake and the venue documents only a
                    // mainnet host - there is no testnet socket to swap in under sandboxMode
                    'ws': 'wss://ws.predict.fun/ws',
                },
                'test': {
                    'predictfun': 'https://api-testnet.predict.fun',
                },
                'www': 'https://predict.fun',
                'doc': [
                    'https://docs.predict.fun',
                ],
            },
            // predict.fun gates every endpoint behind the api key - market data included - so there
            // is no public group to split off: a key-less GET /v1/categories, /v1/markets,
            // /v1/search or even /v1/auth/message answers 401 "authorization error"
            'api': {
                'predictfun': {
                    'get': {
                        'v1/auth/message': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/categories': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/categories/{slug}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/tags': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/stats': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/last-sale': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/orderbook': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/timeseries': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/markets/{id}/timeseries/latest': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders/{hash}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders/matches': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/account': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/account/activity': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/positions': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/positions/{address}': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/search': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'post': {
                        'v1/auth': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders/remove': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/orders': { 'cost': 1 } as Endpoint<Dict>,
                        // the docs list this one as /orders/remove-by-hash, but that 404s - the
                        // live path carries the v1 prefix like every other endpoint
                        'v1/orders/remove-by-hash': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/account/referral': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oauth/finalize': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oauth/orders': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oauth/orders/create': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oauth/orders/cancel': { 'cost': 1 } as Endpoint<Dict>,
                        'v1/oauth/positions': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'requiredCredentials': {
                'apiKey': true,
                'secret': false,
                // orders are EIP-712 signed by the maker wallet and the JWT that authorises them
                // is a personal_sign of a server issued message - neither is needed for market
                // data, so they are validated in authenticate () rather than on every request
                'walletAddress': false,
                'privateKey': false,
            },
            'fees': {
                'trading': {
                    'tierBased': false,
                    'percentage': true,
                    'maker': 0,
                    'taker': 0.02,  // default feeRateBps of 200 applied per order
                },
            },
            // the venue answers { success: false, code, error, message } - 'error' is a stable
            // slug so the exact map is keyed on that, the broad map on the message prose
            'exceptions': {
                'exact': {
                    // {"success":false,"code":400,"error":"create_order_min_order_value_not_met","message":"order must have a value of at least 0.9 USD","timestamp":"2026-09-06T14:53:22.142144615Z","trace":"895f3174c6245f432c6c4dd6f7f5ec6d"}
                    // {"success":false,"code":400,"error":"create_order_insufficient_collateral_allowance","message":"Insufficient collateral: USDT allowance is less than the total bid amount.","timestamp":"2026-09-06T15:08:32.4965164Z","trace":"f3de7dd53f6903156840c31ac1698318"}
                    'unauthorized': AuthenticationError,
                    'bad_request': BadRequest,
                    'not_found': BadRequest,
                    'create_order_hash_mismatch': InvalidOrder,
                    'create_order_insufficient_collateral_allowance': InsufficientFunds,
                    'create_order_insufficient_shares_allowance': InsufficientFunds,
                    'create_order_min_order_value_not_met': InvalidOrder,
                    'create_order_price_out_of_range': InvalidOrder,
                    'create_order_market_not_trading': MarketClosed,
                },
                'broad': {
                    // a 401 that is really a permission problem: the hash belongs to another wallet. the
                    // venue's text continues 'this wallet', but the python port rewrites a mid-string
                    // 'this' to 'self' - so the key stops short of it or it would never match there
                    'do not belong to': OrderNotFound,
                    'order hash must be a': BadRequest,
                    'Orderbook not found': BadSymbol,
                    'market not found': BadSymbol,
                    'not currently trading': MarketClosed,
                    'allowance is less than': InsufficientFunds,
                    'price per share must be': InvalidOrder,
                    'must have a value of at least': InvalidOrder,
                },
            },
            'options': {
                'allowUnscopedFetchEvents': true,
                'maxFetchEventsResults': 100,   // cap on events collected by an unscoped fetchEvents
                // the venue issues JWTs with a flat 24h lifetime (exp - iat = 86400 on every token
                // it hands out), and documents none of it, so the window is configurable here
                'tokenExpiresIn': 86400000,
                // the price a market order is signed at when the caller names none - the extremes
                // of the range the venue accepts, so the order crosses whatever is resting
                'marketBuyPrice': 0.99,
                'marketSellPrice': 0.01,
                // those two defaults are aggressive enough to be worth an explicit opt in, so a
                // priceless market order throws until this is turned off - per call through params
                // or on the instance. it warns by raising, the way every other warnOn option does
                'warnOnMarketOrderWithoutPrice': true,
                'chainId': 56,                  // BNB mainnet, swapped to 97 by setSandboxMode
                // where approve () broadcasts, and the collateral it approves - both chain scoped
                'rpcUrls': {
                    '56': 'https://bsc-dataseed.bnbchain.org/',
                    '97': 'https://bsc-testnet-dataseed.bnbchain.org/',
                },
                'collateral': {
                    '56': '0x55d398326f99059fF775485246999027B3197955',
                    '97': '0xB32171ecD878607FFc4F8FC0bCcE6852BB3149E0',
                },
                'defaultExpiration': 3600,  // default expiration for limit orders is one hour
                'marketOrderExpiration': 300,   // market orders are only valid for five minutes
                // the order's EIP-712 verifying contract, picked by the market's negRisk and
                // yield-bearing flags - taken from the sdk's Constants.ts
                'exchanges': {
                    '56': {
                        'CTF_EXCHANGE': '0x8BC070BEdAB741406F4B1Eb65A72bee27894B689',
                        'NEG_RISK_CTF_EXCHANGE': '0x365fb81bd4A24D6303cd2F19c349dE6894D8d58A',
                        'YIELD_BEARING_CTF_EXCHANGE': '0x6bEb5a40C032AFc305961162d8204CDA16DECFa5',
                        'YIELD_BEARING_NEG_RISK_CTF_EXCHANGE': '0x8A289d458f5a134bA40015085A8F50Ffb681B41d',
                    },
                    '97': {
                        'CTF_EXCHANGE': '0x2A6413639BD3d73a20ed8C95F634Ce198ABbd2d7',
                        'NEG_RISK_CTF_EXCHANGE': '0xd690b2bd441bE36431F6F6639D7Ad351e7B29680',
                        'YIELD_BEARING_CTF_EXCHANGE': '0x8a6B4Fa700A1e310b106E7a48bAFa29111f66e89',
                        'YIELD_BEARING_NEG_RISK_CTF_EXCHANGE': '0x95D5113bc50eD201e319101bbca3e0E250662fCC',
                    },
                },
                // the ERC-1155 contracts the outcome shares themselves live in, which is what a
                // seller approves, and the neg risk adapter that moves those shares on both sides
                // of a match - also taken from the sdk's Constants.ts
                'conditionalTokens': {
                    '56': {
                        'CONDITIONAL_TOKENS': '0x22DA1810B194ca018378464a58f6Ac2B10C9d244',
                        'NEG_RISK_CONDITIONAL_TOKENS': '0x22DA1810B194ca018378464a58f6Ac2B10C9d244',
                        'YIELD_BEARING_CONDITIONAL_TOKENS': '0x9400F8Ad57e9e0F352345935d6D3175975eb1d9F',
                        'YIELD_BEARING_NEG_RISK_CONDITIONAL_TOKENS': '0xF64b0b318AAf83BD9071110af24D24445719A07F',
                    },
                    '97': {
                        'CONDITIONAL_TOKENS': '0x2827AAef52D71910E8FBad2FfeBC1B6C2DA37743',
                        'NEG_RISK_CONDITIONAL_TOKENS': '0x2827AAef52D71910E8FBad2FfeBC1B6C2DA37743',
                        'YIELD_BEARING_CONDITIONAL_TOKENS': '0x38BF1cbD66d174bb5F3037d7068E708861D68D7f',
                        'YIELD_BEARING_NEG_RISK_CONDITIONAL_TOKENS': '0x26e865CbaAe99b62fbF9D18B55c25B5E079A93D5',
                    },
                },
                'adapters': {
                    '56': {
                        'NEG_RISK_ADAPTER': '0xc3Cf7c252f65E0d8D88537dF96569AE94a7F1A6E',
                        'YIELD_BEARING_NEG_RISK_ADAPTER': '0x41dCe1A4B8FB5e6327701750aF6231B7CD0B2A40',
                    },
                    '97': {
                        'NEG_RISK_ADAPTER': '0x285c1B939380B130D7EBd09467b93faD4BA623Ed',
                        'YIELD_BEARING_NEG_RISK_ADAPTER': '0xb74aea04bdeBE912Aa425bC9173F9668e6f11F99',
                    },
                },
                'createOrder': {
                    'taker': '0x0000000000000000000000000000000000000000',
                },
            },
        });
    }

    /**
     * @method
     * @name predictfun#fetchMarkets
     * @description Retrieves all outcome markets from outcomeMeta.
     * Each binary outcome becomes one CCXT prediction market with two outcomes: YES and NO.
     * @see https://dev.predict.fun/get-categories-25326910e0
     * @see https://dev.predict.fun/search-categories-and-markets-27399810e0
     * @param {object} [params] extra parameters
     * @param {string} [params.query] a single search term — routes the call through the search endpoint and returns only the matching markets
     * @param {string[]} [params.queries] multiple search terms (alternative to query), the results are merged and deduplicated
     * @param {string[]} [params.tags] predictfun tag ids
     * @param {string} [params.slug] direct lookup by event slug
     * @param {int} [params.limit] the maximum number of events to collect markets from
     * @returns {Market[]} array of market structures
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const events: PredictionEvent[] = await this.fetchEvents (params);
        const eventsLength = events.length;
        const markets: Market[] = [];
        for (let ei = 0; ei < eventsLength; ei++) {
            const eventMarkets: List = this.safeList (events[ei], 'markets', []);
            const eventMarketsLength = eventMarkets.length;
            for (let mi = 0; mi < eventMarketsLength; mi++) {
                markets.push (eventMarkets[mi]);
            }
        }
        return markets;
    }

    /**
     * @method
     * @name predictfun#fetchEvent
     * @description fetches a single prediction-market event (market topic)
     * @see https://dev.predict.fun/get-category-by-slug-25326911e0
     * @param {string} id event slug
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.slug] event slug, overrides the id argument when both are given
     * @returns {object} a [prediction event structure](https://docs.ccxt.com/#/?id=prediction-event-structure)
     */
    override async fetchEvent (id: string, params: Dict = {}): Promise<PredictionEvent> {
        // the id argument is the event slug, per the base fetchEvent (id) contract - params.slug
        // overrides it so a caller can pass the slug the same way fetchEvents () takes it
        const slug = this.safeString (params, 'slug', id);
        if (slug === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchEvent() requires the "id" argument or the "slug" parameter');
        }
        const events = await this.fetchEvents (this.extend ({ 'slug': slug }, params));
        return this.safeDict (events, 0) as PredictionEvent;
    }

    /**
     * @method
     * @name predictfun#fetchEvents
     * @description fetches prediction-market events (market topics); the call must be scoped by query/queries/tags, eventId, or an l1Category/l2Category listing filter
     * @see https://dev.predict.fun/get-categories-25326910e0
     * @see https://dev.predict.fun/search-categories-and-markets-27399810e0
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.query] a single search term — routes the call through GET /v1/search instead of the categories listing
     * @param {string[]} [params.queries] multiple search terms (alternative to query), searched one by one and merged deduplicated by event slug
     * @param {string[]} [params.tags] predictfun tag ids
     * @param {string} [params.slug] direct lookup by event slug
     * @param {int} [params.limit] the maximum number of events to return, capped at 25 per search term when searching
     * @param {string} [params.sort] 'VOLUME_24H_DESC' | 'VOLUME_ALL_DESC' | 'PUBLISHED_AT_ASC' | 'PUBLISHED_AT_DESC'
     * @param {string} [params.status] 'OPEN' | 'RESOLVED'
     * @param {string} [params.marketVariant] predictfun enum value ('SPORTS_MATCH', 'CRYPTO_UP_DOWN' etc.)
     * @returns {object[]} a list of [prediction event structures](https://docs.ccxt.com/#/?id=prediction-event-structure)
     */
    override async fetchEvents (params: fetchEventsParams = {}): Promise<PredictionEvent[]> {
        const allowUnscopedFetchEvents = this.safeBool (this.options, 'allowUnscopedFetchEvents', false);
        if (!allowUnscopedFetchEvents) {
            this.requireEventQuery (params);
        }
        const queries: string[] = this.parseSearchQueries (params);
        const queriesLength = queries.length;
        const paramsValue: fetchEventsParams = this.omit (params, [ 'query', 'queries' ]);
        // keys dropped before the client-side pass; the categories listing also drops its limit
        const postOmitKeys: string[] = [ 'tags' ];
        const userLimit = this.safeInteger (paramsValue, 'limit');
        let fetchCap = this.safeInteger (this.options, 'maxFetchEventsResults', 100);
        if (userLimit !== undefined) {
            fetchCap = userLimit;
        }
        const slug = this.safeString2 (paramsValue, 'slug', 'eventId');
        const rest: Dict = this.omit (paramsValue, [ 'status', 'limit', 'sort', 'eventId', 'slug', 'tags', 'marketVariant' ]);
        if (this.markets === undefined) {
            this.markets = this.createSafeDictionary ();
        }
        let rawTopics: NullableDict[] = [];
        if (slug !== undefined) {
            const response = await this.predictfunGetV1CategoriesSlug (this.extend ({ 'slug': slug }, rest));
            const data: NullableDict = this.safeDict (response, 'data');
            rawTopics.push (data);
        } else if (queriesLength > 0) {
            // a query/queries scope is answered by the dedicated search endpoint — the categories
            // listing has no text filter, so paging it and matching client-side would both miss
            // the venue's semantic matches and cost one request per page
            const matches: NullableDict[] = await this.fetchRawTopicsByQueries (queries, paramsValue);
            for (let i = 0; i < matches.length; i++) {
                rawTopics.push (matches[i]);
            }
        } else {
            const request: Dict = {};
            const tags = Array.isArray (paramsValue?.['tags']) ? paramsValue['tags'] : [];
            const tagsLength = tags.length;
            if (tagsLength > 0) {
                const tagIds: string[] = [];
                for (let i = 0; i < tagsLength; i++) {
                    const tagId: string = this.safeString (tags, i, '');
                    tagIds.push (tagId);
                }
                request['tagIds'] = tagIds.join (',');
            }
            postOmitKeys.push ('limit');
            const paramsCategories: Dict = this.omit (paramsValue, [ 'limit', 'tags' ]);
            const extendedRequest: Dict = this.extend (request, paramsCategories);
            let rawTopicsResponse = await this.predictfunGetV1Categories (extendedRequest);
            //
            //     {
            //         "cursor": "NDA1MDA0",
            //         "data": [
            //             {
            //                 "createdAt": "2026-08-26T14:00:02.000Z",
            //                 "description": "This market will resolve to \"Up\" if the ETH/USDT price at the end of the time range specified in the title is greater than the price at the beginning of that range.\r\n\r\nIt will resolve to \"Down\" if the ETH/USDT price at the end of the time range is lower than the price at the beginning of that range.\r\n\r\nIf the two prices are exactly equal, the market will resolve 50-50.\r\n\r\nThe primary resolution source for this market is Chainlink, specifically the ETH/USDT data stream available at https://data.chain.link/streams/eth-usdt-topofbook-datalink?timeframe=1d&chart=candlestick.\r\n\r\nTo verify the final price, use the close price of the 5m candlestick just before the market's end time. For example, for a market running from 1:00 to 1:15 PM ET or 1:10 to 1:15 PM ET, use the close price of the 1:10 PM candlestick as the final price.\r\n\r\nThe Chainlink stream uses the mid-price, which is calculated as the average price between the bid and ask prices from Binance's Top of Book, converted into the quote currency.\r\n\r\nThis market is based solely on the price reported by the Chainlink ETH/USDT data stream, not on other sources or spot markets.\r\n\r\nIf Chainlink data is unavailable or otherwise unusable for resolution, the market will resolve based on a consensus of reliable sources.\n2026-08-27T14:00:00Z",
            //                 "endsAt": "2026-08-27T14:15:00.000Z",
            //                 "id": 405022,
            //                 "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
            //                 "isNegRisk": false,
            //                 "isVisible": true,
            //                 "isYieldBearing": false,
            //                 "marketVariant": "CRYPTO_UP_DOWN",
            //                 "markets": [
            //                     {
            //                         "boostEndsAt": "2026-08-27T14:15:00.000Z",
            //                         "boostStartsAt": "2026-08-27T14:00:00.000Z",
            //                         "categorySlug": "eth-updown-15m-1787839200",
            //                         "conditionId": "0xa8e9c348c299989329debd86aaef81a1c4880d42c3954a684bdc731f7a113487",
            //                         "createdAt": "2026-08-26T14:00:02.000Z",
            //                         "decimalPrecision": 2,
            //                         "description": "This market will resolve to \"Up\" if the ETH/USDT price at the end of the time range specified in the title is greater than the price at the beginning of that range.\r\n\r\nIt will resolve to \"Down\" if the ETH/USDT price at the end of the time range is lower than the price at the beginning of that range.\r\n\r\nIf the two prices are exactly equal, the market will resolve 50-50.\r\n\r\nThe primary resolution source for this market is Chainlink, specifically the ETH/USDT data stream available at https://data.chain.link/streams/eth-usdt-topofbook-datalink?timeframe=1d&chart=candlestick.\r\n\r\nTo verify the final price, use the close price of the 5m candlestick just before the market's end time. For example, for a market running from 1:00 to 1:15 PM ET or 1:10 to 1:15 PM ET, use the close price of the 1:10 PM candlestick as the final price.\r\n\r\nThe Chainlink stream uses the mid-price, which is calculated as the average price between the bid and ask prices from Binance's Top of Book, converted into the quote currency.\r\n\r\nThis market is based solely on the price reported by the Chainlink ETH/USDT data stream, not on other sources or spot markets.\r\n\r\nIf Chainlink data is unavailable or otherwise unusable for resolution, the market will resolve based on a consensus of reliable sources.",
            //                         "feeRateBps": 200,
            //                         "id": 1739803,
            //                         "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
            //                         "isBoosted": false,
            //                         "isNegRisk": false,
            //                         "isVisible": true,
            //                         "isYieldBearing": false,
            //                         "kalshiMarketTicker": null,
            //                         "marketType": null,
            //                         "marketVariant": "CRYPTO_UP_DOWN",
            //                         "oracleQuestionId": "0x6ab55f25f108508e7c6cc9bb22e3304d3fcecd0771d741fdf6d67e6b7ab9af2c",
            //                         "outcomes": [
            //                             {
            //                                 "bestAsk": {
            //                                     "price": 0.98,
            //                                     "size": 100
            //                                 },
            //                                 "bestBid": {
            //                                     "price": 0.02,
            //                                     "size": 100
            //                                 },
            //                                 "indexSet": 1,
            //                                 "name": "Up",
            //                                 "onChainId": "63015212288887519605689521802215931005858239156918107575780791658588345185817",
            //                                 "status": null,
            //                                 "team": null,
            //                                 "variantData": null
            //                             },
            //                             {
            //                                 "bestAsk": {
            //                                     "price": 0.98,
            //                                     "size": 100
            //                                 },
            //                                 "bestBid": {
            //                                     "price": 0.02,
            //                                     "size": 100
            //                                 },
            //                                 "indexSet": 2,
            //                                 "name": "Down",
            //                                 "onChainId": "111913554301217491431600756326792444318464112865057816486042507140136158411642",
            //                                 "status": null,
            //                                 "team": null,
            //                                 "variantData": null
            //                             }
            //                         ],
            //                         "polymarketConditionIds": [],
            //                         "question": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                         "questionIndex": null,
            //                         "resolution": null,
            //                         "resolverAddress": "0x77620FAb2969dF2D5696F1f081940E416Cf17cA5",
            //                         "rewards": {
            //                             "current": null,
            //                             "schedule": [
            //                                 {
            //                                     "endsAt": "2026-08-27T14:15:00.000Z",
            //                                     "hourlyRate": 3000,
            //                                     "startsAt": "2026-08-27T14:00:00.000Z"
            //                                 }
            //                             ]
            //                         },
            //                         "shareThreshold": 100,
            //                         "spreadThreshold": 0.06,
            //                         "status": "REGISTERED",
            //                         "team": null,
            //                         "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                         "tradingStatus": "OPEN",
            //                         "variantData": {
            //                             "endPrice": null,
            //                             "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
            //                             "priceFeedProvider": "CHAINLINK",
            //                             "priceFeedSymbol": "ETHUSDT",
            //                             "startPrice": null,
            //                             "type": "CRYPTO_UP_DOWN"
            //                         }
            //                     }
            //                 ],
            //                 "negRiskOnChainId": null,
            //                 "parentSlug": null,
            //                 "publishedAt": "2026-08-26T14:00:20.780Z",
            //                 "resolutionProvider": "CHAINLINK",
            //                 "shortTitle": "ETH Up or Down 15m",
            //                 "slug": "eth-updown-15m-1787839200",
            //                 "startsAt": "2026-08-27T14:00:00.000Z",
            //                 "stats": null,
            //                 "status": "OPEN",
            //                 "tags": [
            //                     {
            //                         "id": "2",
            //                         "level": 1,
            //                         "makerRebateBps": 0,
            //                         "name": "Crypto",
            //                         "parentId": null
            //                     },
            //                     {
            //                         "id": "7",
            //                         "level": null,
            //                         "makerRebateBps": 0,
            //                         "name": "ETH",
            //                         "parentId": null
            //                     },
            //                     {
            //                         "id": "111",
            //                         "level": 2,
            //                         "makerRebateBps": 2500,
            //                         "name": "Up/Down",
            //                         "parentId": "2"
            //                     },
            //                     {
            //                         "id": "146",
            //                         "level": 2,
            //                         "makerRebateBps": 0,
            //                         "name": "15 Min",
            //                         "parentId": "2"
            //                     }
            //                 ],
            //                 "teams": null,
            //                 "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                 "variantData": {
            //                     "endPrice": null,
            //                     "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
            //                     "priceFeedProvider": "CHAINLINK",
            //                     "priceFeedSymbol": "ETHUSDT",
            //                     "startPrice": null,
            //                     "type": "CRYPTO_UP_DOWN"
            //                 },
            //                 "variantDetails": {
            //                     "crypto": {
            //                         "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
            //                         "priceFeedProvider": "CHAINLINK",
            //                         "priceFeedSymbol": "ETHUSDT"
            //                     },
            //                     "upDown": {
            //                         "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
            //                         "priceFeedProvider": "CHAINLINK",
            //                         "priceFeedSymbol": "ETHUSDT"
            //                     }
            //                 }
            //             }
            //         ],
            //         "success": true
            //     }
            //
            let data = Array.isArray (rawTopicsResponse?.['data']) ? rawTopicsResponse['data'] : [];
            rawTopics = this.arrayConcat (rawTopics, data);
            let topicsLength = rawTopics.length;
            while (topicsLength < fetchCap) {
                const nextPageToken = this.safeString (rawTopicsResponse, 'cursor');
                if (nextPageToken === undefined) {
                    break;
                }
                extendedRequest['after'] = nextPageToken;
                rawTopicsResponse = await this.predictfunGetV1Categories (extendedRequest);
                data = Array.isArray (rawTopicsResponse?.['data']) ? rawTopicsResponse['data'] : [];
                rawTopics = this.arrayConcat (rawTopics, data);
                topicsLength = rawTopics.length;
            }
            if (topicsLength > fetchCap) {
                rawTopics = this.arraySlice (rawTopics, 0, fetchCap);
            }
        }
        const rawTopicsLength = rawTopics.length;
        const result: Dict[] = [];
        for (let i = 0; i < rawTopicsLength; i++) {
            const parsedEvent = this.parseEvent (this.extend ({}, rawTopics[i]));
            result.push (parsedEvent);
            const parsedMarkets: Dict[] = Array.isArray (parsedEvent?.['markets']) ? parsedEvent['markets'] : [];
            const parsedMarketsLength = parsedMarkets.length;
            for (let mi = 0; mi < parsedMarketsLength; mi++) {
                const m = parsedMarkets[mi];
                // prediction market rows are keyed by the unified 'market' handle
                const handle = this.safeString (m, 'market');
                if (handle !== undefined) {
                    this.markets[handle] = m;
                }
            }
        }
        this.populateOutcomes ();
        // scoping already happened server-side: the tag filter needs an event-level tags field
        // predictfun topics lack, and the query filter would drop semantic-search matches whose
        // title uses different words than the query
        let postParams: Dict = this.omit (paramsValue, postOmitKeys);
        // status is documented as the venue enum ('OPEN' / 'RESOLVED') but the shared client-side
        // pass speaks the unified vocabulary — translate so it doesn't discard every row it matched
        const rawStatus = this.safeString (paramsValue, 'status');
        if (rawStatus === 'OPEN') {
            postParams = this.extend (postParams, { 'status': 'active' });
        } else if (rawStatus === 'RESOLVED') {
            postParams = this.extend (postParams, { 'status': 'closed' });
        }
        return this.applyEventFetchParams (result, postParams, queries);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#fetchRawTopicsByQueries
     * @description searches categories and markets for every query term and returns the raw market topics, deduplicated by slug
     * @see https://dev.predict.fun/search-categories-and-markets-27399810e0
     * @param {string[]} queries the search terms
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.status] anything other than 'active' asks the venue to include resolved rows
     * @returns {object[]} an array of raw market topics, each with a nested markets list
     */
    async fetchRawTopicsByQueries (queries: string[], params: Dict = {}): Promise<NullableDict[]> {
        // always ask for the venue's maximum page size - this is the per-type page size of the
        // search endpoint (it caps at 25 and defaults to 10), not the caller's event limit, which
        // applyEventFetchParams () applies to the parsed events afterwards
        const limit = 25;
        // resolved rows are excluded unless asked for — the unified status filter drives that
        const status = this.safeString (params, 'status');
        let includeResolved = 'false';
        if ((status !== undefined) && (status !== 'active') && (status !== 'OPEN')) {
            includeResolved = 'true';
        }
        // marketVariant/tags/sort are categories-listing filters the search endpoint does not accept
        const rest: Dict = this.omit (params, [ 'query', 'queries', 'limit', 'sort', 'searchIn', 'status', 'eventId', 'slug', 'tags', 'marketVariant' ]);
        const queriesLength = queries.length;
        const result: NullableDict[] = [];
        // the venue answers every term separately and the same category comes back for each term
        // that matches it - emit it once, otherwise applyEventFetchParams (), which slices to the
        // caller's limit after filtering, spends a slot on a repeat instead of a distinct event
        const seenSlugs: Dict = {};
        // market rows whose category row did not come back, bucketed by the slug they carry
        const orphanMarkets: Dict = {};
        const orphanSlugs: string[] = [];
        for (let i = 0; i < queriesLength; i++) {
            const request: Dict = {
                'query': this.safeString (queries, i, ''),
                'limit': limit,
                'includeResolved': includeResolved,
            };
            const response = await this.predictfunGetV1Search (this.extend (request, rest));
            //
            //     {
            //         "data": {
            //             "categories": [
            //                 {
            //                     "id": 405022,
            //                     "slug": "eth-updown-15m-1787839200",
            //                     "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                     "description": "This market will resolve to \"Up\" ...",
            //                     "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
            //                     "isNegRisk": false,
            //                     "isYieldBearing": false,
            //                     "marketVariant": "CRYPTO_UP_DOWN",
            //                     "variantData": null,
            //                     "createdAt": "2026-08-26T14:00:02.000Z",
            //                     "publishedAt": "2026-08-26T14:00:20.780Z",
            //                     "startsAt": "2026-08-27T14:00:00.000Z",
            //                     "endsAt": "2026-08-27T14:15:00.000Z",
            //                     "status": "OPEN",
            //                     "isVisible": true,
            //                     "tags": [ { "id": "2", "name": "Crypto" } ],
            //                     "markets": [ { "id": 1739803, "categorySlug": "eth-updown-15m-1787839200", ... } ]
            //                 }
            //             ],
            //             "markets": [
            //                 {
            //                     "id": 1739803,
            //                     "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
            //                     "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                     "question": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
            //                     "description": "This market will resolve to \"Up\" ...",
            //                     "tradingStatus": "OPEN",
            //                     "status": "REGISTERED",
            //                     "isVisible": true,
            //                     "isNegRisk": false,
            //                     "isYieldBearing": false,
            //                     "feeRateBps": 200,
            //                     "conditionId": "0xa8e9c348c299989329debd86aaef81a1c4880d42c3954a684bdc731f7a113487",
            //                     "outcomes": [ { "name": "Up", "indexSet": 1, "onChainId": "630152...", "status": null } ],
            //                     "isBoosted": false,
            //                     "categorySlug": "eth-updown-15m-1787839200",
            //                     "marketVariant": "CRYPTO_UP_DOWN"
            //                 }
            //             ]
            //         },
            //         "success": true
            //     }
            //
            const data: Dict = this.safeDict (response, 'data', {});
            const categories: Dict[] = Array.isArray (data?.['categories']) ? data['categories'] : [];
            const categoriesLength = categories.length;
            for (let ci = 0; ci < categoriesLength; ci++) {
                const category = this.safeDict (categories, ci);
                const categorySlug = this.safeString (category, 'slug');
                if (categorySlug === undefined) {
                    // nothing to key a duplicate on, keep the row rather than drop it
                    result.push (category);
                } else if (!(categorySlug in seenSlugs)) {
                    seenSlugs[categorySlug] = true;
                    result.push (category);
                }
            }
            // a term can match a market whose category row is not in the response - those rows are
            // the other half of the payload and would otherwise be dropped, so bucket them by the
            // categorySlug they carry
            const rawMarkets: Dict[] = Array.isArray (data?.['markets']) ? data['markets'] : [];
            const rawMarketsLength = rawMarkets.length;
            for (let mi = 0; mi < rawMarketsLength; mi++) {
                const rawMarket = rawMarkets[mi];
                const marketSlug = this.safeString (rawMarket, 'categorySlug');
                if (marketSlug !== undefined) {
                    if (marketSlug in orphanMarkets) {
                        // push through a local and write the slice back - the go transpiler's
                        // AppendToArray reassigns only a local copy of a map-stored array
                        const bucket = orphanMarkets[marketSlug];
                        bucket.push (rawMarket);
                        orphanMarkets[marketSlug] = bucket;
                    } else {
                        orphanMarkets[marketSlug] = [ rawMarket ];
                        orphanSlugs.push (marketSlug);
                    }
                }
            }
        }
        // whatever the category rows did not claim is a market-only hit: synthesize the enclosing
        // topic from the market rows themselves, without spending a request per slug
        const orphanSlugsLength = orphanSlugs.length;
        for (let i = 0; i < orphanSlugsLength; i++) {
            const orphanSlug = orphanSlugs[i];
            if (!(orphanSlug in seenSlugs)) {
                seenSlugs[orphanSlug] = true;
                const markets = orphanMarkets[orphanSlug];
                const first: Dict = this.safeDict (markets, 0, {});
                // the market row's 'status' is the registration enum ('REGISTERED' /
                // 'DEREGISTERED'), while parseEvent () reads the topic vocabulary ('OPEN' /
                // 'RESOLVED') - copying it verbatim would report resolved: false for a resolved hit
                const marketStatus = this.safeString (first, 'status');
                const tradingStatus = this.safeString (first, 'tradingStatus');
                let topicStatus: Str = undefined;
                if ((marketStatus === 'RESOLVED') || (marketStatus === 'SETTLED')) {
                    topicStatus = 'RESOLVED';
                } else if (tradingStatus === 'OPEN') {
                    topicStatus = 'OPEN';
                }
                result.push ({
                    // these rows carry no topic id and no endsAt, so the slug stands in as the id:
                    // it is what the venue addresses the topic by, and it keeps the event out of
                    // the caches and filters that key on an id being present.
                    // the missing endsAt is a known and accepted limit of synthesizing without a
                    // request: a market-only hit has no 'end', so its markets have no expiry and
                    // applyEventFetchParams () has nothing to filter or sort them on. recovering
                    // it would cost one GET /v1/categories/{slug} per orphan slug
                    'id': orphanSlug,
                    'slug': orphanSlug,
                    'title': this.safeString (first, 'title'),
                    'description': this.safeString (first, 'description'),
                    'imageUrl': this.safeString (first, 'imageUrl'),
                    'marketVariant': this.safeString (first, 'marketVariant'),
                    'isNegRisk': this.safeBool (first, 'isNegRisk'),
                    'isYieldBearing': this.safeBool (first, 'isYieldBearing'),
                    'isVisible': this.safeBool (first, 'isVisible'),
                    'status': topicStatus,
                    'createdAt': this.safeString (first, 'createdAt'),
                    'markets': markets,
                });
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parseEvent
     * @description parses a raw predictfun market topic (with nested markets) into the unified event shape
     * @param {object} rawTopic the raw market topic object
     * @returns {object} an event structure
     */
    parseEvent (rawTopic: Dict): Dict {
        //
        //     {
        //         "createdAt": "2026-08-26T14:00:02.000Z",
        //         "description": "This market will resolve to \"Up\" if the ETH/USDT price at the end of the time range specified in the title is greater than the price at the beginning of that range.\r\n\r\nIt will resolve to \"Down\" if the ETH/USDT price at the end of the time range is lower than the price at the beginning of that range.\r\n\r\nIf the two prices are exactly equal, the market will resolve 50-50.\r\n\r\nThe primary resolution source for this market is Chainlink, specifically the ETH/USDT data stream available at https://data.chain.link/streams/eth-usdt-topofbook-datalink?timeframe=1d&chart=candlestick.\r\n\r\nTo verify the final price, use the close price of the 5m candlestick just before the market's end time. For example, for a market running from 1:00 to 1:15 PM ET or 1:10 to 1:15 PM ET, use the close price of the 1:10 PM candlestick as the final price.\r\n\r\nThe Chainlink stream uses the mid-price, which is calculated as the average price between the bid and ask prices from Binance's Top of Book, converted into the quote currency.\r\n\r\nThis market is based solely on the price reported by the Chainlink ETH/USDT data stream, not on other sources or spot markets.\r\n\r\nIf Chainlink data is unavailable or otherwise unusable for resolution, the market will resolve based on a consensus of reliable sources.\n2026-08-27T14:00:00Z",
        //         "endsAt": "2026-08-27T14:15:00.000Z",
        //         "id": 405022,
        //         "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
        //         "isNegRisk": false,
        //         "isVisible": true,
        //         "isYieldBearing": false,
        //         "marketVariant": "CRYPTO_UP_DOWN",
        //         "markets": [
        //             {
        //                 "boostEndsAt": "2026-08-27T14:15:00.000Z",
        //                 "boostStartsAt": "2026-08-27T14:00:00.000Z",
        //                 "categorySlug": "eth-updown-15m-1787839200",
        //                 "conditionId": "0xa8e9c348c299989329debd86aaef81a1c4880d42c3954a684bdc731f7a113487",
        //                 "createdAt": "2026-08-26T14:00:02.000Z",
        //                 "decimalPrecision": 2,
        //                 "description": "This market will resolve to \"Up\" if the ETH/USDT price at the end of the time range specified in the title is greater than the price at the beginning of that range.\r\n\r\nIt will resolve to \"Down\" if the ETH/USDT price at the end of the time range is lower than the price at the beginning of that range.\r\n\r\nIf the two prices are exactly equal, the market will resolve 50-50.\r\n\r\nThe primary resolution source for this market is Chainlink, specifically the ETH/USDT data stream available at https://data.chain.link/streams/eth-usdt-topofbook-datalink?timeframe=1d&chart=candlestick.\r\n\r\nTo verify the final price, use the close price of the 5m candlestick just before the market's end time. For example, for a market running from 1:00 to 1:15 PM ET or 1:10 to 1:15 PM ET, use the close price of the 1:10 PM candlestick as the final price.\r\n\r\nThe Chainlink stream uses the mid-price, which is calculated as the average price between the bid and ask prices from Binance's Top of Book, converted into the quote currency.\r\n\r\nThis market is based solely on the price reported by the Chainlink ETH/USDT data stream, not on other sources or spot markets.\r\n\r\nIf Chainlink data is unavailable or otherwise unusable for resolution, the market will resolve based on a consensus of reliable sources.",
        //                 "feeRateBps": 200,
        //                 "id": 1739803,
        //                 "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
        //                 "isBoosted": false,
        //                 "isNegRisk": false,
        //                 "isVisible": true,
        //                 "isYieldBearing": false,
        //                 "kalshiMarketTicker": null,
        //                 "marketType": null,
        //                 "marketVariant": "CRYPTO_UP_DOWN",
        //                 "oracleQuestionId": "0x6ab55f25f108508e7c6cc9bb22e3304d3fcecd0771d741fdf6d67e6b7ab9af2c",
        //                 "outcomes": [
        //                     {
        //                         "bestAsk": {
        //                             "price": 0.98,
        //                             "size": 100
        //                         },
        //                         "bestBid": {
        //                             "price": 0.02,
        //                             "size": 100
        //                         },
        //                         "indexSet": 1,
        //                         "name": "Up",
        //                         "onChainId": "63015212288887519605689521802215931005858239156918107575780791658588345185817",
        //                         "status": null,
        //                         "team": null,
        //                         "variantData": null
        //                     },
        //                     {
        //                         "bestAsk": {
        //                             "price": 0.98,
        //                             "size": 100
        //                         },
        //                         "bestBid": {
        //                             "price": 0.02,
        //                             "size": 100
        //                         },
        //                         "indexSet": 2,
        //                         "name": "Down",
        //                         "onChainId": "111913554301217491431600756326792444318464112865057816486042507140136158411642",
        //                         "status": null,
        //                         "team": null,
        //                         "variantData": null
        //                     }
        //                 ],
        //                 "polymarketConditionIds": [],
        //                 "question": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
        //                 "questionIndex": null,
        //                 "resolution": null,
        //                 "resolverAddress": "0x77620FAb2969dF2D5696F1f081940E416Cf17cA5",
        //                 "rewards": {
        //                     "current": null,
        //                     "schedule": [
        //                         {
        //                             "endsAt": "2026-08-27T14:15:00.000Z",
        //                             "hourlyRate": 3000,
        //                             "startsAt": "2026-08-27T14:00:00.000Z"
        //                         }
        //                     ]
        //                 },
        //                 "shareThreshold": 100,
        //                 "spreadThreshold": 0.06,
        //                 "status": "REGISTERED",
        //                 "team": null,
        //                 "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
        //                 "tradingStatus": "OPEN",
        //                 "variantData": {
        //                     "endPrice": null,
        //                     "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
        //                     "priceFeedProvider": "CHAINLINK",
        //                     "priceFeedSymbol": "ETHUSDT",
        //                     "startPrice": null,
        //                     "type": "CRYPTO_UP_DOWN"
        //                 }
        //             }
        //         ],
        //         "negRiskOnChainId": null,
        //         "parentSlug": null,
        //         "publishedAt": "2026-08-26T14:00:20.780Z",
        //         "resolutionProvider": "CHAINLINK",
        //         "shortTitle": "ETH Up or Down 15m",
        //         "slug": "eth-updown-15m-1787839200",
        //         "startsAt": "2026-08-27T14:00:00.000Z",
        //         "stats": null,
        //         "status": "OPEN",
        //         "tags": [
        //             {
        //                 "id": "2",
        //                 "level": 1,
        //                 "makerRebateBps": 0,
        //                 "name": "Crypto",
        //                 "parentId": null
        //             },
        //             {
        //                 "id": "7",
        //                 "level": null,
        //                 "makerRebateBps": 0,
        //                 "name": "ETH",
        //                 "parentId": null
        //             },
        //             {
        //                 "id": "111",
        //                 "level": 2,
        //                 "makerRebateBps": 2500,
        //                 "name": "Up/Down",
        //                 "parentId": "2"
        //             },
        //             {
        //                 "id": "146",
        //                 "level": 2,
        //                 "makerRebateBps": 0,
        //                 "name": "15 Min",
        //                 "parentId": "2"
        //             }
        //         ],
        //         "teams": null,
        //         "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
        //         "variantData": {
        //             "endPrice": null,
        //             "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
        //             "priceFeedProvider": "CHAINLINK",
        //             "priceFeedSymbol": "ETHUSDT",
        //             "startPrice": null,
        //             "type": "CRYPTO_UP_DOWN"
        //         },
        //         "variantDetails": {
        //             "crypto": {
        //                 "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
        //                 "priceFeedProvider": "CHAINLINK",
        //                 "priceFeedSymbol": "ETHUSDT"
        //             },
        //             "upDown": {
        //                 "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
        //                 "priceFeedProvider": "CHAINLINK",
        //                 "priceFeedSymbol": "ETHUSDT"
        //             }
        //         }
        //     }
        //
        const rawMarkets: List = Array.isArray (rawTopic?.['markets']) ? rawTopic['markets'] : [];
        const marketsList: Market[] = [];
        let anyActive = false;
        const rawMarketsLength = rawMarkets.length;
        for (let i = 0; i < rawMarketsLength; i++) {
            const parsed = this.parseTopicMarket (rawMarkets[i], rawTopic);
            marketsList.push (parsed);
            if (parsed?.['active'] === true) {
                anyActive = true;
            }
        }
        const slug = this.safeString (rawTopic, 'slug');
        const title = this.safeString (rawTopic, 'title');
        const endDate = this.safeString (rawTopic, 'endsAt');
        const created = this.safeString (rawTopic, 'createdAt');
        const status = this.safeString (rawTopic, 'status');
        let active = anyActive;
        if (rawMarketsLength === 0) {
            active = (status === 'REGISTERED') || (status === 'OPEN');
        }
        let resolved: Bool = undefined;
        if (status !== undefined) {
            resolved = (status === 'RESOLVED') || (status === 'SETTLED');
        }
        const eventSlug = (slug !== undefined) ? this.shortenSlug (slug) : undefined;
        return {
            // the venue addresses a category by its slug - GET /v1/categories/{slug} - and
            // fetchEvents () already reads params.eventId as one. publishing the numeric category
            // id here instead would break the base contract that an event can be refetched by its
            // own id; the numeric id stays reachable under info
            'id': slug,
            'slug': slug,
            'event': eventSlug,
            'title': title,
            'description': this.safeString (rawTopic, 'description'),
            'markets': marketsList,
            'active': active,
            'url': undefined,
            'image': this.safeString (rawTopic, 'imageUrl'),
            'created': this.parse8601 (created),
            'createdDatetime': created,
            'end': this.parse8601 (endDate),
            'endDatetime': endDate,
            'category': this.safeString (rawTopic, 'marketVariant'),
            'resolved': resolved,
            'info': rawTopic,
        };
    }

    /**
     * @ignore
     * @method
     * @name predictfun#stripPriceFormatting
     * @description drops the formatting the venue puts in a price but not in its slug - the currency sign, and a comma that sits between two digits
     * @param {string} [text] the raw title or outcome label
     * @returns {string} the same text with '$' removed and thousands separators closed up
     */
    stripPriceFormatting (text: string): string {
        const digits = '0123456789';
        const chars: string[] = this.stringToCharsArray (text);
        let stripped = '';
        let prevCh = '';
        // a comma after a digit waits for the next char: it is dropped only when that one is a digit too
        let pendingComma = false;
        for (let i = 0; i < chars.length; i++) {
            const ch = chars[i];
            const isDigit = (digits.indexOf (ch) >= 0);
            if (pendingComma && !isDigit) {
                stripped = stripped + ',';
            }
            pendingComma = false;
            if (ch === ',') {
                // only a comma between two digits is a thousands separator: "1,500" has to close
                // up to "1500" to match the venue's comma-free slug. a comma anywhere else is
                // ordinary punctuation and stays, so it still separates words
                if ((i > 0) && (digits.indexOf (prevCh) >= 0)) {
                    pendingComma = true;
                } else {
                    stripped = stripped + ch;
                }
            } else if (ch !== '$') {
                stripped = stripped + ch;
            }
            prevCh = ch;
        }
        if (pendingComma) {
            stripped = stripped + ',';
        }
        return stripped;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#titleForMarketSymbol
     * @description decides what of a market title belongs in the unified symbol, given how many markets its topic holds
     * @param {string} [topicSlug] the slug of the enclosing topic
     * @param {string} [title] the market title
     * @param {int} [marketCount] how many markets the topic carries
     * @returns {string} the title to append, or the slug itself when the topic holds a single market
     */
    titleForMarketSymbol (topicSlug: Str, title: Str, marketCount: Int = undefined): string {
        // a topic holding one market needs nothing to tell its markets apart, and the title there
        // only restates the slug in another spelling - the venue writes the same window as
        // btc-updown-5m-1789017900 and as "Bitcoin Up or Down - September 10, 1:25AM-1:30AM ET".
        // returning the slug makes slugToMarketSymbol collapse the two halves into one part.
        // inside a multi-market topic the title is what keeps the handles apart, so it stays
        if ((marketCount === 1) && (topicSlug !== undefined)) {
            return topicSlug;
        }
        if (title === undefined) {
            return '';
        }
        return this.stripPriceFormatting (title);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parseTopicMarket
     * @description parses one nested market of a market topic into the unified market shape, building its outcome tokens
     * @param {object} rawMarket the nested market object
     * @param {object} rawTopic the enclosing raw market topic (carries slug/vendor/fees/dates)
     * @returns {object} a market structure
     */
    parseTopicMarket (rawMarket: Dict, rawTopic: Dict): Market {
        //
        //     {
        //         "boostEndsAt": "2026-08-27T14:15:00.000Z",
        //         "boostStartsAt": "2026-08-27T14:00:00.000Z",
        //         "categorySlug": "eth-updown-15m-1787839200",
        //         "conditionId": "0xa8e9c348c299989329debd86aaef81a1c4880d42c3954a684bdc731f7a113487",
        //         "createdAt": "2026-08-26T14:00:02.000Z",
        //         "decimalPrecision": 2,
        //         "description": "This market will resolve to \"Up\" if the ETH/USDT price at the end of the time range specified in the title is greater than the price at the beginning of that range.\r\n\r\nIt will resolve to \"Down\" if the ETH/USDT price at the end of the time range is lower than the price at the beginning of that range.\r\n\r\nIf the two prices are exactly equal, the market will resolve 50-50.\r\n\r\nThe primary resolution source for this market is Chainlink, specifically the ETH/USDT data stream available at https://data.chain.link/streams/eth-usdt-topofbook-datalink?timeframe=1d&chart=candlestick.\r\n\r\nTo verify the final price, use the close price of the 5m candlestick just before the market's end time. For example, for a market running from 1:00 to 1:15 PM ET or 1:10 to 1:15 PM ET, use the close price of the 1:10 PM candlestick as the final price.\r\n\r\nThe Chainlink stream uses the mid-price, which is calculated as the average price between the bid and ask prices from Binance's Top of Book, converted into the quote currency.\r\n\r\nThis market is based solely on the price reported by the Chainlink ETH/USDT data stream, not on other sources or spot markets.\r\n\r\nIf Chainlink data is unavailable or otherwise unusable for resolution, the market will resolve based on a consensus of reliable sources.",
        //         "feeRateBps": 200,
        //         "id": 1739803,
        //         "imageUrl": "https://static.predict.fun/automarket-eth-usd-15-minutes",
        //         "isBoosted": false,
        //         "isNegRisk": false,
        //         "isVisible": true,
        //         "isYieldBearing": false,
        //         "kalshiMarketTicker": null,
        //         "marketType": null,
        //         "marketVariant": "CRYPTO_UP_DOWN",
        //         "oracleQuestionId": "0x6ab55f25f108508e7c6cc9bb22e3304d3fcecd0771d741fdf6d67e6b7ab9af2c",
        //         "outcomes": [
        //             {
        //                 "bestAsk": {
        //                     "price": 0.98,
        //                     "size": 100
        //                 },
        //                 "bestBid": {
        //                     "price": 0.02,
        //                     "size": 100
        //                 },
        //                 "indexSet": 1,
        //                 "name": "Up",
        //                 "onChainId": "63015212288887519605689521802215931005858239156918107575780791658588345185817",
        //                 "status": null,
        //                 "team": null,
        //                 "variantData": null
        //             },
        //             {
        //                 "bestAsk": {
        //                     "price": 0.98,
        //                     "size": 100
        //                 },
        //                 "bestBid": {
        //                     "price": 0.02,
        //                     "size": 100
        //                 },
        //                 "indexSet": 2,
        //                 "name": "Down",
        //                 "onChainId": "111913554301217491431600756326792444318464112865057816486042507140136158411642",
        //                 "status": null,
        //                 "team": null,
        //                 "variantData": null
        //             }
        //         ],
        //         "polymarketConditionIds": [],
        //         "question": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
        //         "questionIndex": null,
        //         "resolution": null,
        //         "resolverAddress": "0x77620FAb2969dF2D5696F1f081940E416Cf17cA5",
        //         "rewards": {
        //             "current": null,
        //             "schedule": [
        //                 {
        //                     "endsAt": "2026-08-27T14:15:00.000Z",
        //                     "hourlyRate": 3000,
        //                     "startsAt": "2026-08-27T14:00:00.000Z"
        //                 }
        //             ]
        //         },
        //         "shareThreshold": 100,
        //         "spreadThreshold": 0.06,
        //         "status": "REGISTERED",
        //         "team": null,
        //         "title": "Ethereum Up or Down - August 27, 10AM-10:15AM ET",
        //         "tradingStatus": "OPEN",
        //         "variantData": {
        //             "endPrice": null,
        //             "priceFeedId": "0x0003543336278a459ac24c2f239ffa36f279cadc71f4babc9f8126c6ff10011d",
        //             "priceFeedProvider": "CHAINLINK",
        //             "priceFeedSymbol": "ETHUSDT",
        //             "startPrice": null,
        //             "type": "CRYPTO_UP_DOWN"
        //         }
        //     }
        //
        const marketId = this.safeString (rawMarket, 'id');
        const topicSlug = this.safeString (rawMarket, 'categorySlug');
        // the same handle parseEvent () derives for the enclosing event - stamping it here is what
        // lets every outcome-addressed structure (order, ticker, trade, position) report an event
        let eventHandle: Str = undefined;
        if (topicSlug !== undefined) {
            eventHandle = this.shortenSlug (topicSlug);
        }
        const title = this.safeString (rawMarket, 'title', marketId);
        const topicMarkets = Array.isArray (rawTopic?.['markets']) ? rawTopic['markets'] : [];
        const marketCount = topicMarkets.length;
        const symbolTitle = this.titleForMarketSymbol (topicSlug, title, marketCount);
        const marketSymbol = this.slugToMarketSymbol (topicSlug, symbolTitle);
        const tradingStatus = this.safeString (rawMarket, 'tradingStatus');
        const status = this.safeString (rawMarket, 'status');
        let active = (tradingStatus === 'OPEN');
        if (tradingStatus === undefined) {
            active = (status === 'REGISTERED') || (status === 'OPEN');
        }
        const resolved = (status === 'RESOLVED') || (status === 'SETTLED');
        const endDate = this.safeString (rawTopic, 'endsAt');
        const feeRateBps = this.safeString (rawMarket, 'feeRateBps', '200'); // todo check
        const feeRate = this.parseNumber (Precise.stringDiv (feeRateBps, '10000'));
        const decimalPrecision = this.safeString (rawMarket, 'decimalPrecision', '2');
        const pricePrecision = this.parseNumber (this.parsePrecision (decimalPrecision));
        const precision = {
            'amount': 0.01, // todo check
            'price': pricePrecision,
        };
        const rawOutcomes: Dict[] = Array.isArray (rawMarket?.['outcomes']) ? rawMarket['outcomes'] : [];
        const outcomes: PredictionOutcome[] = [];
        let resolvedOutcomeRaw: Str = undefined;
        const rawOutcomesLength = rawOutcomes.length;
        for (let oi = 0; oi < rawOutcomesLength; oi++) {
            const rawOutcome = rawOutcomes[oi];
            // a label can carry a formatted price ("$1,800+"), and it goes into the outcome
            // handle verbatim - strip the same formatting the title gets
            const rawLabel = this.safeStringUpper (rawOutcome, 'name', '');
            const label = this.stripPriceFormatting (rawLabel);
            const tokenId = this.safeString (rawOutcome, 'onChainId');
            const outcomeHandle = marketSymbol + ':' + label;
            let winner: Bool = undefined;
            const outcomeStatus = this.safeString (rawOutcome, 'status');
            let settleFractionRaw: Num = undefined;
            if (outcomeStatus !== undefined) {
                winner = (outcomeStatus === 'WON');
                if (winner) {
                    settleFractionRaw = 1;
                    resolvedOutcomeRaw = outcomeHandle;
                } else {
                    settleFractionRaw = 0; // todo check
                }
            }
            const settleFraction = settleFractionRaw;
            outcomes.push ({
                'id': tokenId,
                'outcomeId': tokenId,
                'outcome': outcomeHandle,
                'market': marketSymbol,
                'event': eventHandle,
                'label': label,
                'price': undefined, // todo check
                'active': active,
                'winner': winner,
                'settleFraction': settleFraction,
                'precision': precision,
                'info': this.extend ({
                    'marketId': marketId,
                }, rawOutcome),
            });
        }
        const resolvedOutcome = resolvedOutcomeRaw;
        const collateral = 'USDT';
        let marketType: Str = 'binary';
        if (rawOutcomesLength > 2) {
            marketType = 'categorical';
        }
        const createdDatetime = this.safeString (rawMarket, 'createdAt');
        return {
            'id': marketId,
            'market': marketSymbol,
            'base': collateral,
            'quote': collateral,
            'settle': undefined,
            'baseId': marketId,
            'quoteId': collateral,
            'settleId': undefined,
            'type': 'prediction',
            'marketType': marketType,
            'executionModel': 'clob',
            'collateral': collateral,
            'spot': false,
            'margin': false,
            'swap': false,
            'future': false,
            'option': false,
            'prediction': true,
            'active': active,
            'resolved': resolved,
            'resolvedOutcome': resolvedOutcome,
            'contract': false,
            'linear': undefined,
            'inverse': undefined,
            'contractSize': undefined,
            'expiry': this.parse8601 (endDate),
            'expiryDatetime': endDate,
            'strike': undefined,
            'optionType': undefined,
            'taker': feeRate,
            'maker': 0, // todo check
            'percentage': true,
            'tierBased': false,
            'feeSide': 'get',
            'precision': precision,
            'limits': {
                'leverage': { 'min': 1, 'max': 1 },
                'amount': { 'min': undefined, 'max': undefined },
                'price': { 'min': 0.01, 'max': 0.99 },
                'cost': { 'min': 1, 'max': undefined },  // MARKET quotes require amountIn of at least 1 USDT
            },
            'outcomes': outcomes,
            'info': rawMarket,
            'created': this.parse8601 (createdDatetime),
        } as unknown as Market;
    }

    /**
     * @method
     * @name predictfun#fetchOrderBook
     * @description fetches the order book for a single prediction outcome token
     * @see https://dev.predict.fun/get-the-orderbook-for-a-market-25326908e0
     * @param {string} outcome unified outcome handle, or an outcome token id
     * @param {int} [limit] not used by predictfun fetchOrderBook
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a prediction [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    override async fetchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        const request: Dict = {
            'id': this.safeString (info, 'marketId'),
        };
        const response = await this.predictfunGetV1MarketsIdOrderbook (this.extend (request, params));
        //
        //     {
        //         "data":
        //             {
        //             "asks": [
        //                 [ 0.99, 101 ]
        //             ],
        //             "bids": [
        //                 [ 0.01, 101 ]
        //             ],
        //             "lastOrderSettled": null,
        //             "marketId": 1743016,
        //             "updateTimestampMs": 1787770521244
        //         },
        //         "success":true
        //     }
        //
        const data: Dict = this.safeDict (response, 'data', {});
        const timestamp = this.safeInteger (data, 'updateTimestampMs');
        // The outcome lables are not the same as the outcome indexSet values, so we need to check the indexSet to determine which outcome is being requested
        const indexSet = this.safeInteger (info, 'indexSet');
        const isYesOutcome = (indexSet === 1);
        const outcomeSymbol = this.safeOutcomeSymbol (outcome, outcomeObj);
        // the book endpoint is quoted in the yes token, the no side mirrors at 1 - price with bids and asks swapped
        if (isYesOutcome) {
            const yesOrderbook = this.parseOrderBook (data, outcomeSymbol, timestamp, 'bids', 'asks', 0, 1);
            return this.safePredictionOrderBook (yesOrderbook, outcomeObj);
        } else {
            const bids = Array.isArray (data?.['bids']) ? data['bids'] : [];
            const asks = Array.isArray (data?.['asks']) ? data['asks'] : [];
            const noBids = [];
            const noAsks = [];
            for (let i = 0; i < bids.length; i++) {
                const bid = this.safeList (bids, i);
                const bidPrice = this.safeString (bid, 0);
                const bidSize = this.parseNumber (this.safeString (bid, 1));
                const complementPrice = this.parseNumber (Precise.stringSub ('1', bidPrice));
                noAsks.push ([ complementPrice, bidSize ]);
            }
            for (let i = 0; i < asks.length; i++) {
                const ask = this.safeList (asks, i);
                const askPrice = this.safeString (ask, 0);
                const askSize = this.parseNumber (this.safeString (ask, 1));
                const complementPrice = this.parseNumber (Precise.stringSub ('1', askPrice));
                noBids.push ([ complementPrice, askSize ]);
            }
            const noOrderbook = {
                'bids': this.sortBy (noBids, 0, true),
                'asks': this.sortBy (noAsks, 0),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'nonce': undefined,
            };
            return this.safePredictionOrderBook (noOrderbook, outcomeObj);
        }
    }

    /**
     * @method
     * @name predictfun#fetchTicker
     * @description fetches the best bid and ask for a single prediction outcome token
     * @see https://dev.predict.fun/get-market-by-id-25552989e0
     * @param {string} outcome unified outcome handle, or an outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override async fetchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        const request: Dict = {
            'id': this.safeString (info, 'marketId'),
        };
        // the market detail carries a bestBid/bestAsk per outcome, already sided for the NO
        // outcome - last price and volume live behind /last-sale and /stats, one request each,
        // so they are left undefined rather than spending extra calls on them
        const response = await this.predictfunGetV1MarketsId (this.extend (request, params));
        //
        //     {
        //         "data": {
        //             "id": 2107,
        //             "title": "Will Trump acquire Greenland before 2027?",
        //             "tradingStatus": "OPEN",
        //             "status": "REGISTERED",
        //             "decimalPrecision": 2,
        //             "feeRateBps": 200,
        //             "outcomes": [
        //                 {
        //                     "name": "Yes",
        //                     "indexSet": 1,
        //                     "onChainId": "43765171147442247918432418752066697760469767620931280624762484655579631167373",
        //                     "bestBid": { "price": 0.02, "size": 1448.4122448979592 },
        //                     "bestAsk": { "price": 0.032, "size": 675.29 },
        //                     "status": null
        //                 },
        //                 {
        //                     "name": "No",
        //                     "indexSet": 2,
        //                     "bestBid": { "price": 0.968, "size": 675.29 },
        //                     "bestAsk": { "price": 0.98, "size": 1448.4122448979592 },
        //                     "status": null
        //                 }
        //             ]
        //         },
        //         "success": true
        //     }
        //
        const data: Dict = this.safeDict (response, 'data', {});
        return this.parsePredictionTicker (data, outcomeObj);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parsePredictionTicker
     * @description parses a raw market detail into a unified prediction ticker for one of its outcomes
     * @param {object} ticker the raw market object, with a nested outcomes list
     * @param {object} [market] the outcome the ticker belongs to
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override parsePredictionTicker (ticker: Dict, market: Market = undefined): PredictionTicker {
        //
        //     {
        //         "id": 2107,
        //         "title": "Will Trump acquire Greenland before 2027?",
        //         "tradingStatus": "OPEN",
        //         "status": "REGISTERED",
        //         "decimalPrecision": 2,
        //         "feeRateBps": 200,
        //         "outcomes": [
        //             {
        //                 "name": "Yes",
        //                 "indexSet": 1,
        //                 "onChainId": "43765171147442247918432418752066697760469767620931280624762484655579631167373",
        //                 "bestBid": { "price": 0.02, "size": 1448.4122448979592 },
        //                 "bestAsk": { "price": 0.032, "size": 675.29 },
        //                 "status": null
        //             },
        //             {
        //                 "name": "No",
        //                 "indexSet": 2,
        //                 "bestBid": { "price": 0.968, "size": 675.29 },
        //                 "bestAsk": { "price": 0.98, "size": 1448.4122448979592 },
        //                 "status": null
        //             }
        //         ]
        //     }
        //
        const info: Dict = this.safeDict (market, 'info', {});
        const indexSet = this.safeInteger (info, 'indexSet');
        const rawOutcomes: Dict[] = Array.isArray (ticker?.['outcomes']) ? ticker['outcomes'] : [];
        const rawOutcomesLength = rawOutcomes.length;
        let rawOutcome: Dict = {};
        let outcomeFound = false;
        for (let i = 0; i < rawOutcomesLength; i++) {
            const candidate = rawOutcomes[i];
            const candidateIndexSet = this.safeInteger (candidate, 'indexSet');
            if (candidateIndexSet === indexSet) {
                rawOutcome = candidate;
                outcomeFound = true;
                break;
            }
        }
        if (!outcomeFound) {
            // an unmatched indexSet would otherwise return a ticker whose every quote is
            // undefined, which reads as an empty book rather than as a market that never
            // carried this outcome
            const requested = this.safeString (market, 'outcome', '');
            throw new BadSymbol (this.id + ' fetchTicker() did not find ' + requested + ' among the outcomes of its market');
        }
        // the venue quotes each outcome on its own side of the book, so no complement is needed
        const bestBid: Dict = this.safeDict (rawOutcome, 'bestBid', {});
        const bestAsk: Dict = this.safeDict (rawOutcome, 'bestAsk', {});
        return this.safePredictionTicker ({
            'outcome': this.safeOutcomeSymbol (undefined, market),
            'outcomeId': this.safeString (market, 'outcomeId'),
            'label': this.safeString (market, 'label'),
            'market': this.safeString (market, 'market'),
            'event': this.safeString (market, 'event'),
            'timestamp': undefined,
            'datetime': undefined,
            'high': undefined,
            'low': undefined,
            'bid': this.safeNumber (bestBid, 'price'),
            'bidVolume': this.safeNumber (bestBid, 'size'),
            'ask': this.safeNumber (bestAsk, 'price'),
            'askVolume': this.safeNumber (bestAsk, 'size'),
            'open': undefined,
            'close': undefined,
            'last': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': ticker,
        });
    }

    /**
     * @method
     * @name predictfun#fetchMyTrades
     * @description fetches the settled matches the wallet took part in, on either side of the book
     * @see https://dev.predict.fun/get-order-match-events-25663812e0
     * @param {string} [outcome] unified outcome handle, restricts the call to that outcome's market
     * @param {int} [since] timestamp in ms of the earliest trade to return, applied client side
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.after] cursor from a previous response, the venue pages back from the most recent match
     * @param {bool} [params.isSignerMaker] true keeps only the matches the wallet rested, false only the ones it took
     * @param {string} [params.signerAddress] read another wallet's matches instead of the configured one
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        const signerAddress = this.safeString (params, 'signerAddress', this.walletAddress);
        if (signerAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchMyTrades() requires a walletAddress, or a "signerAddress" parameter for any other address');
        }
        const request: Dict = {
            'signerAddress': signerAddress,
        };
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
            const info: Dict = this.safeDict (outcomeObj, 'info', {});
            request['marketId'] = this.safeString (info, 'marketId');
        }
        const query: Dict = this.omit (params, 'signerAddress');
        // the endpoint carries no time filter, it pages back from the most recent match, so
        // since is applied client side by parsePredictionTrades
        const response = await this.predictfunGetV1OrdersMatches (this.extend (request, query));
        // the venue answers with the shape documented in fetchTrades below
        const data: Dict[] = Array.isArray (response?.['data']) ? response['data'] : [];
        const wallet = signerAddress.toLowerCase ();
        // a settlement names one taker and several makers, and the wallet may sit on either side,
        // so the legs it signed are the ones to report - a self trade legitimately yields two rows
        const flattenTrades: Dict[] = [];
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const entry = data[i];
            const taker: Dict = this.safeDict (entry, 'taker', {});
            const takerSigner = this.safeStringLower (taker, 'signer');
            if (takerSigner === wallet) {
                const takerParty = this.extend (taker, {
                    'role': 'taker',
                    'takerOrMaker': 'taker',
                    'type': 'market',
                });
                flattenTrades.push (this.extend (entry, { 'partyToParse': takerParty }));
            }
            const makers: Dict[] = Array.isArray (entry?.['makers']) ? entry['makers'] : [];
            const makersLength = makers.length;
            for (let j = 0; j < makersLength; j++) {
                const maker = makers[j];
                const makerSigner = this.safeStringLower (maker, 'signer');
                if (makerSigner === wallet) {
                    const makerParty = this.extend (maker, {
                        'role': 'maker',
                        'takerOrMaker': 'maker',
                        'type': 'limit',
                    });
                    flattenTrades.push (this.extend (entry, { 'partyToParse': makerParty }));
                }
            }
        }
        return this.parsePredictionTrades (flattenTrades, outcomeObj, since, limit);
    }

    /**
     * @method
     * @name predictfun#fetchTrades
     * @description fetches the most recent settled matches for a single prediction outcome token
     * @see https://dev.predict.fun/get-order-match-events-25663812e0
     * @param {string} outcome unified outcome handle, or an outcome token id
     * @param {int} [since] timestamp in ms of the earliest trade to return, applied client side
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.after] cursor from a previous response, the venue pages back from the most recent match
     * @param {string} [params.minValueUsdtWei] only return matches worth at least this many wei
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchTrades (outcome: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        const request: Dict = {
            'marketId': this.safeString (info, 'marketId'),
        };
        // the endpoint carries no time filter, it pages back from the most recent match, so
        // since is applied client side by parsePredictionTrades
        const response = await this.predictfunGetV1OrdersMatches (this.extend (request, params));
        //
        //     {
        //         "cursor": "eyJjcmVhdGVkQXQiOiIyMDI2LTA5LTA1VDIzOjU1OjU2WiJ9",
        //         "data": [
        //             {
        //                 "amountFilled": "8409090909090909720",
        //                 "executedAt": "2026-09-06T11:45:23.000Z",
        //                 "priceExecuted": "111200000000000000",
        //                 "settlementId": "01a07689-955a-7070-86af-a100b7b7350c",
        //                 "transactionHash": "0x435863c29443ff45b2f8966c52428d3bb3a29a38de24dc6c17ca0817951fda79",
        //                 "taker": {
        //                     "amount": "8409090909090909720",
        //                     "fee": { "amount": "151363636363636374", "type": "SHARES" },
        //                     "hash": "0x0a0eab35c68fda64ced0989aec9313f5884e5ecba51d780f9b7da634cc979027",
        //                     "outcome": { "indexSet": 1, "name": "Up", "onChainId": "44616422429987613582483910707767544579739686077414897363305263997555112684875" },
        //                     "price": "112000000000000000",
        //                     "quoteType": "Bid",
        //                     "signer": "0x6Da6Cb464F92AE7aD4Ec3d239c81719Cb1D0Ae03"
        //                 },
        //                 "makers": [
        //                     {
        //                         "amount": "1009090909090909720",
        //                         "fee": { "amount": "0", "type": "SHARES" },
        //                         "hash": "0x0950ef588b53e2489f95cb1d830a6e0cb0bffc0f4baf4286e3b2e03bad2eba47",
        //                         "outcome": { "indexSet": 2, "name": "Down", "onChainId": "39857821499700810175970492505692306870421072168717601114846981613437602260320" },
        //                         "price": "880000000000000000",
        //                         "quoteType": "Bid",
        //                         "signer": "0x6Da6Cb464F92AE7aD4Ec3d239c81719Cb1D0Ae03"
        //                     }
        //                 ],
        //                 "market": { "id": 1965449 }
        //             }
        //         ],
        //         "success": true
        //     }
        //
        const data: Dict[] = Array.isArray (response?.['data']) ? response['data'] : [];
        const flattenTrades: Dict[] = [];
        const dataLength = data.length;
        for (let i = 0; i < dataLength; i++) {
            const entry = this.safeDict (data, i);
            const taker: Dict = this.safeDict (entry, 'taker', {});
            const takerOutcome: Dict = this.safeDict (taker, 'outcome', {});
            const takerIndexSet = this.safeInteger (takerOutcome, 'indexSet');
            const outcomeIndexSet = this.safeInteger (info, 'indexSet');
            let partyToParse: Dict = this.safeDict (entry, 'taker', {});
            if (takerIndexSet === outcomeIndexSet) {
                // a public print carries no takerOrMaker: the unified fetchTrades contract allows
                // only 'taker' or nothing there, and the leg that matches the requested outcome is
                // genuinely the maker one whenever the taker crossed into the opposite outcome.
                // the role is kept for pricing and surfaces as the type of the order behind the leg
                const takerParty: Dict = {
                    'role': 'taker',
                    'type': 'market',
                };
                partyToParse = this.extend (partyToParse, takerParty);
                flattenTrades.push (this.extend (entry, { 'partyToParse': partyToParse }));
            } else {
                const makers: Dict[] = Array.isArray (entry?.['makers']) ? entry['makers'] : [];
                const makersLength = makers.length;
                const makerParty: Dict = {
                    'role': 'maker',
                    'type': 'limit',
                };
                for (let j = 0; j < makersLength; j++) {
                    const maker = makers[j];
                    const makerOutcome: Dict = this.safeDict (maker, 'outcome', {});
                    const makerIndexSet = this.safeInteger (makerOutcome, 'indexSet');
                    if (makerIndexSet === outcomeIndexSet) {
                        partyToParse = maker;
                        partyToParse = this.extend (partyToParse, makerParty);
                        flattenTrades.push (this.extend (entry, { 'partyToParse': partyToParse }));
                    }
                }
            }
        }
        return this.parsePredictionTrades (flattenTrades, outcomeObj, since, limit);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parsePredictionTrade
     * @description parses a raw order match event into a unified prediction trade for one of the two outcomes
     * @param {object} trade the raw match event
     * @param {object} [market] the outcome the trade belongs to
     * @returns {object} a [prediction trade structure](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override parsePredictionTrade (trade: Dict, market: Market = undefined): PredictionTrade {
        const party: Dict = this.safeDict (trade, 'partyToParse', {});
        // fetchMyTrades spans several markets at once, so the row's identity comes from the party
        // it carries rather than from the outcome the caller asked for
        const partyOutcome: Dict = this.safeDict (party, 'outcome', {});
        const tokenId = this.safeString (partyOutcome, 'onChainId');
        const outcomeObj = this.outcomeForToken (tokenId, market);
        const role = this.safeString (party, 'role');
        // a resting maker fills at its own price, so the party price is the execution price for
        // that leg. the taker's party price is only its limit: the settlement records what it
        // actually paid, and the difference is the price improvement the book gave it
        let priceStr = this.safeString (party, 'price');
        if (role === 'taker') {
            priceStr = this.safeString (trade, 'priceExecuted', priceStr);
        }
        priceStr = Precise.stringDiv (priceStr, '1000000000000000000');
        let amountStr = this.safeString (party, 'amount');
        amountStr = Precise.stringDiv (amountStr, '1000000000000000000');
        let side: Str = undefined;
        let order: Str = undefined;
        let fee: Fee = undefined;
        const quoteType = this.safeStringLower (party, 'quoteType');
        if (quoteType === 'bid') {
            side = 'buy';
        } else if (quoteType === 'ask') {
            side = 'sell';
        }
        order = this.safeString (party, 'hash');
        const rawFee = this.safeDict (party, 'fee');
        if (rawFee !== undefined) {
            const feeType = this.safeString (rawFee, 'type');
            const feeCost = this.safeString (rawFee, 'amount');
            // a SHARES fee is charged in outcome tokens rather than in collateral
            let feeCurrency: Str = undefined;
            if (feeType === 'COLLATERAL') {
                feeCurrency = 'USDT';
            }
            fee = {
                'currency': feeCurrency,
                'cost': this.parseNumber (Precise.stringDiv (feeCost, '1000000000000000000')),
            };
        }
        const timestamp = this.parse8601 (this.safeString (trade, 'executedAt'));
        return this.safePredictionTrade ({
            'id': this.safeString (trade, 'settlementId'),
            'order': order,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': this.safeOutcomeSymbol (undefined, outcomeObj),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'type': this.safeString (party, 'type'),
            'side': side,
            'takerOrMaker': this.safeString (party, 'takerOrMaker'),
            'price': this.parseNumber (priceStr),
            'amount': this.parseNumber (amountStr),
            'cost': undefined,
            'fee': fee,
            'info': this.omit (trade, 'partyToParse'),
        });
    }

    /**
     * @method
     * @name predictfun#setSandboxMode
     * @description switches between BNB mainnet and the BNB testnet
     * @param {bool} enable whether to use the testnet
     * @returns {undefined}
     */
    override setSandboxMode (enable: boolean): void {
        // read before the flag is overwritten: only an actual switch touches the token, so calling
        // this twice with the same value is a no-op rather than a forced re-authentication
        const wasSandbox = this.safeBool (this.options, 'sandboxMode', false);
        super.setSandboxMode (enable);
        // the testnet is a different chain, so the EIP-712 chainId and every verifying contract
        // change with it - and the venue serves the testnet without an api key
        this.options['sandboxMode'] = enable;
        this.options['chainId'] = (enable) ? 97 : 56;
        this.requiredCredentials['apiKey'] = !enable;
        if (wasSandbox !== enable) {
            // a token minted for one host is not valid on the other, so the live one is set aside
            // on the way in and taken back on the way out - a round trip through the sandbox then
            // costs no re-authentication. the sandbox token is not kept: it dies with the switch
            if (enable) {
                this.options['backupJwtToken'] = this.safeString (this.options, 'jwtToken');
                this.options['backupJwtTokenExpiresAt'] = this.safeInteger (this.options, 'jwtTokenExpiresAt', 0);
                this.options['jwtToken'] = undefined;
                this.options['jwtTokenExpiresAt'] = 0;
            } else {
                this.options['jwtToken'] = this.safeString (this.options, 'backupJwtToken');
                this.options['jwtTokenExpiresAt'] = this.safeInteger (this.options, 'backupJwtTokenExpiresAt', 0);
                this.options['backupJwtToken'] = undefined;
                this.options['backupJwtTokenExpiresAt'] = 0;
            }
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#hashMessage
     * @description hashes a message the way eth_personal_sign does, prefixing it before the keccak
     * @param {string} message the message to hash
     * @returns {string} the 0x prefixed hash
     */
    hashMessage (message: string): string {
        const binaryMessage = this.encode (message);
        const binaryMessageLength = this.binaryLength (binaryMessage);
        const x19 = this.base16ToBinary ('19');
        const newline = this.base16ToBinary ('0a');
        const prefix = this.binaryConcat (x19, this.encode ('Ethereum Signed Message:'), newline, this.encode (this.numberToString (binaryMessageLength)));
        return '0x' + this.hash (this.binaryConcat (prefix, binaryMessage), keccak, 'hex');
    }

    /**
     * @ignore
     * @method
     * @name predictfun#signHash
     * @description signs a 32 byte hash with the wallet's private key
     * @param {string} hash the hash to sign
     * @param {string} privateKey the wallet private key
     * @returns {string} the 65 byte signature, 0x prefixed
     */
    signHash (hash: string, privateKey: string): string {
        const signature: Dict = ecdsa (hash.slice (-64), privateKey.slice (-64), secp256k1, undefined);
        // assign before padStart so the php str_pad regex matches, it only handles a bare identifier
        const rRaw = this.safeString (signature, 'r', '');
        const sRaw = this.safeString (signature, 's', '');
        const r = rRaw.padStart (64, '0');
        const s = sRaw.padStart (64, '0');
        // ecrecover wants v in {27,28} while the raw recovery id is {0,1}
        const v = this.intToBase16 (this.sum (27, signature['v']));
        // assign before toLowerCase so the php regex matches, it only handles a bare identifier
        const signatureHex = '0x' + r + s + v;
        return signatureHex.toLowerCase ();
    }

    /**
     * @ignore
     * @method
     * @name predictfun#authenticate
     * @description exchanges a wallet signature for the JWT that authorises order actions, and caches it
     * @see https://dev.predict.fun/get-auth-message-25326899e0
     * @see https://dev.predict.fun/get-jwt-with-valid-signature-25326900e0
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {string} the JWT
     */
    async authenticate (params: Dict = {}): Promise<Str> {
        if ((this.walletAddress === undefined) || (this.privateKey === undefined)) {
            throw new ArgumentsRequired (this.id + ' authenticate() requires a walletAddress and a privateKey');
        }
        const now = this.milliseconds ();
        const cached = this.safeString (this.options, 'jwtToken');
        const expiresAt = this.safeInteger (this.options, 'jwtTokenExpiresAt', 0);
        // a token outlives its window silently: the venue answers 401 on every order action once
        // it lapses, so re-issue before that rather than after the first failure
        if ((cached !== undefined) && (now < expiresAt)) {
            return cached;
        }
        const messageResponse = await this.predictfunGetV1AuthMessage (params);
        //
        //     { "data": { "message": "Sign this message to authenticate ..." }, "success": true }
        //
        const messageData: Dict = this.safeDict (messageResponse, 'data', {});
        const message = this.safeString (messageData, 'message');
        if (message === undefined) {
            throw new AuthenticationError (this.id + ' authenticate() got an auth reply without the "message" field to sign');
        }
        const signature = this.signHash (this.hashMessage (message), this.privateKey);
        const request: Dict = {
            'signer': this.walletAddress,
            'message': message,
            'signature': signature,
        };
        const response = await this.predictfunPostV1Auth (request);
        //
        //     { "data": { "token": "eyJhbGciOi..." }, "success": true }
        //
        const data: Dict = this.safeDict (response, 'data', {});
        const token = this.safeString (data, 'token');
        if (token === undefined) {
            throw new AuthenticationError (this.id + ' authenticate() did not return a token');
        }
        this.options['jwtToken'] = token;
        // measured from before the round trip, so the cached window closes a little early rather
        // than a little late
        const tokenExpiresIn = this.safeInteger (this.options, 'tokenExpiresIn', 86400000);
        this.options['jwtTokenExpiresAt'] = this.sum (now, tokenExpiresIn);
        return token;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#signPredictfunOrder
     * @description signs a contract order with the EIP-712 scheme of the exchange that settles it
     * @param {object} order the contract order, as sent to the venue
     * @param {bool} isNegRisk whether the market settles through the negative risk exchange
     * @param {bool} isYieldBearing whether the market settles through the yield bearing exchange
     * @returns {object} a dictionary with the order hash and the signature
     */
    signPredictfunOrder (order: Dict, isNegRisk: boolean, isYieldBearing: boolean): Dict {
        // chainIdValue, not chainId - the php regex transpiler rewrites the substring "chainId"
        // inside the domain literal to a local var, which would corrupt the domain type hash
        const chainIdValue = this.safeInteger (this.options, 'chainId', 56);
        const verifyingContract = this.exchangeAddress (isNegRisk, isYieldBearing);
        const domain: Dict = {
            'name': 'predict.fun CTF Exchange',
            'version': '1',
            'chainId': chainIdValue,
            'verifyingContract': verifyingContract,
        };
        const orderStruct = [
            { 'name': 'salt', 'type': 'uint256' },
            { 'name': 'maker', 'type': 'address' },
            { 'name': 'signer', 'type': 'address' },
            { 'name': 'taker', 'type': 'address' },
            { 'name': 'tokenId', 'type': 'uint256' },
            { 'name': 'makerAmount', 'type': 'uint256' },
            { 'name': 'takerAmount', 'type': 'uint256' },
            { 'name': 'expiration', 'type': 'uint256' },
            { 'name': 'nonce', 'type': 'uint256' },
            { 'name': 'feeRateBps', 'type': 'uint256' },
            { 'name': 'side', 'type': 'uint8' },
            { 'name': 'signatureType', 'type': 'uint8' },
        ];
        // ethEncodeStructuredData returns the EIP-712 digest, which is both what gets signed and
        // the order hash the venue indexes the order by
        const encoded = this.ethEncodeStructuredData (domain, { 'Order': orderStruct }, order);
        // ethEncodeStructuredData returns the 0x1901 || domainSeparator || structHash preimage,
        // the digest that gets signed - and that the venue indexes the order by - is its keccak
        const hash = '0x' + this.hash (encoded, keccak, 'hex');
        return {
            'hash': hash,
            'signature': this.signHash (hash, this.privateKey),
        };
    }

    /**
     * @method
     * @name predictfun#createOrder
     * @description creates a LIMIT or MARKET order on a single prediction outcome token
     * @see https://dev.predict.fun/create-an-order-32534694e0
     * @param {string} outcome unified outcome handle, or an outcome token id
     * @param {string} type 'limit' or 'market'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount the number of outcome shares
     * @param {float} [price] the price per share between 0 and 1, required for a limit order, and for a market order too unless warnOnMarketOrderWithoutPrice is turned off
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.expiration] unix timestamp in seconds the limit order expires at
     * @param {bool} [params.postOnly] reject the order if it would take liquidity
     * @param {bool} [params.isFillOrKill] fill the order completely or cancel it
     * @param {string} [params.slippageBps] slippage tolerance for a market order, in basis points
     * @param {bool} [params.warnOnMarketOrderWithoutPrice] set to false to sign a priceless market order at 0.99 to buy or 0.01 to sell, the worst price it accepts
     * @param {string} [params.selfTradePrevention] 'CANCEL_MAKER' | 'CANCEL_TAKER' | 'CANCEL_BOTH'
     * @param {string} [params.salt] order salt, pin it to retry an order idempotently
     * @param {string} [params.nonce] the maker's on chain nonce, defaults to 0
     * @param {string} [params.feeRateBps] fee in basis points, read from the market when omitted
     * @param {bool} [params.isNegRisk] override the market's negative risk flag
     * @param {bool} [params.isYieldBearing] override the market's yield bearing flag
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async createOrder (outcome: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<PredictionOrder> {
        await this.authenticate ();
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        if (tokenId === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() could not resolve the on chain token id of ' + outcome);
        }
        let strategy: Str = 'LIMIT';
        if (type === 'market') {
            strategy = 'MARKET';
        }
        const isMarket = (strategy === 'MARKET');
        if ((!isMarket) && (price === undefined)) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires a "price" argument for a limit order');
        }
        const isBuy = (side === 'buy');
        // amounts cross the wire as collateral wei, the venue truncates the price to three
        // significant digits and the quantity to five, so send what it will actually use
        // the venue sizes an order from both legs and refuses anything else: a limitless style
        // takerAmount sentinel of 1 is rejected as create_order_min_order_value_not_met (the order
        // value is read off the taker leg) and signing at the maximum price of 1 is rejected as
        // create_order_price_out_of_range (it wants 0 < price < 1)
        const amountString: Str = this.numberToString (amount);
        const priceString = this.numberToString (price);
        let priceToProvide = priceString;
        // read through the extractor rather than off the instance, so one call can opt in without
        // reconfiguring the exchange - and so the key is taken out of params instead of riding
        // along into the request body
        const [ warnOnMarketOrderWithoutPrice, paramsWarnOnMarketOrderWithoutPrice ] = this.handleOptionBoolAndParams (params, 'createOrder', 'warnOnMarketOrderWithoutPrice', true);
        if (price === undefined) {
            // a priceless limit order already threw above, so this is a market order
            if (warnOnMarketOrderWithoutPrice) {
                throw new ArgumentsRequired (this.id + ' createOrder() market orders require a "price" argument. To use default values turn "warnOnMarketOrderWithoutPrice" off in options');
            }
            // it still has to name a price, so it takes the aggressive end of the range the venue
            // allows: 0.99 crosses any ask, 0.01 is crossed by any bid. the fill happens at the
            // book's own prices, this is only the worst price the order accepts - which is also
            // the collateral the maker leg has to cover
            priceToProvide = (isBuy) ? this.numberToString (this.safeNumber (this.options, 'marketBuyPrice', 0.99)) : this.numberToString (this.safeNumber (this.options, 'marketSellPrice', 0.01));
        }
        const quantityWei = Precise.stringMul (amountString, '1000000000000000000');
        const priceWei = Precise.stringMul (priceToProvide, '1000000000000000000');
        // the collateral leg follows from the price and the size, exactly as for a limit order -
        // both legs have to agree or the venue rejects the order
        const costWei = Precise.stringMul (priceToProvide, quantityWei);
        let makerAmount = quantityWei;
        let takerAmount = costWei;
        if (isBuy) {
            // a buy pays collateral for shares, a sell hands over shares for collateral
            makerAmount = costWei;
            takerAmount = quantityWei;
        }
        const slippageBps = this.safeString (paramsWarnOnMarketOrderWithoutPrice, 'slippageBps', '0');
        if (Precise.stringGt (slippageBps, '0')) {
            if (isBuy) {
                // widen what the taker is willing to pay, capped at one unit of collateral a share
                makerAmount = Precise.stringMin (Precise.stringDiv (Precise.stringMul (makerAmount, Precise.stringAdd ('10000', slippageBps)), '10000'), quantityWei);
            } else {
                takerAmount = Precise.stringMax (Precise.stringDiv (Precise.stringMul (takerAmount, Precise.stringSub ('10000', slippageBps)), '10000'), '0');
            }
        }
        // feeRateBps and the two exchange selectors live on the market row, not on the outcome
        // row - signing with the wrong pair places the order under a different verifying contract
        // and the venue answers create_order_hash_mismatch
        const marketSymbol = this.safeString (outcomeObj, 'market');
        const marketObj: Dict = this.safeDict (this.markets, marketSymbol, {});
        const marketRow: Dict = this.safeDict (marketObj, 'info', {});
        const marketFeeRateBps = this.safeString (marketRow, 'feeRateBps', '200');  // should be at least 200
        const feeRateBps = this.safeString (paramsWarnOnMarketOrderWithoutPrice, 'feeRateBps', marketFeeRateBps);
        const marketIsNegRisk = marketRow?.['isNegRisk'] === true;
        const isNegRisk = (this.safeBool (paramsWarnOnMarketOrderWithoutPrice, 'isNegRisk', marketIsNegRisk) === true);
        const marketIsYieldBearing = marketRow?.['isYieldBearing'] === true;
        const isYieldBearing = (this.safeBool (paramsWarnOnMarketOrderWithoutPrice, 'isYieldBearing', marketIsYieldBearing) === true);
        const defaultExpiration = this.safeInteger (this.options, 'defaultExpiration', 3600); // 1 hour
        let expirationDelta = defaultExpiration;
        let expiration = this.safeInteger (paramsWarnOnMarketOrderWithoutPrice, 'expiration');
        if (expiration === undefined) {
            if (isMarket) {
                expirationDelta = this.safeInteger (this.options, 'marketOrderExpiration', defaultExpiration);
            }
            const now = this.seconds ();
            expiration = this.sum (now, expirationDelta);
        }
        const nonce = this.incrementingNonce ();
        const salt = this.safeString (paramsWarnOnMarketOrderWithoutPrice, 'salt', this.numberToString (nonce));
        const taker = '0x0000000000000000000000000000000000000000';
        const [ takerOption, paramsTaker ] = this.handleOptionAndParams (paramsWarnOnMarketOrderWithoutPrice, 'createOrder', 'taker', taker);
        const sideValue = isBuy ? 0 : 1;
        const contractOrder: Dict = {
            'salt': salt,
            'maker': this.walletAddress,
            'signer': this.walletAddress,
            'taker': takerOption,
            'tokenId': tokenId,
            'makerAmount': this.decimalToPrecision (makerAmount, TRUNCATE, 0, DECIMAL_PLACES),
            'takerAmount': this.decimalToPrecision (takerAmount, TRUNCATE, 0, DECIMAL_PLACES),
            'expiration': expiration,
            'nonce': this.safeString (paramsTaker, 'nonce', '0'),
            'feeRateBps': feeRateBps,
            'side': sideValue,
            'signatureType': 0, // EOA
        };
        const signed = this.signPredictfunOrder (contractOrder, isNegRisk, isYieldBearing);
        const orderPayload = this.extend (contractOrder, {
            'hash': this.safeString (signed, 'hash'),
            'signature': this.safeString (signed, 'signature'),
        });
        const data: Dict = {
            'order': orderPayload,
            'pricePerShare': this.decimalToPrecision (priceWei, TRUNCATE, 0, DECIMAL_PLACES),
            'strategy': strategy,
        };
        const postOnly = paramsTaker?.['isPostOnly'] === true;
        const [ postOnlyOption, paramsPostOnly ] = this.handlePostOnly (isMarket, postOnly === true, paramsTaker);
        if (postOnlyOption) {
            data['isPostOnly'] = postOnlyOption;
        }
        const timeInForce = this.safeStringUpper (paramsPostOnly, 'timeInForce');
        if (timeInForce === 'FOK') {
            data['isFillOrKill'] = true;
        }
        // documented, and the venue takes it inside data rather than as a top level key
        const selfTradePrevention = this.safeStringUpper (paramsPostOnly, 'selfTradePrevention');
        if (selfTradePrevention !== undefined) {
            data['selfTradePrevention'] = selfTradePrevention;
        }
        // every param the method consumes itself has to come out, otherwise it survives into the
        // extend below and is posted as a top level key next to 'data'
        const paramsOmitted: Dict = this.omit (paramsPostOnly, [ 'isPostOnly', 'timeInForce', 'isFillOrKill', 'feeRateBps', 'isNegRisk', 'isYieldBearing', 'slippageBps', 'salt', 'nonce', 'expiration', 'selfTradePrevention', 'taker' ]);
        // the JWT authorises the order, the api key only authorises the request
        const request: Dict = {
            'data': data,
        };
        const response = await this.predictfunPostV1Orders (this.extend (request, paramsOmitted));
        //
        //     {
        //         "data": {
        //             "code": "OK",
        //             "orderHash": "0x5ae1a7893b1a804530151dec3866cd0bb8ffe4e4c3640aca1b3ab5ef26c57747",
        //             "orderId": "415535",
        //             "removalLockedUntil": null
        //         },
        //         "success ": true
        //     }
        //
        const result: Dict = this.safeDict (response, 'data', {});
        // the venue answers with an id and a hash and nothing else - no price, size, side or
        // status - so the returned order is built from what was requested and signed, with only
        // the identifiers taken from the response
        return this.safePredictionOrder ({
            'id': this.safeString2 (result, 'orderHash', 'hash'),
            'clientOrderId': undefined,
            'info': response,
            'timestamp': undefined,
            'datetime': undefined,
            'status': undefined,
            'outcome': this.safeString (outcomeObj, 'outcome', outcome),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'event': this.safeString (outcomeObj, 'event'),
            'type': type,
            'side': side,
            // the price actually signed, which for a market order is the 0.99 / 0.01 default
            'price': this.parseNumber (priceString),
            'amount': this.parseNumber (amountString),
            'filled': undefined,
            'remaining': undefined,
            'cost': undefined,
            'fee': undefined,
            'trades': [],
        });
    }

    /**
     * @method
     * @name predictfun#fetchPositions
     * @description fetches the outcome shares the wallet holds
     * @see https://dev.predict.fun/get-positions-32675933e0
     * @see https://dev.predict.fun/get-positions-by-address-32675934e0
     * @param {string[]} [outcomes] unified outcome handles to keep, all of them when omitted
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.address] read another wallet's positions, which needs no JWT
     * @param {string} [params.marketId] only positions on this market
     * @param {bool} [params.isResolved] only resolved, or only unresolved, positions
     * @param {string} [params.sort] 'AMOUNT_DESC' | 'EVENT_BLOCK_ASC' | 'EVENT_BLOCK_DESC' | 'SHARES_VALUE_DESC' | 'RETURN_DESC'
     * @param {int} [params.first] the maximum number of positions to return
     * @param {string} [params.after] cursor from a previous response
     * @returns {object[]} a list of [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async fetchPositions (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionPosition[]> {
        let wantedOutcomes: string[] = [];
        if (outcomes !== undefined) {
            await this.loadOutcomes (outcomes);
            wantedOutcomes = this.toArray (outcomes);
        }
        const outcomesLength = wantedOutcomes.length;
        const response: Dict = await this.requestPositions (params);
        //
        //     {
        //         "cursor": "eyJtYXJrZXRJZCI6MjAzMjU3OCwib3V0Y29tZUlkIjo0MDAyOTQ3fQ==",
        //         "data": [
        //             {
        //                 "id": "eyJtYXJrZXRJZCI6MjAzMjU4MSwib3V0Y29tZUlkIjo0MDAyOTUyfQ==",
        //                 "amount": "11819508771929824562",
        //                 "averageBuyPriceUsd": "0.57",
        //                 "pnlUsd": 0,
        //                 "valueUsd": 6.74,
        //                 "market": { "id": 2032581, "categorySlug": "btc-updown-5m-1788776400", "status": "REGISTERED", "tradingStatus": "OPEN" },
        //                 "outcome": {
        //                     "indexSet": 1,
        //                     "name": "Up",
        //                     "onChainId": "104613341090911893615899927839535241203421132680281479852748534361460565051967",
        //                     "status": null,
        //                     "bestBid": { "price": 0.57, "size": 192.88842738205366 },
        //                     "bestAsk": { "price": 0.58, "size": 58 }
        //                 }
        //             }
        //         ],
        //         "success": true
        //     }
        //
        if (outcomesLength === 0) {
            return this.parsePredictionPositions (this.safeList (response, 'data', []));
        }
        const parsed: PredictionPosition[] = this.parsePredictionPositions (this.safeList (response, 'data', []));
        // the venue filters by marketId only, so a set of outcome handles is applied here
        const wanted: Dict = {};
        for (let i = 0; i < outcomesLength; i++) {
            const outcomeObj = this.outcome (this.safeString (wantedOutcomes, i));
            const wantedId = this.safeString (outcomeObj, 'outcomeId', '');
            wanted[wantedId] = true;
        }
        const result: PredictionPosition[] = [];
        const parsedLength = parsed.length;
        for (let i = 0; i < parsedLength; i++) {
            const position = parsed[i];
            const outcomeId = this.safeString (position, 'outcomeId');
            if ((outcomeId !== undefined) && (outcomeId in wanted)) {
                result.push (position);
            }
        }
        return result;
    }

    async requestPositions (params: Dict): Promise<Dict> {
        const address = this.safeString (params, 'address');
        if (address !== undefined) {
            // the by-address endpoint reads any wallet and is happy with just the api key
            const request: Dict = {
                'address': address,
            };
            const rest: Dict = this.omit (params, 'address');
            return await this.predictfunGetV1PositionsAddress (this.extend (request, rest));
        }
        // the JWT is what names the wallet whose positions come back
        await this.authenticate ();
        return await this.predictfunGetV1Positions (params);
    }

    /**
     * @method
     * @name predictfun#fetchPosition
     * @description fetches the shares the wallet holds of a single outcome
     * @see https://dev.predict.fun/get-positions-32675933e0
     * @param {string} outcome unified outcome handle, or an outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.address] read another wallet's position, which needs no JWT
     * @returns {object} a [position structure](https://docs.ccxt.com/#/?id=position-structure)
     */
    override async fetchPosition (outcome: string, params: Dict = {}): Promise<PredictionPosition> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        // scope the call to the outcome's market so the wallet's other positions are not paged through
        const request: Dict = {
            'marketId': this.safeString (info, 'marketId'),
        };
        const positions = await this.fetchPositions ([ outcome ], this.extend (request, params));
        // holding none of an outcome is an ordinary read, so the empty slot is returned rather
        // than raised - the same shape polymarket and binance answer with
        return this.safeDict (positions, 0) as PredictionPosition;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parsePredictionPosition
     * @description parses a raw position row into the unified position structure
     * @param {object} position the raw position row
     * @param {object} [market] not used by predictfun parsePredictionPosition
     * @returns {object} a [position structure](https://docs.ccxt.com/#/?id=position-structure)
     */
    override parsePredictionPosition (position: Dict, market: Market = undefined): PredictionPosition {
        const rawOutcome: Dict = this.safeDict (position, 'outcome', {});
        const rawMarket: Dict = this.safeDict (position, 'market', {});
        const tokenId = this.safeString (rawOutcome, 'onChainId');
        const outcomeObj = this.outcomeForToken (tokenId, market);
        // shares are collateral wei, the usd figures come back already scaled
        const contracts = Precise.stringDiv (this.safeString (position, 'amount'), '1000000000000000000');
        const entryPrice = this.safeString (position, 'averageBuyPriceUsd');
        const notional = this.safeString (position, 'valueUsd');
        const pnl = this.safeString (position, 'pnlUsd');
        // what the shares cost, which is also the collateral committed to the position
        const collateral = Precise.stringMul (entryPrice, contracts);
        let markPrice: Str = undefined;
        if ((notional !== undefined) && (contracts !== undefined) && Precise.stringGt (contracts, '0')) {
            markPrice = Precise.stringDiv (notional, contracts);
        }
        let percentage: Str = undefined;
        if ((pnl !== undefined) && (collateral !== undefined) && Precise.stringGt (collateral, '0')) {
            percentage = Precise.stringMul (Precise.stringDiv (pnl, collateral), '100');
        }
        // a settled outcome reports WON or LOST, an open one leaves the field null - and the
        // market can read RESOLVED while the outcome has not been marked yet, so the two are
        // tracked apart: the position is resolved, but which side won is not yet known
        const outcomeStatus = this.safeString (rawOutcome, 'status');
        const marketStatus = this.safeString (rawMarket, 'status');
        const settled = (outcomeStatus === 'WON') || (outcomeStatus === 'LOST');
        const resolved = settled || (marketStatus === 'RESOLVED') || (marketStatus === 'SETTLED');
        let won: Bool = undefined;
        let settleFraction: Str = undefined;
        let payout: Str = undefined;
        if (settled) {
            won = (outcomeStatus === 'WON');
            settleFraction = (won) ? '1' : '0';
            // a winning share redeems for one unit of collateral, a losing one for nothing
            payout = (won) ? contracts : '0';
        }
        // pnl is realized once the market has resolved, unrealized while it is still trading
        let realizedPnl: Str = undefined;
        let unrealizedPnl: Str = pnl;
        if (resolved) {
            realizedPnl = pnl;
            unrealizedPnl = undefined;
        }
        return this.safePredictionPosition ({
            'id': this.safeString (position, 'id'),
            'timestamp': undefined,
            'datetime': undefined,
            'contracts': this.parseNumber (contracts),
            'contractSize': 1,
            'side': 'long', // holding outcome shares is always a long, the short of an outcome is the other side
            'notional': this.parseNumber (notional),
            'unrealizedPnl': this.parseNumber (unrealizedPnl),
            'realizedPnl': this.parseNumber (realizedPnl),
            'collateral': this.parseNumber (collateral),
            'entryPrice': this.parseNumber (entryPrice),
            'markPrice': this.parseNumber (markPrice),
            'lastPrice': undefined,
            'percentage': this.parseNumber (percentage),
            'resolved': resolved,
            'won': won,
            'settleFraction': this.parseNumber (settleFraction),
            'payout': this.parseNumber (payout),
            'outcome': this.safeOutcomeSymbol (undefined, outcomeObj),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', tokenId),
            'label': this.safeString (outcomeObj, 'label', this.safeStringUpper (rawOutcome, 'name')),
            'market': this.safeString (outcomeObj, 'market'),
            'event': this.safeString (outcomeObj, 'event'),
            'info': position,
        });
    }

    /**
     * @method
     * @name predictfun#cancelOrder
     * @description removes one of your own orders from the order book
     * @see https://dev.predict.fun/remove-orders-by-hash-38139973e0
     * @param {string} id the order hash, as returned by createOrder
     * @param {string} [outcome] unified outcome handle the order belongs to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async cancelOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        const orders = await this.cancelOrders ([ id ], outcome, params);
        const order = this.safeDict (orders, 0);
        if (order === undefined) {
            throw new OrderNotFound (this.id + ' cancelOrder() could not remove ' + id);
        }
        return order as PredictionOrder;
    }

    /**
     * @method
     * @name predictfun#cancelOrders
     * @description removes several of your own orders from the order book, up to a hundred at a time
     * @see https://dev.predict.fun/remove-orders-by-hash-38139973e0
     * @param {string[]} ids the order hashes, as returned by createOrder
     * @param {string} [outcome] unified outcome handle the orders belong to
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async cancelOrders (ids: string[], outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
        }
        const idsLength = ids.length;
        if (idsLength === 0) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires at least one order hash');
        }
        if (idsLength > 100) {
            throw new BadRequest (this.id + ' cancelOrders() takes at most 100 order hashes per call');
        }
        // the JWT identifies the signer whose orders may be pulled
        await this.authenticate ();
        const request: Dict = {
            'data': {
                'hashes': ids,
            },
        };
        // this only pulls the orders off the book, it does not cancel them on chain
        const response = await this.predictfunPostV1OrdersRemoveByHash (this.extend (request, params));
        //
        //     {
        //         "removed": [ "0xebf11bdff189b8609c9ae66bebb20b94742865a2d94970856f3fb6b0896f9ec0" ],
        //         "rejected": [],
        //         "noop": [ "0x00de1b3b4d8647c371022c3b952c82d89298ed3746d4677e582ef9808bbdc6cf" ],
        //         "success": true
        //     }
        //
        const rejected = Array.isArray (response?.['rejected']) ? response['rejected'] : [];
        const rejectedLength = rejected.length;
        if (rejectedLength > 0) {
            throw new OrderNotFound (this.id + ' cancelOrders() was refused for ' + this.json (rejected));
        }
        // the venue reports hashes only, so each one becomes a row the shared order parser can
        // read: it takes the hash off orderHash and the status through parseOrderStatus
        const removed: string[] = Array.isArray (response?.['removed']) ? response['removed'] : [];
        const noop: string[] = Array.isArray (response?.['noop']) ? response['noop'] : [];
        const rows: Dict[] = [];
        const removedLength = removed.length;
        for (let i = 0; i < removedLength; i++) {
            rows.push (this.extend (response, { 'orderHash': removed[i], 'status': 'CANCELLED' }));
        }
        const noopLength = noop.length;
        for (let i = 0; i < noopLength; i++) {
            // accepted, but nothing was resting to pull: the order had already filled, expired,
            // was never booked, or had been removed before - so the status is left unknown
            rows.push (this.extend (response, { 'orderHash': noop[i] }));
        }
        return this.parsePredictionOrders (rows, outcomeObj);
    }

    /**
     * @method
     * @name predictfun#fetchOrder
     * @description fetches one of your own orders by its hash
     * @see https://dev.predict.fun/get-order-by-hash-25326901e0
     * @param {string} id the order hash
     * @param {string} [outcome] unified outcome handle the order belongs to, resolved from the order when omitted
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    async fetchOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        await this.authenticate ();
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
        }
        // the JWT identifies the wallet whose orders can be read
        const request: Dict = {
            'hash': id,
        };
        const response = await this.predictfunGetV1OrdersHash (this.extend (request, params));
        //
        //     {
        //         "data": {
        //             "amount": "10000000000000000000",
        //             "amountFilled": "0",
        //             "currency": "USDT",
        //             "id": "415537",
        //             "isNegRisk": false,
        //             "isYieldBearing": true,
        //             "marketId": 2004048,
        //             "order": {
        //             "expiration": 1788717567,
        //             "feeRateBps": "200",
        //             "hash": "0xd0933a7528d1f4d8f82861a097a8e44298806f072a76bc9ec9c423707c94dfe7",
        //             "maker": "0x78C7b44105eB616B48d4A4328D4Ded1c3B53AF31",
        //             "makerAmount": "5000000000000000000",
        //             "nonce": "0",
        //             "salt": "1788713967425",
        //             "side": 0,
        //             "signature": "0x019cfd569d6d678a5ba900d43d93dfd55b3ef98c38d5b9bd243ac356a1fbffaa351e417d534195aa43bf20f07c6b82c25e7c49591f7c74565c3b9fa75b298bbb1c",
        //             "signatureType": 0,
        //             "signer": "0x78C7b44105eB616B48d4A4328D4Ded1c3B53AF31",
        //             "taker": "0x0000000000000000000000000000000000000000",
        //             "takerAmount": "10000000000000000000",
        //             "tokenId": "21794117812663370870023674333212505719146120894214542748572818978538793884650"},
        //             "rewardEarningRate": 0,
        //             "status": "CANCELLED",
        //             "strategy": "LIMIT"
        //         },
        //         "success": true
        //     }
        //
        const data: Dict = this.safeDict (response, 'data', {});
        return this.parsePredictionOrder (data, outcomeObj);
    }

    /**
     * @method
     * @name predictfun#fetchOpenOrders
     * @description fetches your own orders that are still resting on the book (only limit orders can be fetched)
     * @see https://dev.predict.fun/get-orders-25326902e0
     * @param {string} [outcome] unified outcome handle to filter by, all outcomes when omitted
     * @param {int} [since] not used by predictfun fetchOpenOrders, the venue returns no order timestamps
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.after] cursor from a previous response, the venue pages back from the newest order
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchOpenOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const request: Dict = {
            'status': 'OPEN',
        };
        return await this.fetchOrdersHelper (outcome, since, limit, this.extend (request, params));
    }

    /**
     * @method
     * @name predictfun#fetchClosedOrders
     * @description fetches your own orders that filled (only limit orders can be fetched)
     * @see https://dev.predict.fun/get-orders-25326902e0
     * @param {string} [outcome] unified outcome handle to filter by, all outcomes when omitted
     * @param {int} [since] not used by predictfun fetchClosedOrders, the venue returns no order timestamps
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.after] cursor from a previous response, the venue pages back from the newest order
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    override async fetchClosedOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        // the venue's status filter is an enum of OPEN and FILLED only - expired and cancelled
        // orders cannot be asked for, so a closed order here means one that filled
        const request: Dict = {
            'status': 'FILLED',
        };
        return await this.fetchOrdersHelper (outcome, since, limit, this.extend (request, params));
    }

    /**
     * @ignore
     * @method
     * @name predictfun#fetchOrdersHelper
     * @description fetches your own orders - the venue answers with the open ones unless a status is named, so each public method passes its own
     * @see https://dev.predict.fun/get-orders-25326902e0
     * @param {string} [outcome] unified outcome handle to filter by, all outcomes when omitted
     * @param {int} [since] not used by predictfun, the venue returns no order timestamps
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.status] 'OPEN' | 'FILLED' | 'EXPIRED' | 'CANCELLED'
     * @param {string} [params.after] cursor from a previous response, the venue pages back from the newest order
     * @returns {object[]} a list of [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    async fetchOrdersHelper (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
        }
        // the JWT identifies the wallet whose orders are returned
        await this.authenticate ();
        const request: Dict = {};
        const response = await this.predictfunGetV1Orders (this.extend (request, params));
        //
        //     {
        //         "cursor": null,
        //         "data": [
        //             {
        //                 "amount": "10000000000000000000",
        //                 "amountFilled": "0",
        //                 "currency": "USDT",
        //                 "id": "3295357412",
        //                 "isNegRisk": false,
        //                 "isYieldBearing": true,
        //                 "marketId": 2107,
        //                 "order": {
        //                     "expiration": 1788888638,
        //                     "feeRateBps": "200",
        //                     "hash": "0x620e0237aaf75a86facfaa6840cba9d3bff4bb7a9c5606ad404c2a65ffadf14d",
        //                     "maker": "0x9050dfA063D1bE7cA711c750b18D51fDD13e90Ee",
        //                     "makerAmount": "1000000000000000000",
        //                     "nonce": "0",
        //                     "salt": "1788885038954",
        //                     "side": 0,
        //                     "signature": "0x564ea556c53aa58d66497639e82723402fe40fe8214f35ce5963aa5e09fd72e752a35b6bdc616017a55cefd4d34a32005497a0ae324a7d6f30a4998d130b04e81b",
        //                     "signatureType": 0,
        //                     "signer": "0x9050dfA063D1bE7cA711c750b18D51fDD13e90Ee",
        //                     "taker": "0x0000000000000000000000000000000000000000",
        //                     "takerAmount": "10000000000000000000",
        //                     "tokenId": "11755619521560507246941857733124673401539364429068333264940202564484253415073"
        //                 },
        //                 "rewardEarningRate": 0,
        //                 "status": "OPEN",
        //                 "strategy": "LIMIT"
        //             }
        //         ],
        //         "success": true
        //     }
        //
        const data = Array.isArray (response?.['data']) ? response['data'] : [];
        // since is deliberately not forwarded: the rows carry no timestamp, so the shared
        // since filter would drop every one of them
        return this.parsePredictionOrders (data, outcomeObj, since, limit);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parsePredictionOrder
     * @description parses a raw order, as returned by the create and the fetch endpoints, into a unified order
     * @param {object} order the raw order, with the signed contract order nested under 'order'
     * @param {object} [market] the outcome the order belongs to, resolved from the token id when omitted
     * @returns {object} an [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    override parsePredictionOrder (order: Dict, market: Market = undefined): PredictionOrder {
        //
        // fetchOrder
        //     {
        //         "amount": "10000000000000000000",
        //         "amountFilled": "0",
        //         "currency": "USDT",
        //         "id": "415537",
        //         "isNegRisk": false,
        //         "isYieldBearing": true,
        //         "marketId": 2004048,
        //         "order": {
        //             "expiration": 1788717567,
        //             "feeRateBps": "200",
        //             "hash": "0xd0933a7528d1f4d8f82861a097a8e44298806f072a76bc9ec9c423707c94dfe7",
        //             "maker": "0x78C7b44105eB616B48d4A4328D4Ded1c3B53AF31",
        //             "makerAmount": "5000000000000000000",
        //             "nonce": "0",
        //             "salt": "1788713967425",
        //             "side": 0,
        //             "signature": "0x019cfd569d6d678a5ba900d43d93dfd55b3ef98c38d5b9bd243ac356a1fbffaa351e417d534195aa43bf20f07c6b82c25e7c49591f7c74565c3b9fa75b298bbb1c",
        //             "signatureType": 0,
        //             "signer": "0x78C7b44105eB616B48d4A4328D4Ded1c3B53AF31",
        //             "taker": "0x0000000000000000000000000000000000000000",
        //             "takerAmount": "10000000000000000000",
        //             "tokenId": "21794117812663370870023674333212505719146120894214542748572818978538793884650"
        //         },
        //         "rewardEarningRate": 0,
        //         "status": "CANCELLED",
        //         "strategy": "LIMIT"
        //     }
        //
        const data = this.safeDict2 (order, 'order', 'data');
        // the fetch endpoints nest the hash inside the contract order, the create endpoint
        // returns it at the top level as orderHash - accept either
        const topLevelHash = this.safeString2 (order, 'hash', 'orderHash');
        const orderHash = this.safeString (data, 'hash', topLevelHash);
        const tokenId = this.safeString (data, 'tokenId');
        const outcomeObj = this.outcomeForToken (tokenId, market);
        // the contract order carries the economics: a buy offers collateral for shares while a
        // sell offers shares for collateral, so which leg is the size depends on the side
        const rawSide = this.safeString (data, 'side');
        let side: Str = undefined;
        if ((rawSide === '0') || (rawSide === 'Bid')) {
            side = 'buy';
        } else if ((rawSide === '1') || (rawSide === 'Ask')) {
            side = 'sell';
        }
        const makerAmount = this.safeString (data, 'makerAmount');
        const takerAmount = this.safeString (data, 'takerAmount');
        let amountWei = makerAmount;
        let costWei = takerAmount;
        if (side === 'buy') {
            amountWei = takerAmount;
            costWei = makerAmount;
        }
        const amount = Precise.stringDiv (amountWei, '1000000000000000000');
        const cost = Precise.stringDiv (costWei, '1000000000000000000');
        const type = this.safeStringLower (order, 'strategy');
        let price: Str = undefined;
        // orders show same takerAmount and makerAmount as it was when they were placed
        // the price of market orders will be calculated incorrectly
        // we can calculate price for limit orders only
        if (type === 'limit') {
            price = Precise.stringDiv (cost, amount);
        }
        const amountFilled = this.safeString (order, 'amountFilled');
        const filled = Precise.stringDiv (amountFilled, '1000000000000000000');
        const filledCost = Precise.stringMul (filled, price);
        return this.safePredictionOrder ({
            'id': orderHash,
            'clientOrderId': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'status': this.parseOrderStatus (this.safeString (order, 'status')),
            'type': this.safeStringLower (order, 'strategy'),
            'timeInForce': undefined,
            'side': side,
            'price': price,
            'amount': amount,
            'filled': filled,
            'remaining': undefined,
            'cost': filledCost,
            'fee': undefined,
            'postOnly': this.safeBool (order, 'isPostOnly'),
            'trades': undefined,
            'outcome': this.safeOutcomeSymbol (tokenId, outcomeObj),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', tokenId),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'event': this.safeString (outcomeObj, 'event'),
            'info': order,
        });
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parseOrderStatus
     * @description maps a venue order status onto the unified vocabulary
     * @param {string} [status] the raw status
     * @returns {string} the unified status
     */
    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'OPEN': 'open',
            'PENDING': 'open',
            'MATCHED': 'closed',
            'FILLED': 'closed',
            'CANCELLED': 'canceled',
            'CANCELED': 'canceled',
            'EXPIRED': 'expired',
            'REJECTED': 'rejected',
        };
        return this.safeString (statuses, status, status);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleErrors
     * @description maps the venue's error slugs and messages onto the unified exceptions
     * @param {int} code the http status code
     * @param {string} reason the http status text
     * @param {string} url the request url
     * @param {string} method the http method
     * @param {object} headers the response headers
     * @param {string} body the raw response body
     * @param {object} response the parsed response
     * @param {object} requestHeaders the request headers
     * @param {object} requestBody the request body
     * @returns {undefined} nothing, it throws when the venue reported a failure
     */
    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        if (response === undefined) {
            return undefined;
        }
        const success = this.safeBool (response, 'success', true);
        if (success) {
            return undefined;
        }
        const feedback = this.id + ' ' + body;
        // the message is matched first because it is the more specific of the two: several
        // distinct failures share a generic slug, notably 'unauthorized', which the venue also
        // returns for a hash belonging to another wallet, and 'not_found' for an unknown market
        const message = this.safeString (response, 'message');
        this.throwBroadlyMatchedException (this.exceptions['broad'], message, feedback);
        // the venue also answers 401 when the request was authorised but acted on someone else's
        // order - that case is matched above and has already thrown, so reaching here with a 401
        // means the credential itself was refused. drop the cached JWT, otherwise a token revoked
        // or aged out before its window closes is replayed for the life of the process
        if (code === 401) {
            this.options['jwtToken'] = undefined;
            this.options['jwtTokenExpiresAt'] = 0;
        }
        const error = this.safeString (response, 'error');
        this.throwExactlyMatchedException (this.exceptions['exact'], error, feedback);
        // a 400 is a rejected request or a business rule, not a transport outage - the base would
        // otherwise map the bare status onto a retryable network error
        if (code === 400) {
            throw new BadRequest (feedback);
        }
        throw new ExchangeError (feedback);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#exchangeAddress
     * @description the exchange contract a market settles through, which is what its orders are signed against and what its collateral has to be approved to
     * @param {bool} isNegRisk whether the market settles through the negative risk exchange
     * @param {bool} isYieldBearing whether the market settles through the yield bearing exchange
     * @returns {string} the contract address on the active chain
     */
    exchangeAddress (isNegRisk: boolean, isYieldBearing: boolean): Str {
        const chainIdValue = this.safeInteger (this.options, 'chainId', 56);
        const exchanges: Dict = this.options['exchanges'];
        const byChain: Dict = this.safeDict (exchanges, this.numberToString (chainIdValue), {});
        let identifier = 'CTF_EXCHANGE';
        if (isNegRisk && isYieldBearing) {
            identifier = 'YIELD_BEARING_NEG_RISK_CTF_EXCHANGE';
        } else if (isNegRisk) {
            identifier = 'NEG_RISK_CTF_EXCHANGE';
        } else if (isYieldBearing) {
            identifier = 'YIELD_BEARING_CTF_EXCHANGE';
        }
        return this.safeString (byChain, identifier);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#conditionalTokensAddress
     * @description the ERC-1155 contract a market's outcome shares live in, which is the contract a seller grants the approval on
     * @param {bool} isNegRisk whether the market settles through the negative risk exchange
     * @param {bool} isYieldBearing whether the market settles through the yield bearing exchange
     * @returns {string} the contract address on the active chain
     */
    conditionalTokensAddress (isNegRisk: boolean, isYieldBearing: boolean): Str {
        const chainIdValue = this.safeInteger (this.options, 'chainId', 56);
        const tokens: Dict = this.options['conditionalTokens'];
        const byChain: Dict = this.safeDict (tokens, this.numberToString (chainIdValue), {});
        let identifier = 'CONDITIONAL_TOKENS';
        if (isNegRisk && isYieldBearing) {
            identifier = 'YIELD_BEARING_NEG_RISK_CONDITIONAL_TOKENS';
        } else if (isNegRisk) {
            identifier = 'NEG_RISK_CONDITIONAL_TOKENS';
        } else if (isYieldBearing) {
            identifier = 'YIELD_BEARING_CONDITIONAL_TOKENS';
        }
        return this.safeString (byChain, identifier);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#adapterAddress
     * @description the negative risk adapter, which moves a seller's shares itself when a neg risk match mints or merges
     * @param {bool} isYieldBearing whether the market settles through the yield bearing exchange
     * @returns {string} the contract address on the active chain
     */
    adapterAddress (isYieldBearing: boolean): Str {
        const chainIdValue = this.safeInteger (this.options, 'chainId', 56);
        const adapters: Dict = this.options['adapters'];
        const byChain: Dict = this.safeDict (adapters, this.numberToString (chainIdValue), {});
        let identifier = 'NEG_RISK_ADAPTER';
        if (isYieldBearing) {
            identifier = 'YIELD_BEARING_NEG_RISK_ADAPTER';
        }
        return this.safeString (byChain, identifier);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#signEvmTransaction
     * @description builds and signs an EIP-1559 transaction, returning the raw signed hex
     * @param {object} tx the transaction fields
     * @param {string} privateKey the wallet private key
     * @returns {string} the signed raw transaction
     */
    override signEvmTransaction (tx: Dict, privateKey: string): string {
        const accessList = this.rlpEncodeList ([]);
        const fields = [
            this.rlpEncodeBytes (this.intToRlpHex (this.safeInteger (tx, 'chainId'))),
            this.rlpEncodeBytes (this.hexToRlpBytes (this.safeString (tx, 'nonce'))),
            this.rlpEncodeBytes (this.hexToRlpBytes (this.safeString (tx, 'maxPriorityFeePerGas'))),
            this.rlpEncodeBytes (this.hexToRlpBytes (this.safeString (tx, 'maxFeePerGas'))),
            this.rlpEncodeBytes (this.hexToRlpBytes (this.safeString (tx, 'gasLimit'))),
            this.rlpEncodeBytes (this.remove0xPrefix (this.safeString (tx, 'to'))),
            this.rlpEncodeBytes (this.hexToRlpBytes (this.safeString (tx, 'value', '0x0'))),
            this.rlpEncodeBytes (this.remove0xPrefix (this.safeString (tx, 'data', '0x'))),
            accessList,
        ];
        const payload = '02' + this.rlpEncodeList (fields);
        const hashHex = this.hash (this.base16ToBinary (payload), keccak, 'hex');
        const signature = ecdsa (hashHex, this.remove0xPrefix (privateKey), secp256k1, undefined);
        const rHex: string = this.padHexToEven (this.safeString (signature, 'r', ''));
        const sHex: string = this.padHexToEven (this.safeString (signature, 's', ''));
        const yParity = this.safeInteger (signature, 'v');
        const signedFields: string[] = this.arrayConcat (fields, [ this.rlpEncodeBytes (this.intToRlpHex (yParity)), this.rlpEncodeBytes (rHex), this.rlpEncodeBytes (sHex) ]);
        return '0x02' + this.rlpEncodeList (signedFields);
    }

    /**
     * @method
     * @name predictfun#approve
     * @description grants the on-chain approvals a wallet needs before it can trade. The buy side is the USDT allowance the exchange spends, without which every order is refused with create_order_insufficient_collateral_allowance; the sell side is the ERC-1155 approval over the outcome shares themselves. WITHOUT params.amount THE BUY SIDE GRANTS AN UNLIMITED (max uint256) ALLOWANCE, pass params.amount to bound it. sends real transactions signed with the privateKey and waits for each receipt, so the wallet needs BNB for gas
     * @see https://dev.predict.fun/how-to-create-or-cancel-orders-679306m0
     * @param {string} [outcome] unified outcome handle, used to pick the contracts its market settles through
     * @param {object} [params] extra parameters
     * @param {string} [params.side] 'buy' for the collateral allowance (the default), 'sell' for the outcome share approval
     * @param {string} [params.spender] approve this contract instead of resolving it from the outcome
     * @param {string} [params.token] the contract to grant on, defaults to USDT when buying and to the market's conditional tokens when selling
     * @param {float} [params.amount] the allowance in USDT, unlimited when omitted, buy side only
     * @param {bool} [params.approved] pass false to revoke instead of grant, sell side only
     * @param {string} [params.owner] the token holder, defaults to walletAddress or the address of the privateKey
     * @param {string} [params.rpcUrl] the rpc to broadcast through, defaults to the public endpoint for the chain
     * @param {string} [params.gasLimit] gas limit as hex, defaults to 0x186a0
     * @returns {object} the transaction receipt when buying, and the list of receipts when selling - a neg risk market needs two
     */
    async approve (outcome: Str = undefined, params: Dict = {}): Promise<Dict | Dict[]> {
        if (this.privateKey === undefined) {
            throw new ArgumentsRequired (this.id + ' approve() requires a privateKey to sign the on-chain transaction');
        }
        const side = this.safeStringLower (params, 'side', 'buy');
        const chainId = this.safeInteger (this.options, 'chainId', 56);
        const chainKey = this.numberToString (chainId);
        const rpcUrls: Dict = this.options['rpcUrls'];
        const rpcUrl = this.safeString (params, 'rpcUrl', this.safeString (rpcUrls, chainKey));
        let owner = this.safeString (params, 'owner', this.walletAddress);
        if (owner === undefined) {
            owner = this.ethGetAddressFromPrivateKey (this.privateKey);
        }
        const gasLimit = this.safeString (params, 'gasLimit', '0x186a0');
        // which of the four exchanges settles a market is a property of the market, so an
        // approval granted for one of them is worth nothing on the others
        let isNegRisk = false;
        let isYieldBearing = false;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            const outcomeObj = this.outcome (outcome);
            const marketSymbol = this.safeString (outcomeObj, 'market');
            const marketObj: Dict = this.safeDict (this.markets, marketSymbol, {});
            const marketRow: Dict = this.safeDict (marketObj, 'info', {});
            isNegRisk = (this.safeBool (marketRow, 'isNegRisk', false) === true);
            isYieldBearing = (this.safeBool (marketRow, 'isYieldBearing', false) === true);
        }
        if (side === 'sell') {
            const ctfToken = this.safeString (params, 'token', this.conditionalTokensAddress (isNegRisk, isYieldBearing));
            const operators: Str[] = [];
            const explicitOperator = this.safeString (params, 'spender');
            if (explicitOperator !== undefined) {
                operators.push (explicitOperator);
            } else if (outcome === undefined) {
                throw new ArgumentsRequired (this.id + ' approve() requires an "outcome" to resolve the contracts to approve for selling, or an explicit "spender" parameter');
            } else {
                operators.push (this.exchangeAddress (isNegRisk, isYieldBearing));
                // a neg risk match mints and merges through the adapter, which moves the seller's
                // shares itself, so approving the exchange alone leaves the sell side half open
                if (isNegRisk) {
                    operators.push (this.adapterAddress (isYieldBearing));
                }
            }
            if ((rpcUrl === undefined) || (ctfToken === undefined)) {
                throw new ArgumentsRequired (this.id + ' approve() could not resolve the "rpcUrl" or the conditional tokens for chain ' + chainKey);
            }
            const approved = params?.['approved'] !== false;
            let approvedHex = '0000000000000000000000000000000000000000000000000000000000000000';
            if (approved) {
                approvedHex = '0000000000000000000000000000000000000000000000000000000000000001';
            }
            const receipts: Dict[] = [];
            const operatorsLength = operators.length;
            for (let i = 0; i < operatorsLength; i++) {
                const operatorAddress = this.safeString (operators, i);
                if (operatorAddress === undefined) {
                    throw new ArgumentsRequired (this.id + ' approve() could not resolve the operator to approve for chain ' + chainKey);
                }
                // setApprovalForAll(operator, approved) -> selector 0xa22cb465
                const approvalData = '0xa22cb465' + this.padHexAddress (operatorAddress) + approvedHex;
                // each receipt is awaited before the next transaction goes out, so the nonce the
                // second one looks up already counts the first
                const approvalHash = await this.sendEvmTransaction (rpcUrl, chainId, owner, ctfToken, '0x0', approvalData, gasLimit);
                const receipt = await this.waitForTransactionReceipt (rpcUrl, approvalHash);
                receipts.push (receipt);
            }
            return receipts;
        }
        const collaterals: Dict = this.options['collateral'];
        const token = this.safeString (params, 'token', this.safeString (collaterals, chainKey));
        let spender = this.safeString (params, 'spender');
        if (spender === undefined) {
            if (outcome === undefined) {
                throw new ArgumentsRequired (this.id + ' approve() requires an "outcome" to resolve the exchange to approve, or an explicit "spender" parameter');
            }
            spender = this.exchangeAddress (isNegRisk, isYieldBearing);
        }
        if ((rpcUrl === undefined) || (token === undefined) || (spender === undefined)) {
            throw new ArgumentsRequired (this.id + ' approve() could not resolve the "rpcUrl", the "token" or the "spender" for chain ' + chainKey);
        }
        let amountHex = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
        const amount = this.safeString (params, 'amount');
        if (amount !== undefined) {
            // the collateral has eighteen decimals, so the scaled amount runs past what a float
            // can hold - it has to stay a string all the way into the bigint
            const scaled = Precise.stringMul (amount, '1000000000000000000');
            const amountInt = this.decimalToPrecision (scaled, TRUNCATE, 0, DECIMAL_PLACES);
            const amountBase16 = this.intToBase16 (this.convertToBigInt (amountInt));
            amountHex = amountBase16.padStart (64, '0');
        }
        // approve(spender, amount) -> selector 0x095ea7b3
        const approveData = '0x095ea7b3' + this.padHexAddress (spender) + amountHex;
        const txHash = await this.sendEvmTransaction (rpcUrl, chainId, owner, token, '0x0', approveData, gasLimit);
        return await this.waitForTransactionReceipt (rpcUrl, txHash);
    }

    /**
     * @method
     * @name predictfun#watchOrderBook
     * @description subscribes to the live order book of an outcome and returns it as it updates
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} outcome unified outcome handle
     * @param {int} [limit] the maximum number of price levels to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order book structure](https://docs.ccxt.com/#/?id=prediction-order-book-structure)
     */
    override async watchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        const marketId = this.safeString (info, 'marketId');
        if (marketId === undefined) {
            throw new ArgumentsRequired (this.id + ' watchOrderBook() could not resolve the market id of ' + outcome);
        }
        const outcomeHandle = this.safeString (outcomeObj, 'outcome', '');
        // the venue publishes one book per market, quoted on the yes side, and the no side is its
        // complement - so a single subscription serves both outcomes and each waits on its own hash
        const topic = 'predictOrderbook/' + marketId;
        const messageHash = 'orderbook::' + outcomeHandle;
        const requestId = this.requestId ();
        const request: Dict = {
            'method': 'subscribe',
            'requestId': requestId,
            'params': [ topic ], // one topic per request, the venue reads only the first entry
        };
        // the subscription travels as a dict rather than the default boolean: a reply carries only
        // the request id, so every registered subscription is indexed on it - and indexBy cannot
        // look inside a boolean. both outcomes wait on this one topic, so a rejected request has to
        // be able to release both of them
        const subscription: Dict = {
            'id': this.numberToString (requestId),
            'topic': topic,
            'subscribeHash': topic,
            'messageHashes': this.orderBookMessageHashes (marketId),
        };
        const url = this.socketUrl ();
        const orderbook = await this.watch (url, messageHash, this.extend (request, params), topic, subscription);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name predictfun#unWatchOrderBook
     * @description stops watching the order book of an outcome. the venue publishes one book per market and both of its outcomes read it, so the sibling outcome is released with it
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} the venue's acknowledgement
     */
    override async unWatchOrderBook (outcome: string, params: Dict = {}): Promise<unknown> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const info: Dict = this.safeDict (outcomeObj, 'info', {});
        const marketId = this.safeString (info, 'marketId');
        if (marketId === undefined) {
            throw new ArgumentsRequired (this.id + ' unWatchOrderBook() could not resolve the market id of ' + outcome);
        }
        const topic = 'predictOrderbook/' + marketId;
        const outcomes: Dict[] = this.outcomesByMarketId (marketId);
        const outcomesLength = outcomes.length;
        const handles: string[] = [];
        const subMessageHashes: string[] = [];
        const messageHashes: string[] = [];
        for (let i = 0; i < outcomesLength; i++) {
            const handle = this.safeString (outcomes[i], 'outcome');
            if (handle !== undefined) {
                handles.push (handle);
                subMessageHashes.push ('orderbook::' + handle);
                messageHashes.push ('unsubscribe::orderbook::' + handle);
            }
        }
        const requestId = this.requestId ();
        const request: Dict = {
            'method': 'unsubscribe',
            'requestId': requestId,
            'params': [ topic ], // one topic per request, the venue reads only the first entry
        };
        // the acknowledgement carries the request id and nothing else - no topic - so the id is
        // what ties the reply back to this subscription, which travels with it as the last argument
        const subscription: Dict = {
            'unsubscribe': true,
            'id': this.numberToString (requestId),
            'topic': 'orderbook',
            'symbols': handles,
            'subMessageHashes': subMessageHashes,
            'messageHashes': messageHashes,
            'subscribeHash': topic,
        };
        const outcomeHandle = this.safeString (outcomeObj, 'outcome', '');
        const messageHash = 'unsubscribe::orderbook::' + outcomeHandle;
        const url = this.socketUrl ();
        return await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#orderBookMessageHashes
     * @description the hashes every waiter on a market's book is parked on, one per outcome
     * @param {string} [marketId] the venue market id
     * @returns {string[]} the message hashes
     */
    orderBookMessageHashes (marketId: Str): string[] {
        const outcomes: Dict[] = this.outcomesByMarketId (marketId);
        const outcomesLength = outcomes.length;
        const hashes: string[] = [];
        for (let i = 0; i < outcomesLength; i++) {
            const handle = this.safeString (outcomes[i], 'outcome');
            if (handle !== undefined) {
                hashes.push ('orderbook::' + handle);
            }
        }
        return hashes;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleSubscriptionError
     * @description releases the one request the venue turned down and leaves the rest of the connection alone
     * @param {Client} client the websocket client
     * @param {object} message the raw rejection
     * @param {object} subscription the subscription that request registered, empty when it cannot be attributed
     */
    handleSubscriptionError (client: Client, message: Dict, subscription: Dict): void {
        const rawError: Dict = this.safeDict (message, 'error', {});
        const error = new ExchangeError (this.id + ' subscribe request rejected ' + this.json (rawError));
        // watch () registers a subscription before it sends and only sends while the hash is still
        // unregistered, so a rejected request has to take its own entry down - otherwise a retry
        // would skip the send and wait forever on a topic the venue never accepted
        const subscribeHash = this.safeString (subscription, 'subscribeHash');
        if ((subscribeHash !== undefined) && (subscribeHash in client.subscriptions)) {
            delete client.subscriptions[subscribeHash];
        }
        let messageHashes: string[] = [];
        if (this.safeString (subscription, 'topic') !== 'walletEvents') {
            messageHashes = Array.isArray (subscription?.['messageHashes']) ? subscription['messageHashes'] : [];
        } else {
            // watch () registers the wallet subscription once, for whichever watcher came first, so
            // its list is a snapshot of that moment - a narrowed watcher that joined later is known
            // only to the client. read the live waiters now, or those later callers would never be
            // rejected and, with the subscription gone below, never retried or torn down either
            messageHashes = this.walletEventMessageHashes (client);
        }
        const messageHashesLength = messageHashes.length;
        if (messageHashesLength === 0) {
            // the reply names a request this connection does not know, so the failure cannot be
            // pinned on one waiter and belongs to the connection as a whole
            throw error;
        }
        for (let i = 0; i < messageHashesLength; i++) {
            client.reject (error, this.safeString (messageHashes, i, ''));
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleUnSubscription
     * @description tears down what an acknowledged unsubscribe leaves behind
     * @param {Client} client the websocket client
     * @param {object} subscription the subscription the acknowledged request id belongs to
     */
    handleUnSubscription (client: Client, subscription: Dict): void {
        const messageHashes: Strings = this.safeStringList (subscription, [ 'messageHashes' ]);
        const subMessageHashes = Array.isArray (subscription?.['subMessageHashes']) ? subscription['subMessageHashes'] : [];
        // one wallet hash stands for a family: 'orders' is what an unnarrowed caller waits on and
        // 'orders::<outcome>' what a narrowed one waits on, so the base matches it as a prefix and
        // releases both. the book path needs no such thing - it registers the full narrowed hash of
        // every outcome of the market, and an exact match is what keeps a sibling market out of it
        const isWalletTopic = (this.safeString (subscription, 'topic') === 'walletEvents');
        if (messageHashes !== undefined) {
            for (let i = 0; i < messageHashes.length; i++) {
                this.cleanUnsubscription (client, this.safeString (subMessageHashes, i), messageHashes[i], isWalletTopic);
            }
        }
        this.cleanCache (subscription);
        // the subscription itself is keyed by the topic, which is what watchOrderBook registered -
        // leaving it behind would make a later watch believe it is still subscribed
        const subscribeHash = this.safeString (subscription, 'subscribeHash');
        if ((subscribeHash !== undefined) && (subscribeHash in client.subscriptions)) {
            delete client.subscriptions[subscribeHash];
        }
        // cleanCache drops a cache only when the subscription names that one topic, and the wallet
        // topic backs two of them - so the caches it cannot reach are dropped here by the hashes
        // the subscription does list. a stale cache left behind would be served to the next watcher
        // as if it had just arrived
        // the reset is delegated to the base rather than written here: assigning undefined to an
        // inherited cache from a derived class is dropped outright by the go and c# transpilers,
        // silently leaving those two languages with a stale cache
        const subMessageHashesLength = subMessageHashes.length;
        for (let i = 0; i < subMessageHashesLength; i++) {
            const subHash = this.safeString (subMessageHashes, i);
            if ((subHash === 'orders') || (subHash === 'myTrades')) {
                this.cleanCache ({
                    'topic': subHash,
                });
            }
        }
    }

    /**
     * @method
     * @name predictfun#watchOrders
     * @description watches the wallet's own orders as the venue accepts, fills, expires or cancels them
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} [outcome] unified outcome handle to narrow the stream to
     * @param {int} [since] timestamp in ms of the earliest order to return
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async watchOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        let messageHash = 'orders';
        let outcomeResolved: Str = outcome;
        if (outcome !== undefined) {
            await this.loadOutcome (outcomeResolved);
            const outcomeObj = this.outcome (outcomeResolved);
            outcomeResolved = this.safeOutcomeSymbol (undefined, outcomeObj);
            if (outcomeResolved !== undefined) {
                messageHash = 'orders::' + outcomeResolved;
            }
        } else {
            // events arrive for whatever market the wallet traded, and the handler that resolves
            // them is synchronous - so the universe is warmed here, while there is still a place to
            // await. without it the first events land on a cold cache and every one of them buckets
            // into the cache under the same undefined outcome. the call is idempotent and returns
            // without a request once the cache is warm
            await this.loadOutcomes ();
        }
        const orders = await this.watchWalletEvents (messageHash, params) as ArrayCacheByOutcomeById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (outcomeResolved, limitResolved);
        }
        return this.filterByOutcomeSinceLimit (orders, outcomeResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name predictfun#watchMyTrades
     * @description watches the wallet's own fills as they settle on chain
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} [outcome] unified outcome handle to narrow the stream to
     * @param {int} [since] timestamp in ms of the earliest trade to return
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async watchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        let messageHash = 'myTrades';
        let outcomeResolved: Str = outcome;
        if (outcome !== undefined) {
            await this.loadOutcome (outcomeResolved);
            const outcomeObj = this.outcome (outcomeResolved);
            outcomeResolved = this.safeOutcomeSymbol (undefined, outcomeObj);
            if (outcomeResolved !== undefined) {
                messageHash = 'myTrades::' + outcomeResolved;
            }
        } else {
            // same as watchOrders (): the fills come from the one wallet topic and are resolved by
            // a synchronous handler, so the cache is warmed here rather than on the first event
            await this.loadOutcomes ();
        }
        const trades = await this.watchWalletEvents (messageHash, params) as ArrayCacheByOutcomeById;
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (outcomeResolved, limitResolved);
        }
        return this.filterByOutcomeSinceLimit (trades, outcomeResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name predictfun#unWatchOrders
     * @description stops watching the wallet's orders. one wallet topic carries orders and fills alike, so both streams are released together
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} [outcome] not used by predictfun.unWatchOrders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} the venue's acknowledgement
     */
    override async unWatchOrders (outcome: Str = undefined, params: Dict = {}): Promise<unknown> {
        return await this.unWatchWalletEvents ('orders', params);
    }

    /**
     * @method
     * @name predictfun#unWatchMyTrades
     * @description stops watching the wallet's fills. one wallet topic carries orders and fills alike, so both streams are released together
     * @see https://dev.predict.fun/subscription-topics-1915507m0
     * @param {string} [outcome] not used by predictfun.unWatchMyTrades
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} the venue's acknowledgement
     */
    override async unWatchMyTrades (outcome: Str = undefined, params: Dict = {}): Promise<unknown> {
        return await this.unWatchWalletEvents ('myTrades', params);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#walletEventsTopic
     * @description the wallet topic, which carries the jwt inside the topic string itself
     * @returns {string} the topic to subscribe to
     */
    async walletEventsTopic (): Promise<string> {
        // authenticate () serves the cached token until it expires, so subscribe and unsubscribe
        // name the same topic. a re-minted token is a different topic, which is why the socket
        // subscription is keyed by a stable hash instead of by this string - the token is a secret
        // and has no business sitting in a subscription key
        // the local is not called jwt: that is the name of a base method, and the regex transpiler
        // rewrites such identifiers into self.jwt, which lands as a broken assignment in python
        const walletToken = await this.authenticate ();
        if (walletToken === undefined) {
            throw new AuthenticationError (this.id + ' walletEventsTopic() could not obtain a wallet token');
        }
        return 'predictWalletEvents/' + walletToken;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#watchWalletEvents
     * @description subscribes to the wallet topic and waits on the hash the caller's method reads
     * @param {string} messageHash the hash the caller waits on
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} whatever the channel resolves with
     */
    async watchWalletEvents (messageHash: string, params: Dict = {}): Promise<unknown> {
        const topic = await this.walletEventsTopic ();
        const requestId = this.requestId ();
        const request: Dict = {
            'method': 'subscribe',
            'requestId': requestId,
            'params': [ topic ], // one topic per request, the venue reads only the first entry
        };
        const url = this.socketUrl ();
        const client = this.client (url);
        const subscription: Dict = {
            'id': this.numberToString (requestId),
            // the topic carries the token, so the registered subscription names the stable hash
            // instead - a secret has no business sitting in state that gets logged or dumped
            'topic': 'walletEvents',
            'subscribeHash': 'walletEvents',
            'messageHashes': this.walletEventMessageHashes (client, messageHash),
        };
        return await this.watch (url, messageHash, this.extend (request, params), 'walletEvents', subscription);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#walletEventMessageHashes
     * @description the hashes every waiter on the wallet topic is parked on, the narrowed ones included
     * @param {Client} client the websocket client
     * @param {string} [messageHash] the hash this call is about to park on, not registered yet
     * @returns {string[]} the message hashes
     */
    walletEventMessageHashes (client: Client, messageHash: Str = undefined): string[] {
        // handleSubscriptionError rejects exactly this list, so a hash missing from it belongs to a
        // caller the venue's refusal never reaches - watchOrders (outcome) would sit forever on a
        // topic that was turned down. the unnarrowed pair is always listed, the narrowed ones are
        // whatever is already live on this connection plus the hash watch () is about to register
        const hashes: string[] = [ 'orders', 'myTrades' ];
        const futures: string[] = this.findMessageHashes (client, '');
        const futuresLength = futures.length;
        for (let i = 0; i < futuresLength; i++) {
            const future = futures[i];
            if ((future.indexOf ('orders::') === 0) || (future.indexOf ('myTrades::') === 0)) {
                hashes.push (future);
            }
        }
        if ((messageHash !== undefined) && !this.inArray (messageHash, hashes)) {
            hashes.push (messageHash);
        }
        return hashes;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#unWatchWalletEvents
     * @description drops the wallet topic, releasing both the order and the fill stream
     * @param {string} channel 'orders' or 'myTrades'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {any} the venue's acknowledgement
     */
    async unWatchWalletEvents (channel: string, params: Dict = {}): Promise<boolean> {
        const topic = await this.walletEventsTopic ();
        const requestId = this.requestId ();
        const request: Dict = {
            'method': 'unsubscribe',
            'requestId': requestId,
            'params': [ topic ], // one topic per request, the venue reads only the first entry
        };
        const subscription: Dict = {
            'unsubscribe': true,
            'id': this.numberToString (requestId),
            'topic': 'walletEvents',
            'symbols': [],
            'subMessageHashes': [ 'orders', 'myTrades' ],
            'messageHashes': [ 'unsubscribe::orders', 'unsubscribe::myTrades' ],
            'subscribeHash': 'walletEvents',
        };
        const messageHash = 'unsubscribe::' + channel;
        const url = this.socketUrl ();
        return await this.watch (url, messageHash, this.extend (request, params), messageHash, subscription);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#socketUrl
     * @description the socket endpoint carrying the api key the venue demands on the handshake
     * @returns {string} the url to connect to
     */
    socketUrl (): string {
        const urls = this.urls['api'] as Dict;
        const base = this.safeString (urls, 'ws');
        if (base === undefined) {
            // setSandboxMode replaces urls['api'] with urls['test'] wholesale, and the venue
            // documents no testnet socket - so under sandbox there is nothing to connect to
            throw new NotSupported (this.id + ' does not have a sandbox websocket endpoint');
        }
        if (this.apiKey === undefined) {
            throw new AuthenticationError (this.id + ' requires an apiKey for all methods - the venue answers the socket handshake with a 401 without one');
        }
        // the key rides in the query string rather than a header: a browser cannot set headers on
        // a websocket handshake, and the venue documents both forms
        return base + '?apiKey=' + this.apiKey;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#requestId
     * @description a monotonic id the venue echoes back so a subscription reply can be matched to its request
     * @returns {int} the next request id
     */
    requestId (): int {
        this.lockId ();
        const previous = this.safeInteger (this.options, 'requestId', 0);
        const next = this.sum (previous, 1);
        this.options['requestId'] = next;
        this.unlockId ();
        return next;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#outcomeForToken
     * @description resolves the outcome a row belongs to from its own token id, taking the caller's outcome only when it names that same token
     * @param {string} [tokenId] the on chain token id the row carries
     * @param {object} [market] the outcome the caller asked about
     * @returns {object} the outcome object, or a stub keyed by the token id when it is not cached
     */
    outcomeForToken (tokenId: Str, market: Market = undefined): Market {
        // the list endpoints (orders, matches, positions) answer for the whole wallet rather than
        // for the outcome asked about, so the caller's outcome is only a hint. safeOutcome falls
        // back to it on any cache miss, which stamped the requested outcome onto rows from other
        // markets - and the outcome filter afterwards then kept them, as they now matched
        const hintId = this.safeString (market, 'outcomeId');
        if ((tokenId === undefined) || (hintId === tokenId)) {
            return this.safeOutcome (tokenId, market);
        }
        return this.safeOutcome (tokenId);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#outcomesByMarketId
     * @description the cached outcomes that belong to one venue market id
     * @param {string} [marketId] the venue market id
     * @returns {object[]} the outcome objects
     */
    outcomesByMarketId (marketId: Str): Dict[] {
        const result: Dict[] = [];
        if ((marketId === undefined) || (this.outcomes === undefined)) {
            return result;
        }
        const cached: Dict = this.outcomes;
        const handles = Object.keys (cached);
        const handlesLength = handles.length;
        for (let i = 0; i < handlesLength; i++) {
            const outcomeObj = cached[handles[i]];
            const info: Dict = this.safeDict (outcomeObj, 'info', {});
            if (this.safeString (info, 'marketId') === marketId) {
                result.push (outcomeObj);
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleOrderBook
     * @description turns a book message into the two complementary outcome books of its market
     * @param {Client} client the websocket client
     * @param {object} message the raw message
     */
    handleOrderBook (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "M",
        //         "topic": "predictOrderbook/2107",
        //         "data": {
        //             "asks": [
        //                 [ 0.029, 1478.08 ],
        //                 [ 0.03, 870.93 ]
        //             ],
        //             "bids": [
        //                 [ 0.02, 1386.724081632653 ],
        //                 [ 0.017, 2640.3371187742646 ]
        //             ],
        //             "lastOrderSettled": {
        //                 "id": "3172327577",
        //                 "kind": "LIMIT",
        //                 "marketId": 2107,
        //                 "outcome": "Yes",
        //                 "price": "0.02",
        //                 "side": "Bid"
        //             },
        //             "marketId": 2107,
        //             "orderCount": 62,
        //             "settlementsPending": {
        //                 "asks": [
        //                     [ 0.029, 0.14906 ]
        //                 ],
        //                 "bids": []
        //             },
        //             "updateTimestampMs": 1788953990223,
        //             "version": 1
        //         }
        //     }
        //
        const data: Dict = this.safeDict (message, 'data', {});
        const marketId = this.safeString (data, 'marketId');
        const timestamp = this.safeInteger (data, 'updateTimestampMs');
        const rawAsks: List = Array.isArray (data?.['asks']) ? data['asks'] : [];
        const rawBids: List = Array.isArray (data?.['bids']) ? data['bids'] : [];
        // every message carries the whole book - the venue publishes no deltas - and the levels
        // arrive already sorted, best first
        const yesBids: Num[][] = [];
        const yesAsks: Num[][] = [];
        const noBids: Num[][] = [];
        const noAsks: Num[][] = [];
        const bidsLength = rawBids.length;
        for (let i = 0; i < bidsLength; i++) {
            const bid = this.safeList (rawBids, i);
            const bidPrice = this.safeString (bid, 0);
            const bidSize = this.parseNumber (this.safeString (bid, 1));
            yesBids.push ([ this.parseNumber (bidPrice), bidSize ]);
            // a bid for yes at p is an offer of no at 1 - p
            noAsks.push ([ this.parseNumber (Precise.stringSub ('1', bidPrice)), bidSize ]);
        }
        const asksLength = rawAsks.length;
        for (let i = 0; i < asksLength; i++) {
            const ask = this.safeList (rawAsks, i);
            const askPrice = this.safeString (ask, 0);
            const askSize = this.parseNumber (this.safeString (ask, 1));
            yesAsks.push ([ this.parseNumber (askPrice), askSize ]);
            noBids.push ([ this.parseNumber (Precise.stringSub ('1', askPrice)), askSize ]);
        }
        const outcomes: Dict[] = this.outcomesByMarketId (marketId);
        const outcomesLength = outcomes.length;
        for (let i = 0; i < outcomesLength; i++) {
            const outcomeObj = this.safeDict (outcomes, i);
            const outcomeInfo: Dict = this.safeDict (outcomeObj, 'info', {});
            const isYesOutcome = this.safeInteger (outcomeInfo, 'indexSet') === 1;
            const outcomeHandle = this.safeString (outcomeObj, 'outcome');
            if (outcomeHandle !== undefined) {
                const orderbooks: Dictionary<WsOrderBook> = this.orderbooks;
                if (!(outcomeHandle in orderbooks)) {
                    orderbooks[outcomeHandle] = this.orderBook ({});
                    this.orderbooks = orderbooks;
                }
                const orderbook: WsOrderBook = orderbooks[outcomeHandle];
                let bids = yesBids;
                let asks = yesAsks;
                if (!isYesOutcome) {
                    bids = this.sortBy (noBids, 0, true);
                    asks = this.sortBy (noAsks, 0);
                }
                orderbook.reset ({
                    'bids': bids,
                    'asks': asks,
                    'timestamp': timestamp,
                    'datetime': this.iso8601 (timestamp),
                    'outcome': outcomeHandle,
                    'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
                    'market': this.safeString (outcomeObj, 'market'),
                    'nonce': this.safeInteger (data, 'version'),
                });
                client.resolve (orderbook, 'orderbook::' + outcomeHandle);
            }
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleWalletEvent
     * @description turns one wallet event into the order it describes, and into a trade when it settled
     * @param {Client} client the websocket client
     * @param {object} message the raw message
     */
    handleWalletEvent (client: Client, message: Dict): void {
        //
        //     {
        //         "type": "M",
        //         "topic": "predictWalletEvents/eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9...",
        //         "data": {
        //             "type": "orderTransactionSuccess",
        //             "orderId": "3420472350",
        //             "orderHash": "0x7d097327cc15754411b7ec3e3e074ff3e974394a75aa5c81fdf90b4e67e59c15",
        //             "settlementId": "01a08f55-d6f7-77e3-895e-81cf62d8aa09",
        //             "timestamp": 1789111162000,
        //             "walletAddress": "0xabababababababababababababababababababab",
        //             "isMaker": false,
        //             "fee": { "amountWei": "400000000000000", "type": "COLLATERAL" },
        //             "fill": {
        //                 "executedPriceWei": "20000000000000000",
        //                 "executedSizeWei": "1000000000000000000",
        //                 "executedValueWei": "20000000000000000"
        //             },
        //             "details": {
        //                 "categorySlug": "will-trump-acquire-greenland-before-2027",
        //                 "marketId": 2107,
        //                 "marketQuestion": "Will Trump acquire Greenland before 2027?",
        //                 "outcome": "YES",
        //                 "outcomeIndex": 1,
        //                 "outcomeName": "Yes",
        //                 "price": "0.010",
        //                 "quantity": "1.000",
        //                 "quantityFilled": "1.000",
        //                 "quoteType": "ASK",
        //                 "strategyType": "MARKET",
        //                 "value": "0.01",
        //                 "valueFilled": "0.01"
        //             }
        //         }
        //     }
        //
        // the details block is the same on every variant and is quoted in units, while fill and fee
        // are quoted in wei. observed live: orderAccepted, orderMarketMatchPlan (which the venue
        // sends but does not document), orderTransactionSubmitted, orderTransactionSuccess and
        // orderCancelled - the latter arrives with the same envelope and no fill
        //
        const data: Dict = this.safeDict (message, 'data', {});
        const order = this.parseWalletEventOrder (data);
        this.handleWalletEventOrder (client, order);
        // only a confirmed on-chain settlement is a trade: a submitted transaction has not landed
        // yet and a failed one never did, so neither belongs in myTrades
        const eventType = this.safeString (data, 'type');
        if (eventType === 'orderTransactionSuccess') {
            this.handleWalletEventTrade (client, data, order);
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleWalletEventOrder
     * @description stores the order a wallet event describes and wakes whoever waits on it
     * @param {Client} client the websocket client
     * @param {object} order the parsed order
     */
    handleWalletEventOrder (client: Client, order: PredictionOrder): void {
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheByOutcomeById (limit);
        }
        const stored = this.orders;
        stored.append (order);
        client.resolve (stored, 'orders');
        const outcomeHandle = this.safeString (order, 'outcome');
        if (outcomeHandle !== undefined) {
            client.resolve (stored, 'orders::' + outcomeHandle);
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleWalletEventTrade
     * @description stores the settled fill a wallet event carries and wakes whoever waits on it
     * @param {Client} client the websocket client
     * @param {object} event the raw event
     * @param {object} order the order the same event was parsed into
     */
    handleWalletEventTrade (client: Client, event: Dict, order: PredictionOrder): void {
        const trade = this.parseWalletEventTrade (event, order);
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheByOutcomeById (limit);
        }
        const stored = this.myTrades;
        stored.append (trade);
        client.resolve (stored, 'myTrades');
        const outcomeHandle = this.safeString (trade, 'outcome');
        if (outcomeHandle !== undefined) {
            client.resolve (stored, 'myTrades::' + outcomeHandle);
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#walletEventOutcome
     * @description resolves the cached outcome a wallet event refers to, by market and outcome index
     * @param {object} details the event's details block
     * @returns {object} the outcome object, or a stub when the market is not cached
     */
    walletEventOutcome (details: Dict): Dict {
        const marketId = this.safeString (details, 'marketId');
        const outcomeIndex = this.safeInteger (details, 'outcomeIndex');
        const outcomes: Dict[] = this.outcomesByMarketId (marketId);
        const outcomesLength = outcomes.length;
        for (let i = 0; i < outcomesLength; i++) {
            const candidate = outcomes[i];
            const info: Dict = this.safeDict (candidate, 'info', {});
            const candidateIndexSet = this.safeInteger (info, 'indexSet');
            if (candidateIndexSet === outcomeIndex) {
                return candidate;
            }
        }
        // the wallet stream reports every market the wallet ever touched, including ones outside
        // the capped listing watchOrders () warms the cache from, so a miss survives that warm-up.
        // the event does name its topic and its outcome, and the unified event handle and label are
        // derived from exactly those two strings - so both are rebuilt here the way parseTopicMarket
        // builds them. the market symbol and the token id are not: the first needs the topic's
        // market count and the second the on-chain id, neither of which the event carries. they stay
        // undefined rather than guessed - a handle that does not match the one the rest of the api
        // reports is worse than none at all
        const topicSlug = this.safeString (details, 'categorySlug');
        let eventHandle: Str = undefined;
        if (topicSlug !== undefined) {
            eventHandle = this.shortenSlug (topicSlug);
        }
        const rawOutcomeName = this.safeStringUpper (details, 'outcomeName');
        const label = (rawOutcomeName !== undefined) ? this.stripPriceFormatting (rawOutcomeName) : undefined;
        return {
            'outcome': undefined,
            'outcomeId': undefined,
            'market': undefined,
            'label': label,
            'event': eventHandle,
            'info': details,
        };
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parseWalletEventOrder
     * @description parses a wallet event into the unified order it describes
     * @param {object} event the raw event
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    parseWalletEventOrder (event: Dict): PredictionOrder {
        //
        //     {
        //         "type": "orderTransactionSuccess",
        //         "orderId": "3420472350",
        //         "orderHash": "0x7d097327cc15754411b7ec3e3e074ff3e974394a75aa5c81fdf90b4e67e59c15",
        //         "settlementId": "01a08f55-d6f7-77e3-895e-81cf62d8aa09",
        //         "timestamp": 1789111162000,
        //         "walletAddress": "0xabababababababababababababababababababab",
        //         "isMaker": false,
        //         "fee": { "amountWei": "400000000000000", "type": "COLLATERAL" },
        //         "fill": {
        //             "executedPriceWei": "20000000000000000",
        //             "executedSizeWei": "1000000000000000000",
        //             "executedValueWei": "20000000000000000"
        //         },
        //         "details": {
        //             "categorySlug": "will-trump-acquire-greenland-before-2027",
        //             "marketId": 2107,
        //             "marketQuestion": "Will Trump acquire Greenland before 2027?",
        //             "outcome": "YES",
        //             "outcomeIndex": 1,
        //             "outcomeName": "Yes",
        //             "price": "0.010",
        //             "quantity": "1.000",
        //             "quantityFilled": "1.000",
        //             "quoteType": "ASK",
        //             "strategyType": "MARKET",
        //             "value": "0.01",
        //             "valueFilled": "0.01"
        //         }
        //     }
        //
        const details: Dict = this.safeDict (event, 'details', {});
        const outcomeObj = this.walletEventOutcome (details);
        const eventType = this.safeString (event, 'type');
        const amount = this.safeString (details, 'quantity');
        const filled = this.safeString (details, 'quantityFilled');
        // every variant names a state of one order, so the event type is the status
        let status: Str = undefined;
        if ((eventType === 'orderAccepted') || (eventType === 'orderMarketMatchPlan') || (eventType === 'orderTransactionSubmitted') || (eventType === 'orderTransactionFailed')) {
            // orderMarketMatchPlan is not in the documented union but the venue does send it: the
            // order is accepted and being matched, which is the same state the caller sees as open
            status = 'open';
        } else if (eventType === 'orderNotAccepted') {
            status = 'rejected';
        } else if (eventType === 'orderExpired') {
            status = 'expired';
        } else if (eventType === 'orderCancelled') {
            status = 'canceled';
        } else if (eventType === 'orderTransactionSuccess') {
            // a settled fill closes the order only once nothing is left of it
            status = 'open';
            if ((amount !== undefined) && (filled !== undefined) && !Precise.stringLt (filled, amount)) {
                status = 'closed';
            }
        }
        const quoteType = this.safeStringLower (details, 'quoteType');
        let side: Str = undefined;
        if (quoteType === 'bid') {
            side = 'buy';
        } else if (quoteType === 'ask') {
            side = 'sell';
        }
        let remaining: Str = undefined;
        if ((amount !== undefined) && (filled !== undefined)) {
            remaining = Precise.stringSub (amount, filled);
        }
        const timestamp = this.safeInteger (event, 'timestamp');
        return this.safePredictionOrder ({
            'id': this.safeString2 (event, 'orderHash', 'orderId'),
            'clientOrderId': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': timestamp,
            'status': status,
            'type': this.safeStringLower (details, 'strategyType'),
            'timeInForce': undefined,
            'side': side,
            'price': this.safeNumber (details, 'price'),
            'average': undefined,
            'amount': this.parseNumber (amount),
            'filled': this.parseNumber (filled),
            'remaining': this.parseNumber (remaining),
            'cost': this.safeNumber (details, 'valueFilled'),
            'fee': undefined,
            'reduceOnly': undefined,
            'postOnly': undefined,
            'trades': [],
            'outcome': this.safeOutcomeSymbol (undefined, outcomeObj),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'event': this.safeString (outcomeObj, 'event'),
            'info': event,
        });
    }

    /**
     * @ignore
     * @method
     * @name predictfun#parseWalletEventTrade
     * @description parses the settled fill a wallet event carries
     * @param {object} event the raw event
     * @param {object} order the order the same event was parsed into
     * @returns {object} a [prediction trade structure](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    parseWalletEventTrade (event: Dict, order: PredictionOrder): PredictionTrade {
        const fill: Dict = this.safeDict (event, 'fill', {});
        // the fill is quoted in wei while the details block is quoted in units, so only these three
        // fields are scaled down
        const price = Precise.stringDiv (this.safeString (fill, 'executedPriceWei'), '1000000000000000000');
        const amount = Precise.stringDiv (this.safeString (fill, 'executedSizeWei'), '1000000000000000000');
        const cost = Precise.stringDiv (this.safeString (fill, 'executedValueWei'), '1000000000000000000');
        const isMaker = this.safeBool (event, 'isMaker');
        let takerOrMaker: Str = undefined;
        if (isMaker !== undefined) {
            takerOrMaker = isMaker ? 'maker' : 'taker';
        }
        const rawFee = this.safeDict (event, 'fee');
        let fee: Fee = undefined;
        if (rawFee !== undefined) {
            const feeType = this.safeString (rawFee, 'type');
            // a SHARES fee is charged in outcome tokens rather than in collateral
            let feeCurrency: Str = undefined;
            if (feeType === 'COLLATERAL') {
                feeCurrency = 'USDT';
            }
            fee = {
                'currency': feeCurrency,
                'cost': this.parseNumber (Precise.stringDiv (this.safeString (rawFee, 'amountWei'), '1000000000000000000')),
            };
        }
        const timestamp = this.safeInteger (event, 'timestamp');
        return this.safePredictionTrade ({
            'id': this.safeString (event, 'settlementId'),
            'order': this.safeString (event, 'orderHash'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': this.safeString (order, 'outcome'),
            'outcomeId': this.safeString (order, 'outcomeId'),
            'label': this.safeString (order, 'label'),
            'market': this.safeString (order, 'market'),
            'type': this.safeString (order, 'type'),
            'side': this.safeString (order, 'side'),
            'takerOrMaker': takerOrMaker,
            'price': this.parseNumber (price),
            'amount': this.parseNumber (amount),
            'cost': this.parseNumber (cost),
            'fee': fee,
            'info': event,
        });
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleHeartbeat
     * @description echoes the probe timestamp back, which is what keeps the connection open
     * @param {Client} client the websocket client
     * @param {object} message the raw message
     */
    handleHeartbeat (client: Client, message: Dict): void {
        // client.send () is a coroutine in the python port, so firing it from this synchronous
        // handler would drop it unsent and the venue would close the socket on its next probe
        this.spawn (this.pong, client, message);
    }

    /**
     * @ignore
     * @method
     * @name predictfun#pong
     * @description echoes the probe timestamp back, which is what keeps the connection open
     * @param {Client} client the websocket client
     * @param {object} message the raw probe
     */
    async pong (client: Client, message: Dict): Promise<void> {
        // the server probes every fifteen seconds and drops the connection on the next probe unless
        // the exact timestamp it sent comes back, so the reply echoes it verbatim
        const reply: Dict = {
            'method': 'heartbeat',
            'data': this.safeInteger (message, 'data'),
        };
        try {
            await client.send (reply);
        } catch (e) {
            const error = new NetworkError (this.id + ' pong failed - ' + this.exceptionMessage (e));
            client.reset (error);
        }
    }

    /**
     * @ignore
     * @method
     * @name predictfun#handleMessage
     * @description routes a socket message to the handler of its topic
     * @param {Client} client the websocket client
     * @param {object} message the raw message
     */
    override handleMessage (client: Client, message: Dict): void {
        const messageType = this.safeString (message, 'type');
        if (messageType === 'R') {
            // a subscription reply - the venue reports a rejected topic here instead of closing.
            // it carries only the request id, so the subscription that request registered is found
            // by it - see handleSubscriptionStatus in pro/binance.ts
            const id = this.safeString (message, 'requestId');
            const subscriptionsById = this.indexBy (client.subscriptions, 'id');
            const subscription: Dict = this.safeDict (subscriptionsById, id, {});
            const success = message?.['success'] === true;
            if (!success) {
                this.handleSubscriptionError (client, message, subscription);
                return;
            }
            if (subscription?.['unsubscribe'] === true) {
                this.handleUnSubscription (client, subscription);
            }
            return;
        }
        const topic = this.safeString (message, 'topic');
        if (topic === 'heartbeat') {
            this.handleHeartbeat (client, message);
            return;
        }
        if (topic === undefined) {
            return;
        }
        const parts = topic.split ('/');
        const channel = this.safeString (parts, 0);
        if (channel === 'predictOrderbook') {
            this.handleOrderBook (client, message);
        } else if (channel === 'predictWalletEvents') {
            this.handleWalletEvent (client, message);
        }
    }

    override nonce (): int {
        // the order salt is a millisecond timestamp; incrementingNonce () reads this and keeps salts
        // unique when two identical orders are signed within the same millisecond
        return this.milliseconds ();
    }

    /**
     * @ignore
     * @method
     * @name predictfun#sign
     * @description builds the request URL and attaches the API key header required by every endpoint
     * @param {string} path the endpoint path
     * @param {string[]} [api] the API group and access level
     * @param {string} [method] HTTP method
     * @param {object} [params] request parameters
     * @returns {object} a dictionary with url, method, body and headers
     */
    override sign (path: string, api: string[] = [ 'predictfun' ], method: string = 'GET', params: Dict = {}): Dict {
        // the venue authenticates every endpoint, so the key is required up front rather than
        // per access level - a key-less request is answered with a 401 by the API gateway.
        // the testnet is the exception, it is served without an API key at all
        const sandboxMode = this.safeBool (this.options, 'sandboxMode', false);
        const apiKey = this.apiKey;
        if ((apiKey === undefined) && !sandboxMode) {
            throw new AuthenticationError (this.id + ' sign() requires the "apiKey" credential for all endpoints');
        }
        const apiGroup = api[0];
        const baseUrls = this.urls['api'] as Dict;
        const baseUrl = this.safeString (baseUrls, apiGroup, baseUrls['predictfun'] as string);
        let url = baseUrl + '/' + this.implodeParams (path, params);
        const query: Dict = this.omit (params, this.extractParams (path));
        if (method === 'GET') {
            if (Object.keys (query).length > 0) {
                url += '?' + this.urlencode (query);
            }
        }
        const authHeaders: Dict = {};
        if ((apiKey !== undefined) && (!sandboxMode)) {
            // the php transpiler prefixes every standalone 'api' with a $, string literals included,
            // since sign () has a parameter of that name - ending the literal right after it avoids that
            const apiKeyHeader = 'x-api' + '-key';
            authHeaders[apiKeyHeader] = apiKey;
        }
        // the API key authorises the request, the JWT authorises acting for a wallet - authenticate ()
        // caches it, so it is attached to every call once an order action has asked for one
        // the JWT is scoped to one wallet, so it only goes to the endpoints that act for a wallet.
        // attaching it to public reads would hand the venue a wallet credential they do not need.
        // note v1/positions/{address} reads someone else's positions and is deliberately absent,
        // as is v1/orders/matches, which is the public trade feed
        const walletPaths = [
            'v1/orders',
            'v1/orders/{hash}',
            'v1/orders/remove',
            'v1/orders/remove-by-hash',
            'v1/account',
            'v1/account/activity',
            'v1/account/referral',
            'v1/positions',
            'v1/oauth/finalize',
            'v1/oauth/orders',
            'v1/oauth/orders/create',
            'v1/oauth/orders/cancel',
            'v1/oauth/positions',
        ];
        const jwtToken = this.safeString (this.options, 'jwtToken');
        // unlike the API key, the JWT IS required on the testnet - wallet endpoints there answer
        // 401 without it, so it is attached on both hosts
        if ((jwtToken !== undefined) && this.inArray (path, walletPaths)) {
            authHeaders['Authorization'] = 'Bearer ' + jwtToken;
        }
        let bodyValue: Str = undefined;
        if (method !== 'GET') {
            if (!sandboxMode) {
                this.checkRequiredCredentials ();
            }
            authHeaders['Content-Type'] = 'application/json';
            bodyValue = this.json (params);
        }
        const headersExtended: Dict = this.extend ({}, authHeaders);
        return { 'url': url, 'method': method, 'body': bodyValue, 'headers': headersExtended };
    }
}
