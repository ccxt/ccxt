import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 as keccak } from '@noble/hashes/sha3.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import Exchange from '../abstract/prediction/polymarket.js';
import { ecdsa } from '../base/functions/crypto.js';
import { TRUNCATE, ROUND, DECIMAL_PLACES } from '../base/functions/number.js';
import { Precise } from '../base/Precise.js';
import { ArrayCache, ArrayCacheByOutcomeById } from '../base/ws/Cache.js';
import type { OrderSide, OrderType, Int, int, Str, Num, Dict,
    Market, PredictionTickers, PredictionOrderBook, OHLCV,
    PredictionOrderRequest, PredictionOutcome, Balances, Status,
    Strings, PredictionOpenInterest, PredictionTradingFee,
    PredictionEvent, PredictionTicker, PredictionOrder, PredictionTrade, PredictionPosition,
    fetchEventsParams, Bool, NullableDict, Endpoint, List, Transaction, TransferEntry } from '../base/types.js';
import type Client from '../base/ws/Client.js';
import { ArgumentsRequired, BadRequest, AuthenticationError, BadSymbol, InvalidOrder, InsufficientFunds, PermissionDenied, OrderNotFillable, ExchangeError, NotSupported, RateLimitExceeded } from '../base/errors.js';

// ---------------------------------------------------------------------------

/**
 * @class polymarket
 * @augments Exchange
 */
export default class polymarket extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'polymarket',
            'name': 'Polymarket',
            'countries': [ 'US' ],
            'rateLimit': 100,
            'certified': false,
            'pro': true,
            'streaming': {
                // Polymarket's CLOB ws (market + user channels) has no protocol-level ping-pong;
                // it requires a text "PING" every 10s and replies "PONG" (see @see in describe)
                'ping': this.ping,
                'keepAlive': 10000,
            },
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'createMarketBuyOrderWithCost': true,
                'createOrder': true,
                'createOrders': true,
                'deposit': true,            // Custom: move collateral from the polymarket wallet into the perps account (gasless relayer)
                'fetchBalance': true,
                'fetchCurrencies': false,
                'fetchDeposits': false,
                'fetchEvent': true,         // Custom: fetch a single Polymarket event by id/slug
                'fetchEvents': true,        // Custom: fetch Polymarket events
                'fetchLedger': false,
                'fetchMarkets': true,       // Each outcome token = one market
                'fetchMyTrades': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrderTrades': true,
                'fetchPosition': true,
                'fetchPositions': true,
                'fetchStatus': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTrades': true,
                'fetchTradingFee': true,
                'fetchWithdrawals': false,
                'prediction': true,         // Prediction market support
                'redeemPosition': true,     // Custom: claim a resolved position through the gasless relayer
                'redeemPositions': true,    // Custom: claim every redeemable position in one batch
                'transfer': true,           // collateral transfer between perps accounts
                'watchMyTrades': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTrades': true,
            },
            'timeframes': {
                '1m': '1',
                '5m': '5',
                '1h': '60',
                '6h': '360',
                '1d': '1440',
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/89e1a2c4-a682-44e7-ad50-9fb15b534437',
                'api': {
                    'gamma': 'https://gamma-api.polymarket.com',
                    'clob': 'https://clob.polymarket.com',
                    'data': 'https://data-api.polymarket.com',
                    'relayer': 'https://relayer-v2.polymarket.com',
                    'perps': 'https://api.perpetuals.polymarket.com/v1', // only used by transfer, the perps venue itself is ccxt.polymarket
                    'rpc': 'https://polygon.drpc.org', // Polygon JSON-RPC node, read-only balance lookups for protocol v2 redemptions
                    'ws': 'wss://ws-subscriptions-clob.polymarket.com/ws/market',
                    'wsUser': 'wss://ws-subscriptions-clob.polymarket.com/ws/user',
                },
                'www': 'https://polymarket.com',
                'doc': [ 'https://docs.polymarket.com' ],
                'fees': 'https://docs.polymarket.com/#fees',
            },
            'api': {
                'gamma': {
                    'public': {
                        'get': {
                            'status': { 'cost': 1 } as Endpoint<string>,
                            'comments': { 'cost': 1 } as Endpoint<List>,
                            'comments/{id}': { 'cost': 1 } as Endpoint<List>,
                            'comments/user_address/{user_address}': { 'cost': 1 } as Endpoint<List>,
                            'events': { 'cost': 1 } as Endpoint<List>,
                            'events/creators': { 'cost': 1 } as Endpoint<List>,
                            'events/creators/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'events/keyset': { 'cost': 1 } as Endpoint<Dict>,
                            'events/pagination': { 'cost': 1 } as Endpoint<Dict>,
                            'events/results': { 'cost': 1 } as Endpoint<List>,
                            'events/slug/{slug}': { 'cost': 1 } as Endpoint<Dict>,
                            'events/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'events/{id}/comments/count': { 'cost': 1 } as Endpoint<Dict>,
                            'events/{id}/tags': { 'cost': 1 } as Endpoint<List>,
                            'events/{id}/tweet-count': { 'cost': 1 } as Endpoint<Dict>,
                            'markets': { 'cost': 1 } as Endpoint<List>,
                            'markets/keyset': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/slug/{slug}': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/{id}/description': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/{id}/tags': { 'cost': 1 } as Endpoint<List>,
                            'profiles/user_address/{user_address}': { 'cost': 1 } as Endpoint<Dict>,
                            'public-profile': { 'cost': 1 } as Endpoint<Dict>,
                            'public-search': { 'cost': 1 } as Endpoint<Dict>,
                            'series': { 'cost': 1 } as Endpoint<List>,
                            'series-summary/slug/{slug}': { 'cost': 1 } as Endpoint<Dict>,
                            'series-summary/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'series/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'series/{id}/comments/count': { 'cost': 1 } as Endpoint<Dict>,
                            'sports': { 'cost': 1 } as Endpoint<List>,
                            'sports/market-types': { 'cost': 1 } as Endpoint<Dict>,
                            'tags': { 'cost': 1 } as Endpoint<List>,
                            'tags/slug/{slug}': { 'cost': 1 } as Endpoint<Dict>,
                            'tags/slug/{slug}/related-tags': { 'cost': 1 } as Endpoint<List>,
                            'tags/slug/{slug}/related-tags/tags': { 'cost': 1 } as Endpoint<List>,
                            'tags/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'tags/{id}/related-tags': { 'cost': 1 } as Endpoint<List>,
                            'tags/{id}/related-tags/tags': { 'cost': 1 } as Endpoint<List>,
                            'teams': { 'cost': 1 } as Endpoint<List>,
                            'teams/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'markets/abridged': { 'cost': 1 } as Endpoint<List>,
                            'markets/information': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                },
                'clob': {
                    'public': {
                        'get': {
                            'book': { 'cost': 1 } as Endpoint<Dict>,
                            'books': { 'cost': 1 } as Endpoint<List>,
                            'builder/trades': { 'cost': 1 } as Endpoint<Dict>,
                            'clob-markets/{condition_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'fee-rate': { 'cost': 1 } as Endpoint<Dict>,
                            'fee-rate/{token_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'last-trade-price': { 'cost': 1 } as Endpoint<Dict>,
                            'last-trades-prices': { 'cost': 1 } as Endpoint<List>,
                            'markets-by-token/{token_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/live-activity/{condition_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'midpoint': { 'cost': 1 } as Endpoint<Dict>,
                            'midpoints': { 'cost': 1 } as Endpoint<Dict>,
                            'neg-risk': { 'cost': 1 } as Endpoint<Dict>,
                            'neg-risk/{token_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'price': { 'cost': 1 } as Endpoint<Dict>,
                            'prices': { 'cost': 1 } as Endpoint<Dict>,
                            'prices-history': { 'cost': 1 } as Endpoint<Dict>,
                            'rebates/current': { 'cost': 1 } as Endpoint<List>,
                            'rewards/markets/current': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/markets/multi': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/markets/{condition_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'sampling-markets': { 'cost': 1 } as Endpoint<Dict>,
                            'sampling-simplified-markets': { 'cost': 1 } as Endpoint<Dict>,
                            'simplified-markets': { 'cost': 1 } as Endpoint<Dict>,
                            'spread': { 'cost': 1 } as Endpoint<Dict>,
                            'tick-size': { 'cost': 1 } as Endpoint<Dict>,
                            'tick-size/{token_id}': { 'cost': 1 } as Endpoint<Dict>,
                            'time': { 'cost': 1 } as Endpoint<string>,
                        },
                        'post': {
                            'batch-prices-history': { 'cost': 1 } as Endpoint<Dict>,
                            'books': { 'cost': 1 } as Endpoint<List>,
                            'last-trades-prices': { 'cost': 1 } as Endpoint<List>,
                            'markets/live-activity': { 'cost': 1 } as Endpoint<List>,
                            'midpoints': { 'cost': 1 } as Endpoint<Dict>,
                            'prices': { 'cost': 1 } as Endpoint<Dict>,
                            'spreads': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'private': {
                        'get': {
                            'auth/api-keys': { 'cost': 1 } as Endpoint<Dict>,
                            'auth/ban-status/closed-only': { 'cost': 1 } as Endpoint<Dict>,
                            'auth/builder-api-key': { 'cost': 1 } as Endpoint<List>,
                            'auth/derive-api-key': { 'cost': 1 } as Endpoint<Dict>,
                            'balance-allowance': { 'cost': 1 } as Endpoint<Dict>,
                            'balance-allowance/update': { 'cost': 1 } as Endpoint<Dict>,
                            'data/order/{id}': { 'cost': 1 } as Endpoint<Dict>,
                            'data/orders': { 'cost': 1 } as Endpoint<Dict>,
                            'data/trades': { 'cost': 1 } as Endpoint<Dict>,
                            'notifications': { 'cost': 1 } as Endpoint<List>,
                            'order-scoring': { 'cost': 1 } as Endpoint<Dict>,
                            'orders-scoring': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/user': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/user/markets': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/user/percentages': { 'cost': 1 } as Endpoint<Dict>,
                            'rewards/user/total': { 'cost': 1 } as Endpoint<List>,
                        },
                        'post': {
                            'auth/api-key': { 'cost': 1 } as Endpoint<Dict>,
                            'auth/builder-api-key': { 'cost': 1 } as Endpoint<Dict>,
                            'heartbeats': { 'cost': 1 } as Endpoint<Dict>,
                            'order': { 'cost': 1 } as Endpoint<Dict>,
                            'orders': { 'cost': 1 } as Endpoint<List>,
                            'v1/heartbeats': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'auth/api-key': { 'cost': 1 } as Endpoint<string>,
                            'auth/builder-api-key': { 'cost': 1 } as Endpoint<string>,
                            'cancel-all': { 'cost': 1 } as Endpoint<Dict>,
                            'cancel-market-orders': { 'cost': 1 } as Endpoint<Dict>,
                            'notifications': { 'cost': 1 } as Endpoint<string>,
                            'order': { 'cost': 1 } as Endpoint<Dict>,
                            'orders': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                'data': {
                    'public': {
                        'get': {
                            'activity': { 'cost': 1 } as Endpoint<List>,
                            'closed-positions': { 'cost': 1 } as Endpoint<List>,
                            'holders': { 'cost': 1 } as Endpoint<List>,
                            'live-volume': { 'cost': 1 } as Endpoint<List>,
                            'oi': { 'cost': 1 } as Endpoint<List>,
                            'other': { 'cost': 1 } as Endpoint<List>,
                            'positions': { 'cost': 1 } as Endpoint<Dict>,
                            'revisions': { 'cost': 1 } as Endpoint<List>,
                            'traded': { 'cost': 1 } as Endpoint<Dict>,
                            'trades': { 'cost': 1 } as Endpoint<List>,
                            'v1/accounting/snapshot': { 'cost': 1 } as Endpoint<Dict>,
                            'v1/activity/combos': { 'cost': 1 } as Endpoint<Dict>,
                            'v1/builders/leaderboard': { 'cost': 1 } as Endpoint<List>,
                            'v1/builders/volume': { 'cost': 1 } as Endpoint<List>,
                            'v1/leaderboard': { 'cost': 1 } as Endpoint<List>,
                            'v1/market-positions': { 'cost': 1 } as Endpoint<List>,
                            'v1/positions/combos': { 'cost': 1 } as Endpoint<Dict>,
                            'v2/positions': { 'cost': 1 } as Endpoint<Dict>,
                            'value': { 'cost': 1 } as Endpoint<List>,
                        },
                    },
                },
                'perps': {
                    'public': {
                        'post': {
                            // authenticated by the signature inside the body, no headers
                            'account/internal-transfer': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                'rpc': {
                    'public': {
                        'post': {
                            // a JSON-RPC node has a single url: the path is a label only (see sign)
                            'call': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                'relayer': {
                    'public': {
                        'get': {
                            'deployed': { 'cost': 1 } as Endpoint<Dict>,
                            'v1/account/transactions/params': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'private': {
                        'get': {
                            'v1/account/transactions/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'submit': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
                'combos': {
                    'public': {
                        'get': {
                            'v1/rfq/combo-markets': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                    'private': {
                        'post': {
                            'v1/maker/confirmations': { 'cost': 1 } as Endpoint<Dict>,
                            'v1/maker/quotes': { 'cost': 1 } as Endpoint<Dict>,
                            'v1/maker/quotes/cancel': { 'cost': 1 } as Endpoint<Dict>,
                        },
                    },
                },
            },
            'exceptions': {
                'exact': {
                    'not enough balance / allowance': InsufficientFunds,
                    'invalid signature': AuthenticationError,
                    'api key not found': AuthenticationError,
                    'invalid authorization': AuthenticationError,
                    'quota exceeded': RateLimitExceeded,
                },
                'broad': {
                    'No orderbook exists': BadSymbol,
                    // gamma rejects non-token-id values in clob_token_ids with a 422
                    'invalid clob token ids': BadSymbol,
                    'not enough balance': InsufficientFunds,
                    'allowance': InsufficientFunds,
                    'invalid amount': InvalidOrder,
                    'invalid price': InvalidOrder,
                    'minimum tick size': InvalidOrder,
                    // a FAK/FOK order that finds no match is killed (a normal order outcome, not a
                    // transport outage) — map it to OrderNotFillable so callers don't retry as if down
                    'no orders found to match': OrderNotFillable,
                    'could not be fully filled': OrderNotFillable,
                    'geoblocked': PermissionDenied,
                    'restricted jurisdiction': PermissionDenied,
                    'Unauthorized': AuthenticationError,
                },
            },
            'requiredCredentials': {
                // dual auth: either pass the L2 api credentials directly
                // apiKey=POLY_API_KEY, secret=POLY_API_SECRET, password=POLY_PASSPHRASE
                // or a privateKey to derive them (see loadApiCredentials); none are
                // individually required, so validation happens in loadApiCredentials
                'apiKey': false,
                'secret': false,
                'password': false,
                'privateKey': false,   // EOA private key, used to derive L2 creds + sign orders
                'walletAddress': false,   // Ethereum wallet address (POLY_ADDRESS)
            },
            'fees': {
                'trading': {
                    'tierBased': false,
                    'percentage': true,
                    'maker': 0.0,
                    'taker': 0.0,
                },
            },
            'options': {
                'defaultFetchEventsLimit': 100,
                // gamma caps each /events response at 100, so paginate at that page size
                'eventsPageSize': 100,
                // cap the cold-start listing: each gamma event is heavy (~90 KB with the HTML
                // description), so 200 events (2 pages, volume-ordered) is ~18 MB; raise via
                // params.limit or this option when you need a wider set
                'fetchMarketsLimit': 200,
                'maxFetchEventsLimit': 500,
                'defaultEventStatus': 'active',  // 'active' | 'closed' | 'all'
                // prices-history rejects startTs/endTs spans over 15 days regardless of fidelity
                'maxPricesHistoryWindow': 1296000,
                // CTF Exchange V2 signing constants (Polygon); the V2 contracts are the same on
                // mainnet (137) and Amoy (80002), see @polymarket/clob-client config.ts
                'chainId': 137,
                'ctfExchangeName': 'Polymarket CTF Exchange',
                'ctfExchangeVersion': '2',
                'exchangeAddress': '0xE111180000d2663C0091e4f400237545B87B996B',
                'negRiskExchangeAddress': '0xe2222d279d744050d28e00520010520000310F59',
                'builder': '0xea409de8b037bb6ac664b6d12d6831b03cb04a37',
                'builderFee': true, // when true, feeRate below is packed into the builder code's upper bytes
                'feeRate': 0, // builder fee in bps, applied only when builderFee is true
                // redemption (claiming resolved positions) goes through the gasless relayer, which
                // needs its own credentials: either a relayer api key (polymarket.com > Settings >
                // API Keys > Relayer API Keys) or a builder api key (Settings > Builders)
                'relayerApiKey': undefined,
                'relayerApiKeyAddress': undefined, // the address that owns the relayer api key, defaults to the privateKey's address
                'builderApiKey': undefined,
                'builderSecret': undefined,
                'builderPassphrase': undefined,
                // contracts used by redeemPosition/redeemPositions (Polygon)
                'collateralAddress': '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB', // pUSD
                'conditionalTokensAddress': '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045',
                'ctfCollateralAdapter': '0xAdA100Db00Ca00073811820692005400218FcE1f',
                'negRiskCtfCollateralAdapter': '0xadA2005600Dec949baf300f4C6120000bDB6eAab',
                'depositWalletFactory': '0x00000000000Fb5C9ADea0298D729A0CB3823Cc07',
                'safeMultiSend': '0xA238CBeb142c10Ef7Ad8442C6D1f9E89e07e7761',
                'protocolV2Router': '0x12121212006e4CD160D18e3f00711DA5c3372600',
                'positionManager': '0x006F54F7f9A22e0000CC2AB60031000000ae9fEF',
                'perpsDepositContract': '0xDCa4af75705dbB50f62437045afF9921947917d2',
                'redeemBatchSize': 20, // the most markets redeemed in one relayer transaction
            },
        });
    }

    /**
     * @method
     * @name polymarket#fetchMarkets
     * @description retrieves data on all markets for polymarket, each prediction market becomes one market with its outcome tokens listed under the outcomes key
     * @see https://docs.polymarket.com/api-reference/events/list-events
     * @see https://docs.polymarket.com/api-reference/search/search-markets-events-and-profiles
     * @param {object} [params] extra exchange-specific parameters
     * @param {string} [params.query] a single search term used to filter the fetched events
     * @param {string[]} [params.queries] multiple search terms (alternative to query)
     * @param {string[]} [params.tags] filter events by tag — human-readable labels ("Fed Rates") or slugs ("fed-rates") both work; multiple tags match ANY (one gamma listing per tag, unioned)
     * @param {string} [params.status] 'active', 'closed' or 'all', the status of the events to fetch, defaults to 'active'
     * @param {int} [params.limit] max number of events to fetch when no query is given (defaults to options.fetchMarketsLimit, 200); the listing is ordered by 24h volume so the most active markets come first — outcomes on lower-volume markets are resolvable on demand by their token id (fetchOutcome)
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const queries: string[] = this.parseSearchQueries (params);
        const rest = this.omit (params, [ 'query', 'queries' ]);
        const rawEvents: Dict[] = await this.fetchRawEventsList (rest, queries);
        const flatMarkets: Market[] = [];
        const eventsDict: Dict = {};
        for (let rei = 0; rei < rawEvents.length; rei++) {
            const rawEvent = rawEvents[rei];
            const ccxtMarkets: Market[] = this.parseEventToMarkets (rawEvent);
            for (let mi = 0; mi < ccxtMarkets.length; mi++) {
                flatMarkets.push (ccxtMarkets[mi]);
            }
            const parsedEvent = this.parseEvent (this.extend ({}, rawEvent));
            const eventSlug = this.safeString (rawEvent, 'slug');
            if ((eventSlug !== undefined) && (eventSlug !== '')) {
                const eventKey = this.shortenSlug (eventSlug);
                eventsDict[eventKey] = parsedEvent;
            }
        }
        this.events = eventsDict;
        return flatMarkets;
    }

    parseGammaEvents (response: List): Dict[] {
        const rows: Dict[] = [];
        if (Array.isArray (response)) {
            for (let i = 0; i < response.length; i++) {
                rows.push (this.safeDict (response, i, {}));
            }
        }
        return rows;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#fetchRawEventsBySearch
     * @description fetches raw gamma event objects matching the given search terms, paginating through all result pages
     * @see https://docs.polymarket.com/api-reference/search/search-markets-events-and-profiles
     * @param {string[]} queries search terms
     * @param {object} [params] extra exchange-specific parameters
     * @param {int} [params.limit] page size per search query, defaults to 50
     * @returns {object[]} an array of raw gamma event objects
     */
    async fetchRawEventsBySearch (queries: string[], params: Dict = {}): Promise<Dict[]> {
        const resultLimit = this.safeInteger (params, 'limit');
        // fixed page size (gamma's limit_per_type). do NOT tie it to `limit`: that made a small
        // limit fan out into many tiny-page requests (limit:1 -> ~one request per matching event).
        // tunable per-call via params.searchPageSize, else the exchange option, else 100
        const optionPageSize = this.safeInteger (this.options, 'searchPageSize', 100);
        const pageSize = this.safeInteger (params, 'searchPageSize', optionPageSize);
        // map the unified sort/status onto the gamma search params
        const sort = this.safeString (params, 'sort');
        let sortParam = 'volume';
        if (sort === 'liquidity') {
            sortParam = 'liquidity';
        } else if (sort === 'newest') {
            sortParam = 'startDate';
        }
        const status = this.safeString (params, 'status', 'active');
        let eventsStatus: Str = 'active';
        if ((status === 'closed') || (status === 'inactive')) {
            eventsStatus = 'closed';
        } else if (status === 'all') {
            eventsStatus = undefined;
        }
        const rest = this.omit (params, [ 'limit', 'sort', 'status', 'searchIn', 'eventId', 'slug', 'query', 'queries', 'searchPageSize', 'maxSearchPages' ]);
        const seen: Dict = {};
        const rawEvents: Dict[] = [];
        for (let qi = 0; qi < queries.length; qi++) {
            const q = queries[qi];
            const baseRequest: Dict = { 'q': q, 'limit_per_type': pageSize, 'sort': sortParam, 'ascending': false };
            if (eventsStatus !== undefined) {
                baseRequest['events_status'] = eventsStatus;
            }
            let firstRequest: Dict = { 'page': 1 };
            firstRequest = this.extend (this.extend (firstRequest, baseRequest), rest);
            const first = await this.gammaPublicGetPublicSearch (firstRequest);
            const firstEvents: Dict[] = this.safeList (first, 'events', []);
            const firstEventsLength = firstEvents.length;
            const pagination = this.safeDict (first, 'pagination', {});
            const totalResults = this.safeInteger (pagination, 'totalResults', firstEventsLength);
            let totalPages = this.parseToInt (Math.ceil (totalResults / pageSize));
            // only page as far as `limit` needs (applyEventFetchParams slices to it afterwards);
            // with no limit, cap the fan-out at options.maxSearchPages so a broad query stays bounded
            if (resultLimit !== undefined) {
                const limitPages = this.parseToInt (Math.ceil (resultLimit / pageSize));
                if (limitPages < totalPages) {
                    totalPages = limitPages;
                }
            } else {
                const optionMaxPages = this.safeInteger (this.options, 'maxSearchPages', 5);
                const maxSearchPages = this.parseToInt (this.safeInteger (params, 'maxSearchPages', optionMaxPages));
                if (maxSearchPages < totalPages) {
                    totalPages = maxSearchPages;
                }
            }
            const remainingPages: number[] = [];
            for (let p = 2; p <= totalPages; p++) {
                remainingPages.push (p);
            }
            const restPromises: Promise<Dict>[] = [];
            for (let pi = 0; pi < remainingPages.length; pi++) {
                let pageRequest: Dict = { 'page': remainingPages[pi] };
                pageRequest = this.extend (this.extend (pageRequest, baseRequest), rest);
                restPromises.push (this.gammaPublicGetPublicSearch (pageRequest));
            }
            const restResponses: Dict[] = await Promise.all (restPromises);
            const allEvents: Dict[] = [];
            for (let fi = 0; fi < firstEvents.length; fi++) {
                allEvents.push (firstEvents[fi]);
            }
            for (let ri = 0; ri < restResponses.length; ri++) {
                const pageEvents: Dict[] = this.safeList (restResponses[ri], 'events', []);
                for (let ei = 0; ei < pageEvents.length; ei++) {
                    allEvents.push (pageEvents[ei]);
                }
            }
            for (let ei = 0; ei < allEvents.length; ei++) {
                const rawEvent = allEvents[ei];
                const eventId = this.safeString (rawEvent, 'id');
                if ((eventId !== undefined && eventId !== '') && !(eventId in seen)) {
                    seen[eventId] = true;
                    rawEvents.push (rawEvent);
                }
            }
        }
        return rawEvents;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#tagToSlug
     * @description converts a human-readable tag label into gamma's slug form, "Fed Rates" -> "fed-rates"; lowercase alphanumeric runs joined by single dashes, so a tag already in slug form passes through unchanged
     * @param {string} tag the tag label or slug
     * @returns {string} the gamma tag slug
     */
    tagToSlug (tag: string): string {
        const lower = tag.toLowerCase ();
        const allowed = 'abcdefghijklmnopqrstuvwxyz0123456789';
        const chars: string[] = this.stringToCharsArray (lower);
        let slug = '';
        let pendingSep = false;
        for (let i = 0; i < chars.length; i++) {
            const ch = chars[i];
            if (allowed.indexOf (ch) >= 0) {
                if (pendingSep && (slug !== '')) {
                    slug = slug + '-';
                }
                slug = slug + ch;
                pendingSep = false;
            } else {
                pendingSep = true;
            }
        }
        if (slug === '') {
            // a tag with no alphanumerics at all — pass it through so gamma just returns no match
            return lower;
        }
        return slug;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#fetchRawEventsList
     * @description fetches raw gamma event objects from the events listing endpoint, paginating in parallel
     * @see https://docs.polymarket.com/api-reference/events/list-events
     * @param {object} [params] extra exchange-specific parameters
     * @param {string} [params.status] 'active', 'closed' or 'all', defaults to options.defaultEventStatus
     * @param {int} [params.limit] max number of events to fetch (default options.fetchMarketsLimit); the listing is ordered by 24h volume so the most active markets come first
     * @returns {object[]} an array of raw gamma event objects
     */
    async fetchRawEventsList (params: Dict = {}, queries: string[] = [], requestedEventId: Str = undefined, requestedSlug: Str = undefined): Promise<Dict[]> {
        if ((requestedEventId !== undefined) || (requestedSlug !== undefined)) {
            // Direct lookups take precedence over a search or listing.
            const lookup: Dict = {};
            if (requestedEventId !== undefined) {
                lookup['id'] = requestedEventId;
            } else {
                lookup['slug'] = requestedSlug;
            }
            const response = await this.gammaPublicGetEvents (lookup);
            return this.parseGammaEvents (response);
        }
        const queriesLength = queries.length;
        if (queriesLength > 0) {
            return await this.fetchRawEventsBySearch (queries, params);
        }
        // gamma hard-caps each response at 100 events regardless of the requested limit, so the
        // page size must be that cap or pagination never advances (the > check below stays false)
        const pageSize = this.safeInteger (this.options, 'eventsPageSize', 100);
        // scope the listing: without a search query loadMarkets would otherwise dump every
        // active event (tens of thousands of markets). Cap to `limit` events (most-traded first).
        const limit = this.safeInteger (params, 'limit', this.safeInteger (this.options, 'fetchMarketsLimit', 200));
        const maxPages = Math.ceil (limit / pageSize);
        const status = this.safeString (params, 'status', this.safeString (this.options, 'defaultEventStatus', 'active'));
        // sort maps to the gamma `order` field; 'volume' is the default ranking
        const sort = this.safeString (params, 'sort');
        let order = 'volume';
        if (sort === 'liquidity') {
            order = 'liquidity';
        } else if (sort === 'newest') {
            order = 'startDate';
        }
        const rest = this.omit (params, [ 'status', 'limit', 'sort', 'searchIn', 'eventId', 'slug', 'query', 'queries', 'tags' ]);
        let baseRequest: Dict = { 'limit': pageSize, 'order': order, 'ascending': false };
        baseRequest = this.extend (baseRequest, rest);
        // push requested tags server-side (gamma accepts one tag_slug per request) so a tags-only
        // fetchEvents returns the tagged events rather than filtering the top-volume listing down
        // to nothing; multiple tags run one listing per tag, unioned and deduped by event id
        const requestedTags = this.safeList (params, 'tags', []);
        const requestedTagsLength = requestedTags.length;
        if (requestedTagsLength > 1) {
            const seen: Dict = {};
            const unioned: Dict[] = [];
            for (let ti = 0; ti < requestedTagsLength; ti++) {
                const singleTagParams: Dict = this.extend ({}, params);
                singleTagParams['tags'] = [ requestedTags[ti] ];
                const tagEvents: Dict[] = await this.fetchRawEventsList (singleTagParams);
                for (let ei = 0; ei < tagEvents.length; ei++) {
                    const rawEvent = tagEvents[ei];
                    const eventId = this.safeString (rawEvent, 'id');
                    if ((eventId !== undefined) && !(eventId in seen)) {
                        seen[eventId] = true;
                        unioned.push (rawEvent);
                    }
                }
            }
            return unioned;
        }
        if (requestedTagsLength > 0) {
            // gamma matches tag_slug case-insensitively but only in slug form ("fed-rates"),
            // so human-readable labels ("Fed Rates") must be slugified first
            baseRequest['tag_slug'] = this.tagToSlug (this.safeString (requestedTags, 0) as string);
        }
        if (status === 'active') {
            baseRequest['active'] = true;
            baseRequest['closed'] = false;
        } else if ((status === 'closed') || (status === 'inactive')) {
            baseRequest['active'] = false;
            baseRequest['closed'] = true;
        }
        // 'all' — no active/closed filter
        // fetch page 1 first; if full, fire remaining pages in parallel
        let firstPageRequest: Dict = { 'offset': 0 };
        firstPageRequest = this.extend (firstPageRequest, baseRequest);
        const firstPageResponse = await this.gammaPublicGetEvents (firstPageRequest);
        const firstPage: Dict[] = this.parseGammaEvents (firstPageResponse);
        const firstPageLength = firstPage.length;
        const allRawEvents: Dict[] = [];
        for (let fi = 0; fi < firstPageLength; fi++) {
            allRawEvents.push (firstPage[fi]);
        }
        if (firstPageLength >= pageSize) {
            const offsets: number[] = [];
            for (let p = 1; maxPages > p; p++) {
                offsets.push (p * pageSize);
            }
            const restPromises: Promise<List>[] = [];
            for (let oi = 0; oi < offsets.length; oi++) {
                let pageRequest: Dict = { 'offset': offsets[oi] };
                pageRequest = this.extend (pageRequest, baseRequest);
                restPromises.push (this.gammaPublicGetEvents (pageRequest));
            }
            const restPages: List = await Promise.all (restPromises);
            for (let ri = 0; ri < restPages.length; ri++) {
                const page = this.safeList (restPages, ri, []);
                const pageLength = page.length;
                for (let pi = 0; pi < pageLength; pi++) {
                    allRawEvents.push (page[pi]);
                }
            }
        }
        const allRawEventsLength = allRawEvents.length;
        if (allRawEventsLength > limit) {
            return this.arraySlice (allRawEvents, 0, limit);
        }
        return allRawEvents;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parseTakerFeeRate
     * @description reads a market's taker fee rate from gamma's feeSchedule
     * @see https://docs.polymarket.com/trading/fees
     * @param {object} market a raw gamma market
     * @returns {string} the feeRate in fee = shares * feeRate * price * (1 - price), '0' when the market charges no fee
     */
    parseTakerFeeRate (market: Dict): string {
        //
        //     {
        //         "feesEnabled": true,
        //         "feeSchedule": { "exponent": 1, "rate": 0.01, "takerOnly": true, "rebateRate": 0.2 },
        //         "feeType": "crypto_fees_v2"
        //     }
        //
        const feesEnabled = this.safeBool (market, 'feesEnabled', false);
        if (!feesEnabled) {
            return '0';
        }
        const feeSchedule = this.safeDict (market, 'feeSchedule', {});
        return this.safeString (feeSchedule, 'rate', '0');
    }

    /**
     * @method
     * @name polymarket#calculateFee
     * @description calculates the taker fee polymarket charges at match time: shares * feeRate * (price * (1 - price)) ^ exponent in USDC, rounded down to 5 decimals, makers are never charged
     * @see https://docs.polymarket.com/trading/fees
     * @param {string} symbol unified market or outcome
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount number of shares
     * @param {float} price the share price, between 0 and 1
     * @param {string} [takerOrMaker] 'taker' or 'maker'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a fee structure, rate is the market's feeRate, not a percentage of the cost
     */
    override calculateFee (symbol: string, type: string, side: string, amount: number, price: number, takerOrMaker = 'taker', params: Dict = {}): { type: string, currency: string, rate: number, cost: number } {
        // the fee follows the price curve and peaks at 0.5, so the base percentage-of-cost formula
        // does not apply, the feeRate comes from the market's feeSchedule
        let market: Dict = this.safeDict (this.markets, symbol, {});
        if (this.isEmpty (market)) {
            const outcomeObj = this.safeOutcome (symbol);
            market = this.safeDict (this.markets, this.safeString (outcomeObj, 'market'), {});
        }
        if (this.isEmpty (market)) {
            throw new BadSymbol (this.id + ' calculateFee() could not find a market for ' + symbol);
        }
        // a market order always takes liquidity
        const takerOrMakerResolved = (type === 'market') ? 'taker' : takerOrMaker;
        const info = this.safeDict (market, 'info', {});
        let rate = '0';
        if (takerOrMakerResolved === 'taker') {
            rate = this.parseTakerFeeRate (info);
        }
        // the schedule's exponent applies to the price component, every live market uses 1
        const feeSchedule = this.safeDict (info, 'feeSchedule', {});
        const exponent = this.safeInteger (feeSchedule, 'exponent', 1);
        const priceString = this.numberToString (price);
        const priceComponent = Precise.stringMul (priceString, Precise.stringSub ('1', priceString));
        let cost = Precise.stringMul (this.numberToString (amount), rate);
        for (let i = 0; i < exponent; i++) {
            cost = Precise.stringMul (cost, priceComponent);
        }
        // fees are charged in 5 decimals and anything below 0.00001 USDC rounds to zero, so the remainder is dropped
        cost = this.decimalToPrecision (cost, TRUNCATE, 5, DECIMAL_PLACES);
        return {
            'type': takerOrMakerResolved,
            'currency': 'USDC',
            'rate': this.parseNumber (rate),
            'cost': this.parseNumber (cost),
        };
    }

    parseEventToMarkets (event: Dict): Market[] {
        const eventSlug = this.safeString (event, 'slug', this.safeString (event, 'id'));
        const rawMarkets: Dict[] = this.safeList (event, 'markets', []);
        const result: Market[] = [];
        //
        // {
        //    "id":"604489",
        //    "question":"Will Trump visit China by October 31?",
        //    "conditionId":"0x3d69cc559693ee46ba58da16e43c4e75b8da67b99c2e9a9d2f72bb0222d0f137",
        //    "slug":"will-trump-visit-china-by-october-31",
        //    "resolutionSource":"",
        //    "endDate":"2025-10-31T00:00:00Z",
        //    "startDate":"2025-09-19T21:22:54.912576Z",
        //    "image":"https://polymarket-upload.s3.us-east-2.amazonaws.com/will-trump-visit-china-by-october-31-ujqWMja0Uizt.png",
        //    "icon":"https://polymarket-upload.s3.us-east-2.amazonaws.com/will-trump-visit-china-by-october-31-ujqWMja0Uizt.png",
        //    "description":"If U.S. President Donald Trump visits China by October 31, 2025, 11:59 PM ET, this market will resolve to \\""Yes\\"". Otherwise, this market will resolve to \\""No\\"".\\n\\nFor the purpose of this market, a \\""visit\\"" is defined as Trump physically entering the terrestrial or maritime territory of the listed country. Whether or not Trump enters the country's airspace during the timeframe of this market will have no bearing on a positive resolution.\\n\\nThe primary resolution source for this information will be official information from government of the United States of America, official information from Trump or released by his verified social media accounts (e.g. https://twitter.com/POTUS), however, a consensus of credible reporting will also be used.",
        //    "outcomes":"[\\""Yes\\"", \\""No\\""]",
        //    "outcomePrices":"[\\"0\\", \\"1\\"]",
        //    "volume":"549414.493468",
        //    "active":true,
        //    "closed":true,
        //    "marketMakerAddress":"",
        //    "createdAt":"2025-09-19T19:32:28.841694Z",
        //    "updatedAt":"2026-03-09T22:44:28.896812Z",
        //    "closedTime":"2025-11-01 06:28:08+00",
        //    "new":false,
        //    "featured":false,
        //    "submitted_by":"0x91430CaD2d3975766499717fA0D66A78D814E5c5",
        //    "archived":false,
        //    "resolvedBy":"0x65070BE91477460D8A7AeEb94ef92fe056C2f2A7",
        //    "restricted":true,
        //    "groupItemTitle":"October 31, 2025",
        //    "groupItemThreshold":"0",
        //    "questionID":"0x2dd49c70f01a5e7c687a9820d606ff0d85fb50199735928d52d98b3a57586969",
        //    "umaEndDate":"2025-11-01T06:28:08Z",
        //    "enableOrderBook":true,
        //    "orderPriceMinTickSize":"0.001",
        //    "orderMinSize":"5",
        //    "umaResolutionStatus":"resolved",
        //    "volumeNum":"549414.493468",
        //    "endDateIso":"2025-10-31",
        //    "startDateIso":"2025-09-19",
        //    "hasReviewedDates":true,
        //    "volume1wk":"121949.66579699998",
        //    "volume1mo":"535231.3545640002",
        //    "volume1yr":"549414.4934680002",
        //    "clobTokenIds":"[\\"45601394554497090173642354630373884477724604907691447337031201817815960365378\\", \\"102652665954921241745169157447280060113772926009745753029489061659654862632571\\"]",
        //    "umaBond":"500",
        //    "umaReward":"5",
        //    "volume1wkClob":"121949.66579699998",
        //    "volume1moClob":"535231.3545640002",
        //    "volume1yrClob":"549414.4934680002",
        //    "volumeClob":"549414.493468",
        //    "customLiveness":"0",
        //    "acceptingOrders":false,
        //    "negRisk":false,
        //    "negRiskRequestID":"",
        //    "ready":false,
        //    "funded":false,
        //    "acceptingOrdersTimestamp":"2025-09-19T21:22:32Z",
        //    "cyom":false,
        //    "pagerDutyNotificationEnabled":false,
        //    "approved":true,
        //    "rewardsMinSize":"100",
        //    "rewardsMaxSpread":"3.5",
        //    "spread":"0.001",
        //    "automaticallyResolved":true,
        //    "oneDayPriceChange":"-0.0005",
        //    "oneWeekPriceChange":"-0.007",
        //    "oneMonthPriceChange":"-0.011",
        //    "lastTradePrice":"1",
        //    "bestAsk":"0.001",
        //    "automaticallyActive":true,
        //    "clearBookOnStart":true,
        //    "seriesColor":"",
        //    "showGmpSeries":false,
        //    "showGmpOutcome":false,
        //    "manualActivation":false,
        //    "negRiskOther":false,
        //    "umaResolutionStatuses":"[\\""proposed\\""]",
        //    "pendingDeployment":false,
        //    "deploying":false,
        //    "deployingTimestamp":"2025-09-19T21:22:01.979023Z",
        //    "rfqEnabled":false,
        //    "holdingRewardsEnabled":false,
        //    "feesEnabled":false,
        //    "requiresTranslation":false,
        //    "feeType":null
        // }
        //
        for (let mi = 0; mi < rawMarkets.length; mi++) {
            const market = rawMarkets[mi];
            const conditionId = this.safeString (market, 'conditionId');
            const marketId = this.safeString (market, 'id');
            const marketSlug = this.safeString (market, 'slug', conditionId);
            const active = this.safeBool (market, 'active', false);
            const closed = this.safeBool (market, 'closed', false);
            // resolution: a closed/uma-resolved market settles each outcome price to 0 or 1
            const marketResolved = (closed) || (this.safeStringLower (market, 'umaResolutionStatus') === 'resolved');
            let resolvedOutcome: Str = undefined;
            // gamma exposes the order-book tick as orderPriceMinTickSize; minimumTickSize is the clob alias
            const tickSize = this.safeNumber2 (market, 'orderPriceMinTickSize', 'minimumTickSize', 0.01);
            // real per-market min order size (shares) and price tick — don't hardcode 1 / 0.01..0.99
            const orderMinSize = this.safeNumber (market, 'orderMinSize', 1);
            const takerFeeRate = this.parseTakerFeeRate (market);
            const priceMax = this.parseNumber (Precise.stringSub ('1', this.numberToString (tickSize)));
            const negRisk = this.safeBool (market, 'negRisk', false);
            const endDate = this.safeString (market, 'endDate', this.safeString (market, 'end_date_iso'));
            // Gamma API returns these arrays as JSON-encoded strings
            let outcomeLabels: string[] = [];
            let clobTokenIds: string[] = [];
            let outcomePrices: List = [];
            const parsedOutcomes = this.parseJson (this.safeString (market, 'outcomes', '[]'));
            const parsedTokenIds = this.parseJson (this.safeString (market, 'clobTokenIds', '[]'));
            const parsedPrices = this.parseJson (this.safeString (market, 'outcomePrices', '[]'));
            if (parsedOutcomes !== undefined) {
                outcomeLabels = parsedOutcomes;
            }
            if (parsedTokenIds !== undefined) {
                clobTokenIds = parsedTokenIds;
            }
            if (parsedPrices !== undefined) {
                outcomePrices = parsedPrices;
            }
            const outcomeLabelsLength = outcomeLabels.length;
            const clobTokenIdsLength = clobTokenIds.length;
            if (outcomeLabelsLength === 0 || clobTokenIdsLength === 0) {
                continue;
            }
            // Market outcome (no outcome suffix)
            const marketSymbol = this.slugToMarketSymbol (eventSlug, marketSlug);
            // Build outcomes array
            const outcomes: PredictionOutcome[] = [];
            for (let oi = 0; oi < outcomeLabels.length; oi++) {
                const outcomeLabel = this.safeString (outcomeLabels, oi);
                const clobTokenId = this.safeString (clobTokenIds, oi);
                const outcomePrice = this.safeNumber (outcomePrices, oi);
                if ((clobTokenId === undefined) || (clobTokenId === '')) {
                    continue;
                }
                const outcomeHandle = this.slugToOutcomeSymbol (eventSlug, marketSlug, outcomeLabel);
                let winnerRaw: Bool = undefined;
                let settleFractionRaw: Num = undefined;
                if (marketResolved && (outcomePrice !== undefined)) {
                    // a genuinely-settled polymarket outcome is at 1 (won) or 0 (lost). a market
                    // that is only closed-for-trading (not yet UMA-resolved) still has fractional
                    // prices — don't report a fractional mid as a final settleFraction; leave the
                    // outcome-level fields undefined until a decisive price exists
                    if (outcomePrice >= 0.99) {
                        winnerRaw = true;
                        settleFractionRaw = 1;
                        resolvedOutcome = outcomeHandle;
                    } else if (0.01 >= outcomePrice) {
                        winnerRaw = false;
                        settleFractionRaw = 0;
                    }
                }
                // effectively-final copies: Java emits the object literal below as an anonymous
                // inner class, which cannot capture a reassigned local
                const winner = winnerRaw;
                const settleFraction = settleFractionRaw;
                outcomes.push ({
                    'outcome': outcomeHandle,
                    'outcomeId': clobTokenId,
                    'market': marketSymbol,
                    'label': outcomeLabel,
                    'price': outcomePrice,
                    'active': (active) && (!closed),
                    'winner': winner,
                    'settleFraction': settleFraction,
                    // carry the order precision so createOrder needs no extra request
                    'precision': {
                        'amount': tickSize,
                        'price': tickSize,
                    },
                    'negRisk': negRisk,
                    'info': market,
                });
            }
            const baseId = (conditionId !== undefined) ? conditionId : marketId;
            const marketType = (outcomeLabelsLength > 2) ? 'categorical' : 'binary';
            // effectively-final copy for the market object literal below (reassigned in the loop)
            const marketResolvedOutcome = resolvedOutcome;
            const expiry = (endDate !== undefined && endDate !== '') ? this.parse8601 (endDate) : undefined;
            result.push ({
                'id': conditionId,
                'market': marketSymbol,
                'marketType': marketType,
                'executionModel': 'clob',
                'collateral': 'USDC',
                'base': 'USDC',
                'quote': 'USDC',
                'settle': undefined,
                'baseId': baseId,
                'quoteId': 'USDC',
                'settleId': undefined,
                'type': 'prediction',
                'spot': false,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'prediction': true,
                'active': (active) && (!closed),
                'resolved': marketResolved,
                'resolvedOutcome': marketResolvedOutcome,
                'contract': false,
                'linear': undefined,
                'inverse': undefined,
                'contractSize': undefined,
                'expiry': expiry,
                'expiryDatetime': endDate,
                'strike': undefined,
                'optionType': undefined,
                'taker': this.parseNumber (takerFeeRate),
                'maker': 0.0,
                'percentage': true,
                'tierBased': false,
                'feeSide': 'get',
                'precision': {
                    'amount': tickSize,
                    'price': tickSize,
                },
                'limits': {
                    'leverage': { 'min': 1, 'max': 1 },
                    'amount': { 'min': orderMinSize, 'max': undefined },
                    'price': { 'min': tickSize, 'max': priceMax },
                    'cost': { 'min': undefined, 'max': undefined },
                },
                'outcomes': outcomes,
                'info': market,
                'created': undefined,
            } as unknown as Market);
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#fetchOutcome
     * @description resolves a single outcome by its CLOB token id in one request, so a cache miss
     * (a bare token id, or a valid outcome on a market outside the top-volume cold cache) recovers
     * instead of throwing BadSymbol. an outcome HANDLE ("MARKET:LABEL") carries no token id, so it
     * falls back to the base bulk load
     * @param {string} outcomeSymbol the outcome token id or handle
     * @returns {object} the resolved outcome object
     */
    override async fetchOutcome (outcomeSymbol: string): Promise<Dict> {
        // a bare CLOB token id has no ':' (an outcome handle is always "MARKET:LABEL") and no
        // searchable words — outcomeSearchQuery returns undefined only for id-like inputs, so
        // word-bearing junk like 'BTC/USDT' skips the gamma by-id lookup (which 422s on
        // non-ids) and falls through to the search path and its local BadSymbol below.
        // absence must be `< 0` — the php transpiler maps that to `=== false`, while a literal
        // `=== -1` passes through and never matches mb_strpos's false return
        if ((outcomeSymbol.indexOf (':') < 0) && (this.outcomeSearchQuery (outcomeSymbol) === undefined)) {
            const response = await this.gammaPublicGetMarkets ({ 'clob_token_ids': outcomeSymbol });
            let rawMarkets: List = [];
            if (response !== undefined) {
                rawMarkets = response;
            }
            const rawMarketsLength = rawMarkets.length;
            if (rawMarketsLength > 0) {
                if (this.markets === undefined) {
                    this.markets = this.createSafeDictionary ();
                }
                const ccxtMarkets: Market[] = this.parseEventToMarkets ({ 'markets': rawMarkets });
                const ccxtMarketsLength = ccxtMarkets.length;
                for (let i = 0; i < ccxtMarketsLength; i++) {
                    const mkt = this.safeDict (ccxtMarkets, i);
                    if (mkt === undefined) {
                        throw new ExchangeError (this.id + ' fetchOutcome() could not resolve mkt');
                    }
                    this.markets[mkt['market']] = mkt;
                }
                this.populateOutcomes ();
                const resolved = this.safeDict (this.outcomes_by_id, outcomeSymbol);
                if (resolved !== undefined) {
                    return resolved;
                }
            }
        }
        return await super.fetchOutcome (outcomeSymbol);
    }

    /**
     * @ignore
     * @method
     * @name polymarket#fetchOutcomes
     * @description resolves several uncached outcomes at once — bare CLOB token ids are batched into gamma markets requests (repeated clob_token_ids params, 50 per request to keep the URL bounded); handle-shaped symbols fall back to the single fetch and its search path
     * @see https://docs.polymarket.com/api-reference/markets/list-markets
     * @param {string[]} outcomeSymbols outcome token ids or handles
     * @returns {object} the outcome cache
     */
    override async fetchOutcomes (outcomeSymbols: string[]): Promise<NullableDict> {
        const tokenIds: string[] = [];
        for (let i = 0; i < outcomeSymbols.length; i++) {
            const outcomeSymbol: string = this.safeString (outcomeSymbols, i, '');
            // only id-like symbols (no ':', no searchable words) belong in the by-id batch —
            // see the same gate in fetchOutcome. absence must be `< 0` — the php transpiler
            // maps that to `=== false`, while a literal `=== -1` passes through and never
            // matches mb_strpos's false return
            if ((outcomeSymbol.indexOf (':') < 0) && (this.outcomeSearchQuery (outcomeSymbol) === undefined)) {
                tokenIds.push (outcomeSymbol);
            }
        }
        const tokenIdsLength = tokenIds.length;
        if (tokenIdsLength > 0) {
            if (this.markets === undefined) {
                this.markets = this.createSafeDictionary ();
            }
            // token ids are ~78 chars each, so cap the batch to keep the URL under common limits
            const chunkSize = this.safeInteger (this.options, 'fetchOutcomesBatchSize', 50);
            let startIndex = 0;
            while (startIndex < tokenIdsLength) {
                let endIndex = this.parseToInt (this.sum (startIndex, chunkSize));
                if (endIndex > tokenIdsLength) {
                    endIndex = tokenIdsLength;
                }
                const chunk: string[] = [];
                for (let i = startIndex; i < endIndex; i++) {
                    const chunkId: string = this.safeString (tokenIds, i, '');
                    chunk.push (chunkId);
                }
                // gamma matches repeated clob_token_ids params — comma-joined ids are rejected
                // with a validation error, so the list rides through urlencodeWithArrayRepeat
                const response = await this.gammaPublicGetMarkets ({ 'clob_token_ids': chunk, 'limit': chunkSize });
                const rawMarkets = (response !== undefined) ? response : [];
                const ccxtMarkets: Market[] = this.parseEventToMarkets ({ 'markets': rawMarkets });
                for (let i = 0; i < ccxtMarkets.length; i++) {
                    const mkt = this.safeDict (ccxtMarkets, i);
                    if (mkt === undefined) {
                        throw new ExchangeError (this.id + ' fetchOutcomes() could not resolve mkt');
                    }
                    this.markets[mkt['market']] = mkt;
                }
                startIndex = this.sum (startIndex, chunkSize);
            }
            this.populateOutcomes ();
        }
        for (let i = 0; i < outcomeSymbols.length; i++) {
            const pendingSymbol: string = this.safeString (outcomeSymbols, i, '');
            if (!this.hasOutcome (pendingSymbol)) {
                await this.fetchOutcome (pendingSymbol);
            }
        }
        return this.outcomes;
    }

    /**
     * @method
     * @name polymarket#fetchTicker
     * @description fetches the current mid-price and best bid/ask for a single outcome token
     * @see https://docs.polymarket.com/api-reference/data/get-midpoint-price
     * @see https://docs.polymarket.com/api-reference/market-data/get-order-book
     * @see https://docs.polymarket.com/api-reference/data/get-last-trade-price
     * @param {string} outcome unified outcome like TRUMP_DANCE_TODAY_997:YES or an outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override async fetchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        const promises = [
            this.clobPublicGetMidpoint ({ 'token_id': tokenId }),
            this.clobPublicGetBook ({ 'token_id': tokenId }),
            this.clobPublicGetLastTradePrice ({ 'token_id': tokenId }),
        ];
        const [ midpointResponse, bookResponse, lastTradeResponse ] = await Promise.all (promises);
        const response = { 'midpoint': midpointResponse, 'book': bookResponse, 'lastTrade': lastTradeResponse };
        //
        //     {
        //         "midpoint": {
        //             "mid": "0.9985"
        //         },
        //         "book": {
        //             "market": "0x2d55f622bc12e23dc1f1bb4db8360c28c92155f9376bf73953c0756ee1387b2f",
        //             "asset_id": "16718041887881762329859205887704087070587186248220606272297433440108449709696",
        //             "timestamp": "1777344471023",
        //             "hash": "11aa0feabec970de83b04a2c0d50a7639e144f43",
        //             "bids": [
        //                 {
        //                     "price": "0.46",
        //                     "size": "100"
        //                 },
        //             ],
        //             "asks": [
        //                 {
        //                     "price": "0.46",
        //                     "size": "150"
        //                 },
        //             ],
        //             "min_order_size": "5",
        //             "tick_size": "0.001",
        //             "neg_risk": false,
        //             "last_trade_price": "0.998"
        //         },
        //         "lastTrade": {
        //             "price": "0.46",
        //             "side": "BUY"
        //         }
        //     }
        //
        return this.parsePredictionTicker (
            response,
            outcomeObj
        );
    }

    /**
     * @method
     * @name polymarket#fetchTickers
     * @description fetches tickers for multiple outcome tokens at once using the batched CLOB book, midpoint and last-trade-price endpoints (200 per request trio)
     * @see https://docs.polymarket.com/api-reference/market-data/get-order-books-request-body
     * @see https://docs.polymarket.com/api-reference/market-data/get-midpoint-prices-request-body
     * @see https://docs.polymarket.com/api-reference/data/get-last-trades-prices
     * @param {string[]} outcomes unified outcomes or outcome token ids — required: polymarket has no endpoint returning all tickers at once, so an unscoped call is not supported
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [prediction ticker structures](https://docs.ccxt.com/#/?id=prediction-ticker-structure) indexed by outcome
     */
    override async fetchTickers (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionTickers> {
        if (outcomes === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTickers() requires an outcomes argument — the venue has no all-tickers endpoint; pass the outcome handles or token ids to fetch (discover them via fetchEvents ())');
        }
        // batch-resolve the uncached outcomes (one gamma request per 50 token ids)
        await this.loadOutcomes (outcomes);
        const outcomesByTokenId: Dict = {};
        const tokenIds: string[] = [];
        for (let i = 0; i < outcomes.length; i++) {
            const outcomeObj = this.outcome (outcomes[i]);
            const tokenId = this.safeString (outcomeObj, 'outcomeId');
            if ((tokenId !== undefined) && !(tokenId in outcomesByTokenId)) {
                outcomesByTokenId[tokenId] = outcomeObj;
                tokenIds.push (tokenId);
            }
        }
        const chunkSize = this.safeInteger (this.options, 'fetchTickersBatchSize', 200);
        const result: PredictionTickers = {};
        const tokenIdsLength = tokenIds.length;
        let startIndex = 0;
        while (startIndex < tokenIdsLength) {
            let endIndex = this.parseToInt (this.sum (startIndex, chunkSize));
            if (endIndex > tokenIdsLength) {
                endIndex = tokenIdsLength;
            }
            const bookParams: Dict[] = [];
            for (let i = startIndex; i < endIndex; i++) {
                bookParams.push ({ 'token_id': this.safeString (tokenIds, i) });
            }
            const promises = [
                this.clobPublicPostBooks (bookParams),
                this.clobPublicPostMidpoints (bookParams),
                this.clobPublicPostLastTradesPrices (bookParams),
            ];
            const responses: List = await Promise.all (promises);
            const midpoints = responses[1];
            const books: Dict[] = this.safeList (responses, 0, []);
            const lastTradesByTokenId = this.indexBy (this.safeList (responses, 2, []), 'token_id');
            const booksLength = books.length;
            for (let i = 0; i < booksLength; i++) {
                const book = books[i];
                const tokenId = this.safeString (book, 'asset_id');
                if ((tokenId === undefined) || !(tokenId in outcomesByTokenId)) {
                    continue;
                }
                const outcomeObj = outcomesByTokenId[tokenId];
                const mid = this.safeString (midpoints, tokenId);
                const tickerInput: Dict = { 'midpoint': { 'mid': mid }, 'book': book, 'lastTrade': this.safeDict (lastTradesByTokenId, tokenId, {}) };
                const ticker = this.parsePredictionTicker (tickerInput, outcomeObj);
                const symbolKey = this.safeString (ticker, 'outcome', tokenId);
                result[symbolKey] = ticker;
            }
            startIndex = this.sum (startIndex, chunkSize);
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parsePredictionTicker
     * @description parses a combined midpoint + order book response into a unified ticker object
     * @param {object} ticker a dict with midpoint and book entries
     * @param {object} [market] the outcome object the ticker belongs to
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override parsePredictionTicker (ticker: Dict, market: Market = undefined): PredictionTicker {
        //
        //     {
        //         "midpoint": {
        //             "mid": "0.9985"
        //         },
        //         "book": {
        //             "market": "0x2d55f622bc12e23dc1f1bb4db8360c28c92155f9376bf73953c0756ee1387b2f",
        //             "asset_id": "16718041887881762329859205887704087070587186248220606272297433440108449709696",
        //             "timestamp": "1777344471023",
        //             "hash": "11aa0feabec970de83b04a2c0d50a7639e144f43",
        //             "bids": [
        //                 {
        //                     "price": "0.45",
        //                     "size": "100"
        //                 },
        //             ],
        //             "asks": [
        //                 {
        //                     "price": "0.46",
        //                     "size": "150"
        //                 },
        //             ],
        //             "min_order_size": "5",
        //             "tick_size": "0.001",
        //             "neg_risk": false,
        //             "last_trade_price": "0.998"
        //         },
        //         "lastTrade": {
        //             "price": "0.46",
        //             "side": "BUY"
        //         }
        //     }
        //
        const midpointData = this.safeDict (ticker, 'midpoint', {});
        const bookData = this.safeDict (ticker, 'book', {});
        const mid = this.safeNumber (midpointData, 'mid');
        const bids: List = this.safeList (bookData, 'bids', []);
        const asks: List = this.safeList (bookData, 'asks', []);
        const bidsLength = bids.length;
        const asksLength = asks.length;
        // the CLOB book endpoint returns levels sorted away from the touch (bids ascending, asks descending), so the best level is the last entry
        const bestBid = (bidsLength > 0) ? this.safeDict (bids, bidsLength - 1) : undefined;
        const bestAsk = (asksLength > 0) ? this.safeDict (asks, asksLength - 1) : undefined;
        // book.last_trade_price is market-level and denominated in whichever token traded last —
        // on the complementary token it is the OTHER side's price, so only the per-token
        // last-trade-price endpoint value is usable here; that endpoint reports "0" for a
        // never-traded token, which also falls back to the mid
        const lastTradeData = this.safeDict (ticker, 'lastTrade', {});
        let last = this.safeNumber (lastTradeData, 'price');
        if ((last === undefined) || (last === 0)) {
            last = mid;
        }
        const outcome = this.safeOutcomeSymbol (undefined, market);
        const timestamp = this.safeInteger (bookData, 'timestamp');
        let quoteVolume: Num = undefined;
        if (market !== undefined) {
            quoteVolume = this.safeNumber2 (this.safeDict (market, 'info'), 'volume24hr', 'volume');
        }
        return this.safePredictionTicker ({
            'outcome': outcome,
            'outcomeId': this.safeString (market, 'outcomeId'),
            'label': this.safeString (market, 'label'),
            'market': this.safeString (market, 'market'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': this.safeNumber (bestBid, 'price'),
            'bidVolume': this.safeNumber (bestBid, 'size'),
            'ask': this.safeNumber (bestAsk, 'price'),
            'askVolume': this.safeNumber (bestAsk, 'size'),
            'vwap': undefined,
            'open': undefined,
            // close must be the last TRADE price, not the midpoint — base safeTicker derives `last`
            // from `close` (safeString2('close','last')), so close:mid would clobber last with the mid.
            // the midpoint lives in `average`
            'close': last,
            'last': last,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': mid,
            'baseVolume': undefined,
            'quoteVolume': quoteVolume,
            'info': ticker,
        }, market);
    }

    /**
     * @method
     * @name polymarket#fetchOrderBook
     * @description fetches the CLOB order book for a single outcome token
     * @see https://docs.polymarket.com/api-reference/market-data/get-order-book
     * @param {string} outcome unified outcome or outcome token id
     * @param {int} [limit] not used by polymarket fetchOrderBook
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order book structure](https://docs.ccxt.com/#/?id=prediction-order-book-structure)
     */
    override async fetchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        const request: Dict = {
            'token_id': tokenId,
        };
        const response = await this.clobPublicGetBook (this.extend (request, params));
        //
        //     {
        //         "market": "0x42d42b30124ed2d93800358dfd1d48253114e4d58cff15cb765cd0c69956555f",
        //         "asset_id": "53471586309106256293075593293890793127405137223521910882276033765569397092350",
        //         "timestamp": "1777541385018",
        //         "hash": "bfb61f58dab4055d956eb5e758dbc9101c9a4e6c",
        //         "bids": [
        //             { "price": "0.001", "size": "3147.19" },
        //             { "price": "0.002", "size": "1432.11" }
        //         ],
        //         "asks": [
        //             { "price": "0.999", "size": "73.68" },
        //             { "price": "0.998", "size": "7" }
        //         ],
        //         "min_order_size": "5",
        //         "tick_size": "0.001",
        //         "neg_risk": false,
        //         "last_trade_price": "0.002"
        //     }
        //
        const timestamp = this.safeInteger (response, 'timestamp');
        const orderbook = this.parseOrderBook (response, this.safeOutcomeSymbol (outcome, outcomeObj), timestamp, 'bids', 'asks', 'price', 'size');
        return this.safePredictionOrderBook (orderbook, outcomeObj);
    }

    /**
     * @method
     * @name polymarket#fetchOHLCV
     * @description fetches price history ticks for a single outcome token and buckets them client-side into OHLCV candles, snapping tick timestamps to the candle boundary
     * @see https://docs.polymarket.com/api-reference/markets/get-prices-history
     * @param {string} outcome unified outcome or outcome token id
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum number of candles to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int[][]} a list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (outcome: string, timeframe = '1m', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        if (!(timeframe in this.timeframes)) {
            // hoisted keys list: chaining join onto Object.keys breaks the python transpiler
            const supportedKeys = Object.keys (this.timeframes);
            throw new BadRequest (this.id + ' fetchOHLCV() unsupported timeframe ' + timeframe + ', supported timeframes are ' + supportedKeys.join (', '));
        }
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        const fidelityMin = this.safeInteger (this.timeframes, timeframe, 1); // fidelity in minutes
        const nowS = this.seconds ();
        let startS = this.parseToInt (0);
        let endS = this.parseToInt (nowS);
        if (since !== undefined) {
            startS = this.parseToInt (since / 1000);
            if (limit !== undefined) {
                const endBound = this.parseToInt (this.sum (startS, limit * fidelityMin * 60));
                endS = (endBound < nowS) ? endBound : nowS;
            }
        } else {
            if (limit !== undefined) {
                startS = this.parseToInt (nowS - (limit * fidelityMin * 60));
            } else {
                startS = this.parseToInt (nowS - (100 * fidelityMin * 60));
            }
        }
        // the venue rejects startTs/endTs spans over 15 days ("interval is too long")
        // regardless of fidelity, so clamp the window to the cap: keep the requested
        // `since` anchor (oldest chunk first, consistent with since/limit paging),
        // or the most recent window when no `since` was given
        const maxWindow = this.safeInteger (this.options, 'maxPricesHistoryWindow', 1296000);
        if ((endS - startS) > maxWindow) {
            if (since !== undefined) {
                endS = this.parseToInt (this.sum (startS, maxWindow));
            } else {
                startS = this.parseToInt (endS - maxWindow);
            }
        }
        const request: Dict = {
            'market': tokenId,
            'fidelity': fidelityMin,
            'startTs': startS,
            'endTs': endS,
        };
        const response = await this.clobPublicGetPricesHistory (this.extend (request, params));
        //
        //     {
        //         "history": [
        //             { "t": "1776043119", "p": "0.265" },
        //         ]
        //     }
        //
        const history: List = this.safeList (response, 'history', []);
        // Client-side bucket aggregation: snap each tick to its candle boundary and
        // build open/high/low/close/volume. Assumes history is sorted ascending by time.
        const resolutionMs = fidelityMin * 60 * 1000;
        if (resolutionMs <= 0) {
            throw new BadRequest (this.id + ' fetchOHLCV() invalid timeframe resolution');
        }
        const buckets: Dict = {};
        for (let i = 0; i < history.length; i++) {
            const item = this.safeDict (history, i);
            const t = this.safeInteger (item, 't');
            const price = this.safeNumber (item, 'p');
            if ((t === undefined) || (price === undefined)) {
                continue;
            }
            const rawMs = t * 1000;
            const snappedMs = this.parseToInt (rawMs / resolutionMs) * resolutionMs;
            // the venue supplies no candle volume ({t, p} ticks only) — leave it undefined
            // rather than fabricating a 0, probing s/v in case the field ever appears
            let vol = this.safeNumber (item, 's');
            if (vol === undefined) {
                vol = this.safeNumber (item, 'v');
            }
            const bucketKey = snappedMs.toString ();
            if (!(bucketKey in buckets)) {
                buckets[bucketKey] = [ snappedMs, price, price, price, price, vol ];
            } else {
                const prevVol = this.safeNumber (buckets[bucketKey], 5);
                let candleVol: Num = prevVol;
                if (vol !== undefined) {
                    if (prevVol === undefined) {
                        candleVol = vol;
                    } else {
                        candleVol = this.sum (prevVol, vol);
                    }
                }
                const open = this.safeNumber (buckets[bucketKey], 1);
                let high: Num = price;
                const prevHigh = this.safeNumber (buckets[bucketKey], 2);
                if ((prevHigh !== undefined) && (price !== undefined) && (prevHigh > price)) {
                    high = prevHigh;
                }
                let low: Num = price;
                const prevLow = this.safeNumber (buckets[bucketKey], 3);
                if ((prevLow !== undefined) && (price !== undefined) && (price > prevLow)) {
                    low = prevLow;
                }
                // close is the last tick
                buckets[bucketKey] = [ snappedMs, open, high, low, price, candleVol ];
            }
        }
        const bucketKeys = Object.keys (buckets);
        const unsortedCandles: OHLCV[] = [];
        for (let i = 0; i < bucketKeys.length; i++) {
            unsortedCandles.push (buckets[bucketKeys[i]]);
        }
        const candles = this.sortBy (unsortedCandles, 0);
        const candlesLength = candles.length;
        if ((limit !== undefined) && (candlesLength > limit)) {
            return this.arraySlice (candles, -limit);
        }
        return candles;
    }

    override parseOHLCV (ohlcv: Dict, market: Market = undefined): OHLCV {
        // Unused: fetchOHLCV performs client-side bucket aggregation directly.
        //
        //     {
        //         "t": "1776043119",
        //         "p": "0.265"
        //     }
        //
        const price = this.safeNumber (ohlcv, 'p');
        return [ this.safeTimestamp (ohlcv, 't'), price, price, price, price, undefined ];
    }

    /**
     * @method
     * @name polymarket#fetchTime
     * @description fetches the current timestamp from the CLOB server
     * @see https://docs.polymarket.com/api-reference/data/get-server-time
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current server time in milliseconds
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.clobPublicGetTime (params);
        //
        //     1781273248
        //
        const result: Dict = { 'serverTime': response };
        return this.safeTimestamp (result, 'serverTime');
    }

    /**
     * @method
     * @name polymarket#fetchStatus
     * @description fetches the gamma API health status
     * @see https://docs.polymarket.com/api-reference/events/list-events
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [status structure](https://docs.ccxt.com/#/?id=exchange-status-structure)
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const response = await this.gammaPublicGetStatus (params);
        //
        //     OK
        //
        const ok = (response === 'OK') || (response === 'ok');
        const status = ok ? 'ok' : 'maintenance';
        return {
            'status': status,
            'updated': undefined,
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name polymarket#fetchOpenInterest
     * @description fetches the open interest of a prediction market outcome
     * @see https://docs.polymarket.com/api-reference/misc/get-open-interest
     * @param {string} outcome unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [open interest structure](https://docs.ccxt.com/#/?id=open-interest-structure)
     */
    override async fetchOpenInterest (outcome: string, params: Dict = {}): Promise<PredictionOpenInterest> {
        const outcomeObj = await this.loadOutcome (outcome);
        const outcomeInfo = this.safeDict (outcomeObj, 'info', {});
        const conditionId = this.safeString (outcomeInfo, 'conditionId');
        if (conditionId === undefined) {
            throw new BadRequest (this.id + ' fetchOpenInterest() requires outcome.info.conditionId for ' + outcome);
        }
        const request: Dict = { 'market': conditionId };
        const response = await this.dataPublicGetOi (this.extend (request, params));
        //
        //     [ { "market": "0x7976b8...92", "value": 4925662.470476 } ]
        //
        const first = this.safeDict (response, 0, {});
        return this.parsePredictionOpenInterest (first, outcomeObj);
    }

    override parsePredictionOpenInterest (interest: Dict, market: Market = undefined): PredictionOpenInterest {
        //
        //     { "market": "0x7976b8...92", "value": 4925662.470476 }
        //
        const openInterest: Dict = this.safeOpenInterest ({
            'symbol': this.safeOutcomeSymbol (undefined, market),
            'openInterestAmount': undefined,
            'openInterestValue': this.safeNumber (interest, 'value'),
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'info': interest,
        }, market);
        return this.extend (this.omit (openInterest, 'symbol'), {
            'outcome': this.safeOutcomeSymbol (undefined, market),
            'outcomeId': this.safeString (market, 'outcomeId'),
            'market': this.safeString (market, 'market'),
        });
    }

    /**
     * @method
     * @name polymarket#fetchTradingFee
     * @description fetches the current fee rates for a prediction market outcome from the market's feeSchedule, the taker rate is the feeRate in fee = shares * feeRate * price * (1 - price), makers are never charged
     * @see https://docs.polymarket.com/trading/fees
     * @see https://docs.polymarket.com/market-data/market-details#trading-fees
     * @param {string} outcome unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [fee structure](https://docs.ccxt.com/#/?id=fee-structure)
     */
    override async fetchTradingFee (outcome: string, params: Dict = {}): Promise<PredictionTradingFee> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        // the clob /fee-rate base_fee is a legacy base fee, not the rate charged at match time
        const request: Dict = { 'clob_token_ids': tokenId };
        const response = await this.gammaPublicGetMarkets (this.extend (request, params));
        //
        //     [
        //         {
        //             "conditionId": "0x7ad403c3508f8e3912940fd1a913f227591145ca0614074208e0b962d5fcc422",
        //             "feesEnabled": true,
        //             "feeSchedule": { "exponent": 1, "rate": 0.05, "takerOnly": true, "rebateRate": 0.25 },
        //             "feeType": "politics_elections_fees",
        //             ...
        //         }
        //     ]
        //
        let rawMarket: Dict = this.safeDict (response, 0, {});
        if (this.isEmpty (rawMarket)) {
            // gamma leaves closed markets out of this listing, so use the schedule the market was loaded with
            const market: Dict = this.safeDict (this.markets, this.safeString (outcomeObj, 'market'), {});
            rawMarket = this.safeDict (market, 'info', {});
        }
        if (this.isEmpty (rawMarket)) {
            throw new BadSymbol (this.id + ' fetchTradingFee() could not find the market of ' + outcome);
        }
        return {
            'info': rawMarket,
            'outcome': this.safeOutcomeSymbol (undefined, outcomeObj),
            'outcomeId': tokenId,
            'market': this.safeString (outcomeObj, 'market'),
            'maker': 0.0,
            'taker': this.parseNumber (this.parseTakerFeeRate (rawMarket)),
            'percentage': true,
            'tierBased': false,
        } as PredictionTradingFee;
    }

    /**
     * @method
     * @name polymarket#fetchTrades
     * @description fetches public trade history for a single outcome token from the data API
     * @see https://docs.polymarket.com/api-reference/core/get-trades-for-a-user-or-markets
     * @param {string} outcome unified outcome or outcome token id
     * @param {int} [since] not used by polymarket fetchTrades
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchTrades (outcome: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId', '');
        const outcomeInfo = this.safeDict (outcomeObj, 'info', {});
        const conditionId = this.safeString (outcomeInfo, 'conditionId');
        if (conditionId === undefined) {
            throw new BadRequest (this.id + ' fetchTrades() requires outcome.info.conditionId for an outcome ' + tokenId);
        }
        // the endpoint filters by market conditionId (which spans BOTH outcome tokens), then we narrow
        // to the requested token client-side below. applying the user's `limit` to this request and
        // THEN filtering can return 0 rows on an active outcome (if the top `limit` market trades are
        // all the other token). over-fetch a large page here; the user's `limit` is applied AFTER the
        // token filter by parsePredictionTrades
        const request: Dict = { 'market': conditionId };
        request['limit'] = this.safeInteger (this.options, 'tradesPageSize', 500);
        const response = await this.dataPublicGetTrades (this.extend (request, params));
        const rawTrades: Dict[] = this.parseTradeRows (response);
        const filteredTrades: Dict[] = [];
        for (let i = 0; i < rawTrades.length; i++) {
            const trade = rawTrades[i];
            const tradeAsset = this.safeString (trade, 'asset');
            if (tradeAsset === tokenId) {
                filteredTrades.push (trade);
            }
        }
        // the trades are already narrowed to this outcome by asset id above;
        // parsePredictionTrade resolves the outcome from each trade's asset id
        return this.parsePredictionTrades (filteredTrades, undefined, since, limit);
    }

    // The public API returns a bare list; CLOB trades can also be paginated under data.
    parseTradeRows (response: List | Dict): Dict[] {
        const rows: Dict[] = [];
        let items: Dict[] = [];
        if (Array.isArray (response)) {
            items = response;
        }
        const data = this.safeList (response, 'data', items);
        for (let i = 0; i < data.length; i++) {
            rows.push (this.safeDict (data, i, {}));
        }
        return rows;
    }

    /**
     * @method
     * @name polymarket#fetchMyTrades
     * @description fetches the authenticated user's trade history from the CLOB, optionally filtered by outcome token
     * @see https://docs.polymarket.com/api-reference/trade/get-trades
     * @param {string} [outcome] unified outcome or outcome token id
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        await this.loadApiCredentials ();
        const request: Dict = {};
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
            request['asset_id'] = this.safeString (outcomeObj, 'outcomeId');
        }
        const response = await this.clobPrivateGetDataTrades (this.extend (request, params));
        const rawTrades: Dict[] = this.parseTradeRows (response);
        return this.parsePredictionTrades (rawTrades, outcomeObj, since, limit);
    }

    /**
     * @method
     * @name polymarket#fetchOrderTrades
     * @description fetches all the trades made from a single order
     * @see https://docs.polymarket.com/api-reference/trade/get-trades
     * @param {string} id the order id
     * @param {string} [outcome] unified outcome or outcome token id to narrow the lookup
     * @param {int} [since] the earliest time in ms to fetch trades for
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchOrderTrades (id: string, outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        // the /data/trades endpoint has no order filter, so fetch the user's trades and keep
        // the ones where this order was the taker or one of the matched makers
        const trades: PredictionTrade[] = await this.fetchMyTrades (outcome, undefined, undefined, params);
        const result: PredictionTrade[] = [];
        for (let i = 0; i < trades.length; i++) {
            const trade = trades[i];
            const info = this.safeDict (trade, 'info', {});
            let belongs = (this.safeString (trade, 'order') === id) || (this.safeString (info, 'taker_order_id') === id);
            const makerOrders = this.safeList (info, 'maker_orders', []);
            for (let j = 0; j < makerOrders.length; j++) {
                const makerOrder = this.safeDict (makerOrders, j);
                if (this.safeString (makerOrder, 'order_id') === id) {
                    belongs = true;
                }
            }
            if (belongs) {
                result.push (trade);
            }
        }
        return this.filterBySinceLimit (result, since, limit) as PredictionTrade[];
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parsePredictionTrade
     * @description parses a raw data API trade object into a unified trade object
     * @param {object} trade the raw trade object
     * @param {object} [market] the outcome object the trade belongs to
     * @returns {object} a [prediction trade structure](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override parsePredictionTrade (trade: Dict, market: Market = undefined): PredictionTrade {
        // public data-api trades use 'asset'/'orderId'/'transactionHash'/'timestamp';
        // the private CLOB /data/trades use 'asset_id'/'taker_order_id'/'transaction_hash'/'match_time'
        const id = this.safeStringN (trade, [ 'transactionHash', 'transaction_hash', 'id' ]);
        let timestamp = this.safeIntegerProduct (trade, 'timestamp', 1000);
        if (timestamp === undefined) {
            timestamp = this.safeIntegerProduct (trade, 'match_time', 1000);
        }
        const price = this.safeNumber (trade, 'price');
        const amount = this.safeNumber (trade, 'size');
        const rawSide = this.safeStringLower (trade, 'side');
        let side: Str = undefined;
        if (rawSide === 'buy' || rawSide === 'sell') {
            side = rawSide;
        }
        const assetId = this.safeString2 (trade, 'asset', 'asset_id');
        let mkt: Market = undefined;
        if (market !== undefined) {
            mkt = market;
        } else {
            mkt = this.safeOutcome (assetId);
        }
        const outcome = this.safeOutcomeSymbol (undefined, mkt);
        const rawTakerOrMaker = this.safeStringLower (trade, 'trader_side');
        let takerOrMaker: Str = undefined;
        if (rawTakerOrMaker === 'taker' || rawTakerOrMaker === 'maker') {
            takerOrMaker = rawTakerOrMaker;
        }
        const feeRateBps = this.safeString (trade, 'fee_rate_bps');
        let fee: NullableDict = undefined;
        if (feeRateBps !== undefined) {
            fee = {
                'currency': 'USDC',
                'rate': this.parseNumber (Precise.stringDiv (feeRateBps, '10000')),
            };
        }
        return this.safePredictionTrade ({
            'id': id,
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': outcome,
            'outcomeId': assetId,
            'label': this.safeString (mkt, 'label'),
            'market': this.safeString (mkt, 'market'),
            'order': this.safeString2 (trade, 'orderId', 'taker_order_id'),
            'type': undefined,
            'side': side,
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': fee,
        }, mkt);
    }

    /**
     * @method
     * @name polymarket#fetchBalance
     * @description fetches the USDC collateral balance available for trading on the CLOB
     * @see https://docs.polymarket.com/api-reference/trade/get-balance-allowance
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.signatureType] 0=EOA, 1=POLY_PROXY, 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet); defaults to options.signatureType
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        await this.loadApiCredentials ();
        // the collateral balance is tied to the signature type / funder that holds the USDC
        const signatureType = this.safeInteger2 (params, 'signatureType', 'signature_type', this.safeInteger (this.options, 'signatureType', 3));
        const rest = this.omit (params, [ 'signatureType', 'signature_type' ]);
        const request: Dict = {
            'asset_type': 'COLLATERAL',
            'signature_type': signatureType,
        };
        const response = await this.clobPrivateGetBalanceAllowance (this.extend (request, rest));
        return this.parseBalance (response);
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parseBalance
     * @description parses a balance-allowance response into a balances object with a USDC entry
     * @param {object} response the raw balance-allowance response
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override parseBalance (response: Dict): Balances {
        const result: Dict = { 'info': response };
        // 'balance' is the raw USDC collateral in 6-decimal units (e.g. "8992211" = 8.992211 USDC)
        const raw = this.safeString (response, 'balance');
        let total: Num = undefined;
        if (raw !== undefined) {
            total = this.parseNumber (Precise.stringDiv (raw, '1000000'));
        }
        result['USDC'] = {
            'free': total,
            'used': undefined,
            'total': total,
        };
        return this.safeBalance (result);
    }

    /**
     * @method
     * @name polymarket#fetchPositions
     * @description fetches open outcome token positions for the wallet from the data API
     * @see https://docs.polymarket.com/api-reference/core/get-current-positions-for-a-user
     * @param {string[]} [outcomes] unified outcomes to filter by
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction position structures](https://docs.ccxt.com/#/?id=prediction-position-structure)
     */
    override async fetchPositions (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionPosition[]> {
        let outcomesLength = 0;
        if (outcomes !== undefined) {
            outcomesLength = outcomes.length;
            await this.loadOutcomes (outcomes);
        }
        // no bulk warm-up on the unfiltered path: the positions request is self-contained and
        // labels resolve cache-only via safeOutcome (raw token ids when the cache is cold)
        if (this.walletAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' walletAddress is required to fetchPositions');
        }
        const request = {
            'user': this.walletAddress,
        };
        const response = await this.dataPublicGetPositions (this.extend (request, params));
        const positions = this.safeList (response, 'data', []);
        // parse without the base outcome filter (it resolves standard markets, not outcome tokens),
        // then filter by the requested outcomes' token ids ourselves
        if (outcomesLength === 0) {
            return this.parsePredictionPositions (positions);
        }
        const parsed: PredictionPosition[] = this.parsePredictionPositions (positions);
        const wantedIds: Dict = {};
        if (outcomes === undefined) {
            throw new ExchangeError (this.id + ' fetchPositions() missing outcomes');
        }
        for (let i = 0; i < outcomes.length; i++) {
            const outcomeObj = this.outcome (outcomes[i]);
            const outcomeId: string = this.safeString (outcomeObj, 'outcomeId', '');
            wantedIds[outcomeId] = true;
        }
        const result: PredictionPosition[] = [];
        for (let i = 0; i < parsed.length; i++) {
            const position = parsed[i];
            const info = this.safeDict (position, 'info', {});
            const assetId = this.safeString (info, 'asset');
            if ((assetId !== undefined) && (assetId in wantedIds)) {
                result.push (position);
            }
        }
        return result as PredictionPosition[];
    }

    /**
     * @method
     * @name polymarket#fetchPosition
     * @description fetches the open position for a single outcome token
     * @see https://docs.polymarket.com/api-reference/core/get-current-positions-for-a-user
     * @param {string} outcome unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction position structure](https://docs.ccxt.com/#/?id=prediction-position-structure)
     */
    override async fetchPosition (outcome: string, params: Dict = {}): Promise<PredictionPosition> {
        const positions = await this.fetchPositions ([ outcome ], params);
        return this.safeDict (positions, 0) as PredictionPosition;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parsePredictionPosition
     * @description parses a raw data API position object into a unified position object
     * @param {object} position the raw position object
     * @param {object} [market] the outcome object the position belongs to
     * @returns {object} a [prediction position structure](https://docs.ccxt.com/#/?id=prediction-position-structure)
     */
    override parsePredictionPosition (position: Dict, market: Market = undefined): PredictionPosition {
        const tokenId = this.safeString (position, 'asset');
        const marketData = this.safeOutcome (tokenId, market);
        const size = this.safeNumber (position, 'size');
        const entryPrice = this.safeNumber (position, 'avgPrice');
        const curPrice = this.safeNumber (position, 'currentPrice');
        let notional: Num = undefined;
        if ((size !== undefined) && (curPrice !== undefined)) {
            notional = size * curPrice;
        }
        return this.safePredictionPosition ({
            'id': this.safeString (position, 'id'),
            // safe access: safeOutcome stubs (unknown assets) carry no 'event' key, and raw
            // bracket access on a missing key raises in Python/PHP
            'outcome': this.safeString (marketData, 'outcome'),
            'outcomeId': this.safeString (marketData, 'outcomeId'),
            'market': this.safeString (marketData, 'market'),
            'label': this.safeString (marketData, 'label'),
            'event': this.safeString (marketData, 'event'),
            'timestamp': undefined,
            'datetime': undefined,
            'contracts': size,
            'contractSize': 1,
            'side': 'long',
            'notional': notional,
            'leverage': 1,
            'unrealizedPnl': undefined,
            'realizedPnl': this.safeNumber (position, 'realizedPnl'),
            'collateral': undefined,
            'entryPrice': entryPrice,
            'markPrice': curPrice,
            'liquidationPrice': undefined,
            'hedged': false,
            'maintenanceMargin': undefined,
            'maintenanceMarginPercentage': undefined,
            'initialMargin': undefined,
            'initialMarginPercentage': undefined,
            'marginRatio': undefined,
            'marginMode': 'cross',
            'marginType': 'cross',
            'percentage': undefined,
            'info': position,
        });
    }

    /**
     * @method
     * @name polymarket#redeemPosition
     * @description claims a resolved position back to collateral (pUSD) through the gasless relayer
     * @see https://docs.polymarket.com/trading/positions/manage
     * @see https://docs.polymarket.com/api-spec/relayer-openapi.yaml
     * @param {string} [outcome] the outcome token id (or an already-loaded unified outcome) of the resolved position
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.conditionId] the market condition id (bytes32 hex) to redeem directly, instead of looking the position up
     * @param {boolean} [params.negRisk] whether params.conditionId is a negative-risk market, default false
     * @param {string} [params.version] the protocol of params.conditionId, 'v1' (default) or 'v2'
     * @param {boolean} [params.approve] also approve the redeeming contract for the wallet's outcome tokens in the same transaction, default false
     * @param {int} [params.signatureType] 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet); defaults to options.signatureType
     * @param {string} [params.funder] the wallet that holds the positions; defaults to options.funder or walletAddress
     * @returns {object} the relayer transaction: { info, id, status, conditionIds, skipped, remaining }
     */
    async redeemPosition (outcome: Str = undefined, params: Dict = {}): Promise<Dict> {
        const conditionId = this.safeString2 (params, 'conditionId', 'condition_id');
        if (conditionId !== undefined) {
            const rest = this.omit (params, [ 'conditionId', 'condition_id' ]);
            return await this.redeemPositions (undefined, this.extend (rest, { 'conditionIds': [ conditionId ] }));
        }
        if (outcome === undefined) {
            throw new ArgumentsRequired (this.id + ' redeemPosition() requires an outcome or a params.conditionId');
        }
        const result = await this.redeemPositions ([ outcome ], params);
        if (this.safeString (result, 'id') === undefined) {
            throw new BadRequest (this.id + ' redeemPosition() found nothing to claim for this outcome (the market is unresolved, the position lost, it was already redeemed, or it was skipped): ' + this.json (result));
        }
        return result;
    }

    /**
     * @method
     * @name polymarket#redeemPositions
     * @description claims every resolved winning position of the wallet back to collateral (pUSD) in one gasless relayer transaction
     * @see https://docs.polymarket.com/trading/positions/manage
     * @see https://docs.polymarket.com/api-reference/wallet/list-positions-for-a-user-or-market
     * @see https://docs.polymarket.com/api-spec/relayer-openapi.yaml
     * @param {string[]} [outcomes] outcome token ids (or already-loaded unified outcomes) to restrict the redemption to, default is every redeemable position
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string[]} [params.conditionIds] market condition ids (bytes32 hex) to redeem directly, instead of looking the positions up
     * @param {boolean} [params.negRisk] whether params.conditionIds are negative-risk markets, default false
     * @param {string} [params.version] the protocol of params.conditionIds, 'v1' (default) or 'v2'
     * @param {boolean} [params.approve] also approve the redeeming contract for the wallet's outcome tokens in the same transaction, default false
     * @param {int} [params.maxConditions] the most markets to redeem in this transaction, defaults to options.redeemBatchSize (20); skipped markets do not count towards it, and the markets not yet looked at are counted in the result's remaining
     * @param {int} [params.signatureType] 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet); defaults to options.signatureType
     * @param {string} [params.funder] the wallet that holds the positions; defaults to options.funder or walletAddress
     * @param {string} [params.metadata] a note stored with the relayer transaction
     * @returns {object} the relayer transaction: { info, id, status, conditionIds, skipped, remaining }
     */
    async redeemPositions (outcomes: Strings = undefined, params: Dict = {}): Promise<Dict> {
        if (this.privateKey === undefined) {
            throw new ArgumentsRequired (this.id + ' redeemPositions() requires a privateKey');
        }
        // the wallet that holds the positions: the deposit wallet or safe, not the signing key's address
        const holder = this.safeString2 (params, 'funder', 'maker', this.safeString (this.options, 'funder', this.walletAddress));
        if (holder === undefined) {
            throw new ArgumentsRequired (this.id + ' redeemPositions() requires a walletAddress');
        }
        const walletAddr = this.ethChecksumAddress (holder);
        const signatureType = this.safeInteger2 (params, 'signatureType', 'signature_type', this.safeInteger (this.options, 'signatureType', 3));
        // parseToInt: php types the value as float, and 3.0 !== 3 is true under strict comparison
        const sigType = this.parseToInt (signatureType);
        if ((sigType !== 3) && (sigType !== 2)) {
            throw new NotSupported (this.id + ' redeemPositions() supports deposit wallets (signatureType 3) and safe wallets (signatureType 2) only, an EOA or a legacy proxy wallet has to redeem on-chain');
        }
        const approve = this.safeBool (params, 'approve', false);
        const maxConditions = this.safeInteger (params, 'maxConditions', this.safeInteger (this.options, 'redeemBatchSize', 20));
        // typed lists filled by push: the typed transpilers lose the element type on a reassignment
        const directIds: string[] = this.safeList (params, 'conditionIds', []);
        const directIdsLength = directIds.length;
        const targets: Dict[] = [];
        const skipped: Dict[] = [];
        if (directIdsLength > 0) {
            const directNegRisk = this.safeBool (params, 'negRisk', false);
            const directVersion = this.safeString (params, 'version', 'v1');
            for (let i = 0; i < directIdsLength; i++) {
                targets.push ({ 'conditionId': directIds[i], 'negRisk': directNegRisk, 'version': directVersion });
            }
        } else {
            const found = await this.fetchRedeemableConditions (holder, outcomes);
            const foundTargets: Dict[] = this.safeList (found, 'targets', []);
            for (let i = 0; i < foundTargets.length; i++) {
                targets.push (foundTargets[i]);
            }
            const foundSkipped: Dict[] = this.safeList (found, 'skipped', []);
            for (let i = 0; i < foundSkipped.length; i++) {
                skipped.push (foundSkipped[i]);
            }
        }
        const targetsLength = targets.length;
        const calls: List = [];
        const submitted: string[] = [];
        // the cap counts markets that are actually redeemed: a skipped market does not use up a slot.
        // examined is how many targets were looked at, so the rest is what a later call still has to do
        let examined = 0;
        for (let i = 0; i < targetsLength; i++) {
            const submittedCount = submitted.length;
            if (submittedCount >= maxConditions) {
                break;
            }
            examined = this.sum (examined, 1);
            const target = targets[i];
            const targetId: string = this.safeString (target, 'conditionId', '');
            if (this.safeString (target, 'version') === 'v2') {
                // a protocol v2 redemption names the exact token amount, read from the chain
                const v2Calls: List = await this.buildRedeemCallsV2 (targetId, walletAddr);
                const v2CallsLength = v2Calls.length;
                if (v2CallsLength === 0) {
                    skipped.push ({ 'conditionId': targetId, 'reason': 'the wallet holds no tokens of this market' });
                    continue;
                }
                if (approve) {
                    // the router moves the wallet's positions out of the position manager
                    const v2Approval = this.buildApprovalCall (this.safeString (this.options, 'positionManager', ''), this.safeString (this.options, 'protocolV2Router', ''));
                    calls.push (v2Approval);
                }
                for (let j = 0; j < v2CallsLength; j++) {
                    const v2Call = this.safeDict (v2Calls, j, {});
                    calls.push (v2Call);
                }
            } else {
                let adapterKey = 'ctfCollateralAdapter';
                if (this.safeBool (target, 'negRisk', false)) {
                    adapterKey = 'negRiskCtfCollateralAdapter';
                }
                const adapterAddr: string = this.safeString (this.options, adapterKey, '');
                if (approve) {
                    // the adapter moves the wallet's outcome tokens out of the conditional tokens contract
                    const v1Approval = this.buildApprovalCall (this.safeString (this.options, 'conditionalTokensAddress', ''), adapterAddr);
                    calls.push (v1Approval);
                }
                const v1Call = this.buildRedeemCall (targetId, adapterAddr);
                calls.push (v1Call);
            }
            submitted.push (targetId);
        }
        const submittedLength = submitted.length;
        const remaining = targetsLength - examined;
        if (submittedLength === 0) {
            return {
                'info': undefined,
                'id': undefined,
                'status': undefined,
                'conditionIds': submitted,
                'skipped': skipped,
                'remaining': remaining,
            };
        }
        const response = await this.submitRelayerCalls (calls, walletAddr, sigType, 'Redeem positions', params);
        //
        //     { "transactionID": "0190b317-a1d3-7bec-9b91-eeb6dcd3a620", "state": "STATE_NEW" }
        //
        return {
            'info': response,
            'id': this.safeString (response, 'transactionID'),
            'status': this.safeString (response, 'state'),
            'conditionIds': submitted,
            'skipped': skipped,
            'remaining': remaining,
        };
    }

    /**
     * @ignore
     * @method
     * @name polymarket#submitRelayerCalls
     * @description signs a batch of contract calls for the wallet and submits it to the gasless relayer
     * @see https://docs.polymarket.com/api-spec/relayer-openapi.yaml
     * @param {object[]} calls a list of { target, value, data } calls
     * @param {string} walletAddr the wallet (deposit wallet or safe) that executes the calls
     * @param {int} sigType 3 for a deposit wallet, 2 for a safe
     * @param {string} defaultMetadata the note stored with the relayer transaction unless params.metadata is set
     * @param {object} [params] extra parameters: nonce, deadline, metadata
     * @returns {object} the raw relayer response
     */
    async submitRelayerCalls (calls: List, walletAddr: string, sigType: Int, defaultMetadata: string, params: Dict = {}): Promise<Dict> {
        const signerAddr = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
        const relayerType = (sigType === 3) ? 'WALLET' : 'SAFE';
        let nonceValue = this.safeInteger (params, 'nonce');
        if (nonceValue === undefined) {
            const executeParams = await this.relayerPublicGetV1AccountTransactionsParams ({ 'address': signerAddr, 'type': relayerType });
            nonceValue = this.safeInteger (executeParams, 'nonce');
        }
        if (nonceValue === undefined) {
            throw new ExchangeError (this.id + ' could not read the wallet nonce from the relayer');
        }
        const metadata = this.safeString (params, 'metadata', defaultMetadata);
        const zeroAddress = '0x0000000000000000000000000000000000000000';
        let request: Dict = {};
        if (sigType === 3) {
            const deadlineValue = this.safeInteger (params, 'deadline', this.sum (this.seconds (), 600));
            request = {
                'type': relayerType,
                'from': signerAddr,
                'to': this.safeString (this.options, 'depositWalletFactory'),
                'nonce': nonceValue.toString (),
                'signature': this.signDepositWalletBatch (walletAddr, calls, nonceValue, deadlineValue),
                'metadata': metadata,
                'depositWalletParams': {
                    'depositWallet': walletAddr,
                    'deadline': deadlineValue.toString (),
                    'calls': calls,
                },
            };
        } else {
            // a safe runs one call directly, several through a MultiSend delegatecall
            const callsLength = calls.length;
            const firstCall = this.safeDict (calls, 0, {});
            let safeTo = this.safeString (firstCall, 'target') as string;
            let safeData = this.safeString (firstCall, 'data') as string;
            let safeOperation = 0;
            if (callsLength > 1) {
                safeTo = this.safeString (this.options, 'safeMultiSend') as string;
                safeData = this.encodeSafeMultiSend (calls);
                safeOperation = 1;
            }
            request = {
                'type': relayerType,
                'from': signerAddr,
                'to': safeTo,
                'proxyWallet': walletAddr,
                'data': safeData,
                'nonce': nonceValue.toString (),
                'signature': this.signSafeTransaction (walletAddr, safeTo, safeData, safeOperation, nonceValue),
                'signatureParams': {
                    'gasPrice': '0',
                    'operation': safeOperation.toString (),
                    'safeTxnGas': '0',
                    'baseGas': '0',
                    'gasToken': zeroAddress,
                    'refundReceiver': zeroAddress,
                },
                'metadata': metadata,
            };
        }
        const response = await this.relayerPrivatePostSubmit (request);
        return response;
    }

    /**
     * @method
     * @name polymarket#deposit
     * @description deposits collateral (pUSD) from the polymarket wallet into the perps account of the same key. this is an on-chain call of the perps deposit contract, signed by the privateKey and sent through the gasless relayer
     * @see https://docs.polymarket.com/perps/fund-your-account
     * @see https://docs.polymarket.com/api-spec/relayer-openapi.yaml
     * @param {string} code the collateral currency code, polymarket only moves pUSD
     * @param {float} amount the amount to deposit
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {boolean} [params.approve] also approve the deposit contract for exactly this amount of collateral in the same transaction, default false
     * @param {int} [params.signatureType] 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet); defaults to options.signatureType
     * @param {string} [params.funder] the wallet that holds the collateral; defaults to options.funder or walletAddress
     * @param {string} [params.metadata] a note stored with the relayer transaction
     * @returns {object} a [transaction structure](https://docs.ccxt.com/#/?id=transaction-structure)
     */
    async deposit (code: string, amount: number, params: Dict = {}): Promise<Transaction> {
        if (this.privateKey === undefined) {
            throw new ArgumentsRequired (this.id + ' deposit() requires a privateKey');
        }
        const holder = this.safeString2 (params, 'funder', 'maker', this.safeString (this.options, 'funder', this.walletAddress));
        if (holder === undefined) {
            throw new ArgumentsRequired (this.id + ' deposit() requires a walletAddress');
        }
        const walletAddr = this.ethChecksumAddress (holder);
        const signatureType = this.safeInteger2 (params, 'signatureType', 'signature_type', this.safeInteger (this.options, 'signatureType', 3));
        // parseToInt: php types the value as float, and 3.0 !== 3 is true under strict comparison
        const sigType = this.parseToInt (signatureType);
        if ((sigType !== 3) && (sigType !== 2)) {
            throw new NotSupported (this.id + ' deposit() supports deposit wallets (signatureType 3) and safe wallets (signatureType 2) only, an EOA or a legacy proxy wallet has to deposit on-chain');
        }
        // the contract takes raw base units of the collateral token (6 decimals)
        const precised = this.decimalToPrecision (this.numberToString (amount), TRUNCATE, 6, DECIMAL_PLACES);
        const baseUnits = this.parseToInt (Precise.stringMul (precised, '1000000'));
        if (baseUnits <= 0) {
            throw new BadRequest (this.id + ' deposit() amount must be greater than zero');
        }
        const amountWord = this.intToAbiWord (baseUnits);
        const signerAddr = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
        const tokenAddr = this.safeString (this.options, 'collateralAddress') as string;
        const depositContract = this.safeString (this.options, 'perpsDepositContract') as string;
        const calls: List = [];
        if (this.safeBool (params, 'approve', false)) {
            // approve(address spender, uint256 amount) on the collateral token
            calls.push ({
                'target': tokenAddr,
                'value': '0',
                'data': '0x095ea7b3' + this.hexToAbiWord (depositContract) + amountWord,
            });
        }
        // deposit(address token, uint256 amount, address to): credits the perps account of the signing key
        calls.push ({
            'target': depositContract,
            'value': '0',
            'data': '0xf45346dc' + this.hexToAbiWord (tokenAddr) + amountWord + this.hexToAbiWord (signerAddr),
        });
        const response = await this.submitRelayerCalls (calls, walletAddr, sigType, 'Deposit to perps', params);
        //
        //     { "transactionID": "01a24f34-216d-77a7-b731-4cc03bd9f27a", "transactionHash": "0xf427...", "state": "STATE_EXECUTED" }
        //
        const timestamp = this.milliseconds ();
        return {
            'info': response,
            'id': this.safeString (response, 'transactionID'),
            'txid': this.safeString (response, 'transactionHash'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'network': undefined,
            'address': undefined,
            'addressTo': signerAddr,
            'addressFrom': walletAddr,
            'tag': undefined,
            'tagTo': undefined,
            'tagFrom': undefined,
            'type': 'deposit',
            'amount': this.parseNumber (precised),
            'currency': code,
            'status': 'pending',
            'updated': undefined,
            'comment': undefined,
            'internal': false,
            'fee': undefined,
        } as Transaction;
    }

    /**
     * @method
     * @name polymarket#transfer
     * @description transfers collateral (pUSD) from the perps account of the privateKey to another perps account, the request is signed by the privateKey
     * @see https://docs.polymarket.com/perps/fund-your-account
     * @param {string} code the collateral currency code, polymarket only moves pUSD
     * @param {float} amount the amount to transfer
     * @param {string} fromAccount not used by polymarket.transfer, the collateral always leaves the perps account of the privateKey
     * @param {string} toAccount the main address of the receiving perps account
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.label] a reconciliation label, up to 64 bytes
     * @returns {object} a [transfer structure](https://docs.ccxt.com/#/?id=transfer-structure)
     */
    override async transfer (code: string, amount: number, fromAccount: string, toAccount: string, params: Dict = {}): Promise<TransferEntry> {
        if (this.privateKey === undefined) {
            throw new ArgumentsRequired (this.id + ' transfer() requires a privateKey');
        }
        if (toAccount === undefined) {
            throw new ArgumentsRequired (this.id + ' transfer() requires the address of the receiving account as toAccount');
        }
        const ownerAddr = this.ethGetAddressFromPrivateKey (this.privateKey);
        if (toAccount.toLowerCase () === ownerAddr.toLowerCase ()) {
            throw new BadRequest (this.id + ' transfer() cannot send collateral to the account it comes from');
        }
        const tokenAddr = this.safeString (this.options, 'collateralAddress');
        // the amount travels decimalized, truncated to the token precision
        const precised = this.decimalToPrecision (this.numberToString (amount), TRUNCATE, 6, DECIMAL_PLACES);
        // the perps api signs operations as an EIP-712 Op over the keccak hash of the msgpack-encoded
        // positional operation; the label is not part of the signed operation
        const signable = [ 'internalTransfer', [ ownerAddr, tokenAddr, precised, toAccount ] ];
        const dataHash = this.hashMessage (this.packb (signable));
        const opTimestamp = this.safeInteger (params, 'ts', this.milliseconds ());
        const opSalt = this.safeInteger (params, 'salt', this.randNumber (9));
        const opDomain: Dict = {
            'name': 'Polymarket',
            'version': '1',
            'chainId': this.safeInteger (this.options, 'chainId', 137),
        };
        const opTypes: Dict = {
            'Op': [
                { 'name': 'data', 'type': 'bytes32' },
                { 'name': 'salt', 'type': 'uint64' },
                { 'name': 'ts', 'type': 'uint64' },
            ],
        };
        const opMessage: Dict = {
            'data': dataHash,
            'salt': opSalt,
            'ts': opTimestamp,
        };
        const encoded = this.ethEncodeStructuredData (opDomain, opTypes, opMessage);
        const sig = this.signMessage (encoded, this.privateKey);
        const opSignature = '0x' + this.remove0xPrefix (sig['r']) + this.remove0xPrefix (sig['s']) + this.intToBase16 (sig['v']);
        const request: Dict = {
            'op': {
                'type': 'internalTransfer',
                'args': {
                    'account': ownerAddr,
                    'token': tokenAddr,
                    'amount': precised,
                    'to': toAccount,
                },
            },
            'sig': opSignature.toLowerCase (),
            'salt': opSalt,
            'ts': opTimestamp,
        };
        const label = this.safeString (params, 'label');
        if (label !== undefined) {
            request['label'] = label;
        }
        const response = await this.perpsPublicPostAccountInternalTransfer (request);
        //
        //     { "status": "ok", "transfer_id": 123 }
        //
        return {
            'info': response,
            'id': this.safeString (response, 'transfer_id'),
            'timestamp': opTimestamp,
            'datetime': this.iso8601 (opTimestamp),
            'currency': code,
            'amount': this.parseNumber (precised),
            'fromAccount': ownerAddr,
            'toAccount': toAccount,
            'status': 'ok',
        };
    }

    /**
     * @ignore
     * @method
     * @name polymarket#fetchRedeemableConditions
     * @description lists the resolved markets where the wallet holds a position that pays out
     * @see https://docs.polymarket.com/api-reference/wallet/list-positions-for-a-user-or-market
     * @param {string} holder the wallet that holds the positions
     * @param {string[]} [outcomes] outcome token ids (or already-loaded unified outcomes) to restrict the list to
     * @returns {object} { targets: [ { conditionId, negRisk } ], skipped: [ { conditionId, reason } ] }
     */
    async fetchRedeemableConditions (holder: string, outcomes: Strings = undefined): Promise<Dict> {
        const wantedIds: Dict = {};
        let filterByOutcome = false;
        if (outcomes !== undefined) {
            const outcomesLength = outcomes.length;
            filterByOutcome = outcomesLength > 0;
            for (let i = 0; i < outcomesLength; i++) {
                const wanted = outcomes[i];
                // gamma only lists closed markets on request, so a resolved outcome that is not in the
                // cache cannot be loaded by its unified name: a bare token id is taken as it is
                if (!this.hasOutcome (wanted) && (wanted.indexOf (':') < 0)) {
                    wantedIds[wanted] = true;
                } else {
                    const outcomeObj = await this.loadOutcome (wanted);
                    const wantedId = this.safeString (outcomeObj, 'outcomeId', '') as string;
                    wantedIds[wantedId] = true;
                }
            }
        }
        const request: Dict = {
            'user': holder,
            'status': 'REDEEMABLE',
            'limit': 500,
        };
        const negRiskById: Dict = {};
        const conditionIds: string[] = [];
        const maxPages = this.safeInteger (this.options, 'redeemMaxPages', 10);
        for (let i = 0; i < maxPages; i++) {
            const response = await this.dataPublicGetV2Positions (request);
            //
            //     {
            //         "data": [
            //             {
            //                 "proxy_wallet": "0x0346afae2603313d2bbee96b628536c8cbe352a5",
            //                 "token_id": "82817987717838060565598545003612915467411907641028160465593544124037866683611",
            //                 "condition_id": "0x76e7094eb23ada51bcd63dda84a344c8729edda41a62f09f289ba1c170434cf8",
            //                 "current_size": 99.954,
            //                 "current_price": 0.0,
            //                 "current_value": 0.0,
            //                 "status": "REDEEMABLE",
            //                 "redeemable": true,
            //                 "negative_risk": true,
            //                 "outcome": "No",
            //                 "outcome_index": 1
            //             }
            //         ],
            //         "pagination": { "limit": 500, "offset": 0, "has_more": false, "next_cursor": null }
            //     }
            //
            const rows = this.safeList (response, 'data', []);
            for (let j = 0; j < rows.length; j++) {
                const row = this.safeDict (rows, j, {});
                const tokenId = this.safeString (row, 'token_id', '') as string;
                if (filterByOutcome && !(tokenId in wantedIds)) {
                    continue;
                }
                // the losing side of a resolved market is listed as redeemable too, but pays nothing
                const payout = this.safeNumber (row, 'current_value', 0) as number;
                const rowConditionId = this.safeString (row, 'condition_id');
                if ((payout <= 0) || (rowConditionId === undefined) || (rowConditionId in negRiskById)) {
                    continue;
                }
                negRiskById[rowConditionId] = this.safeBool (row, 'negative_risk', false);
                conditionIds.push (rowConditionId);
            }
            const pagination = this.safeDict (response, 'pagination', {});
            const nextCursor = this.safeString (pagination, 'next_cursor');
            if ((nextCursor === undefined) || (nextCursor === '')) {
                break;
            }
            request['cursor'] = nextCursor;
        }
        // the position rows do not say which protocol a market lives on, gamma does
        const versions: Dict = {};
        const conditionIdsLength = conditionIds.length;
        const chunkSize = this.safeInteger (this.options, 'redeemLookupBatchSize', 20);
        let startIndex = 0;
        while (startIndex < conditionIdsLength) {
            let endIndex = this.parseToInt (this.sum (startIndex, chunkSize));
            if (endIndex > conditionIdsLength) {
                endIndex = conditionIdsLength;
            }
            const chunk: string[] = [];
            for (let i = startIndex; i < endIndex; i++) {
                const chunkId: string = this.safeString (conditionIds, i, '');
                chunk.push (chunkId);
            }
            // 'true' as a string: the repeat encoder capitalizes booleans under the C# base
            const rawMarkets = await this.gammaPublicGetMarkets ({ 'condition_ids': chunk, 'closed': 'true', 'limit': chunkSize });
            const marketsWrap: Dict = { 'markets': rawMarkets };
            const marketsList: Dict[] = this.safeList (marketsWrap, 'markets', []);
            for (let i = 0; i < marketsList.length; i++) {
                const rawMarket = marketsList[i];
                const rawConditionId: string = this.safeString (rawMarket, 'conditionId', '');
                versions[rawConditionId] = this.safeString (rawMarket, 'version');
            }
            startIndex = this.sum (startIndex, chunkSize);
        }
        const targets: Dict[] = [];
        const skipped: Dict[] = [];
        for (let i = 0; i < conditionIdsLength; i++) {
            const foundId = conditionIds[i];
            const version = this.safeString (versions, foundId);
            if ((version === 'v1') || (version === 'v2')) {
                targets.push ({ 'conditionId': foundId, 'negRisk': negRiskById[foundId], 'version': version });
            } else {
                skipped.push ({ 'conditionId': foundId, 'reason': 'unknown market version' });
            }
        }
        return {
            'targets': targets,
            'skipped': skipped,
        };
    }

    /**
     * @ignore
     * @method
     * @name polymarket#buildApprovalCall
     * @description builds the setApprovalForAll(address operator, bool approved) call that lets a polymarket contract move the wallet's tokens
     * @param {string} tokenContract the ERC-1155 contract that holds the tokens
     * @param {string} operatorAddr the contract to approve
     * @returns {object} a { target, value, data } call
     */
    buildApprovalCall (tokenContract: string, operatorAddr: string): Dict {
        return {
            'target': tokenContract,
            'value': '0',
            'data': '0xa22cb465' + this.hexToAbiWord (operatorAddr) + this.intToAbiWord (1),
        };
    }

    /**
     * @ignore
     * @method
     * @name polymarket#buildRedeemCall
     * @description builds the contract call that redeems one resolved CTF market through its collateral adapter
     * @see https://docs.polymarket.com/migrate/polymarket-v2/contract-integrations
     * @param {string} conditionId the market condition id (bytes32 hex)
     * @param {string} adapterAddr the collateral adapter of the market, the negative-risk one for a negative-risk market
     * @returns {object} a { target, value, data } call
     */
    buildRedeemCall (conditionId: string, adapterAddr: string): Dict {
        const conditionWord: string = this.remove0xPrefix (conditionId).toLowerCase ();
        if ((conditionId.indexOf ('0x') !== 0) || (conditionWord.length !== 64)) {
            throw new BadRequest (this.id + ' redeemPositions() expects a bytes32 hex condition id, got ' + conditionId);
        }
        // redeemPositions(address collateralToken, bytes32 parentCollectionId, bytes32 conditionId, uint256[] indexSets)
        // with indexSets [1, 2]; the adapter redeems the wallet's whole balance and pays pUSD
        return {
            'target': adapterAddr,
            'value': '0',
            'data': '0x01b7037c' + this.hexToAbiWord (this.safeString (this.options, 'collateralAddress', '')) + this.intToAbiWord (0) + conditionWord + this.intToAbiWord (128) + this.intToAbiWord (2) + this.intToAbiWord (1) + this.intToAbiWord (2),
        };
    }

    /**
     * @ignore
     * @method
     * @name polymarket#buildRedeemCallsV2
     * @description builds the contract calls that redeem one resolved protocol v2 market through the router, one call per outcome the wallet holds
     * @see https://docs.polymarket.com/migrate/polymarket-v2/contract-integrations
     * @param {string} conditionId the market condition id as gamma and the data api give it (a bytes31 id in a bytes32 hex word)
     * @param {string} holder the wallet that holds the positions
     * @returns {object[]} a list of { target, value, data } calls, empty when the wallet holds nothing
     */
    async buildRedeemCallsV2 (conditionId: string, holder: string): Promise<List> {
        const conditionWord: string = this.remove0xPrefix (conditionId).toLowerCase ();
        if ((conditionId.indexOf ('0x') !== 0) || (conditionWord.length !== 64) || (conditionWord.slice (62) !== '00')) {
            throw new BadRequest (this.id + ' redeemPositions() expects a protocol v2 condition id (a bytes32 hex word ending in 00), got ' + conditionId);
        }
        // a position id is the condition id with the outcome index (0 = yes, 1 = no) in its last byte
        const idPrefix = conditionWord.slice (0, 62);
        const holderWord = this.hexToAbiWord (holder);
        const manager = this.safeString (this.options, 'positionManager') as string;
        const router = this.safeString (this.options, 'protocolV2Router') as string;
        // balanceOfBatch(address[] accounts, uint256[] ids) for both outcomes of the market
        const balanceCall = '0x4e1273f4' + this.intToAbiWord (64) + this.intToAbiWord (160) + this.intToAbiWord (2) + holderWord + holderWord + this.intToAbiWord (2) + idPrefix + '00' + idPrefix + '01';
        const response = await this.rpcPublicPostCall ({
            'jsonrpc': '2.0',
            'id': 1,
            'method': 'eth_call',
            'params': [ { 'to': manager, 'data': balanceCall }, 'latest' ],
        });
        //
        //     { "id": 1, "jsonrpc": "2.0", "result": "0x" + offset word + length word + balance of yes + balance of no }
        //
        const resultHex: string = this.remove0xPrefix (this.safeString (response, 'result', '') as string);
        if (resultHex.length !== 256) {
            throw new ExchangeError (this.id + ' redeemPositions() could not read the position balances from the Polygon node: ' + this.json (response));
        }
        const zeroWord = this.intToAbiWord (0);
        // the last two words are the balances; slices start at 0 or run to the end, the only
        // forms that mean the same in every target language
        const balancesHex = resultHex.slice (128);
        const yesBalanceWord: string = balancesHex.slice (0, 64);
        const noBalanceWord: string = balancesHex.slice (64);
        const redeemCalls: List = [];
        // redeem(bytes31 conditionId, uint256 outcomeIndex, uint256 amount), one call per outcome held
        if (yesBalanceWord !== zeroWord) {
            redeemCalls.push ({
                'target': router,
                'value': '0',
                'data': '0xd217a3cc' + conditionWord + this.intToAbiWord (0) + yesBalanceWord,
            });
        }
        if (noBalanceWord !== zeroWord) {
            redeemCalls.push ({
                'target': router,
                'value': '0',
                'data': '0xd217a3cc' + conditionWord + this.intToAbiWord (1) + noBalanceWord,
            });
        }
        return redeemCalls;
    }

    hexToAbiWord (hexValue: string): string {
        // left-pads a hex value (an address or a number already in hex) to one 32-byte abi word
        const cleaned = this.remove0xPrefix (hexValue).toLowerCase ();
        return cleaned.padStart (64, '0');
    }

    intToAbiWord (value: Int): string {
        const hexValue: string = this.intToBase16 (value);
        return this.hexToAbiWord (hexValue);
    }

    keccakHex (hexData: string): string {
        return this.hash (this.base16ToBinary (hexData), keccak, 'hex');
    }

    signDigest (digestHex: string, vOffset: Int): string {
        const sig = this.signHash ('0x' + digestHex, this.privateKey);
        const signature = '0x' + this.remove0xPrefix (sig['r']) + this.remove0xPrefix (sig['s']) + this.intToBase16 (this.sum (sig['v'], vOffset));
        return signature.toLowerCase ();
    }

    signDepositWalletBatch (walletAddr: string, calls: List, nonceValue: Int, deadlineValue: Int): string {
        // EIP-712 signature of the deposit wallet owner over a batch of calls. the struct is hashed
        // by hand from hex words, a nested struct array is not portable across the language codecs.
        // the type hashes are keccak256 of these type strings, precomputed:
        //   Call(address target,uint256 value,bytes data)
        //   Batch(address wallet,uint256 nonce,uint256 deadline,Call[] calls)Call(address target,uint256 value,bytes data)
        //   EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)
        // and the domain is { name: "DepositWallet", version: "1", chainId, verifyingContract: the wallet }
        const callTypeHash = '84fa2cf05cd88e992eae77e851af68a4ee278dcff6ef504e487a55b3baadfbe5';
        const batchTypeHash = '712ef66e8362c387e862cabf0923c209db0fa24cfc97d25eccba7c86f3ee1dd3';
        const domainTypeHash = '8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f';
        const nameHash = 'd682b529a17cda19aa275f3a050608f9e9401fadd1b0d233d81519972295828b';
        const versionHash = 'c89efdaa54c0f20c7adf612882df0950f5a951637e0307cdcb4c672f298b8bc6';
        let callHashes = '';
        for (let i = 0; i < calls.length; i++) {
            const call = this.safeDict (calls, i, {});
            const callDataHash = this.keccakHex (this.remove0xPrefix (this.safeString (call, 'data') as string));
            callHashes = callHashes + this.keccakHex (callTypeHash + this.hexToAbiWord (this.safeString (call, 'target') as string) + this.intToAbiWord (0) + callDataHash);
        }
        const structHash = this.keccakHex (batchTypeHash + this.hexToAbiWord (walletAddr) + this.intToAbiWord (nonceValue) + this.intToAbiWord (deadlineValue) + this.keccakHex (callHashes));
        const chainIdValue = this.safeInteger (this.options, 'chainId', 137);
        const domainSeparator = this.keccakHex (domainTypeHash + nameHash + versionHash + this.intToAbiWord (chainIdValue) + this.hexToAbiWord (walletAddr));
        return this.signDigest (this.keccakHex ('1901' + domainSeparator + structHash), 0);
    }

    signSafeTransaction (safeAddr: string, toAddr: string, callData: string, operationValue: Int, nonceValue: Int): string {
        // Safe transaction signature of the safe owner: the EIP-712 SafeTx digest is signed as an
        // eth_sign message (prefixed), which the safe marks by a v of 31/32 instead of 27/28.
        // the type hashes are keccak256 of these type strings, precomputed:
        //   EIP712Domain(uint256 chainId,address verifyingContract)
        //   SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)
        const domainTypeHash = '47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218';
        const safeTxTypeHash = 'bb8310d486368db6bd6f849402fdd73ad53d316b5a4b2644ad6efe0f941286d8';
        const zeroWord = this.intToAbiWord (0);
        // value, safeTxGas, baseGas, gasPrice, gasToken and refundReceiver are all zero
        const structHash = this.keccakHex (safeTxTypeHash + this.hexToAbiWord (toAddr) + zeroWord + this.keccakHex (this.remove0xPrefix (callData)) + this.intToAbiWord (operationValue) + zeroWord + zeroWord + zeroWord + zeroWord + zeroWord + this.intToAbiWord (nonceValue));
        const chainIdValue = this.safeInteger (this.options, 'chainId', 137);
        const domainSeparator = this.keccakHex (domainTypeHash + this.intToAbiWord (chainIdValue) + this.hexToAbiWord (safeAddr));
        const digest = this.keccakHex ('1901' + domainSeparator + structHash);
        // 0x19 + "Ethereum Signed Message:\n32" in hex
        const messagePrefix = '19457468657265756d205369676e6564204d6573736167653a0a3332';
        return this.signDigest (this.keccakHex (messagePrefix + digest), 4);
    }

    encodeSafeMultiSend (calls: List): string {
        // multiSend(bytes transactions): each transaction is packed as
        // uint8 operation (0 = call) | address to | uint256 value | uint256 dataLength | data
        let packed: string = '';
        for (let i = 0; i < calls.length; i++) {
            const call = this.safeDict (calls, i, {});
            const callData: string = this.remove0xPrefix (this.safeString (call, 'data') as string);
            const callTarget = this.remove0xPrefix (this.safeString (call, 'target') as string).toLowerCase ();
            const callDataBytes = this.parseToInt (callData.length / 2);
            packed = packed + '00' + callTarget + this.intToAbiWord (0) + this.intToAbiWord (callDataBytes) + callData;
        }
        const packedBytes = this.parseToInt (packed.length / 2);
        // the bytes argument is right-padded to a whole number of 32-byte words (64 hex characters each)
        const wordCount = this.parseToInt ((packedBytes + 31) / 32);
        const missingBytes = (wordCount * 32) - packedBytes;
        // appended one zero byte at a time: padEnd / a computed padStart are not available in every target language
        for (let i = 0; i < missingBytes; i++) {
            packed = packed + '00';
        }
        return '0x8d80ff0a' + this.intToAbiWord (32) + this.intToAbiWord (packedBytes) + packed;
    }

    /**
     * @method
     * @name polymarket#fetchOpenOrders
     * @description fetches open resting orders for the authenticated user, optionally filtered by outcome token
     * @see https://docs.polymarket.com/api-reference/trade/get-user-orders
     * @param {string} [outcome] unified outcome or outcome token id
     * @param {int} [since] not used by polymarket fetchOpenOrders
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async fetchOpenOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        await this.loadApiCredentials ();
        const request: Dict = {};
        let outcomeObj: Market = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
            request['asset_id'] = this.safeString (outcomeObj, 'outcomeId');
        }
        const response = await this.clobPrivateGetDataOrders (this.extend (request, params));
        const orders: Dict[] = this.safeList (response, 'data', []);
        return this.parsePredictionOrders (orders, outcomeObj, since, limit);
    }

    /**
     * @method
     * @name polymarket#fetchOrder
     * @description fetches a single order by id from the CLOB private data endpoint
     * @see https://docs.polymarket.com/api-reference/trade/get-single-order-by-id
     * @param {string} id the order id
     * @param {string} [outcome] unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    async fetchOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        // the request only needs the order id; the outcome is a labelling hint, so resolve it from
        // cache (no network) — fetchOrder stays a single request even on a cold cache.
        await this.loadApiCredentials ();
        const request: Dict = { 'id': id };
        const response = await this.clobPrivateGetDataOrderId (this.extend (request, params));
        return this.parsePredictionOrder (response);
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parsePredictionOrder
     * @description parses a raw CLOB order object into a unified order object
     * @param {object} order the raw order object
     * @param {object} [market] the outcome object the order belongs to
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override parsePredictionOrder (order: Dict, market: Market = undefined): PredictionOrder {
        //
        // {
        //     "errorMsg":"",
        //     "orderID":"0xdf6c53273ad44ab208323c8dde43f04304852c89d55df57efaca8e40caf2f363",
        //     "takingAmount":"",
        //     "makingAmount":"",
        //     "status":"live",
        //     "success":true
        // }
        // fetchOrder/fetchOpenOrders return 'id'; the createOrder POST response returns 'orderID'
        const id = this.safeString2 (order, 'id', 'orderID');
        const tokenId = this.safeString (order, 'asset_id');
        const mkt = this.safeOutcome (tokenId, market);
        // REST returns 'status'; the user-websocket order event carries lifecycle in 'type'
        const status = this.parseOrderStatus (this.safeString2 (order, 'status', 'type'));
        const side = this.safeStringLower (order, 'side');
        const price = this.safeNumber (order, 'price');
        const amount = this.safeNumber (order, 'original_size');
        const filled = this.safeNumber (order, 'size_matched', 0);
        const ts = this.safeIntegerProduct (order, 'created_at', 1000);
        return this.safePredictionOrder ({
            'id': id,
            'clientOrderId': undefined,
            'info': order,
            'timestamp': ts,
            'datetime': this.iso8601 (ts),
            'lastTradeTimestamp': undefined,
            'status': status,
            'outcome': this.safeString (mkt, 'outcome'),
            'outcomeId': this.safeString (mkt, 'outcomeId'),
            'label': this.safeString (mkt, 'label'),
            'market': this.safeString (mkt, 'market'),
            'type': 'limit', // polymarket CLOB orders are limit orders (the user-ws 'type' field is the lifecycle, used for status)
            'timeInForce': this.safeString (order, 'time_in_force', 'GTC'),
            'postOnly': this.safeBool (order, 'postOnly'),
            'side': side,
            'price': price,
            'stopPrice': undefined,
            'triggerPrice': undefined,
            'average': undefined,
            'amount': amount,
            'cost': undefined,
            'filled': filled,
            'remaining': undefined,
            'fee': undefined,
            'trades': [],
        }, mkt);
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parseOrderStatus
     * @description maps a polymarket order status string to the unified status vocabulary
     * @param {string} status the raw polymarket order status
     * @returns {string} a unified order status
     */
    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'live': 'open',
            'matched': 'closed',
            'cancelled': 'canceled',
            'delayed': 'open',
            // user-websocket order lifecycle ('type' field)
            'placement': 'open',
            'update': 'open',
            'cancellation': 'canceled',
        };
        // the REST data endpoints return upper-case statuses (LIVE, MATCHED, CANCELLED) while the
        // user websocket sends lower-case lifecycle types — lower-case before the lookup so both map
        const normalized = this.safeStringLower ({ 'status': status }, 'status');
        return this.safeString (statuses, normalized, normalized);
    }

    /**
     * @method
     * @name polymarket#createOrder
     * @description places a limit or market order on the CLOB for the given outcome token
     * @see https://docs.polymarket.com/api-reference/trade/post-a-new-order
     * @param {string} outcome unified outcome or outcome token id
     * @param {string} type 'market' or 'limit'; market orders default to FOK and, when no price is given, use the outcome's current price as the marketable reference
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how many outcome tokens to trade
     * @param {float} [price] the price per outcome token between 0 and 1; required for limit orders, defaults to the outcome's current price for market orders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.orderType] time-in-force override: 'GTC' (default for limit), 'FOK' (default for market), 'GTD' or 'FAK'
     * @param {int} [params.signatureType] 0=EOA, 1=POLY_PROXY, 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet); defaults to options.signatureType
     * @param {string} [params.funder] the wallet that holds the USDC collateral; defaults to options.funder or the signing address
     * @param {string} [params.tickSize] the market tick size ('0.1'/'0.01'/'0.001'/'0.0001'); read from the outcome when omitted
     * @param {bool} [params.negRisk] whether the market is a neg-risk market; read from the outcome when omitted
     * @param {string} [params.salt] order salt; defaults to a strictly-increasing millisecond value (pin it for idempotent retries)
     * @param {string} [params.timestamp] order timestamp; defaults to the current time in ms
     * @param {string} [params.expiration] unix-seconds expiration for GTD orders; defaults to '0' (no expiry)
     * @param {string} [params.builderCode] builder wallet address or full bytes32 builder code attached to the order for attribution (zero fee — tracking only); defaults to options.builder
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async createOrder (outcome: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<PredictionOrder> {
        await this.loadApiCredentials ();
        await this.loadOutcome (outcome);
        const built = this.buildClobOrderBody (outcome, type, side, amount, price, params);
        const response = await this.clobPrivatePostOrder (this.safeDict (built, 'body'));
        // request echo first so the response's real orderID/status/success win on overlap
        const enriched = this.extend (this.safeDict (built, 'request'), response);
        const order = this.parsePredictionOrder (enriched, this.safeDict (built, 'outcome') as Market);
        order['info'] = response;   // keep info the raw exchange response, not the request echo
        return order;
    }

    /**
     * @method
     * @name polymarket#createOrders
     * @description places multiple orders on the CLOB in a single batched request
     * @see https://docs.polymarket.com/api-reference/trade/post-orders
     * @param {object[]} orders a list of order requests, each an object with outcome, type, side, amount, price and optional params (same params as createOrder)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async createOrders (orders: PredictionOrderRequest[], params: Dict = {}): Promise<PredictionOrder[]> {
        await this.loadApiCredentials ();
        // buildClobOrderBody resolves outcomes synchronously from the cache, so batch-warm the
        // requested outcomes first (one gamma request for all uncached token ids)
        const orderOutcomes: string[] = [];
        for (let i = 0; i < orders.length; i++) {
            const o = this.safeDict (orders, i);
            const __oc = this.safeString (o, 'outcome');
            if (__oc !== undefined) {
                orderOutcomes.push (__oc);
            }
        }
        await this.loadOutcomes (orderOutcomes);
        const bodies: Dict[] = [];
        const outcomes: Dict[] = [];
        const requests: Dict[] = [];
        for (let i = 0; i < orders.length; i++) {
            const o = this.safeDict (orders, i);
            let orderParams = this.safeDict (o, 'params', {});
            if (this.safeString (orderParams, 'salt') === undefined) {
                // a distinct salt per order so two identical orders don't collide, within a batch or across calls
                const orderSalt = this.incrementingNonce (); // hoisted to a named local: nesting the &mut self call inside numberToString breaks the Rust borrow checker
                orderParams = this.extend (orderParams, { 'salt': this.numberToString (orderSalt) });
            }
            const built = this.buildClobOrderBody (this.safeString (o, 'outcome'), this.safeString (o, 'type'), this.safeString (o, 'side'), this.safeNumber (o, 'amount'), this.safeNumber (o, 'price'), orderParams);
            bodies.push (this.safeDict (built, 'body', {}));
            outcomes.push (this.safeDict (built, 'outcome', {}));
            requests.push (this.safeDict (built, 'request', {}));
        }
        const response: List = await this.clobPrivatePostOrders (bodies);
        const parsedOrders: Dict[] = this.parseClobOrderBatch (response, requests, outcomes);
        const result: PredictionOrder[] = [];
        for (let i = 0; i < parsedOrders.length; i++) {
            result.push (this.safeDict (parsedOrders, i) as PredictionOrder);
        }
        return result;
    }

    parseClobOrderBatch (response: List, requests: Dict[], outcomes: Dict[]): Dict[] {
        const result: Dict[] = [];
        if (Array.isArray (response)) {
            for (let i = 0; i < response.length; i++) {
                // request echo first so the response's real orderID/status win on overlap
                const rawItem = this.safeDict (response, i, {});
                const enriched = this.extend (this.safeDict (requests, i), rawItem);
                const parsedItem = this.parsePredictionOrder (enriched, this.safeDict (outcomes, i) as Market);
                parsedItem['info'] = rawItem;   // keep info the raw exchange response
                result.push (parsedItem);
            }
        } else {
            const single = this.extend ({}, this.safeDict (response, 0, {}));
            result.push (this.parsePredictionOrder (single));
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#buildClobOrderBody
     * @description builds and signs a single CLOB order request body (shared by createOrder and createOrders)
     * @returns {object} an object with 'body' (the signed order request) and 'outcome' (the resolved outcome)
     */
    buildClobOrderBody (outcome: Str, type: Str, side: Str, amount: Num, price: Num = undefined, params: Dict = {}): Dict {
        // pure builder, no network I/O — intentionally synchronous. a no-op async method
        // transpiles in php to a promise-typed wrapper around a body that returns a plain
        // dict, which throws a TypeError
        // outcome () validates the outcome against the loaded outcomes (built from events or markets)
        const outcomeObj = this.outcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId');
        const sideStr = (side as string).toUpperCase ();
        const isMarket = (type === 'market');
        // CCXT type (limit/market) maps to a polymarket time-in-force: limit -> GTC, market -> FOK.
        // native override: params.orderType (GTC, GTD, FOK or FAK)
        let orderTypeStr = this.safeStringUpper (params, 'orderType');
        if (orderTypeStr === undefined) {
            // otherwise map the unified `timeInForce` onto polymarket's orderType vocabulary
            const unifiedTif = this.safeStringUpper (params, 'timeInForce');
            if (unifiedTif === 'GTC') {
                orderTypeStr = 'GTC';
            } else if (unifiedTif === 'FOK') {
                orderTypeStr = 'FOK';
            } else if (unifiedTif === 'IOC') {
                orderTypeStr = 'FAK';   // fill-and-kill == immediate-or-cancel
            } else if (unifiedTif === 'GTD') {
                orderTypeStr = 'GTD';
            }
        }
        if (orderTypeStr === undefined) {
            orderTypeStr = isMarket ? 'FOK' : 'GTC';
        }
        let priceResolved: Num = price;
        if (priceResolved === undefined) {
            if (!isMarket) {
                throw new ArgumentsRequired (this.id + ' createOrder() requires a price for limit orders');
            }
            // market order without an explicit price: use the outcome's current price as the marketable reference
            priceResolved = this.safeNumber (outcomeObj, 'price');
            if (priceResolved === undefined) {
                throw new ArgumentsRequired (this.id + ' createOrder() could not determine a price from the outcome, pass an explicit price');
            }
        }
        // tick size + neg-risk flag drive the rounding and the verifying contract; both are read from the
        // outcome object (set in parseMarket) and can be overridden via params to keep requests deterministic
        const outcomePrecision = this.safeDict (outcomeObj, 'precision', {});
        const tickSize = this.safeString (params, 'tickSize', this.numberToString (this.safeNumber (outcomePrecision, 'price', 0.01)));
        const negRisk = this.safeBool (params, 'negRisk', this.safeBool (outcomeObj, 'negRisk', false));
        // maker-only: the CLOB rejects the order if it would immediately take
        const postOnly = this.safeBool (params, 'postOnly', false);
        // 0=EOA, 1=POLY_PROXY, 2=GNOSIS_SAFE, 3=POLY_1271 (deposit wallet, default); funder/maker holds the USDC
        const signatureType = this.safeInteger2 (params, 'signatureType', 'signature_type', this.safeInteger (this.options, 'signatureType', 3));
        // the signer/owner is the EOA behind the privateKey; the funder/maker is the proxy or deposit wallet (walletAddress)
        const eoa = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
        const funderAddress: string = this.safeString2 (params, 'funder', 'maker', this.safeString (this.options, 'funder', this.walletAddress));
        const funder = this.ethChecksumAddress (funderAddress);
        // the salt defaults to a strictly-increasing millisecond value and the timestamp to the current time; both can be pinned via params for idempotency
        const defaultSalt = this.incrementingNonce (); // hoisted to a named local: nesting the &mut self call inside numberToString breaks the Rust borrow checker
        const salt = this.safeString (params, 'salt', this.numberToString (defaultSalt));
        const timestamp = this.safeString (params, 'timestamp', this.numberToString (this.milliseconds ()));
        // GTD (good-til-date) orders need a unix-seconds expiration; 0 means no expiry
        const expiration = this.safeString (params, 'expiration', '0');
        // a market buy can be sized by USDC cost instead of shares (see createMarketBuyOrderWithCost)
        const cost = this.safeNumber (params, 'cost');
        const rest = this.omit (params, [ 'signatureType', 'signature_type', 'funder', 'maker', 'orderType', 'timeInForce', 'postOnly', 'tickSize', 'negRisk', 'salt', 'timestamp', 'expiration', 'cost', 'builder', 'builderCode' ]);
        const amounts = this.polymarketOrderRawAmounts (sideStr, amount, priceResolved, tickSize, cost);
        const makerAmount = this.safeString (amounts, 'makerAmount');
        const takerAmount = this.safeString (amounts, 'takerAmount');
        const sideInt = (sideStr === 'BUY') ? 0 : 1;
        const bytes32Zero = '0x0000000000000000000000000000000000000000000000000000000000000000';
        // builder attribution: the order's bytes32 builder field packs the builder fee (bps,
        // upper 12 bytes) and the builder wallet (lower 20 bytes); when options.builderFee is
        // false the fee bytes stay zeroed, so orders are attributed for statistics only and
        // the user is not charged; a full 32-byte builder code is passed through unchanged
        const builderRaw = this.safeStringLower2 (params, 'builder', 'builderCode', this.safeStringLower (this.options, 'builder'));
        let builderBytes32 = bytes32Zero;
        if (builderRaw !== undefined) {
            const builderHex: string = this.remove0xPrefix (builderRaw);
            if (builderHex.length <= 40) {
                const builderFeeEnabled = this.safeBool (this.options, 'builderFee', true);
                let feeRate = 0;
                if (builderFeeEnabled) {
                    feeRate = this.safeInteger (this.options, 'feeRate', 0);
                }
                let feeHex = this.intToBase16 (feeRate);
                feeHex = feeHex.padStart (24, '0');
                const addressHex = builderHex.padStart (40, '0');
                const packedHex = feeHex + addressHex;
                builderBytes32 = '0x' + packedHex;
            } else {
                const paddedHex = builderHex.padStart (64, '0');
                builderBytes32 = '0x' + paddedHex;
            }
        }
        // POLY_1271 (type 3): the order signer is the deposit wallet itself — the exchange calls
        // wallet.isValidSignature and the inner ERC-7739 domain's verifyingContract is the wallet (the EOA
        // still produces the signature and is checked on-chain as the wallet owner). Otherwise signer = EOA.
        const maker = funder;
        let signer: Str = eoa;
        if (signatureType === 3) {
            signer = funder;
        }
        const message: Dict = {
            'salt': salt,
            'maker': maker,
            'signer': signer,
            'tokenId': tokenId,
            'makerAmount': makerAmount,
            'takerAmount': takerAmount,
            'side': sideInt,
            'signatureType': signatureType,
            'timestamp': timestamp,
            'metadata': bytes32Zero,
            'builder': builderBytes32,
        };
        const exchangeV2 = this.safeString (this.options, 'exchangeAddress', '0xE111180000d2663C0091e4f400237545B87B996B');
        const negRiskExchangeV2 = this.safeString (this.options, 'negRiskExchangeAddress', '0xe2222d279d744050d28e00520010520000310F59');
        let exchangeAddress: Str = exchangeV2;
        if (negRisk) {
            exchangeAddress = negRiskExchangeV2;
        }
        const domainVersion = this.safeString (this.options, 'ctfExchangeVersion', '2');
        const signature = this.signClobOrder (message, exchangeAddress, domainVersion, signatureType);
        const owner = this.safeString (this.options, 'l2ApiKey', this.apiKey);
        const orderBody: Dict = {
            'deferExec': false,
            'postOnly': postOnly,
            'order': {
                'salt': this.parseToInt (salt),
                'maker': maker,
                'signer': signer,
                'taker': '0x0000000000000000000000000000000000000000',
                'tokenId': tokenId,
                'makerAmount': makerAmount,
                'takerAmount': takerAmount,
                'side': sideStr,
                'signatureType': signatureType,
                'timestamp': timestamp,
                'expiration': expiration,
                'metadata': bytes32Zero,
                'builder': builderBytes32,
                'signature': signature,
            },
            'owner': owner,
            'orderType': orderTypeStr,
        };
        // the CLOB create response only echoes {orderID, status}; carry the submitted terms
        // keyed as the fetchOrder response fields parsePredictionOrder reads, so createOrder can merge
        // them and return a fully-populated order instead of undefined side/price/amount
        const requestEcho: Dict = {
            'side': sideStr,
            'price': priceResolved,
            'asset_id': tokenId,
            'time_in_force': orderTypeStr,
            'postOnly': postOnly,
        };
        if (cost === undefined) {
            // a cost-sized market buy specifies spend, not shares — leave size to the fill
            requestEcho['original_size'] = amount;
        }
        return {
            // orderBody LAST so its authoritative fields (order/owner/orderType/postOnly/deferExec)
            // can't be clobbered by leftover params — a stray postOnly/orderType would otherwise
            // silently override the signed intent
            'body': this.extend (rest, orderBody),
            'outcome': outcomeObj,
            'request': requestEcho,
        };
    }

    /**
     * @method
     * @name polymarket#createMarketBuyOrderWithCost
     * @description places a market buy order sized by USDC cost (how much to spend) rather than shares
     * @see https://docs.polymarket.com/api-reference/trade/post-a-new-order
     * @param {string} outcome unified outcome or outcome token id
     * @param {float} cost the amount of USDC to spend
     * @param {object} [params] extra parameters specific to the exchange API endpoint (see createOrder)
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async createMarketBuyOrderWithCost (outcome: string, cost: number, params: Dict = {}): Promise<PredictionOrder> {
        const request = this.extend (params, { 'cost': cost });
        return await this.createOrder (outcome, 'market', 'buy', cost, undefined, request);
    }

    polymarketOrderRawAmounts (side: Str, size: Num, price: Num, tickSize: Str, cost: Num = undefined): Dict {
        const configs: Dict = {
            '0.1': { 'price': 1, 'size': 2, 'amount': 3 },
            '0.01': { 'price': 2, 'size': 2, 'amount': 4 },
            '0.001': { 'price': 3, 'size': 2, 'amount': 5 },
            '0.0001': { 'price': 4, 'size': 2, 'amount': 6 },
        };
        const cfg = this.safeDict (configs, tickSize, this.safeDict (configs, '0.01'));
        const priceDecimals = this.safeInteger (cfg, 'price');
        const sizeDecimals = this.safeInteger (cfg, 'size');
        const amountDecimals = this.safeInteger (cfg, 'amount');
        const priceStr = this.numberToString (price);
        const rawPrice = this.decimalToPrecision (priceStr, ROUND, priceDecimals, DECIMAL_PLACES);
        let makerRaw: Str = undefined;
        let takerRaw: Str = undefined;
        if ((cost !== undefined) && (side === 'BUY')) {
            // cost-sized market buy: maker pays `cost` USDC, taker receives cost/price shares.
            // truncate the shares so the implied price (cost/shares) stays >= the limit, otherwise
            // a marketable FOK would round just under the ask and fail to cross
            const costStr = this.numberToString (cost);
            makerRaw = this.decimalToPrecision (costStr, TRUNCATE, sizeDecimals, DECIMAL_PLACES);
            takerRaw = this.decimalToPrecision (Precise.stringDiv (makerRaw, rawPrice), TRUNCATE, amountDecimals, DECIMAL_PLACES);
        } else if (side === 'BUY') {
            const sizeStr = this.numberToString (size);
            takerRaw = this.decimalToPrecision (sizeStr, TRUNCATE, sizeDecimals, DECIMAL_PLACES);
            makerRaw = this.decimalToPrecision (Precise.stringMul (takerRaw, rawPrice), ROUND, amountDecimals, DECIMAL_PLACES);
        } else {
            const sizeStr = this.numberToString (size);
            makerRaw = this.decimalToPrecision (sizeStr, TRUNCATE, sizeDecimals, DECIMAL_PLACES);
            takerRaw = this.decimalToPrecision (Precise.stringMul (makerRaw, rawPrice), ROUND, amountDecimals, DECIMAL_PLACES);
        }
        // scale to collateral units (USDC has 6 decimals; shares are also scaled by 1e6)
        const makerAmount = this.decimalToPrecision (Precise.stringMul (makerRaw, '1000000'), TRUNCATE, 0, DECIMAL_PLACES);
        const takerAmount = this.decimalToPrecision (Precise.stringMul (takerRaw, '1000000'), TRUNCATE, 0, DECIMAL_PLACES);
        return {
            'makerAmount': makerAmount,
            'takerAmount': takerAmount,
        };
    }

    signClobOrder (message: Dict, exchangeAddress: string, domainVersion: string, sigType: number): string {
        // param is sigType, not signatureType: the php regex transpiler would rewrite the
        // substring "signatureType" inside the orderTypeString literal below into the local
        // var '$signatureType', corrupting the EIP-712 type hash
        // chainIdValue, not chainId: the php regex transpiler would rewrite the substring "chainId"
        // inside the 'EIP712Domain(...uint256 chainId,...)' literal below to the local var '$chainId',
        // corrupting the domain type hash
        const chainIdValue = this.safeInteger (this.options, 'chainId', 137);
        const domainName = this.safeString (this.options, 'ctfExchangeName', 'Polymarket CTF Exchange');
        const orderTypeString = 'Order(uint256 salt,address maker,address signer,uint256 tokenId,uint256 makerAmount,uint256 takerAmount,uint8 side,uint8 signatureType,uint256 timestamp,bytes32 metadata,bytes32 builder)';
        const orderStruct = [
            { 'name': 'salt', 'type': 'uint256' },
            { 'name': 'maker', 'type': 'address' },
            { 'name': 'signer', 'type': 'address' },
            { 'name': 'tokenId', 'type': 'uint256' },
            { 'name': 'makerAmount', 'type': 'uint256' },
            { 'name': 'takerAmount', 'type': 'uint256' },
            { 'name': 'side', 'type': 'uint8' },
            { 'name': 'signatureType', 'type': 'uint8' },
            { 'name': 'timestamp', 'type': 'uint256' },
            { 'name': 'metadata', 'type': 'bytes32' },
            { 'name': 'builder', 'type': 'bytes32' },
        ];
        const orderDomain: Dict = { 'name': domainName, 'version': domainVersion, 'chainId': chainIdValue, 'verifyingContract': exchangeAddress };
        // parseToInt: php types the number param as float, and 3.0 !== 3 (int) is true under
        // strict comparison, which would always wrongly select the EOA path
        if (this.parseToInt (sigType) !== 3) {
            // standard EOA EIP-712 order signature
            const encoded = this.ethEncodeStructuredData (orderDomain, { 'Order': orderStruct }, message);
            const eoaSig = this.signMessage (encoded, this.privateKey);
            // lowercase: intToBase16 emits uppercase hex in some target languages, but the
            // signature is case-insensitive bytes and the rest of the hex is lowercase
            const eoaSignature = '0x' + this.remove0xPrefix (this.safeString (eoaSig, 'r')) + this.remove0xPrefix (this.safeString (eoaSig, 's')) + this.intToBase16 (eoaSig['v']);
            return eoaSignature.toLowerCase ();
        }
        // POLY_1271 — ERC-7739 wrapped signature validated on-chain by the deposit wallet.
        // ethAbiEncode needs portable value types: bytes32 as binary, uint256 as bigint
        // raw hex/decimal strings encode in ethers/JS but throw in the python/php codecs
        const orderTypeHash = this.hash (this.encode (orderTypeString), keccak, 'binary');
        const contentsData = this.ethAbiEncode (
            [ 'bytes32', 'uint256', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint8', 'uint8', 'uint256', 'bytes32', 'bytes32' ],
            [ orderTypeHash, this.convertToBigInt (message['salt']), message['maker'], message['signer'], this.convertToBigInt (message['tokenId']), this.convertToBigInt (message['makerAmount']), this.convertToBigInt (message['takerAmount']), message['side'], message['signatureType'], this.convertToBigInt (message['timestamp']), this.base16ToBinary (this.remove0xPrefix (message['metadata'])), this.base16ToBinary (this.remove0xPrefix (message['builder'])) ]
        );
        const contentsHash = '0x' + this.hash (contentsData, keccak, 'hex');
        const domainTypeHash = this.hash (this.encode ('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'), keccak, 'binary');
        const nameHash = this.hash (this.encode (domainName), keccak, 'binary');
        const versionHash = this.hash (this.encode (domainVersion), keccak, 'binary');
        const appDomainData = this.ethAbiEncode (
            [ 'bytes32', 'bytes32', 'bytes32', 'uint256', 'address' ],
            [ domainTypeHash, nameHash, versionHash, this.convertToBigInt (this.numberToString (chainIdValue)), exchangeAddress ]
        );
        const appDomainSep = '0x' + this.hash (appDomainData, keccak, 'hex');
        const typedDataSignStruct = [
            { 'name': 'contents', 'type': 'Order' },
            { 'name': 'name', 'type': 'string' },
            { 'name': 'version', 'type': 'string' },
            { 'name': 'chainId', 'type': 'uint256' },
            { 'name': 'verifyingContract', 'type': 'address' },
            { 'name': 'salt', 'type': 'bytes32' },
        ];
        const bytes32Zero = '0x0000000000000000000000000000000000000000000000000000000000000000';
        const innerValue: Dict = {
            'contents': message,
            'name': 'DepositWallet',
            'version': '1',
            'chainId': chainIdValue,
            'verifyingContract': message['signer'],
            'salt': bytes32Zero,
        };
        const innerEncoded = this.ethEncodeStructuredData (orderDomain, { 'TypedDataSign': typedDataSignStruct, 'Order': orderStruct }, innerValue);
        const innerSigObj = this.signMessage (innerEncoded, this.privateKey);
        const innerSig = this.remove0xPrefix (this.safeString (innerSigObj, 'r')) + this.remove0xPrefix (this.safeString (innerSigObj, 's')) + this.intToBase16 (innerSigObj['v']);
        // innerSig(65) || appDomainSep(32) || contentsHash(32) || contentsType || uint16_BE(len)
        // orderTypeString.length is used inline (not via a `const n = str.length;` statement) so the
        // php transpiler emits strlen() — the standalone statement form wrongly becomes count() (array)
        const ctLenHex = this.intToBase16 (orderTypeString.length);
        // assign before padStart so the PHP transpiler's str_pad regex (which only matches a
        // simple identifier) picks it up instead of leaking a padStart() function call
        const lenHex = ctLenHex.padStart (4, '0');
        const orderTypeStringHex = this.binaryToBase16 (this.encode (orderTypeString));
        const wrappedSignature = '0x' + innerSig + this.remove0xPrefix (appDomainSep) + this.remove0xPrefix (contentsHash) + orderTypeStringHex + lenHex;
        // lowercase for byte-stable output across languages (intToBase16/binaryToBase16 emit
        // uppercase hex in some targets); the signature is case-insensitive bytes
        return wrappedSignature.toLowerCase ();
    }

    /**
     * @method
     * @name polymarket#cancelOrder
     * @description cancels a single open order by id on the CLOB
     * @see https://docs.polymarket.com/api-reference/trade/cancel-single-order
     * @param {string} id the order id
     * @param {string} [outcome] unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async cancelOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        await this.loadApiCredentials ();
        // cancelling by id needs no market data, so events do not have to be loaded first
        const request: Dict = { 'orderID': id };
        const response = await this.clobPrivateDeleteOrder (this.extend (request, params));
        // the DELETE endpoint returns { canceled: [id], not_canceled: { id: reason } } with no order
        // fields, so report the cancellation outcome explicitly rather than parsing an empty order
        const notCanceled = this.safeDict (response, 'not_canceled', {});
        const failureReason = this.safeString (notCanceled, id);
        let status: Str = 'open';
        if (failureReason === undefined) {
            status = 'canceled';
        }
        return this.safePredictionOrder ({ 'id': id, 'status': status, 'info': response }) as PredictionOrder;
    }

    /**
     * @method
     * @name polymarket#cancelOrders
     * @description cancels multiple open orders by id on the CLOB in a single request
     * @see https://docs.polymarket.com/api-reference/trade/cancel-orders
     * @param {string[]} ids the order ids to cancel
     * @param {string} [outcome] not used by polymarket cancelOrders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async cancelOrders (ids: string[], outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        await this.loadApiCredentials ();
        // the request body is the bare array of order ids (DELETE /orders), so params are not merged
        const response = await this.clobPrivateDeleteOrders (ids);
        const canceled = this.safeList (response, 'canceled', []);
        const orders: PredictionOrder[] = [];
        for (let i = 0; i < canceled.length; i++) {
            orders.push (this.safePredictionOrder ({ 'id': this.safeString (canceled, i), 'status': 'canceled', 'info': response }));
        }
        return orders as PredictionOrder[];
    }

    /**
     * @method
     * @name polymarket#cancelAllOrders
     * @description cancels all open orders on the CLOB, optionally scoped to one outcome token
     * @see https://docs.polymarket.com/api-reference/trade/cancel-all-orders
     * @see https://docs.polymarket.com/api-reference/trade/cancel-market-orders
     * @param {string} [outcome] unified outcome or outcome token id; when given only that outcome's orders are cancelled
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    async cancelAllOrders (outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        await this.loadApiCredentials ();
        let request: NullableDict = undefined;
        if (outcome !== undefined) {
            const outcomeObj = await this.loadOutcome (outcome);
            request = { 'asset_id': this.safeString (outcomeObj, 'outcomeId') };
        }
        const response: Dict = await this.cancelClobOrders (params, request);
        const canceled = this.safeList (response, 'canceled', []);
        const orders: PredictionOrder[] = [];
        for (let i = 0; i < canceled.length; i++) {
            orders.push (this.safePredictionOrder ({ 'id': this.safeString (canceled, i), 'status': 'canceled', 'info': response }));
        }
        return orders as PredictionOrder[];
    }

    async cancelClobOrders (params: Dict = {}, request: NullableDict = undefined): Promise<Dict> {
        if (request !== undefined) {
            // scope to a single outcome token via DELETE /cancel-market-orders { asset_id }
            const scoped: Dict = await this.clobPrivateDeleteCancelMarketOrders (this.extend (request, params));
            return scoped;
        }
        // DELETE /cancel-all needs no market data.
        const response: Dict = await this.clobPrivateDeleteCancelAll (params);
        return response;
    }

    /**
     * @method
     * @name polymarket#fetchEvents
     * @description fetches prediction-market events matching the given scope (query/queries/tags/eventId/slug — required) and caches their markets and outcomes on the instance; for an unscoped top-volume browse use fetchMarkets ()
     * @see https://docs.polymarket.com/api-reference/search/search-markets-events-and-profiles
     * @see https://docs.polymarket.com/api-reference/events/list-events
     * @param {object} [params] extra exchange-specific parameters
     * @param {string} [params.query] a single keyword search term
     * @param {string[]} [params.queries] multiple search terms (alternative to query)
     * @param {string[]} [params.tags] filter events by tag — human-readable labels ("Fed Rates") or slugs ("fed-rates") both work; multiple tags match ANY (one gamma listing per tag, unioned and deduped)
     * @param {int} [params.limit] max number of events to return
     * @param {string} [params.sort] 'volume' (default), 'liquidity' or 'newest' — mapped to the gamma order field
     * @param {string} [params.status] 'active' (default), 'inactive', 'closed' or 'all' ('inactive' and 'closed' are interchangeable)
     * @param {string} [params.searchIn] when searching, restrict the match to 'title' (default), 'description' or 'both'
     * @param {string} [params.eventId] direct lookup by event id (short-circuits the listing/search)
     * @param {string} [params.slug] direct lookup by event slug
     * @param {int} [params.searchPageSize] search page size (gamma limit_per_type, default 100); lower it to shrink the download when a small limit is enough, higher to over-fetch before client-side status/title filtering
     * @param {int} [params.maxSearchPages] max search pages to fetch when no limit is given (default 5), bounding a broad query
     * @returns {object[]} an array of event structures
     */
    override async fetchEvents (params: fetchEventsParams = {}): Promise<PredictionEvent[]> {
        this.requireEventQuery (params);
        const requestedEventId = this.safeString (params, 'eventId');
        const requestedSlug = this.safeString (params, 'slug');
        const queries: string[] = this.parseSearchQueries (params);
        const rest = this.omit (params, [ 'query', 'queries', 'eventId', 'slug' ]);
        if (queries === undefined) {
            throw new ExchangeError (this.id + ' fetchEvents() missing queries');
        }
        const queriesLength = queries.length;
        const rawEvents: Dict[] = await this.fetchRawEventsList (rest, queries, requestedEventId, requestedSlug);
        // Parse and merge into class-level caches
        if (this.events === undefined) {
            this.events = {};
        }
        if (this.markets === undefined) {
            this.markets = this.createSafeDictionary ();
        }
        const result: Dict[] = [];
        for (let rei = 0; rei < rawEvents.length; rei++) {
            const rawEvent = rawEvents[rei];
            let eventForParsing = rawEvent;
            let ccxtMarkets: Market[] = this.parseEventToMarkets (eventForParsing);
            const ccxtMarketsLength = ccxtMarkets.length;
            if (ccxtMarketsLength === 0) {
                // search results may omit the nested markets, fall back to the detail endpoint
                const eventKey = this.safeString2 (rawEvent, 'id', 'slug');
                if (eventKey !== undefined) {
                    const isSlug = (this.safeString (rawEvent, 'id') === undefined);
                    const response: Dict = await this.fetchRawEvent (eventKey, isSlug, {}, rawEvent);
                    eventForParsing = this.safeDict (response, 'event', response);
                    ccxtMarkets = this.parseEventToMarkets (eventForParsing);
                }
            }
            for (let mi = 0; mi < ccxtMarkets.length; mi++) {
                const m = this.safeDict (ccxtMarkets, mi);
                if (m === undefined) {
                    throw new ExchangeError (this.id + ' fetchEvents() missing m');
                }
                this.markets[m['market']] = m;
            }
            const parsedEvent = this.parseEvent (this.extend ({}, eventForParsing));
            result.push (parsedEvent);
        }
        // populateOutcomes rebuilds the outcome cache from the markets registered above; the
        // shared applyEventFetchParams then caches (setEvents) and applies the unified
        // eventId/slug/status/tags/searchIn/sort/limit filters, so all five venues behave the same
        this.populateOutcomes ();
        let effectiveParams: Dict = params;
        if (queriesLength > 0) {
            // the gamma search endpoint is fuzzy, so default to refining by active status and a
            // title match (the caller can override); the other venues search exactly and need no
            // such default. inject the defaults as explicit params so the shared pipeline stays
            // the single behaviour definition
            const defaults: Dict = {
                'status': this.safeString (params, 'status', 'active'),
                'searchIn': this.safeString (params, 'searchIn', 'title'),
            };
            effectiveParams = this.extend (params, defaults);
        }
        return this.applyEventFetchParams (result, effectiveParams, queries);
    }

    /**
     * @method
     * @name polymarket#fetchEvent
     * @description fetches a single prediction-market event by its id or slug
     * @see https://docs.polymarket.com/api-reference/events/get-event-by-id
     * @see https://docs.polymarket.com/api-reference/events/get-event-by-slug
     * @param {string} id the event id (numeric) or slug
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction event structure](https://docs.ccxt.com/#/?id=prediction-event-structure)
     */
    override async fetchEvent (id: string, params: Dict = {}): Promise<PredictionEvent> {
        const isSlug = (id.indexOf ('-') >= 0);
        const response: Dict = await this.fetchRawEvent (id, isSlug, params);
        const eventForParsing: Dict = this.safeDict (response, 'event', response);
        const event: PredictionEvent = this.parseEvent (this.extend ({}, eventForParsing));
        this.indexEventOutcomes (event);
        return event;
    }

    async fetchRawEvent (id: string, isSlug: boolean, params: Dict = {}, fallback: Dict = {}): Promise<Dict> {
        if (isSlug) {
            const bySlug: Dict = await this.gammaPublicGetEventsSlugSlug (this.extend ({ 'slug': id }, params));
            if (bySlug === undefined) {
                return this.extend ({}, fallback);
            }
            return bySlug;
        }
        const byId: Dict = await this.gammaPublicGetEventsId (this.extend ({ 'id': id }, params));
        if (byId === undefined) {
            return this.extend ({}, fallback);
        }
        return byId;
    }

    parseEvent (rawEvent: Dict): PredictionEvent {
        // {
        //     "id": "73113",
        //     "ticker": "ukraine-agrees-not-to-join-nato-before-2027",
        //     "slug": "ukraine-agrees-not-to-join-nato-before-2027",
        //     "title": "Ukraine agrees not to join NATO before 2027? ",
        //     "description": "This market will resolve to \\"Yes\\" if Ukraine publicly agrees not to join NATO by December 31, 2026, 11:59 PM ET. Otherwise, this market will resolve to “No”.\\n\\nAn official pledge by Ukraine not to join NATO will qualify for a “Yes” resolution whether as a unilateral announcement or part of an agreement with the Russian Federation.\\n\\nAny agreement or pledge made before the resolution date of this market will qualify, regardless of if/when the agreement goes into effect.\\n\\nAn agreement by Ukraine not to join NATO for any amount of time will count (e.g. If Ukraine not to join NATO for 10 years this will qualify).\\n\\nAn agreement by Ukraine not to join NATO as a precondition of a more comprehensive peace process or deal will qualify, even if the agreement is not finalized or part of a formalized peace deal. The September 8, 1995 “Agreed Basic Principles” between Bosnia and Yugoslavia which recognized the borders and sovereignty of Bosnia and Herzegovina, and was later formalized through the Dayton Peace Agreement is an example of a qualifying agreement. \\n\\nThe primary resolution source for this market will be an official announcement by the Ukraine, however an overwhelming consensus of credible reporting confirming a qualifying agreement has been reached will also count.",
        //     "resolutionSource": "",
        //     "startDate": "2025-11-05T17:00:57.200353Z",
        //     "creationDate": "2025-11-05T17:00:57.20035Z",
        //     "endDate": "2026-12-31T00:00:00Z",
        //     "image": "https://polymarket-upload.s3.us-east-2.amazonaws.com/ukraine-agrees-not-to-join-nato-before-july-vKEDpScXuAtt.jpg",
        //     "icon": "https://polymarket-upload.s3.us-east-2.amazonaws.com/ukraine-agrees-not-to-join-nato-before-july-vKEDpScXuAtt.jpg",
        //     "active": true,
        //     "closed": false,
        //     "archived": false,
        //     "new": false,
        //     "featured": false,
        //     "restricted": true,
        //     "liquidity": "22010.6659",
        //     "openInterest": "0",
        //     "createdAt": "2025-11-04T19:27:23.246129Z",
        //     "updatedAt": "2026-03-14T14:38:21.25643Z",
        //     "competitive": "0.9538344143456696",
        //     "enableOrderBook": true,
        //     "liquidityClob": "22010.6659",
        //     "commentCount": "0",
        //     "markets": [],
        //     "tags": [
        //         {
        //             "id": "101970",
        //             "label": "World",
        //             "slug": "world",
        //             "forceShow": false,
        //             "createdAt": "2025-03-19T23:36:08.498099Z",
        //             "updatedAt": "2026-03-09T22:25:02.420693Z",
        //             "requiresTranslation": false
        //         },
        //         {
        //             "id": "270",
        //             "label": "putin",
        //             "slug": "putin",
        //             "publishedAt": "2023-11-02 21:46:19.507+00",
        //             "createdAt": "2023-11-02T21:46:19.528Z",
        //             "updatedAt": "2026-03-09T22:29:44.08742Z",
        //             "requiresTranslation": false
        //         }
        //     ],
        //     "cyom": false,
        //     "showAllOutcomes": true,
        //     "showMarketImages": true,
        //     "enableNegRisk": false,
        //     "automaticallyActive": true,
        //     "seriesSlug": "ukraine-not-nato",
        //     "negRiskAugmented": false,
        //     "cumulativeMarkets": false,
        //     "pendingDeployment": false,
        //     "deploying": false,
        //     "requiresTranslation": false
        // }
        const marketsList = this.parseEventToMarkets (rawEvent);
        const slug = this.safeString (rawEvent, 'slug');
        // gamma events use camelCase keys (createdAt/endDate/image/updatedAt/closed);
        // the snake_case fallbacks cover older payload shapes
        const createdAt = this.safeString2 (rawEvent, 'createdAt', 'created_date_iso');
        const endDate = this.safeString2 (rawEvent, 'endDate', 'end_date_iso');
        const updatedAt = this.safeString2 (rawEvent, 'updatedAt', 'last_updated_date_iso');
        const rawActive = this.safeBool (rawEvent, 'active');
        const closed = this.safeBool (rawEvent, 'closed', false);
        let active: Bool = undefined;
        if (rawActive !== undefined) {
            active = (rawActive) && (!closed);
        }
        // surface gamma's tag objects as a top-level string[] so the unified `tags` filter
        // — filterEventsByTags reads event['tags'], not event.info.tags — can actually match.
        // prefer the human-readable label ("Fed Rates") over the slug — matching is
        // normalized (normalizeTagKey), so the display form is free to be the friendly one
        const rawTags = this.safeList (rawEvent, 'tags', []);
        const rawTagsLength = rawTags.length;
        const parsedTags: string[] = [];
        for (let ti = 0; ti < rawTagsLength; ti++) {
            const tagLabel = this.safeString2 (rawTags[ti], 'label', 'slug');
            if (tagLabel !== undefined) {
                parsedTags.push (tagLabel);
            }
        }
        const eventId = this.safeString (rawEvent, 'id');
        const eventSlug = (slug !== undefined && slug !== '') ? this.shortenSlug (slug) : undefined;
        return this.extend ({
            'id': eventId,
            'slug': slug,
            'event': eventSlug,
            'title': this.safeString (rawEvent, 'title'),
            'tags': parsedTags,
            'markets': marketsList,
            'active': active,
            'url': this.safeString (rawEvent, 'url'),
            'image': this.safeString2 (rawEvent, 'image', 'image_url'),
            'created': this.parse8601 (createdAt),
            'createdDatetime': createdAt,
            'end': this.parse8601 (endDate),
            'endDatetime': endDate,
            'category': this.safeString (rawEvent, 'category'),
            'lastUpdatedAt': this.parse8601 (updatedAt),
            'lastUpdatedAtDatetime': updatedAt,
            'resolutionSource': this.safeString2 (rawEvent, 'resolutionSource', 'resolution_source'),
            'resolved': this.safeBool2 (rawEvent, 'closed', 'resolved'),
            'info': rawEvent,
        });
    }

    /**
     * @ignore
     * @method
     * @name polymarket#parseEvents
     * @description parses an array of raw gamma event objects into unified event objects
     * @param {object[]} rawEvents the raw gamma event objects
     * @returns {object[]} a list of event structures
     */
    parseEvents (rawEvents: Dict[]): Dict[] {
        const result: Dict[] = [];
        for (let i = 0; i < rawEvents.length; i++) {
            result.push (this.parseEvent (this.extend ({}, rawEvents[i])));
        }
        return result;
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: Dict | List | null | undefined, requestHeaders: NullableDict, requestBody: Str): Bool {
        // the CLOB api returns { "error": "..." } (and createOrder variants use "errorMsg");
        // map the known messages so callers can distinguish a dead book or a rejected order
        // from a transport outage (the base otherwise maps a bare 404 to a retryable error)
        if (response === undefined) {
            return undefined;
        }
        const errorMessage = this.safeString2 (response, 'error', 'errorMsg');
        if (errorMessage !== undefined) {
            const feedback = this.id + ' ' + body;
            this.throwExactlyMatchedException (this.exceptions['exact'], errorMessage, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], errorMessage, feedback);
        }
        return undefined;
    }

    override nonce (): int {
        // the order salt is a millisecond timestamp; incrementingNonce () reads this and keeps salts
        // unique when two identical orders are signed within the same millisecond
        return this.milliseconds ();
    }

    /**
     * @ignore
     * @method
     * @name polymarket#sign
     * @description builds the request url and attaches HMAC-SHA256 authentication headers for private endpoints
     * @param {string} path the endpoint path
     * @param {string[]} api the api group and access level
     * @param {string} method the http method
     * @param {object} params the request parameters
     * @returns {object} a dict with url, method, body and headers
     */
    override sign (path: string, api: string[] = [ 'gamma' ], method: string = 'GET', params: Dict = {}): Dict {
        const apiGroup = api[0];
        const access = api[1];
        const baseUrls = this.urls['api'] as Dict;
        const baseUrl = this.safeString (baseUrls, apiGroup, baseUrls['gamma']);
        // a JSON-RPC node has a single url, without a path
        let pathPart = '/' + this.implodeParams (path, params);
        if (apiGroup === 'rpc') {
            pathPart = '';
        }
        let url = baseUrl + pathPart;
        // an empty params container must not become a body: in PHP an empty array is
        // indistinguishable from an empty dict, so a bare Array.isArray check would json it to "[]"
        let isArrayBody = false;
        if (Array.isArray (params)) {
            isArrayBody = !this.isEmpty (params);
        }
        let query: Dict = {};
        if (!isArrayBody) {
            query = this.extend ({}, this.omit (params, this.extractParams (path)));
        }
        let bodyValue: Str = undefined;
        if (method === 'GET') {
            // array-valued params must repeat the key (gamma's clob_token_ids rejects
            // comma-joined ids); scalar-only queries keep the plain encoder — the repeat
            // encoder capitalizes booleans ("False") under the C# base
            let hasArrayParam = false;
            const queryKeys = Object.keys (query);
            for (let i = 0; i < queryKeys.length; i++) {
                if (Array.isArray (query[queryKeys[i]])) {
                    hasArrayParam = true;
                }
            }
            let querystring: Str = undefined;
            if (hasArrayParam) {
                querystring = this.urlencodeWithArrayRepeat (query);
            } else {
                querystring = this.urlencode (query);
            }
            if (querystring !== '') {
                url += '?' + querystring;
            }
        } else if (isArrayBody) {
            bodyValue = this.json (params);
        } else {
            const queryKeys = Object.keys (query);
            const queryKeysLength = queryKeys.length;
            if (queryKeysLength > 0) {
                bodyValue = this.json (query);
            }
        }
        const headerDefaults = {};
        let headersValue: Dict = this.extend ({
            'Accept': 'application/json',
            'Content-Type': 'application/json',
        }, headerDefaults);
        if (access === 'private') {
            // 'auth/derive-api-key' is built by concatenation so the substring "api" sits at a
            // string-literal boundary: the php regex transpiler rewrites a bare "api" flanked by
            // '-' into the local var '$api' (it only skips quote/slash-adjacent matches), which
            // would corrupt the literal to 'auth/derive-$api-key' and break this check
            const deriveApiKeyPath = 'auth/derive-' + 'api-key';
            const isL1Auth = (path === 'auth/api-key') || (path === deriveApiKeyPath) || (path === 'auth/api-keys');
            if (apiGroup === 'relayer') {
                // the relayer takes a static relayer api key, or a builder api key with an HMAC
                const relayerKey = this.safeString (this.options, 'relayerApiKey');
                const builderKey = this.safeString (this.options, 'builderApiKey');
                if (relayerKey !== undefined) {
                    let keyOwner = this.safeString (this.options, 'relayerApiKeyAddress');
                    if (keyOwner === undefined) {
                        if (this.privateKey === undefined) {
                            throw new ArgumentsRequired (this.id + ' ' + path + ' requires a privateKey or options["relayerApiKeyAddress"]');
                        }
                        keyOwner = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
                    }
                    headersValue = this.extend (headersValue, {
                        'RELAYER_API_KEY': relayerKey,
                        'RELAYER_API_KEY_ADDRESS': keyOwner,
                    });
                } else if (builderKey !== undefined) {
                    const builderSecretValue = this.safeString (this.options, 'builderSecret');
                    const builderPassValue = this.safeString (this.options, 'builderPassphrase');
                    if ((builderSecretValue === undefined) || (builderPassValue === undefined)) {
                        throw new ArgumentsRequired (this.id + ' ' + path + ' requires options["builderSecret"] and options["builderPassphrase"] next to options["builderApiKey"]');
                    }
                    const builderTimestamp = this.seconds ().toString ();
                    let builderAuth = builderTimestamp + method + '/' + this.implodeParams (path, params);
                    if (bodyValue !== undefined) {
                        builderAuth = builderAuth + bodyValue;
                    }
                    const builderPlusSecret = builderSecretValue.replaceAll ('-', '+');
                    const builderNormalizedSecret = builderPlusSecret.replaceAll ('_', '/');
                    let builderSignature = this.hmac (this.encode (builderAuth), this.base64ToBinary (builderNormalizedSecret), sha256, 'base64');
                    builderSignature = builderSignature.replaceAll ('+', '-');
                    builderSignature = builderSignature.replaceAll ('/', '_');
                    headersValue = this.extend (headersValue, {
                        'POLY_BUILDER_API_KEY': builderKey,
                        'POLY_BUILDER_PASSPHRASE': builderPassValue,
                        'POLY_BUILDER_SIGNATURE': builderSignature,
                        'POLY_BUILDER_TIMESTAMP': builderTimestamp,
                    });
                } else {
                    throw new AuthenticationError (this.id + ' redeeming a position is an on-chain contract call that the Polymarket REST API (CLOB) cannot make, so it is sent through the Polymarket relayer, which does not accept the trading credentials (apiKey, secret, password) and needs credentials of its own. Set options["relayerApiKey"] to a Relayer API Key created at polymarket.com > Settings > API Keys > Relayer API Keys by the same account as the privateKey, or set options["builderApiKey"], options["builderSecret"] and options["builderPassphrase"] to a Builder API Key (Settings > Builders)');
                }
            } else if (isL1Auth) {
                // L1 (private-key / EIP-712) auth used to create or derive the L2 api credentials
                if (this.privateKey === undefined) {
                    throw new ArgumentsRequired (this.id + ' ' + path + ' requires a privateKey');
                }
                // the L1 signer/owner is the EOA behind the privateKey (walletAddress is the proxy/deposit wallet, not the signer)
                const address = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
                const timestamp = this.seconds ().toString ();
                const nonce = this.safeInteger (params, 'nonce', 0);
                const l1signature = this.signClobAuth (address, timestamp, nonce);
                headersValue = this.extend (headersValue, {
                    'POLY_ADDRESS': address,
                    'POLY_SIGNATURE': l1signature,
                    'POLY_TIMESTAMP': timestamp,
                    'POLY_NONCE': this.numberToString (nonce),
                });
            } else {
                // L2 credentials: provided directly (apiKey/secret/password) or derived from
                // the privateKey and cached in options (see setApiCredentials/loadApiCredentials)
                // prefer the derived creds (owned by the privateKey's EOA) over any externally supplied ones
                const apiKey = this.safeString (this.options, 'l2ApiKey', this.apiKey);
                const secret = this.safeString (this.options, 'l2Secret', this.secret);
                const passphrase = this.safeString (this.options, 'l2Passphrase', this.password);
                // POLY_ADDRESS is the api-key owner = the signer EOA (derived from the privateKey when present)
                let address: Str = undefined;
                if (this.privateKey !== undefined) {
                    address = this.ethChecksumAddress (this.ethGetAddressFromPrivateKey (this.privateKey));
                } else {
                    address = this.walletAddress;
                }
                const timestamp = this.seconds ().toString ();
                // the L2 HMAC signs only the request path (no query string), matching
                // @polymarket/clob-client — query params are sent separately, not signed
                const requestPath = '/' + this.implodeParams (path, params);
                let auth = timestamp + method + requestPath;
                if (bodyValue !== undefined) {
                    auth = auth + bodyValue;
                }
                // the L2 api secret is base64url-encoded; decode it to raw bytes for the HMAC key.
                // unchained replaceAll: the php transpiler only converts the outermost .replaceAll
                // in a chain, leaving the inner call as an (invalid) method call
                const plusSecret = secret.replaceAll ('-', '+');
                const normalizedSecret = plusSecret.replaceAll ('_', '/');
                const secretBytes = this.base64ToBinary (normalizedSecret);
                let signature = this.hmac (this.encode (auth), secretBytes, sha256, 'base64');
                // url-safe base64, preserving '=' padding (matches the reference client)
                signature = signature.replaceAll ('+', '-');
                signature = signature.replaceAll ('/', '_');
                headersValue = this.extend (headersValue, {
                    'POLY_ADDRESS': address,
                    'POLY_API_KEY': apiKey,
                    'POLY_PASSPHRASE': passphrase,
                    'POLY_SIGNATURE': signature,
                    'POLY_TIMESTAMP': timestamp,
                });
            }
        }
        return { 'url': url, 'method': method, 'body': bodyValue, 'headers': headersValue };
    }

    hashMessage (message: string | Uint8Array): string {
        return '0x' + this.hash (message, keccak, 'hex');
    }

    ethChecksumAddress (address: string): string {
        // EIP-55 mixed-case checksum; the CLOB compares the order signer to the api-key owner
        // case-sensitively and stores addresses checksummed, so every address we send must be checksummed
        const cleaned = this.remove0xPrefix (address).toLowerCase ();
        const hashHex = this.hash (this.encode (cleaned), keccak, 'hex');
        const addrChars: string[] = this.stringToCharsArray (cleaned);
        const hashChars = this.stringToCharsArray (hashHex);
        const upperNibbles = '89abcdef';
        let result = '';
        for (let i = 0; i < addrChars.length; i++) {
            const ch = addrChars[i];
            const hashCh = this.safeString (hashChars, i);
            if ((hashCh !== undefined) && (upperNibbles.indexOf (hashCh) >= 0)) {
                result = result + ch.toUpperCase ();
            } else {
                result = result + ch;
            }
        }
        return '0x' + result;
    }

    signHash (hash: string, privateKey: string): Dict {
        const signature: Dict = ecdsa (hash.slice (-64), privateKey.slice (-64), secp256k1, undefined);
        // assign before padStart so the PHP str_pad regex matches (it only handles a bare identifier)
        const rRaw = this.safeString (signature, 'r', '');
        const sRaw = this.safeString (signature, 's', '');
        const r = rRaw.padStart (64, '0');
        const s = sRaw.padStart (64, '0');
        return {
            'r': '0x' + r,
            's': '0x' + s,
            'v': this.sum (27, signature['v']), // ecrecover needs v in {27,28}, ecdsa returns the raw {0,1} recovery id
        };
    }

    signMessage (message: string | Uint8Array, privateKey: string): Dict {
        return this.signHash (this.hashMessage (message), privateKey.slice (-64));
    }

    signClobAuth (address: string, timestamp: string, nonce: number): string {
        // EIP-712 ClobAuth signature used for L1 auth (creating/deriving L2 api credentials)
        const domain: Dict = {
            'name': 'ClobAuthDomain',
            'version': '1',
            'chainId': 137,
        };
        const messageTypes: Dict = {
            'ClobAuth': [
                { 'name': 'address', 'type': 'address' },
                { 'name': 'timestamp', 'type': 'string' },
                { 'name': 'nonce', 'type': 'uint256' },
                { 'name': 'message', 'type': 'string' },
            ],
        };
        const messageData: Dict = {
            'address': address,
            'timestamp': timestamp,
            'nonce': nonce,
            'message': 'This message attests that I control the given wallet',
        };
        const encoded = this.ethEncodeStructuredData (domain, messageTypes, messageData);
        const sig = this.signMessage (encoded, this.privateKey);
        return '0x' + this.remove0xPrefix (this.safeString (sig, 'r')) + this.remove0xPrefix (this.safeString (sig, 's')) + this.intToBase16 (sig['v']);
    }

    /**
     * @method
     * @name polymarket#deriveApiKey
     * @description derives the L2 api credentials (apiKey, secret, passphrase) deterministically from the wallet private key
     * @see https://docs.polymarket.com/developers/CLOB/authentication
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.nonce] the nonce used to derive the credentials, defaults to 0
     * @returns {object} the api credentials { apiKey, secret, passphrase }
     */
    async deriveApiKey (params: Dict = {}): Promise<Dict> {
        const response = await this.clobPrivateGetAuthDeriveApiKey (params);
        return this.setApiCredentials (response);
    }

    /**
     * @method
     * @name polymarket#createApiKey
     * @description creates new L2 api credentials (apiKey, secret, passphrase) for the wallet private key
     * @see https://docs.polymarket.com/developers/CLOB/authentication
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.nonce] the nonce used to create the credentials, defaults to 0
     * @returns {object} the api credentials { apiKey, secret, passphrase }
     */
    async createApiKey (params: Dict = {}): Promise<Dict> {
        const response = await this.clobPrivatePostAuthApiKey (params);
        return this.setApiCredentials (response);
    }

    /**
     * @method
     * @name polymarket#createOrDeriveApiKey
     * @description derives the existing L2 api credentials for the wallet private key, creating them if none exist yet
     * @see https://docs.polymarket.com/developers/CLOB/authentication
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} the api credentials { apiKey, secret, passphrase }
     */
    async createOrDeriveApiKey (params: Dict = {}): Promise<Dict> {
        const creds: Dict = await this.requestApiCredentials (params);
        return this.checkApiCredentials (creds);
    }

    checkApiCredentials (creds: NullableDict = undefined): Dict {
        if (creds === undefined) {
            throw new ExchangeError (this.id + ' createOrDeriveApiKey() returned no credentials');
        }
        return creds;
    }

    async requestApiCredentials (params: Dict): Promise<Dict> {
        try {
            const derived: Dict = await this.deriveApiKey (params);
            return derived;
        } catch (e) {
            const created: Dict = await this.createApiKey (params);
            return created;
        }
    }

    setApiCredentials (response: Dict): Dict {
        //
        //     { "apiKey": "...", "secret": "...", "passphrase": "..." }
        //
        const creds: Dict = {
            'apiKey': this.safeString2 (response, 'apiKey', 'key'),
            'secret': this.safeString (response, 'secret'),
            'passphrase': this.safeString (response, 'passphrase'),
        };
        // cache in options rather than the typed apiKey/secret/password fields so the
        // assignment is valid in the struct-based languages (C#/Go/Java)
        this.options['l2ApiKey'] = creds['apiKey'];
        this.options['l2Secret'] = creds['secret'];
        this.options['l2Passphrase'] = creds['passphrase'];
        return creds;
    }

    /**
     * @ignore
     * @method
     * @name polymarket#loadApiCredentials
     * @description ensures L2 api credentials are available for private requests — uses the provided apiKey/secret/password when present, otherwise derives them from the privateKey
     */
    async loadApiCredentials (): Promise<void> {
        // the order signer / L2 POLY_ADDRESS is always the EOA behind the privateKey, so the L2 api key MUST
        // belong to that same EOA — derive it from the privateKey rather than trusting externally supplied
        // creds that may have been issued to a different wallet
        if (this.privateKey !== undefined) {
            const alreadyDerived = this.safeString (this.options, 'l2ApiKey');
            if (alreadyDerived === undefined) {
                await this.createOrDeriveApiKey ();
            }
            return;
        }
        const apiKey = (this.apiKey !== undefined) ? this.apiKey : this.safeString (this.options, 'l2ApiKey');
        const secret = (this.secret !== undefined) ? this.secret : this.safeString (this.options, 'l2Secret');
        const passphrase = (this.password !== undefined) ? this.password : this.safeString (this.options, 'l2Passphrase');
        const hasL2 = (apiKey !== undefined) && (secret !== undefined) && (passphrase !== undefined);
        if (hasL2) {
            return;
        }
        throw new AuthenticationError (this.id + ' requires L2 api credentials (apiKey, secret, password) or a privateKey to derive them');
    }

    override ping (client: Client): Dict | Str {
        // Polymarket keeps the ws alive with a plain-text "PING" (the server replies "PONG"); the
        // keepAlive interval set in describe.streaming sends it on both the market and user channels
        return 'PING';
    }

    override handleTextMessage (client: Client, message: string): void {
        // Polymarket keeps the ws alive with text PING/PONG (not protocol ping-pong frames), so the
        // client's onPong never fires; refresh client.lastPong here on the "PONG" reply, otherwise the
        // base keepalive treats the connection as stale and times it out after maxPingPongMisses.
        client.lastPong = this.milliseconds ();
    }

    override handleMessage (client: Client, message: Dict): void {
        this.handleMessageEvent (client, message);
    }

    override handleListMessage (client: Client, message: List): void {
        for (let i = 0; i < message.length; i++) {
            // a non-object element reads as {}, which carries no event_type and is ignored
            this.handleMessageEvent (client, this.safeDict (message, i, {}));
        }
    }

    handleMessageEvent (client: Client, event: Dict): void {
        const eventType = this.safeString (event, 'event_type');
        if (eventType === 'book') {
            this.handleOrderBookSnapshot (client, event);
        } else if (eventType === 'price_change') {
            this.handleOrderBookDelta (client, event);
        } else if (eventType === 'last_trade_price') {
            this.handleTrade (client, event);
        } else if (eventType === 'order') {
            this.handleOrder (client, event);
        } else if (eventType === 'trade') {
            this.handleMyTrade (client, event);
        }
        // tick_size_change events are silently ignored for now
    }

    handleOrderBookSnapshot (client: Client, event: Dict): void {
        const tokenId = this.safeString (event, 'asset_id');
        const outcome = this.tokenIdToSymbol (tokenId);
        if (outcome === undefined) {
            return;
        }
        if (!(outcome in this.orderbooks)) {
            const seededBook = this.orderBook ({});
            this.orderbooks[outcome] = seededBook;
        }
        const orderbook = this.orderbooks[outcome];
        const timestamp = this.parsePolyTimestamp (this.safeString (event, 'timestamp'));
        const rawBids: Dict[] = this.safeList (event, 'bids', []);
        const rawAsks: Dict[] = this.safeList (event, 'asks', []);
        const bids: Num[][] = [];
        for (let i = 0; i < rawBids.length; i++) {
            const b = this.safeDict (rawBids, i);
            bids.push ([ this.safeNumber (b, 'price'), this.safeNumber (b, 'size') ]);
        }
        const asks: Num[][] = [];
        for (let j = 0; j < rawAsks.length; j++) {
            const a = this.safeDict (rawAsks, j);
            asks.push ([ this.safeNumber (a, 'price'), this.safeNumber (a, 'size') ]);
        }
        const outcomeObj = this.safeOutcome (tokenId);
        orderbook.reset ({
            'bids': bids,
            'asks': asks,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': outcome,
            'outcomeId': tokenId,
            'market': this.safeString (outcomeObj, 'market'),
        });
        client.resolve (orderbook, 'orderbook::' + outcome);
        client.resolve (orderbook, 'ticker::' + outcome);
    }

    handleOrderBookDelta (client: Client, event: Dict): void {
        const timestamp = this.parsePolyTimestamp (this.safeString (event, 'timestamp'));
        const changes: Dict[] = this.safeList (event, 'price_changes', []);
        const updated: Dict = {};
        for (let i = 0; i < changes.length; i++) {
            const change = this.safeDict (changes, i);
            const tokenId = this.safeString (change, 'asset_id');
            const outcome = this.tokenIdToSymbol (tokenId);
            if ((outcome === undefined) || !(outcome in this.orderbooks)) {
                continue; // no snapshot yet — discard delta
            }
            const orderbook = this.orderbooks[outcome];
            const price = this.safeNumber (change, 'price');
            const size = this.safeNumber (change, 'size');
            const isBuy = this.safeStringUpper (change, 'side', '') === 'BUY';
            const side = isBuy ? orderbook['bids'] : orderbook['asks'];
            // storeArray([price, size]) inserts/updates or removes (size=0) the level
            side.storeArray ([ price, size ]);
            orderbook['timestamp'] = timestamp;
            orderbook['datetime'] = this.iso8601 (timestamp);
            updated[outcome] = true;
        }
        const updatedSymbols = Object.keys (updated);
        for (let k = 0; k < updatedSymbols.length; k++) {
            const outcome = updatedSymbols[k];
            const orderbook = this.orderbooks[outcome];
            client.resolve (orderbook, 'orderbook::' + outcome);
            client.resolve (orderbook, 'ticker::' + outcome);
        }
    }

    handleTrade (client: Client, event: Dict): void {
        const tokenId = this.safeString (event, 'asset_id');
        const outcome = this.tokenIdToSymbol (tokenId);
        if (outcome === undefined) {
            return;
        }
        const timestamp = this.parsePolyTimestamp (this.safeString (event, 'timestamp'));
        const price = this.safeNumber (event, 'price');
        const amount = this.safeNumber (event, 'size');
        const market = this.safeOutcome (tokenId);
        const trade = this.safePredictionTrade ({
            'id': this.safeString (event, 'transaction_hash'),
            'info': event,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': outcome,
            'outcomeId': this.safeString (market, 'outcomeId'),
            'label': this.safeString (market, 'label'),
            'market': this.safeString (market, 'market'),
            'order': undefined,
            'type': undefined,
            'side': this.safeStringLower (event, 'side'),
            'takerOrMaker': 'taker',
            'price': price,
            'amount': amount,
            'cost': undefined,
            'fee': undefined,
        }, market);
        if (this.trades === undefined) {
            this.trades = {};
        }
        if (!(outcome in this.trades)) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.trades[outcome] = new ArrayCache (limit);
        }
        const stored = this.trades[outcome];
        stored.append (trade);
        client.resolve (stored, 'trades::' + outcome);
    }

    /**
     * @method
     * @name polymarket#watchOrderBook
     * @description streams live order-book updates for a single Polymarket outcome token
     * @param {string} outcome unified outcome (e.g. "TRUMP_WINS_2028:YES") or an outcome token id
     * @param {int} [limit] optional depth limit applied after resolving
     * @param {object} [params] extra params (currently unused)
     * @returns {object} a [prediction order book structure]{@link https://docs.ccxt.com/#/?id=prediction-order-book-structure}
     */
    override async watchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId', '');
        const outcomeValue = this.safeString (outcomeObj, 'outcome', '');
        const messageHash = 'orderbook::' + outcomeValue;
        const subscribeHash = 'subscribe::' + tokenId;
        const subscribeMsg = { 'assets_ids': [ tokenId ], 'type': 'market' };
        const url = this.urls['api']['ws'];
        const orderbook = await this.watch (url, messageHash, subscribeMsg, subscribeHash);
        return orderbook.limit ();
    }

    /**
     * @method
     * @name polymarket#watchTrades
     * @description streams live fills for a single Polymarket outcome token
     * @param {string} outcome unified outcome
     * @param {int} [since] optional unix timestamp (ms) lower bound
     * @param {int} [limit] optional max number of trades to return
     * @param {object} [params] extra params (unused)
     * @returns {object[]} a list of [prediction trade structures]{@link https://docs.ccxt.com/#/?id=prediction-trade-structure}
     */
    override async watchTrades (outcome: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId', '');
        const outcomeValue = this.safeString (outcomeObj, 'outcome', '');
        const messageHash = 'trades::' + outcomeValue;
        const subscribeHash = 'subscribe::' + tokenId;
        const subscribeMsg = { 'assets_ids': [ tokenId ], 'type': 'market' };
        const url: string = this.urls['api']['ws'];
        const trades = await this.watch (url, messageHash, subscribeMsg, subscribeHash);
        return this.filterBySinceLimit (trades, since, limit, 'timestamp', true);
    }

    /**
     * @method
     * @name polymarket#watchTicker
     * @description streams a synthetic ticker derived from order-book snapshots and deltas (mid = (bid + ask) / 2)
     * @param {string} outcome unified outcome
     * @param {object} [params] extra params (unused)
     * @returns {object} a [prediction ticker structure]{@link https://docs.ccxt.com/#/?id=prediction-ticker-structure}
     */
    override async watchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        const outcomeObj = await this.loadOutcome (outcome);
        const tokenId = this.safeString (outcomeObj, 'outcomeId', '');
        const outcomeValue: Str = this.safeString (outcomeObj, 'outcome');
        if (outcomeValue === undefined) {
            throw new ExchangeError (this.id + ' watchTicker() missing outcome');
        }
        const messageHash = 'ticker::' + outcomeValue;
        const subscribeHash = 'subscribe::' + tokenId;
        const subscribeMsg = { 'assets_ids': [ tokenId ], 'type': 'market' };
        if (!(outcomeValue in this.orderbooks)) {
            const seededBook = this.orderBook ({});
            if (outcomeValue !== undefined) {
                this.orderbooks[outcomeValue] = seededBook;
            }
        }
        const url = this.urls['api']['ws'];
        await this.watch (url, messageHash, subscribeMsg, subscribeHash);
        // the watch resolves with the book cached under this outcome
        const orderbook = this.orderbooks[outcomeValue];
        const bids: List = orderbook['bids'];
        const asks: List = orderbook['asks'];
        let bestBid: Num = undefined;
        let bestBidVolume: Num = undefined;
        const bidsLength = bids.length;
        if (bidsLength > 0) {
            bestBid = this.safeNumber (bids[0], 0);
            bestBidVolume = this.safeNumber (bids[0], 1);
        }
        let bestAsk: Num = undefined;
        let bestAskVolume: Num = undefined;
        const asksLength = asks.length;
        if (asksLength > 0) {
            bestAsk = this.safeNumber (asks[0], 0);
            bestAskVolume = this.safeNumber (asks[0], 1);
        }
        let mid: Num = undefined;
        if ((bestBid !== undefined) && (bestAsk !== undefined)) {
            const sum = Precise.stringAdd (this.numberToString (bestBid), this.numberToString (bestAsk));
            mid = this.parseNumber (Precise.stringDiv (sum, '2'));
        } else if (bestBid !== undefined) {
            mid = bestBid;
        } else {
            mid = bestAsk;
        }
        const market = this.safeOutcome (outcomeValue);
        return this.safePredictionTicker ({
            'outcome': outcomeValue,
            'outcomeId': this.safeString (market, 'outcomeId'),
            'label': this.safeString (market, 'label'),
            'market': this.safeString (market, 'market'),
            'timestamp': this.safeInteger (orderbook, 'timestamp'),
            'datetime': this.safeString (orderbook, 'datetime'),
            'high': undefined,
            'low': undefined,
            'bid': bestBid,
            'bidVolume': bestBidVolume,
            'ask': bestAsk,
            'askVolume': bestAskVolume,
            'vwap': undefined,
            'open': undefined,
            'close': mid,
            'last': mid,
            'previousClose': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': mid,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': orderbook,
        }, market);
    }

    /**
     * @method
     * @name polymarket#watchOrders
     * @description watches the authenticated user's order updates over the CLOB user websocket channel
     * @see https://docs.polymarket.com/developers/CLOB/websocket/user-channel
     * @param {string} [outcome] unified outcome to filter the stream to one market
     * @param {int} [since] the earliest time in ms to return orders for
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async watchOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        await this.loadApiCredentials ();
        let messageHash = 'orders';
        let outcomeResolved: Str = outcome;
        if (outcomeResolved !== undefined) {
            const outcomeObj = await this.loadOutcome (outcomeResolved);
            outcomeResolved = this.safeString (outcomeObj, 'outcome');
            const outcomeName = this.safeString (outcomeObj, 'outcome', '');
            messageHash = 'orders::' + outcomeName;
        }
        const orders = await this.subscribeUserChannel (messageHash, params);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = orders.getLimit (outcomeResolved, limitResolved);
        }
        return this.filterByOutcomeSinceLimit (orders, outcomeResolved, since, limitResolved, true);
    }

    /**
     * @method
     * @name polymarket#watchMyTrades
     * @description watches the authenticated user's trade fills over the CLOB user websocket channel
     * @see https://docs.polymarket.com/developers/CLOB/websocket/user-channel
     * @param {string} [outcome] unified outcome to filter the stream to one market
     * @param {int} [since] the earliest time in ms to return trades for
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async watchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        await this.loadApiCredentials ();
        let messageHash = 'myTrades';
        let outcomeResolved: Str = outcome;
        if (outcomeResolved !== undefined) {
            const outcomeObj = await this.loadOutcome (outcomeResolved);
            outcomeResolved = this.safeString (outcomeObj, 'outcome');
            const outcomeName = this.safeString (outcomeObj, 'outcome', '');
            messageHash = 'myTrades::' + outcomeName;
        }
        const trades = await this.subscribeUserChannel (messageHash, params);
        let limitResolved: Int = limit;
        if (this.newUpdates) {
            limitResolved = trades.getLimit (outcomeResolved, limitResolved);
        }
        return this.filterByOutcomeSinceLimit (trades, outcomeResolved, since, limitResolved, true);
    }

    async subscribeUserChannel (messageHash: string, params: Dict = {}): Promise<ArrayCacheByOutcomeById> {
        // the user channel authenticates inside the subscribe frame, not via HMAC headers
        const apiKey = (this.apiKey !== undefined) ? this.apiKey : this.safeString (this.options, 'l2ApiKey');
        let secret: Str = undefined;
        if (this.secret !== undefined) {
            secret = this.secret;
        } else {
            secret = this.safeString (this.options, 'l2Secret');
        }
        const passphrase = (this.password !== undefined) ? this.password : this.safeString (this.options, 'l2Passphrase');
        const auth: Dict = { 'apiKey': apiKey, 'secret': secret, 'passphrase': passphrase };
        // an empty markets list subscribes to every market the user is active in
        const subscribeMsg: Dict = { 'auth': auth, 'markets': [], 'type': 'user' };
        const url = this.urls['api']['wsUser'];
        const subscribeHash = 'user';
        return await this.watch (url, messageHash, this.extend (subscribeMsg, params), subscribeHash);
    }

    handleOrder (client: Client, event: Dict): void {
        if (this.orders === undefined) {
            const limit = this.safeInteger (this.options, 'ordersLimit', 1000);
            this.orders = new ArrayCacheByOutcomeById (limit);
        }
        const stored = this.orders;
        const parsed = this.parsePredictionOrder (this.extend ({}, event));
        stored.append (parsed);
        client.resolve (stored, 'orders');
        const outcome = this.safeString (parsed, 'outcome');
        if (outcome !== undefined) {
            client.resolve (stored, 'orders::' + outcome);
        }
    }

    handleMyTrade (client: Client, event: Dict): void {
        if (this.myTrades === undefined) {
            const limit = this.safeInteger (this.options, 'tradesLimit', 1000);
            this.myTrades = new ArrayCacheByOutcomeById (limit);
        }
        const stored = this.myTrades;
        const parsed = this.parsePredictionTrade (this.extend ({}, event));
        stored.append (parsed);
        client.resolve (stored, 'myTrades');
        const outcome = this.safeString (parsed, 'outcome');
        if (outcome !== undefined) {
            client.resolve (stored, 'myTrades::' + outcome);
        }
    }

    tokenIdToSymbol (tokenId: Str): Str {
        if ((tokenId === undefined) || (tokenId === '')) {
            return undefined;
        }
        // outcome tokens are keyed in outcomes_by_id (populated by fetchEvents/loadMarkets);
        // fall back to markets_by_id for the standard market lookup
        const outcomeObj = this.safeDict (this.outcomes_by_id, tokenId);
        if (outcomeObj !== undefined) {
            return this.safeString (outcomeObj, 'outcome');
        }
        // safe dict/string access: a bare marketsById[tokenId] / market['market'] is undefined in JS
        // but raises KeyError in Python when the token isn't a market id (the ws trade path hits this)
        const market = this.safeDict (this.markets_by_id, tokenId);
        return this.safeString2 (market, 'market', 'symbol');
    }

    parsePolyTimestamp (raw: Str): Int {
        if (raw === undefined) {
            return undefined;
        }
        return this.parseToInt (raw);
    }
}
