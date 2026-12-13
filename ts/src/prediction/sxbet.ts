import { keccak_256 as keccak } from '@noble/hashes/sha3.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import Exchange from '../abstract/prediction/sxbet.js';
import { ecdsa } from '../base/functions/crypto.js';
import { ROUND, DECIMAL_PLACES, TICK_SIZE } from '../base/functions/number.js';
import { Precise } from '../base/Precise.js';
import { ArrayCache, ArrayCacheByOutcomeById } from '../base/ws/Cache.js';
import { AccountNotEnabled, ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, DuplicateOrderId, ExchangeError, InsufficientFunds, InvalidOrder, MarketClosed, NotSupported, OrderNotFillable, OrderNotFound, PermissionDenied } from '../base/errors.js';
import type Client from '../base/ws/Client.js';
import type { WsOrderBook } from '../base/ws/OrderBook.js';
import type { OrderSide, OrderType, Balances, Dict, Endpoint, Int, int, Market, NullableDict, Num, PredictionEvent, PredictionOrder, PredictionOrderBook, PredictionPosition, PredictionSettlement, PredictionTicker, PredictionTickers, PredictionTrade, Str, Strings, fetchEventsParams, Bool, List } from '../base/types.js';

// ---------------------------------------------------------------------------

/**
 * @class sxbet
 * @augments Exchange
 */
export default class sxbet extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'sxbet',
            'name': 'SX Bet',
            'countries': [],
            'rateLimit': 120, // 500 req/min baseline; /orders is 5500/min, /trades is 200/min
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
                'cancelAllOrders': true,
                'cancelOrder': true,
                'cancelOrders': true,
                'createOrder': true,
                'fetchBalance': true,
                'fetchClosedOrders': false,
                'fetchEvent': true,
                'fetchEvents': true,
                'fetchMarkets': true,
                'fetchMyTrades': true,
                'fetchOHLCV': false,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': true,
                'fetchPositions': true,
                'fetchSettlements': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTrades': true,
                'prediction': true,
                'watchMyTrades': true,
                'watchOrderBook': true,
                'watchOrders': true,
                'watchTicker': true,
                'watchTrades': true,
            },
            'urls': {
                'logo': 'https://github.com/user-attachments/assets/6d1d1e37-2b9c-4011-93c6-c9c25cd2c2f7',
                'api': {
                    'sxbet': 'https://api.sx.bet',
                    'ws': 'wss://realtime.sx.bet/connection/websocket',
                },
                'test': {
                    'sxbet': 'https://api.toronto.sx.bet',
                    'ws': 'wss://realtime.toronto.sx.bet/connection/websocket',
                },
                'www': 'https://sx.bet',
                'doc': [ 'https://docs.sx.bet' ],
            },
            'api': {
                'sxbet': {
                    'public': {
                        'get': {
                            'metadata/obv3': { 'cost': 1 } as Endpoint<Dict>,
                            'orderbook-v3/snapshot': { 'cost': 1 } as Endpoint<Dict>,
                            'trades-v3/public': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/active': { 'cost': 1 } as Endpoint<Dict>,
                            'markets/find': 1,
                            'markets/popular': 1,
                            'trades/consolidated': 1,
                            'trades/orders': 1,
                            'trades/portfolio/refunds': 1,
                            'fixture/active': 1,
                            'fixture/status': 1,
                            'sports': 1,
                            'leagues': 1,
                            'leagues/active': 1,
                            'teams': 1,
                            'live-scores': 1,
                        },
                    },
                    'private': {
                        'get': {
                            'user/realtime-token-v3/api-key': { 'cost': 1 } as Endpoint<Dict>,
                            'user/proxy': { 'cost': 1 } as Endpoint<Dict>,
                            'user/balance-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'user/transfer-to-proxy/pending': 1,
                            'user/transfer-to-proxy/status': 1,
                            'orders-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'orders-v3/{orderId}': { 'cost': 1 } as Endpoint<Dict>,
                            'orders-v3/odds/best': { 'cost': 1 } as Endpoint<Dict>,
                            'trades-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'fills-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'positions-v3': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'delete': {
                            'orders-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'orders-v3/event': { 'cost': 1 } as Endpoint<Dict>,
                            'orders-v3/all': { 'cost': 1 } as Endpoint<Dict>,
                        },
                        'post': {
                            'orders-v3': { 'cost': 1 } as Endpoint<Dict>,
                            'user/deploy-proxy': 1,
                            'user/transfer-to-proxy': { 'cost': 1 } as Endpoint<Dict>,
                            'heartbeat/v3': 1,
                        },
                    },
                },
            },
            'requiredCredentials': {
                // apiKey is the x-sx-api-key header - every private v3 route authenticates with it;
                // trading additionally needs walletAddress (order 'maker' field) and privateKey
                'apiKey': true,
                'secret': false,
                'walletAddress': true,
                'privateKey': true,
            },
            'fees': {
                'trading': {
                    'tierBased': false,
                    'percentage': true,
                    // per-account fee rates live behind GET /user/fees-v3 and default to zero;
                    // there is no public venue-wide maker/taker schedule to mirror here
                    'maker': 0.0,
                    'taker': 0.0,
                },
            },
            'exceptions': {
                // sx.bet errors come as { "error": "Bad Request", "message": <CODE or [strings]>, "statusCode": 4xx };
                // per-order statuses inside a 200 createOrder response reuse the same codes
                'exact': {
                    'INSUFFICIENT_BALANCE': InsufficientFunds,   // maker token balance too low
                    'INVALID_MARKET': BadRequest,   // non-unique marketHashes in one request
                    'ORDERS_ALREADY_EXIST': DuplicateOrderId,
                    'TOO_MANY_DIFFERENT_MARKETS': BadRequest,   // more than 3 markets in a single request
                    'ORDERS_MUST_HAVE_IDENTICAL_MARKET': BadRequest,
                    'BAD_BASE_TOKEN': BadRequest,   // all orders must share one base token
                    'INSUFFICIENT_KYC': PermissionDenied,
                    'PROXY_NOT_DEPLOYED': AccountNotEnabled,   // live-verified v3: the account's obv3 proxy wallet is not deployed yet - call approve() (deploys and funds it)
                    'INVALID_USER': AuthenticationError,   // live-verified v3: the x-sx-api-key does not belong to a registered user on the target network
                    'BAD_AUTH': AuthenticationError,   // live-verified v3: missing or malformed x-sx-api-key
                    'ERC20_PERMIT_BAD_SPENDER': BadRequest,   // live-verified v3: transfer-to-proxy permit signed for the wrong executor
                    'BASE_TOKENS_NOT_SAME': BadRequest,
                    'MARKETS_NOT_SAME': BadRequest,
                    'DIRECTIONS_NOT_SAME': BadRequest,
                    'INVALID_ORDERS': OrderNotFillable,   // a targeted order is no longer active
                    'INVALID_ODDS': InvalidOrder,   // desiredOdds must be below 10^20
                    'PERCENTAGEODDS_UNDEFINED_OR_MALFORMED': InvalidOrder,   // live-verified: maker percentageOdds above the 10^20 cap (price > 1) or malformed
                    'TOTAL_BET_SIZE_TOO_LOW': InvalidOrder,   // live-verified: stake below the venue's minimum bet size
                    'MATCH_STATE_INVALID': MarketClosed,   // fixture not available for betting
                    'PROXY_ACCOUNT_INVALID': BadRequest,
                    'RATE_LIMIT_ORDER_REQUEST_MARKET_COUNT': BadRequest,   // more than 1000 marketHashes queried
                    'BOTH_SPORTXEVENTID_MARKETHASHES_PRESENT': BadRequest,
                    'BAD_MARKET_HASHES': BadRequest,   // invalid or more than 30 hashes on /markets/find
                    'Order not found': OrderNotFound,   // live-verified v3: GET /orders-v3/{orderId} 404s for a missing or foreign id
                },
                'broad': {
                    'no longer supported': NotSupported,   // e.g. "OrderBook V2 is no longer supported" (testnet V3 canary gate)
                    'must be': BadRequest,   // request validation messages like "orders must be an array"
                    'Insufficient available balance': InsufficientFunds,   // live-verified v3: the proxy wallet holds less than the order size
                },
            },
            'options': {
                'marketsPageSize': 100,   // markets per GET /markets/active page (cursor pagination)
                'maxMarketsPages': 50,    // safety cap on pages fetched per markets scan (100 * 50 = 5000 markets)
                // venue-specific fetchEvents scope params accepted by requireEventQuery
                'eventScopeParams': [ 'leagueId', 'sportId' ],
                // per-chain RPC endpoint for the on-chain reads approve() needs (ERC20 name()/nonces());
                // sx.bet's own REST API has no RPC proxy, and /metadata carries no rpcUrl field
                'chains': {
                    '4162': { 'rpcUrl': 'https://rpc-rollup.sx.technology' },
                    '79479957': { 'rpcUrl': 'https://rpc-rollup.toronto.sx.technology' },
                },
                'approveDeadlineSeconds': 7200,
                // the venue rejects expiry 0 and past values - default resting orders to one day
                'defaultOrderExpirySeconds': 86400,
                // the venue caps GET /orders-v3/odds/best at 100 market hashes per request
                'bestOddsBatchSize': 100,
                // the venue caps DELETE /orders-v3 at maxCancelOrders (100, see /metadata/obv3) ids per request
                'cancelOrdersBatchSize': 100,
                'tradesLimit': 1000,
                'ordersLimit': 1000,
                'myTradesLimit': 1000,
            },
            'streaming': {
                // Centrifugo server pings arrive shaped like empty frames and are answered by pong();
                // no client-initiated keepAlive is needed
                'keepAlive': 30000,
            },
        });
    }

    /**
     * @method
     * @name sxbet#fetchMarkets
     * @description retrieves data on all active markets, each becomes one market with its two sides listed under the outcomes key
     * @see https://docs.sx.bet/api-reference/get-markets-active
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {int} [params.limit] max number of markets to collect (defaults to options.marketsPageSize * options.maxMarketsPages, 5000)
     * @returns {object[]} an array of objects representing market data
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const rest = this.omit (params, [ 'limit' ]);
        const userLimit = this.safeInteger (params, 'limit');
        const rawMarkets: Dict[] = await this.fetchRawMarketsPaged (rest, userLimit);
        const markets: Market[] = [];
        const rawMarketsLength = rawMarkets.length;
        for (let i = 0; i < rawMarketsLength; i++) {
            markets.push (this.parseSxbetMarket (rawMarkets[i]));
        }
        const marketsLength = markets.length;
        if ((userLimit !== undefined) && (marketsLength > userLimit)) {
            return this.arraySlice (markets, 0, userLimit);
        }
        return markets;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchRawMarketsPaged
     * @description pages through GET /markets/active (cursor-based via paginationKey/nextKey), stopping once options.maxMarketsPages pages or userLimit raw markets have been collected
     * @param {object} [extra] extra request params merged into every page (e.g. leagueId, sportId, sportXeventId)
     * @param {int} [userLimit] stop collecting once this many raw markets have been gathered
     * @returns {object[]} the raw (unparsed) sx.bet market objects
     */
    async fetchRawMarketsPaged (extra: Dict = {}, userLimit: Int = undefined): Promise<Dict[]> {
        const pageSize = this.safeInteger (this.options, 'marketsPageSize', 100);
        const maxPages = this.safeInteger (this.options, 'maxMarketsPages', 50);
        const rawMarkets: Dict[] = [];
        const collectCap = this.safeInteger ({ 'limit': userLimit }, 'limit');
        let paginationKey: Str = undefined;
        let page = 0;
        while (true) {
            const request: Dict = { 'pageSize': pageSize };
            if (paginationKey !== undefined) {
                request['paginationKey'] = paginationKey;
            }
            const response = await this.sxbetPublicGetMarketsActive (this.extend (request, extra));
            const result = this.safeDict (response, 'data', {});
            const pageMarkets = this.safeList (result, 'markets', []);
            const pageMarketsLength = pageMarkets.length;
            for (let i = 0; i < pageMarketsLength; i++) {
                rawMarkets.push (pageMarkets[i]);
            }
            paginationKey = this.safeString (result, 'nextKey');
            page = page + 1;
            const rawMarketsCount = rawMarkets.length;
            const collectedLength = this.parseToInt (rawMarketsCount);
            if ((pageMarketsLength < pageSize) || (page >= maxPages) || (paginationKey === undefined) || ((collectCap !== undefined) && (collectedLength >= collectCap))) {
                break;
            }
        }
        return rawMarkets;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#filterRawMarketsByFixture
     * @description keeps only the raw markets belonging to one fixture — the venue's own sportXeventId filter on /markets/active is unreliable (observed live returning every fixture), so the scope is enforced client-side
     * @param {object[]} rawMarkets the raw sx.bet market objects
     * @param {string} sportXeventId the fixture id to keep
     * @returns {object[]} the raw markets of that fixture only
     */
    filterRawMarketsByFixture (rawMarkets: Dict[], sportXeventId: string): Dict[] {
        const result: Dict[] = [];
        const rawMarketsLength = rawMarkets.length;
        for (let i = 0; i < rawMarketsLength; i++) {
            const raw = rawMarkets[i];
            if (this.safeString (raw, 'sportXeventId') === sportXeventId) {
                result.push (raw);
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetMarket
     * @description converts a single raw sx.bet market into one ccxt market whose two sides become the outcomes
     * @param {object} raw the raw sx.bet market object
     * @returns {object} a [market structure](https://docs.ccxt.com/#/?id=market-structure)
     */
    parseSxbetMarket (raw: Dict): Market {
        //
        //     {
        //         "status": "ACTIVE",
        //         "marketHash": "0x7154aa3580267e276cccd0f4f826464a05e3efd8e1c81d7717bef6b5ae88b07d",
        //         "outcomeOneName": "Los Angeles Rams",
        //         "outcomeTwoName": "San Francisco 49ers",
        //         "outcomeVoidName": "NO_CONTEST",
        //         "teamOneName": "Los Angeles Rams",
        //         "teamTwoName": "San Francisco 49ers",
        //         "type": 226,
        //         "gameTime": 1789086900,
        //         "line": -2.5, // present on spread/total markets only
        //         "sportXeventId": "L18870109",
        //         "liveEnabled": true,
        //         "sportLabel": "Football",
        //         "sportId": 8,
        //         "leagueId": 243,
        //         "leagueLabel": "NFL",
        //         "mainLine": true,
        //         "isQuarterLineMarket": false
        //     }
        //
        const marketHash = this.safeString (raw, 'marketHash', '');
        const teamOneName: string = this.safeString (raw, 'teamOneName', '');
        const teamTwoName: string = this.safeString (raw, 'teamTwoName', '');
        const outcomeOneName = this.safeString (raw, 'outcomeOneName');
        const outcomeTwoName = this.safeString (raw, 'outcomeTwoName');
        const matchTitle = teamOneName + ' ' + teamTwoName;
        const eventSlug = this.shortenSlug (matchTitle);
        // one fixture carries many markets (moneyline, several spread/total lines, quarter/half
        // variants) whose outcomeOneName text can coincide or nearly coincide, so a text-only
        // slug isn't guaranteed unique. suffix with the market hash instead (always unique,
        // letters+digits only so it survives shortenSlug in one atomic word)
        const hashSuffix = marketHash.slice (-6);
        const marketSlug = this.shortenSlug (outcomeOneName) + '_' + hashSuffix;
        const marketSymbol = this.slugToMarketSymbol (eventSlug, marketSlug);
        const status = this.safeStringUpper (raw, 'status');
        const active = (status === 'ACTIVE');
        // guard against a zero sentinel for "no scheduled game time" - safeTimestamp would
        // turn it into the 1970 epoch
        let gameTime = undefined;
        if (this.safeInteger (raw, 'gameTime', 0) !== 0) {
            gameTime = this.safeTimestamp (raw, 'gameTime');
        }
        const outcomeLabels = [ outcomeOneName, outcomeTwoName ];
        const outcomes: any[] = [];
        for (let oi = 0; oi < outcomeLabels.length; oi++) {
            const label = this.safeString (outcomeLabels, oi);
            const outcomeHandle = this.slugToOutcomeSymbol (eventSlug, marketSlug, label);
            let outcomeSuffix = '';
            if (oi > 0) {
                outcomeSuffix = '-2';
            }
            outcomes.push ({
                'id': marketHash + outcomeSuffix,
                'outcomeId': marketHash + outcomeSuffix,
                'outcome': outcomeHandle,
                'market': marketSymbol,
                'label': label,
                'active': active,
                'winner': undefined,
                'settleFraction': undefined,
                'info': raw,
            });
        }
        return {
            'id': marketHash,
            'market': marketSymbol,
            'base': 'USDC',
            'quote': 'USDC',
            'settle': undefined,
            'baseId': marketHash,
            'quoteId': 'USDC',
            'settleId': undefined,
            'type': 'prediction',
            'marketType': 'binary',
            'executionModel': 'clob',
            'spot': false,
            'margin': false,
            'swap': false,
            'future': false,
            'option': false,
            'prediction': true,
            'active': active,
            'resolved': false,
            'resolvedOutcome': undefined,
            'contract': false,
            'linear': undefined,
            'inverse': undefined,
            'contractSize': undefined,
            'expiry': gameTime,
            'expiryDatetime': this.iso8601 (gameTime),
            'strike': undefined,
            'optionType': undefined,
            // no trading-fee percentage found anywhere in the docs/metadata (oracleFees is a
            // resolution/oracle fee, not a per-trade maker/taker cut) - 0 until live data says otherwise
            'taker': 0,
            'maker': 0,
            'percentage': true,
            'tierBased': false,
            'feeSide': 'get',
            'precision': {
                // USDC stakes have 6 decimals; prices sit on the odds ladder (oddsLadderStepSize
                // 125 in 1e-5 units on both networks — see /metadata), i.e. a 0.00125 step
                'amount': 0.000001,
                'price': 0.00125,
            },
            'limits': {
                'leverage': { 'min': 1, 'max': 1 },
                // /metadata/obv3 publishes limits.orderSizeMinimum '1' (1 USDC, 1000000 base units)
                // on both networks - the stake and its cost share the same floor
                'amount': { 'min': 1, 'max': undefined },
                'price': { 'min': 0, 'max': 1 },
                'cost': { 'min': 1, 'max': undefined },
            },
            'outcomes': outcomes,
            'info': raw,
            'created': undefined,
        } as unknown as Market;
    }

    /**
     * @method
     * @name sxbet#fetchEvents
     * @description fetches sx.bet fixtures (one fixture = one event, its markets are every moneyline/spread/total line on that fixture) scoped by eventId, leagueId, sportId or a free-text query/tags match against team and league names — always live from the API, never the local cache (it POPULATES the cache for later event()/outcome lookups). query/queries/tags are matched client-side over a bounded scan of /markets/active — the venue's GET /search covers team names only (not league or sport labels) and is not wired here yet
     * @see https://docs.sx.bet/api-reference/get-markets-active
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.eventId] direct lookup by unified event id (the sx.bet sportXeventId, e.g. 'L18870109')
     * @param {string} [params.query] free-text search matched against team and league names
     * @param {string[]} [params.queries] multiple free-text searches (alternative to query, unioned)
     * @param {string[]} [params.tags] matched identically to query/queries (sx.bet has no tag taxonomy)
     * @param {int} [params.leagueId] sx.bet league id (e.g. 243 for NFL) — fetched server-side
     * @param {int} [params.sportId] sx.bet sport id (e.g. 8 for Football) — fetched server-side
     * @param {string} [params.status] 'active' | 'inactive' | 'closed' | 'all'
     * @param {int} [params.limit] max number of events to return
     * @returns {object[]} an array of event structures
     */
    override async fetchEvents (params: fetchEventsParams = {}): Promise<PredictionEvent[]> {
        this.requireEventQuery (params);
        const eventId = this.safeString2 (params, 'eventId', 'slug');
        const leagueId = this.safeString (params, 'leagueId');
        const sportId = this.safeString (params, 'sportId');
        const queries: string[] = this.parseSearchQueries (params);
        const tags = this.safeList (params, 'tags', []);
        const tagsLength = tags.length;
        for (let i = 0; i < tagsLength; i++) {
            queries.push (this.safeString (tags, i, ''));
        }
        const rest = this.omit (params, [ 'eventId', 'slug', 'leagueId', 'sportId', 'query', 'queries', 'tags', 'status', 'sort', 'searchIn', 'limit' ]);
        let rawMarkets: Dict[] = [];
        if (eventId !== undefined) {
            rawMarkets = await this.fetchRawMarketsPaged (this.extend ({ 'sportXeventId': eventId }, rest), undefined);
            // the venue's sportXeventId filter on /markets/active is unreliable (observed live
            // returning every fixture) — enforce the scope client-side
            rawMarkets = this.filterRawMarketsByFixture (rawMarkets, eventId);
        } else if (leagueId !== undefined) {
            rawMarkets = await this.fetchRawMarketsPaged (this.extend ({ 'leagueId': leagueId }, rest), undefined);
        } else if (sportId !== undefined) {
            rawMarkets = await this.fetchRawMarketsPaged (this.extend ({ 'sportId': sportId }, rest), undefined);
        } else {
            // no server-side scope left, only query/tags — full scan honoring the fetchMarkets
            // bound, then filter client-side (the venue's /search covers team names only)
            rawMarkets = await this.fetchRawMarketsPaged (rest, undefined);
        }
        const queriesLength = queries.length;
        if (queriesLength > 0) {
            const filtered: Dict[] = [];
            const preFilterLength = rawMarkets.length;
            for (let i = 0; i < preFilterLength; i++) {
                if (this.matchesEventQuery (rawMarkets[i], queries)) {
                    filtered.push (rawMarkets[i]);
                }
            }
            rawMarkets = filtered;
        }
        const grouped: Dict = {};
        const order: string[] = [];
        const rawMarketsLength = rawMarkets.length;
        for (let i = 0; i < rawMarketsLength; i++) {
            const raw = rawMarkets[i];
            const sportXeventId = this.safeString (raw, 'sportXeventId');
            if (sportXeventId === undefined) {
                continue;
            }
            if (!(sportXeventId in grouped)) {
                grouped[sportXeventId] = [];
                order.push (sportXeventId);
            }
            grouped[sportXeventId].push (raw);
        }
        if (this.markets === undefined) {
            this.markets = this.createSafeDictionary ();
        }
        const result: any[] = [];
        const orderLength = order.length;
        for (let i = 0; i < orderLength; i++) {
            const fixtureId = order[i];
            const event = this.parseEvent (fixtureId, grouped[fixtureId]);
            const evMarkets = this.safeList (event, 'markets', []);
            const evMarketsLength = evMarkets.length;
            for (let j = 0; j < evMarketsLength; j++) {
                const m = evMarkets[j];
                const marketKey: string = this.safeString (m, 'market', '');
                this.markets[marketKey] = m;
            }
            result.push (event);
        }
        this.populateOutcomes ();
        this.setEvents (result);
        const postParams = this.omit (params, [ 'leagueId', 'sportId', 'query', 'queries', 'tags' ]);
        return this.applyEventFetchParams (result, postParams, []);
    }

    /**
     * @method
     * @name sxbet#fetchEvent
     * @description fetches a single sx.bet fixture (event) by its sportXeventId
     * @see https://docs.sx.bet/api-reference/get-markets-active
     * @param {string} id the sx.bet sportXeventId, e.g. 'L18870109'
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction event structure](https://docs.ccxt.com/#/?id=prediction-event-structure)
     */
    override async fetchEvent (id: string, params: Dict = {}): Promise<PredictionEvent> {
        let rawMarkets: Dict[] = [];
        rawMarkets = await this.fetchRawMarketsPaged (this.extend ({ 'sportXeventId': id }, params), undefined);
        // enforce the fixture scope client-side — see filterRawMarketsByFixture
        rawMarkets = this.filterRawMarketsByFixture (rawMarkets, id);
        const rawMarketsLength = rawMarkets.length;
        if (rawMarketsLength === 0) {
            throw new BadSymbol (this.id + ' fetchEvent() could not find an active fixture ' + id);
        }
        const event: any = this.parseEvent (id, rawMarkets);
        this.indexEventOutcomes (event);
        this.setEvents ([ event ]);
        return event;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#matchesEventQuery
     * @description checks a raw market's team/league names against a list of free-text queries, matching in either direction (a short user query inside a long name, or — since fetchEvents derives its fallback test query from an already-slugified handle — a long joined query containing a short name)
     * @param {object} raw the raw sx.bet market object
     * @param {string[]} queries lowercase-insensitive free-text queries
     * @returns {boolean} whether any query matches any of the market's team/league/outcome names
     */
    matchesEventQuery (raw: Dict, queries: string[]): boolean {
        const fields = [
            this.safeString (raw, 'teamOneName'),
            this.safeString (raw, 'teamTwoName'),
            this.safeString (raw, 'leagueLabel'),
            this.safeString (raw, 'sportLabel'),
            this.safeString (raw, 'outcomeOneName'),
            this.safeString (raw, 'outcomeTwoName'),
        ];
        const queriesLength = queries.length;
        for (let qi = 0; qi < queriesLength; qi++) {
            const query = queries[qi].toLowerCase ();
            if (query === '') {
                continue;
            }
            for (let fi = 0; fi < fields.length; fi++) {
                const field = this.safeString (fields, fi, '');
                if (field === '') {
                    continue;
                }
                const fieldLower = field.toLowerCase ();
                if ((query.indexOf (fieldLower) >= 0) || (fieldLower.indexOf (query) >= 0)) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseEvent
     * @description groups a fixture's raw markets (all sharing one sportXeventId) into one unified event structure
     * @param {string} fixtureId the sx.bet sportXeventId
     * @param {object[]} rawMarkets the raw sx.bet market objects belonging to this fixture
     * @returns {object} an event structure
     */
    parseEvent (fixtureId: string, rawMarkets: Dict[]): PredictionEvent {
        const marketsList: any[] = [];
        let anyActive = false;
        let earliestGameTime = this.safeInteger ({}, 'gameTime');
        let teamOneName: Str = undefined;
        let teamTwoName: Str = undefined;
        let leagueLabel: Str = undefined;
        const rawMarketsLength = rawMarkets.length;
        for (let i = 0; i < rawMarketsLength; i++) {
            const raw = rawMarkets[i];
            const parsed = this.parseSxbetMarket (raw);
            if (parsed === undefined) {
                throw new ExchangeError (this.id + ' parseEvent() could not resolve parsed market');
            }
            marketsList.push (parsed);
            if (this.safeBool (parsed, 'active', false)) {
                anyActive = true;
            }
            if (teamOneName === undefined) {
                teamOneName = this.safeString (raw, 'teamOneName');
                teamTwoName = this.safeString (raw, 'teamTwoName');
                leagueLabel = this.safeString (raw, 'leagueLabel');
            }
            const gameTime = this.safeInteger (raw, 'gameTime');
            // skip the zero sentinel for "no scheduled game time" so it can't become the epoch
            if ((gameTime !== undefined) && (gameTime !== 0) && ((earliestGameTime === undefined) || (gameTime < earliestGameTime))) {
                earliestGameTime = gameTime;
            }
        }
        const end = this.safeTimestamp ({ 'gameTime': earliestGameTime }, 'gameTime');
        // some fixtures carry no team names on their market rows - fall back to the fixture id
        // so the unified event handle is never empty or built from stringified nulls
        let title: Str = undefined;
        let eventSlug: Str = undefined;
        if ((teamOneName !== undefined) && (teamTwoName !== undefined)) {
            title = teamOneName + ' vs ' + teamTwoName;
            const matchTitle = teamOneName + ' ' + teamTwoName;
            eventSlug = this.shortenSlug (matchTitle);
        } else {
            eventSlug = this.shortenSlug (fixtureId);
        }
        return {
            'id': fixtureId,
            'slug': fixtureId,
            'event': eventSlug,
            'title': title,
            'description': undefined,
            'category': leagueLabel,
            'tags': undefined,
            'markets': marketsList,
            'mutuallyExclusive': false,
            'active': anyActive,
            'resolved': undefined,
            'volume': undefined,
            'liquidity': undefined,
            'created': undefined,
            'createdDatetime': undefined,
            'end': end,
            'endDatetime': this.iso8601 (end),
            'image': undefined,
            'url': undefined,
            'info': rawMarkets,
        };
    }

    /**
     * @ignore
     * @method
     * @name sxbet#loadSxObv3Metadata
     * @description fetches and caches GET /metadata/obv3 - the v3 orderbook metadata carrying the ready-made EIP-712 domain, the active base asset and the order size limits
     * @see https://docs.sx.bet/api-reference/get-metadata-obv3
     * @returns {object} the cached obv3 metadata data object
     */
    async loadSxObv3Metadata (): Promise<Dict> {
        const cached = this.safeDict (this.options, 'sxObv3Metadata');
        if (cached !== undefined) {
            return cached;
        }
        const response = await this.sxbetPublicGetMetadataObv3 ();
        const data = this.safeDict (response, 'data', {});
        this.options['sxObv3Metadata'] = data;
        return data;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#roundOddsToLadder
     * @description rounds an implied probability (0-1) to sx.bet's odds ladder (oddsLadderStepSize is in units of 1e-5, e.g. 125 -> a 0.125% step) — a maker's percentageOdds is rejected unless it lands exactly on the ladder
     * @param {string} probability the implied probability in decimal-string form (0-1)
     * @param {string} oddsLadderStepSize the raw oddsLadderStepSize from /metadata/obv3 (e.g. '125')
     * @returns {string} the probability rounded to the nearest ladder step, in decimal-string form
     */
    roundOddsToLadder (probability: Str, oddsLadderStepSize: string): string {
        const tickSize = Precise.stringDiv (oddsLadderStepSize, '100000', 10);
        return this.decimalToPrecision (probability, ROUND, tickSize, TICK_SIZE);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#hashEip712Digest
     * @description hashes an EIP-712 encoded payload (domainSeparator‖structHash, prefixed with 0x1901 by ethEncodeStructuredData) down to the final 32-byte digest to sign, used by sx.bet's taker-fill and cancel signatures
     * @param {Uint8Array} encoded the output of this.ethEncodeStructuredData (domain, types, message)
     * @returns {string} the 32-byte digest to ecdsa-sign, in '0x'-prefixed hex form
     */
    hashEip712Digest (encoded: any): string {
        return '0x' + this.hash (encoded, keccak, 'hex');
    }

    /**
     * @ignore
     * @method
     * @name sxbet#signDigest
     * @description ecdsa-signs a 32-byte digest and assembles the r‖s‖v hex signature sx.bet expects
     * @param {string} digest the '0x'-prefixed 32-byte digest to sign
     * @param {string} privateKey the signer's private key
     * @returns {string} a '0x'-prefixed 65-byte hex signature (r‖s‖v)
     */
    signDigest (digest: string, privateKey: string): string {
        const signature = ecdsa (digest.slice (-64), privateKey.slice (-64), secp256k1, undefined);
        // assign to bare locals before padStart — the php transpiler's str_pad regex only
        // matches a simple identifier, an expression form leaks a raw padStart() call
        const rRaw = this.safeString (signature, 'r', '');
        const sRaw = this.safeString (signature, 's', '');
        const r = rRaw.padStart (64, '0');
        const s = sRaw.padStart (64, '0');
        const v = this.intToBase16 (this.sum (27, signature['v']));
        return '0x' + r + s + v;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchErc20Name
     * @description reads an ERC20 token's name() via eth_call (needed for the Permit EIP-712 domain — must match the token's real on-chain name or the signature fails verification)
     * @param {string} rpcUrl the RPC endpoint to call
     * @param {string} tokenAddress the token contract address
     * @returns {string} the token's on-chain name
     */
    async fetchErc20Name (rpcUrl: Str, tokenAddress: string): Promise<string> {
        const nameCallData = '0x06fdde03'; // name()
        const result = await this.ethRpc (rpcUrl, 'eth_call', [ { 'to': tokenAddress, 'data': nameCallData }, 'latest' ]);
        const hex = this.remove0xPrefix (result);
        // dynamic ABI string return: [32-byte offset][32-byte length][utf8 bytes, right-padded]
        const lengthHex = hex.slice (64, 128);
        const length = this.parseToInt (this.hexToInt (lengthHex));
        const dataEnd = this.sum (128, length * 2);
        const dataHex = hex.slice (128, dataEnd);
        return this.decode (this.base16ToBinary (dataHex));
    }

    /**
     * @ignore
     * @method
     * @name sxbet#hexToInt
     * @description parses a hex string (no '0x' prefix) into an integer — plain digit-by-digit, since JS's parseInt (hex, 16) two-argument form has no portable equivalent across languages/transpilers. Only used for small values (byte lengths, permit nonces), safe well within the float-precision range
     * @param {string} hex the hex string, no '0x' prefix
     * @returns {int} the parsed integer
     */
    hexToInt (hex: string): int {
        const digits = '0123456789abcdef';
        const lowerHex = hex.toLowerCase ();
        const hexLength = lowerHex.length;
        let result = 0;
        for (let i = 0; i < hexLength; i++) {
            const ch = lowerHex[i];
            const digitValue = this.parseToInt (digits.indexOf (ch));
            const shifted = result * 16;
            result = this.parseToInt (this.sum (shifted, digitValue));
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchSxbetProxy
     * @description fetches the account's obv3 proxy wallet state
     * @see https://docs.sx.bet/api-reference/get-user-proxy
     * @returns {object} the raw proxy data ({obv3ProxyWalletAddress, deployed, multisigSafeAddress})
     */
    async fetchSxbetProxy (): Promise<Dict> {
        const response = await this.sxbetPrivateGetUserProxy ();
        const data = this.safeDict (response, 'data', {});
        return data;
    }

    /**
     * @method
     * @name sxbet#approve
     * @description funds the account's obv3 proxy wallet - v3 trading capital must sit inside the proxy. Deploys the proxy first when absent, then moves USDC from the wallet into it via a gasless EIP-2612 Permit signature (POST /user/transfer-to-proxy)
     * @see https://docs.sx.bet/api-reference/post-user-transfer-to-proxy
     * @see https://docs.sx.bet/api-reference/post-user-deploy-proxy
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {float} [params.amount] the USDC amount to move into the proxy (required)
     * @param {string} [params.tokenAddress] the token to transfer, defaults to the active base token
     * @param {string} [params.spender] the transfer executor granted the permit, defaults to options.transferToProxySpender or the obv3 transferToProxyExecutorAddress
     * @param {int} [params.deadline] unix seconds the permit signature expires at, defaults to options.approveDeadlineSeconds from now
     * @param {string} [params.rpcUrl] overrides the chain's default RPC endpoint (see options.chains)
     * @returns {object} a dict with the raw response and the transfer sessionId
     */
    async approve (params: Dict = {}): Promise<any> {
        this.checkRequiredCredentials ();
        const amount = this.safeNumber (params, 'amount');
        if (amount === undefined) {
            throw new ArgumentsRequired (this.id + ' approve() requires params.amount - the USDC amount to move into the proxy wallet');
        }
        const proxy = await this.fetchSxbetProxy ();
        const deployed = this.safeBool (proxy, 'deployed', false);
        if (!deployed) {
            await this.sxbetPrivatePostUserDeployProxy ();
            // deployment is asynchronous - poll until the proxy exists
            for (let i = 0; i < 30; i++) {
                await this.sleep (2000);
                const state = await this.fetchSxbetProxy ();
                if (this.safeBool (state, 'deployed', false)) {
                    break;
                }
            }
        }
        const obv3 = await this.loadSxObv3Metadata ();
        const activeAsset = this.safeDict (obv3, 'activeAsset', {});
        const chainId = this.safeInteger (obv3, 'chainId');
        const usdcAddress = this.safeString (activeAsset, 'baseToken');
        // the permit spender is the venue's transfer-to-proxy executor, published in /metadata/obv3
        const executorAddress = this.safeString (obv3, 'transferToProxyExecutorAddress');
        const tokenAddress = this.safeString (params, 'tokenAddress', usdcAddress);
        if (tokenAddress === undefined) {
            throw new BadRequest (this.id + ' approve() could not resolve the base token address from /metadata/obv3');
        }
        const [ spender, paramsSpender ] = this.handleOptionStringAndParams2 (params, 'approve', 'spender', 'transferToProxySpender', executorAddress);
        if (spender === undefined) {
            throw new BadRequest (this.id + ' approve() could not resolve the transfer-to-proxy executor from /metadata/obv3 - pass params.spender');
        }
        const chains = this.safeDict (this.options, 'chains', {});
        const chainIdString = this.numberToString (chainId);
        const chainConfig = this.safeDict (chains, chainIdString, {});
        const rpcUrl = this.safeString (paramsSpender, 'rpcUrl', this.safeString (chainConfig, 'rpcUrl'));
        if (rpcUrl === undefined) {
            const chainIdDisplay = (chainIdString !== undefined) ? chainIdString : '';
            throw new ArgumentsRequired (this.id + ' approve() has no RPC endpoint configured for chainId ' + chainIdDisplay + ' - pass params.rpcUrl');
        }
        const owner = this.walletAddress;
        const nonceCallData = '0x7ecebe00' + this.padHexAddress (owner); // nonces(address)
        const nonceResult = await this.ethRpc (rpcUrl, 'eth_call', [ { 'to': tokenAddress, 'data': nonceCallData }, 'latest' ]);
        const nonceResultHex = this.safeString ([ nonceResult ], 0);
        const nonceHex = this.hexToRlpBytes (nonceResultHex);
        const nonce = (nonceHex === '') ? '0' : this.numberToString (this.hexToInt (nonceHex));
        const tokenName = await this.fetchErc20Name (rpcUrl, tokenAddress);
        const defaultDeadlineSeconds = this.safeInteger (this.options, 'approveDeadlineSeconds', 7200);
        const deadline = this.safeInteger (paramsSpender, 'deadline', this.sum (this.seconds (), defaultDeadlineSeconds));
        const value = this.decimalToPrecision (Precise.stringMul (this.numberToString (amount), '1000000'), ROUND, 0, DECIMAL_PLACES);
        const domain: Dict = { 'name': tokenName, 'version': '1', 'chainId': chainId, 'verifyingContract': tokenAddress };
        const messageTypes: Dict = {
            'Permit': [
                { 'name': 'owner', 'type': 'address' },
                { 'name': 'spender', 'type': 'address' },
                { 'name': 'value', 'type': 'uint256' },
                { 'name': 'nonce', 'type': 'uint256' },
                { 'name': 'deadline', 'type': 'uint256' },
            ],
        };
        const messageData: Dict = { 'owner': owner, 'spender': spender, 'value': value, 'nonce': nonce, 'deadline': deadline };
        const encoded = this.ethEncodeStructuredData (domain, messageTypes, messageData);
        const digest = this.hashEip712Digest (encoded);
        const signature = this.signDigest (digest, this.privateKey);
        const request: Dict = {
            'owner': owner,
            'spender': spender,
            'tokenAddress': tokenAddress,
            'value': value,
            'deadline': this.numberToString (deadline),
            'signature': signature,
        };
        const rest = this.omit (paramsSpender, [ 'amount', 'tokenAddress', 'deadline', 'rpcUrl' ]);
        const response = await this.sxbetPrivatePostUserTransferToProxy (this.extend (request, rest));
        const data = this.safeDict (response, 'data', {});
        return {
            'info': response,
            'id': this.safeString (data, 'sessionId'),
        };
    }

    /**
     * @method
     * @name sxbet#createOrder
     * @description places an order on sx.bet's v3 unified orderbook - a 'limit' order rests with GTC time-in-force, a 'market' order fills immediately with IOC (or FOK via params.timeInForce). sx.bet has no shares - 'amount' is the USDC stake to risk, and 'price' is the implied probability (0-1) of the requested outcome. 'sell' bets the OPPOSITE outcome of the one requested (sx.bet is bilateral: there is no owned position to sell, only the complementary side of the same market)
     * @see https://docs.sx.bet/api-reference/post-orders-v3
     * @param {string} outcome unified outcome or outcome token id
     * @param {string} type 'limit' (GTC resting order) or 'market' (IOC immediate fill)
     * @param {string} side 'buy' backs the requested outcome, 'sell' backs the complementary one
     * @param {float} amount the USDC amount to stake/risk
     * @param {float} [price] implied probability (0-1) of the requested outcome; required for both order types
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.timeInForce] overrides the derived value - 'GTC', 'IOC' or 'FOK'
     * @param {int} [params.expiry] unix seconds the order expires at; must be in the future (zero and past values are rejected, so is anything inside the fixture's betting-delay window - /metadata/obv3 resolves the delay per sport/league, live vs pregame), defaults to options.defaultOrderExpirySeconds from now
     * @param {string} [params.salt] overrides the random salt differentiating this order
     * @param {string} [params.clientOrderId] caller-chosen id echoed back on reads (max 64 chars)
     * @param {boolean} [params.waitForOutcome] wait for the matching outcome inline (default true)
     * @param {boolean} [params.useBetCredits] fund the stake from bet credits instead of the proxy balance (IOC/FOK only)
     * @param {string} [params.externalUserId] partner attribution id echoed back on order, fill and trade reads
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async createOrder (outcome: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<PredictionOrder> {
        this.checkRequiredCredentials ();
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        if ((type !== 'limit') && (type !== 'market')) {
            throw new InvalidOrder (this.id + " createOrder() type must be 'limit' or 'market', got " + type);
        }
        if (price === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder() requires a price - the implied probability of the requested outcome');
        }
        // the venue has no post-only or trigger mechanics - reject the unified params instead
        // of forwarding fields the exchange would silently ignore
        const postOnly = this.safeBool (params, 'postOnly', false);
        if (postOnly) {
            throw new NotSupported (this.id + ' createOrder() does not support postOnly - GTC orders may cross on entry');
        }
        const triggerPrice = this.safeStringN (params, [ 'triggerPrice', 'stopLossPrice', 'takeProfitPrice' ]);
        if (triggerPrice !== undefined) {
            throw new NotSupported (this.id + ' createOrder() does not support trigger, stop-loss or take-profit orders');
        }
        const marketHash = this.safeString (outcomeObj['info'], 'marketHash', '');
        const outcomeId = this.safeString (outcomeObj, 'outcomeId');
        const isOutcomeOne = (outcomeId === marketHash);
        const isBuy = (side === 'buy');
        // 'sell' bets the complementary outcome, mirroring the requested outcome's own probability -
        // matches the normalize-to-one-book convention used by other prediction venues
        const isMakerBettingOutcomeOne = (isBuy) ? isOutcomeOne : !isOutcomeOne;
        const priceStr = this.numberToString (price);
        const probability = (isBuy) ? priceStr : Precise.stringSub ('1', priceStr);
        const obv3 = await this.loadSxObv3Metadata ();
        const domain = this.safeDict (obv3, 'domain', {});
        const activeAsset = this.safeDict (obv3, 'activeAsset', {});
        const baseToken = this.safeString (activeAsset, 'baseToken');
        const oddsLadderStepSize = this.numberToString (this.safeInteger (obv3, 'oddsLadderStepSize', 125));
        const roundedProbability = this.roundOddsToLadder (probability, oddsLadderStepSize);
        const percentageOdds = this.decimalToPrecision (Precise.stringMul (roundedProbability, '100000000000000000000'), ROUND, 0, DECIMAL_PLACES);
        const amountStr = this.numberToString (amount);
        const totalBetSize = this.decimalToPrecision (Precise.stringMul (amountStr, '1000000'), ROUND, 0, DECIMAL_PLACES);
        const saltNumber = this.safeString (params, 'salt', this.numberToString (this.milliseconds ()));
        // the request body carries the salt in 32-byte-hex form; the signed struct carries the
        // same value in uint256 form - both parse to one number server-side. assign to bare locals
        // before padStart - see the transpiler notes
        const saltHexRaw = this.intToBase16 (this.parseToInt (saltNumber));
        const saltHexPadded = saltHexRaw.padStart (64, '0');
        const saltHex = '0x' + saltHexPadded;
        const defaultExpirySeconds = this.safeInteger (this.options, 'defaultOrderExpirySeconds', 86400);
        const expiry = this.safeInteger (params, 'expiry', this.sum (this.seconds (), defaultExpirySeconds));
        let defaultTif: Str = 'IOC';
        if (type === 'limit') {
            defaultTif = 'GTC';
        }
        const [ timeInForce, paramsTimeInForce ] = this.handleOptionStringAndParams (params, 'createOrder', 'timeInForce', defaultTif);
        // an explicit IOC/FOK on a 'limit' order is honored verbatim - the venue executes exactly
        // that time-in-force. only GTC on a 'market' order is refused: it would silently rest,
        // contradicting the immediate-fill semantics the type promises
        if ((type === 'market') && (timeInForce === 'GTC')) {
            throw new InvalidOrder (this.id + " createOrder() market orders cannot be GTC - use type 'limit' for a resting order");
        }
        const maker = this.walletAddress;
        const messageTypes: Dict = {
            'Order': [
                { 'name': 'marketHash', 'type': 'bytes32' },
                { 'name': 'baseToken', 'type': 'address' },
                { 'name': 'totalBetSize', 'type': 'uint256' },
                { 'name': 'percentageOdds', 'type': 'uint256' },
                { 'name': 'salt', 'type': 'uint256' },
                { 'name': 'expiry', 'type': 'uint256' },
                { 'name': 'maker', 'type': 'address' },
                { 'name': 'isMakerBettingOutcomeOne', 'type': 'bool' },
            ],
        };
        const messageData: Dict = {
            'marketHash': marketHash,
            'baseToken': baseToken,
            'totalBetSize': totalBetSize,
            'percentageOdds': percentageOdds,
            'salt': saltNumber,
            'expiry': expiry,
            'maker': maker,
            'isMakerBettingOutcomeOne': isMakerBettingOutcomeOne,
        };
        const encoded = this.ethEncodeStructuredData (domain, messageTypes, messageData);
        const digest = this.hashEip712Digest (encoded);
        const orderSignature = this.signDigest (digest, this.privateKey);
        const orderItem: Dict = {
            'marketHash': marketHash,
            'maker': maker,
            'totalBetSize': totalBetSize,
            'percentageOdds': percentageOdds,
            'salt': saltHex,
            'expiry': expiry,
            'baseToken': baseToken,
            'isMakerBettingOutcomeOne': isMakerBettingOutcomeOne,
            'timeInForce': timeInForce,
            'orderSignature': orderSignature,
        };
        const clientOrderId = this.safeString (paramsTimeInForce, 'clientOrderId');
        if (clientOrderId !== undefined) {
            orderItem['clientOrderId'] = clientOrderId;
        }
        // useBetCredits and externalUserId are per-order fields - route them into the order item,
        // not the top-level body, where the venue would silently ignore them
        const useBetCredits = this.safeBool (paramsTimeInForce, 'useBetCredits');
        if (useBetCredits !== undefined) {
            orderItem['useBetCredits'] = useBetCredits;
        }
        const externalUserId = this.safeString (paramsTimeInForce, 'externalUserId');
        if (externalUserId !== undefined) {
            orderItem['externalUserId'] = externalUserId;
        }
        const waitForOutcome = this.safeBool (paramsTimeInForce, 'waitForOutcome', true);
        const rest = this.omit (paramsTimeInForce, [ 'salt', 'expiry', 'clientOrderId', 'waitForOutcome', 'useBetCredits', 'externalUserId' ]);
        const request: Dict = { 'orders': [ orderItem ], 'waitForOutcome': waitForOutcome };
        const response = await this.sxbetPrivatePostOrdersV3 (this.extend (request, rest));
        const data = this.safeDict (response, 'data', {});
        const results = this.safeList (data, 'orders', []);
        const first = this.safeDict (results, 0, {});
        const status = this.safeStringUpper (first, 'status');
        if (status === 'FAILED') {
            const reason = this.safeString (first, 'reason', 'FAILED');
            const feedback = this.id + ' createOrder() rejected: ' + reason;
            this.throwExactlyMatchedException (this.exceptions['exact'], reason, feedback);
            throw new InvalidOrder (feedback);
        }
        // with waitForOutcome the venue reports the matching result inline:
        //     "outcome": { "state": "FULLY_FILLED", "fillAmount": "2000000", "remainingAmount": "0", "matchIds": [...] }
        // documented states: RESTED, FULLY_FILLED, PARTIAL_FILL_DONE, PARTIAL_FILL_RESTED, TIMEOUT and
        // CANCELLED with cancelReason NO_LIQUIDITY, INTERNAL_ERROR, ENGINE_SHUTDOWN, EXPIRED or INSUFFICIENT_BALANCE
        const matchOutcome = this.safeDict (first, 'outcome');
        const usdcDecimals = '1000000';
        let filled: Num = undefined;
        let remaining: Num = undefined;
        let orderStatus: Str = undefined;
        if (matchOutcome !== undefined) {
            const fillAmountRaw = this.safeString (matchOutcome, 'fillAmount');
            const remainingRaw = this.safeString (matchOutcome, 'remainingAmount');
            if (fillAmountRaw !== undefined) {
                filled = this.parseNumber (Precise.stringDiv (fillAmountRaw, usdcDecimals, 6));
            }
            if (remainingRaw !== undefined) {
                remaining = this.parseNumber (Precise.stringDiv (remainingRaw, usdcDecimals, 6));
            }
            const state = this.safeStringUpper (matchOutcome, 'state');
            if ((state === 'RESTED') || (state === 'PARTIAL_FILL_RESTED')) {
                orderStatus = 'open';
            } else if (state === 'FULLY_FILLED') {
                orderStatus = 'closed';
            } else if (state === 'PARTIAL_FILL_DONE') {
                // the unmatched remainder of an IOC was cancelled by the venue
                orderStatus = 'canceled';
            } else if (state === 'CANCELLED') {
                // the documented field is cancelReason; 'reason' is kept for older responses
                const reason = this.safeStringUpper2 (matchOutcome, 'cancelReason', 'reason');
                orderStatus = (reason === 'EXPIRED') ? 'expired' : 'canceled';
            }
            // TIMEOUT: the wait elapsed before matching resolved - the order state is unknown here
        }
        const now = this.milliseconds ();
        return this.safePredictionOrder ({
            'id': this.safeString2 (first, 'orderId', 'orderHash'),
            'clientOrderId': this.safeString (first, 'clientOrderId', clientOrderId),
            'info': response,
            'timestamp': now,
            'datetime': this.iso8601 (now),
            'status': orderStatus,
            'filled': filled,
            'remaining': remaining,
            'cost': filled,
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': outcomeId,
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'type': type,
            'timeInForce': timeInForce,
            'side': side,
            'price': this.parseNumber (roundedProbability),
            'amount': amount,
            'fee': undefined,
            'trades': [],
        }, outcomeObj);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetCancelResponse
     * @description parses the shared v3 cancel response ({cancelled, notCancelled, unconfirmed}) into order structures
     * @param {object} response the raw DELETE /orders-v3 response
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    parseSxbetCancelResponse (response: Dict): PredictionOrder[] {
        const data = this.safeDict (response, 'data', {});
        const result: PredictionOrder[] = [];
        // by-id cancels report 'cancelled'; the /all and /event paths submit asynchronously and
        // report 'cancelledSubmitted' instead - treat both like cancelled
        const cancelled = this.safeList2 (data, 'cancelled', 'cancelledSubmitted', []);
        const cancelledLength = cancelled.length;
        for (let i = 0; i < cancelledLength; i++) {
            result.push (this.safePredictionOrder ({
                'id': this.safeString (cancelled[i], 'orderId'),
                'status': 'canceled',
                'info': response,
            }));
        }
        const notCancelled = this.safeList (data, 'notCancelled', []);
        const notCancelledLength = notCancelled.length;
        for (let i = 0; i < notCancelledLength; i++) {
            // the venue reports why (e.g. NOT_FOUND) - the order was not cancelled, report it honestly
            result.push (this.safePredictionOrder ({
                'id': this.safeString (notCancelled[i], 'orderId'),
                'status': undefined,
                'info': response,
            }));
        }
        const unconfirmed = this.safeList (data, 'unconfirmed', []);
        const unconfirmedLength = unconfirmed.length;
        for (let i = 0; i < unconfirmedLength; i++) {
            result.push (this.safePredictionOrder ({
                'id': this.safeString (unconfirmed[i], 'orderId'),
                'status': undefined,
                'info': response,
            }));
        }
        return result;
    }

    /**
     * @method
     * @name sxbet#cancelOrder
     * @description cancels one resting maker order - v3 cancels are plain api-key-authenticated DELETE requests, no signature involved
     * @see https://docs.sx.bet/api-reference/delete-orders-v3
     * @param {string} id the order id
     * @param {string} [outcome] not used by sxbet.cancelOrder
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async cancelOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        this.checkRequiredCredentials ();
        const request: Dict = { 'orders': [ { 'orderId': id } ] };
        const response = await this.sxbetPrivateDeleteOrdersV3 (this.extend (request, params));
        const orders = this.parseSxbetCancelResponse (response);
        const first = this.safeDict (orders, 0);
        return first as PredictionOrder;
    }

    /**
     * @method
     * @name sxbet#cancelOrders
     * @description cancels multiple resting maker orders in one request - v3 cancels are plain api-key-authenticated DELETE requests, no signature involved
     * @see https://docs.sx.bet/api-reference/delete-orders-v3
     * @param {string[]} ids the order ids to cancel
     * @param {string} [outcome] not used by sxbet.cancelOrders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async cancelOrders (ids: string[], outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        this.checkRequiredCredentials ();
        const idsLength = ids.length;
        if (idsLength === 0) {
            throw new ArgumentsRequired (this.id + ' cancelOrders() requires a non-empty ids argument');
        }
        // the venue caps one cancel request at maxCancelOrders ids (100, see /metadata/obv3) -
        // chunk larger batches instead of letting the whole request 400
        const chunkSize = this.safeInteger (this.options, 'cancelOrdersBatchSize', 100);
        const paddedLength = this.parseToInt (this.sum (idsLength, chunkSize - 1));
        const chunkCount = this.parseToInt (paddedLength / chunkSize);
        let result: PredictionOrder[] = [];
        for (let c = 0; c < chunkCount; c++) {
            const chunkIndex = this.parseToInt (c);
            const chunkWidth = this.parseToInt (chunkSize);
            const start = chunkIndex * chunkWidth;
            const nextChunkIndex = chunkIndex + 1;
            const chunkEnd = nextChunkIndex * chunkWidth;
            let end = chunkEnd;
            if (chunkEnd > idsLength) {
                end = this.parseToInt (idsLength);
            }
            const orderItems: Dict[] = [];
            const chunkIds: string[] = this.arraySlice (ids, start, end);
            const chunkIdsLength = chunkIds.length;
            for (let i = 0; i < chunkIdsLength; i++) {
                orderItems.push ({ 'orderId': chunkIds[i] });
            }
            const request: Dict = { 'orders': orderItems };
            const response = await this.sxbetPrivateDeleteOrdersV3 (this.extend (request, params));
            result = this.arrayConcat (result, this.parseSxbetCancelResponse (response));
        }
        return result;
    }

    /**
     * @method
     * @name sxbet#cancelAllOrders
     * @description cancels every resting maker order of the account, or every order of one fixture via params.eventId - v3 cancels are plain api-key-authenticated DELETE requests, no signature involved
     * @see https://docs.sx.bet/api-reference/delete-orders-v3-all
     * @see https://docs.sx.bet/api-reference/delete-orders-v3-event
     * @param {string} [outcome] not used by sxbet.cancelAllOrders
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @param {string} [params.eventId] cancels every order across every market of this fixture instead of the account-wide path (params.sportXeventId is accepted too)
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    async cancelAllOrders (outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        this.checkRequiredCredentials ();
        const eventId = this.safeString2 (params, 'eventId', 'sportXeventId');
        const rest = this.omit (params, [ 'eventId', 'sportXeventId' ]);
        const isEventScoped = (eventId !== undefined);
        let response = undefined;
        if (isEventScoped) {
            // the event route takes eventId in the QUERY string, not the body - sign() urlencodes
            // body-less DELETE params
            const request: Dict = { 'eventId': eventId };
            response = await this.sxbetPrivateDeleteOrdersV3Event (this.extend (request, rest));
        } else {
            response = await this.sxbetPrivateDeleteOrdersV3All (rest);
        }
        let result: PredictionOrder[] = [];
        result = this.arrayConcat (result, this.parseSxbetCancelResponse (response));
        // both paths paginate their async submission - keep going on the SAME route while more remain
        let hasMore = this.safeBool (this.safeDict (response, 'data', {}), 'hasMore', false);
        for (let guard = 0; guard < 50; guard++) {
            if (!hasMore) {
                break;
            }
            let nextResponse = undefined;
            if (isEventScoped) {
                const nextRequest: Dict = { 'eventId': eventId };
                nextResponse = await this.sxbetPrivateDeleteOrdersV3Event (this.extend (nextRequest, rest));
            } else {
                nextResponse = await this.sxbetPrivateDeleteOrdersV3All (rest);
            }
            result = this.arrayConcat (result, this.parseSxbetCancelResponse (nextResponse));
            hasMore = this.safeBool (this.safeDict (nextResponse, 'data', {}), 'hasMore', false);
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parsePredictionOrder
     * @description parses one raw GET /orders row into a unified prediction order. every sx.bet maker order is a 'buy' of the outcome it bets on (isMakerBettingOutcomeOne selects the side), priced at the maker's own implied probability
     * @param {object} order the raw sx.bet order object
     * @param {object} [market] the outcome object the order belongs to (resolved from the cache by outcomeId when omitted)
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override parsePredictionOrder (order: Dict, market: Market = undefined): PredictionOrder {
        //
        //     {
        //         "id": "0x112a4f19f20395aefcdb5d26f3f8aab0d96b1aff7ce346c0bfb13d9490340cdf",
        //         "marketHash": "0xbf06c6379c922d8118612d1d7493b20f6df6929437fbf6022904327f9516a2eb",
        //         "userAddress": "0xbcc6D643e4159A75ED1dB4e13330230B82F2AEe5",
        //         "wallet": "0x4361123dbdc1D812fdf7D27045aF358C9C8AA70A",
        //         "isBettingOutcomeOne": true,
        //         "percentageOdds": "40000000000000000000",
        //         "totalBetSize": "3000000",
        //         "remainingSize": "3000000",
        //         "expiry": null,
        //         "status": "ACTIVE",
        //         "inactiveReason": null,
        //         "eventId": "L12003787",
        //         "createdAt": "2026-07-31T18:45:42.636Z",
        //         "updatedAt": "2026-07-31T18:45:42.838Z"
        //     }
        //
        const orderId = this.safeString2 (order, 'id', 'orderId');
        const marketHash = this.safeString (order, 'marketHash', '');
        const isBettingOutcomeOne = this.safeBool (order, 'isBettingOutcomeOne', true);
        let outcomeSuffix = '';
        if (!isBettingOutcomeOne) {
            outcomeSuffix = '-2';
        }
        const outcomeId = marketHash + outcomeSuffix;
        const outcomeObj = this.safeOutcome (outcomeId, market);
        const oneDenom = '100000000000000000000';
        const usdcDecimals = '1000000';
        const percentageOdds = this.safeString (order, 'percentageOdds');
        const price = (percentageOdds !== undefined) ? this.parseNumber (Precise.stringDiv (percentageOdds, oneDenom)) : undefined;
        const totalBetSize = this.safeString (order, 'totalBetSize', '0');
        const remainingSize = this.safeString (order, 'remainingSize', totalBetSize);
        const filledRaw = Precise.stringSub (totalBetSize, remainingSize);
        const amount = this.parseNumber (Precise.stringDiv (totalBetSize, usdcDecimals, 6));
        const filled = this.parseNumber (Precise.stringDiv (filledRaw, usdcDecimals, 6));
        const remaining = this.parseNumber (Precise.stringDiv (remainingSize, usdcDecimals, 6));
        const orderStatus = this.safeStringUpper (order, 'status');
        const inactiveReason = this.safeStringUpper (order, 'inactiveReason');
        let status = 'open';
        if (orderStatus === 'INACTIVE') {
            // documented inactiveReason enum: FILLED, USER_REQUESTED, EXPIRED, NO_LIQUIDITY,
            // INSUFFICIENT_BALANCE, EVENT_LIFECYCLE, MARKET_HALTED, HEARTBEAT_TIMEOUT, SYSTEM
            if (inactiveReason === 'FILLED') {
                status = 'closed';
            } else if (inactiveReason === 'EXPIRED') {
                status = 'expired';
            } else {
                status = 'canceled';
            }
        }
        const timestamp = this.parse8601 (this.safeString (order, 'createdAt'));
        return this.safePredictionOrder ({
            'id': orderId,
            'clientOrderId': this.safeString (order, 'clientOrderId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': this.parse8601 (this.safeString (order, 'updatedAt')),
            'status': status,
            'type': 'limit',
            'timeInForce': undefined,
            'side': 'buy',
            'price': price,
            'average': undefined,
            'amount': amount,
            'filled': filled,
            'remaining': remaining,
            'cost': undefined,
            'fee': undefined,
            'reduceOnly': undefined,
            'postOnly': undefined,
            'trades': [],
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', outcomeId),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'info': order,
        }, outcomeObj) as PredictionOrder;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#clampSxbetPerPage
     * @description clamps a user limit to the venue's hard perPage ceiling - every v3 listing route rejects perPage above 100, and deeper history is reachable through the nextKey cursor instead
     * @param {int} limit the user-requested limit
     * @returns {int} the limit clamped to at most 100
     */
    clampSxbetPerPage (limit: Int): Int {
        if (limit === undefined) {
            return limit;
        }
        const requested = this.parseToInt (limit);
        if (requested >= 100) {
            return 100;
        }
        return limit;
    }

    /**
     * @method
     * @name sxbet#fetchOpenOrders
     * @description fetches the account's resting maker orders via the api-key-authenticated GET /orders-v3 (the route is hardcoded to ACTIVE orders and scoped to the key's account)
     * @see https://docs.sx.bet/api-reference/get-orders-v3
     * @param {string} [outcome] unified outcome or outcomeId — narrows to that outcome's market
     * @param {int} [since] applied client-side (the route has no date filter; rows carry createdAt)
     * @param {int} [limit] the maximum number of orders to return (server-side perPage, max 100, default 50)
     * @param {object} [params] extra parameters specific to the exchange API endpoint (e.g. eventId, sortBy, sortAsc, nextKey)
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async fetchOpenOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const request: Dict = {};
        let outcomeObj = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
            request['marketHash'] = this.safeString (outcomeObj['info'], 'marketHash');
        }
        if (limit !== undefined) {
            request['perPage'] = this.clampSxbetPerPage (limit);
        }
        const response = await this.sxbetPrivateGetOrdersV3 (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const rawOrders = this.safeList (data, 'orders', []);
        return this.parsePredictionOrders (rawOrders, outcomeObj, since, limit);
    }

    /**
     * @method
     * @name sxbet#fetchOrders
     * @description fetches the account's maker orders. sx.bet's GET /orders-v3 listing is hardcoded to ACTIVE orders — filled/cancelled/expired orders leave the listing permanently (their history is only reconstructable from fills), so this returns the same set that fetchOpenOrders returns
     * @see https://docs.sx.bet/api-reference/get-orders-v3
     * @param {string} [outcome] unified outcome or outcomeId — narrows to that outcome's market
     * @param {int} [since] applied client-side (the route has no date filter; rows carry createdAt)
     * @param {int} [limit] the maximum number of orders to return (server-side perPage, max 100, default 50)
     * @param {object} [params] extra parameters specific to the exchange API endpoint (e.g. eventId, sortBy, sortAsc, nextKey)
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async fetchOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        return await this.fetchOpenOrders (outcome, since, limit, params);
    }

    /**
     * @method
     * @name sxbet#fetchOrder
     * @description fetches a single maker order by its order hash - unlike the listing, GET /orders-v3/{orderId} also serves filled, cancelled and expired orders while they still exist. a missing or foreign id 404s with 'Order not found', surfaced through handleErrors's OrderNotFound mapping
     * @see https://docs.sx.bet/api-reference/get-order-v3
     * @param {string} id the order hash
     * @param {string} [outcome] unified outcome or outcomeId (labelling hint only, the request needs just the id)
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order structure](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    async fetchOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        this.checkRequiredCredentials ();
        if (id === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchOrder() requires an id argument');
        }
        let outcomeObj = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
        }
        const request: Dict = { 'orderId': id };
        const response = await this.sxbetPrivateGetOrdersV3OrderId (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const row = this.safeDict (data, 'order', data);
        return this.parsePredictionOrder (row, outcomeObj);
    }

    /**
     * @method
     * @name sxbet#fetchTrades
     * @description fetches the public trade tape of one outcome's market — every bettor's settled and in-flight bets on that market. the venue requires the trades listing to be scoped, so the outcome argument is mandatory
     * @see https://docs.sx.bet/api-reference/get-trades-v3-public
     * @param {string} outcome unified outcome or outcomeId
     * @param {int} [since] timestamp in ms of the earliest trade to return — applied client-side over the newest page (the public tape serves newest-first and has no date filter; older pages are reachable through params.nextKey)
     * @param {int} [limit] the maximum number of trades to return (server-side perPage, max 100, default 50)
     * @param {object} [params] extra parameters specific to the exchange API endpoint (e.g. eventId, nextKey)
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchTrades (outcome: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        if (outcome === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTrades() requires an outcome argument - the venue requires the trades listing to be scoped');
        }
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const request: Dict = { 'marketHash': this.safeString (outcomeObj['info'], 'marketHash') };
        if (limit !== undefined) {
            request['perPage'] = this.clampSxbetPerPage (limit);
        }
        const response = await this.sxbetPublicGetTradesV3Public (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const rawTrades = this.safeList (data, 'trades', []);
        let trades: PredictionTrade[] = [];
        const rawTradesLength = rawTrades.length;
        for (let i = 0; i < rawTradesLength; i++) {
            trades.push (this.parseSxbetV3PublicTrade (rawTrades[i]));
        }
        // the venue serves the tape newest-first - the unified contract is ascending by timestamp
        trades = this.sortBy (trades, 'timestamp');
        const sym = this.safeString (outcomeObj, 'outcome');
        return this.filterByValueSinceLimit (trades, 'outcome', sym, since, limit, 'timestamp', true) as PredictionTrade[];
    }

    /**
     * @method
     * @name sxbet#fetchMyTrades
     * @description fetches the account's fills (matched legs of its own orders, both taker and maker side) via the api-key-authenticated GET /fills-v3
     * @see https://docs.sx.bet/api-reference/get-fills-v3
     * @param {string} [outcome] unified outcome or outcomeId — narrows to that outcome's market and drops the opposite side's legs
     * @param {int} [since] timestamp in ms of the earliest fill to fetch (server-side startDate)
     * @param {int} [limit] the maximum number of fills to return (server-side perPage, max 100, default 50)
     * @param {object} [params] extra parameters specific to the exchange API endpoint (e.g. tradeId, orderId, endDate, sortAsc, nextKey)
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async fetchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        this.checkRequiredCredentials ();
        const request: Dict = {};
        let outcomeObj = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
        }
        if (since !== undefined) {
            request['startDate'] = this.iso8601 (since);
        }
        if ((limit !== undefined) && (outcome === undefined)) {
            // with an outcome filter the rows are narrowed client-side - a server-side page
            // size would truncate the page before the filter and under-fill the result
            request['perPage'] = this.clampSxbetPerPage (limit);
        }
        const response = await this.sxbetPrivateGetFillsV3 (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const rawFills = this.safeList (data, 'fills', []);
        let trades: PredictionTrade[] = [];
        const rawFillsLength = rawFills.length;
        for (let i = 0; i < rawFillsLength; i++) {
            trades.push (this.parseSxbetV3Fill (rawFills[i]));
        }
        trades = this.sortBy (trades, 'timestamp');
        const sym = (outcomeObj !== undefined) ? this.safeString (outcomeObj, 'outcome') : undefined;
        return this.filterByValueSinceLimit (trades, 'outcome', sym, since, limit, 'timestamp', true) as PredictionTrade[];
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetV3Fill
     * @description parses one GET /fills-v3 row into a unified trade - each fill is one maker/taker match of the wallet's own order
     * @param {object} fill the raw fill row
     * @param {object} [market] the outcome object labelling hint
     * @returns {object} a [prediction trade structure](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    parseSxbetV3Fill (fill: Dict, market: Market = undefined): PredictionTrade {
        //
        //     {
        //         "id": "0xec8e...:0x02d2...:0x1fec...",
        //         "matchId": "0xec8e...", "orderId": "0x02d2...", "tradeId": "0xac6b...",
        //         "marketHash": "0x1fec...", "isParlay": false,
        //         "userAddress": "0xbcc6...", "wallet": "0x4361...",
        //         "fillAmount": "333334", "fillOdds": "40000000000000000000",
        //         "returnAmount": "833335", "isBettingOutcomeOne": false,
        //         "isMaker": false, "status": "LOCKED", "txHash": "0x6430...",
        //         "ceRefundAmount": "0", "ceRefundFeeAmount": "0",
        //         "usedBetCredits": false, "createdAt": "2026-07-31T18:47:09.586Z",
        //         "updatedAt": "2026-07-31T18:47:12.837Z", "settlement": null
        //     }
        //
        const marketHash = this.safeString (fill, 'marketHash', '');
        const isBettingOutcomeOne = this.safeBool (fill, 'isBettingOutcomeOne', true);
        let outcomeSuffix = '';
        if (!isBettingOutcomeOne) {
            outcomeSuffix = '-2';
        }
        const outcomeId = marketHash + outcomeSuffix;
        const outcomeObj = this.safeOutcome (outcomeId, market);
        const oneDenom = '100000000000000000000';
        const usdcDecimals = '1000000';
        const fillOdds = this.safeString (fill, 'fillOdds');
        const price = (fillOdds !== undefined) ? this.parseNumber (Precise.stringDiv (fillOdds, oneDenom)) : undefined;
        const fillAmount = this.safeString (fill, 'fillAmount', '0');
        const amount = this.parseNumber (Precise.stringDiv (fillAmount, usdcDecimals, 6));
        const timestamp = this.parse8601 (this.safeString (fill, 'createdAt'));
        // isMaker: true when the account's order was the resting one - absent on older rows
        const isMaker = this.safeBool (fill, 'isMaker');
        let takerOrMaker: Str = undefined;
        if (isMaker !== undefined) {
            takerOrMaker = (isMaker) ? 'maker' : 'taker';
        }
        return this.safePredictionTrade ({
            'id': this.safeString (fill, 'id'),
            'info': fill,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', outcomeId),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'order': this.safeString (fill, 'orderId'),
            'type': undefined,
            'side': 'buy',
            'takerOrMaker': takerOrMaker,
            'price': price,
            'amount': amount,
            'cost': amount,
            'fee': undefined,
        }, market);
    }

    /**
     * @method
     * @name sxbet#fetchBalance
     * @description fetches the account's order-spendable proxy balance from GET /user/balance-v3 - v3 trading capital sits inside the obv3 proxy wallet (funded via approve()), and GTC posting is checked against availableAmount. free is the spendable availableAmount, used the escrowedAmount locked behind open bets
     * @see https://docs.sx.bet/api-reference/get-user-balance-v3
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [balance structure](https://docs.ccxt.com/#/?id=balance-structure)
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        const obv3 = await this.loadSxObv3Metadata ();
        const activeAsset = this.safeDict (obv3, 'activeAsset', {});
        const usdcAddress = this.safeStringLower (activeAsset, 'baseToken', '');
        const response = await this.sxbetPrivateGetUserBalanceV3 (params);
        //
        //     { "status": "success", "data": { "balances": [ {
        //         "userAddress": "0xC3f4...", "wallet": "0x19D1...",
        //         "tokenAddress": "0x1BC6...", "escrowAddress": "0x0Db3...",
        //         "availableAmount": "0", "pendingAvailableAmount": "0",
        //         "escrowedAmount": "0", "pendingEscrowAmount": "0" } ] } }
        //
        const data = this.safeDict (response, 'data', {});
        const balances: Dict[] = this.safeList (data, 'balances', []);
        const result: Dict = { 'info': response };
        const usdcDecimals = '1000000';
        const balancesLength = balances.length;
        for (let i = 0; i < balancesLength; i++) {
            const row = this.safeDict (balances, i);
            const tokenAddress = this.safeStringLower (row, 'tokenAddress', '');
            // every sxbet market is denominated in the active base token, surfaced under 'USDC';
            // rows of any other token keep their contract address for the code
            let code = this.safeString (row, 'tokenAddress', '');
            if (tokenAddress === usdcAddress) {
                code = 'USDC';
            }
            const free = Precise.stringDiv (this.safeString (row, 'availableAmount', '0'), usdcDecimals, 6);
            const used = Precise.stringDiv (this.safeString (row, 'escrowedAmount', '0'), usdcDecimals, 6);
            result[code] = {
                'free': this.parseNumber (free),
                'used': this.parseNumber (used),
                'total': this.parseNumber (Precise.stringAdd (free, used)),
            };
        }
        return this.safeBalance (result) as Balances;
    }

    /**
     * @method
     * @name sxbet#fetchPositions
     * @description fetches the account's open positions from the venue's per-market aggregates (GET /positions-v3, MATCHED and LOCKED bets by default; override with params.status - the enum is MATCHED, LOCKED, SETTLED, FAILED, and pnl is populated only when the filter is exclusively SETTLED). contracts is the total stake at risk, entryPrice the blended implied probability of the market's best-case outcome
     * @see https://docs.sx.bet/api-reference/get-positions-v3
     * @param {string[]} [outcomes] filter by unified outcomes or outcomeIds
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction position structures](https://docs.ccxt.com/#/?id=prediction-position-structure)
     */
    override async fetchPositions (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionPosition[]> {
        this.checkRequiredCredentials ();
        // copy to a plain list so the transpilers and the strict null checks see one shape
        const outcomesList: string[] = (outcomes === undefined) ? [] : outcomes;
        const outcomesLength = outcomesList.length;
        const wantedMarkets: Dict = {};
        if (outcomesLength > 0) {
            await this.loadOutcomes (outcomesList);
            for (let i = 0; i < outcomesLength; i++) {
                const outcomeObj = this.outcome (outcomesList[i]);
                const hash = this.safeString (outcomeObj['info'], 'marketHash', '');
                wantedMarkets[hash] = true;
            }
        }
        // open exposure lives in MATCHED and LOCKED bets - the venue requires an explicit status
        // list drawn from MATCHED, LOCKED, SETTLED, FAILED
        const request: Dict = { 'status': this.safeString (params, 'status', 'MATCHED,LOCKED') };
        const rest = this.omit (params, [ 'status' ]);
        const response = await this.sxbetPrivateGetPositionsV3 (this.extend (request, rest));
        const data = this.safeDict (response, 'data', {});
        const rawPositions: Dict[] = this.safeList (data, 'positions', []);
        const result: PredictionPosition[] = [];
        const rawPositionsLength = rawPositions.length;
        for (let i = 0; i < rawPositionsLength; i++) {
            const raw = rawPositions[i];
            const marketHash = this.safeString (raw, 'marketHash', '');
            if (outcomesLength > 0) {
                if (this.safeBool (wantedMarkets, marketHash) === undefined) {
                    continue;
                }
            }
            result.push (this.parseSxbetV3Position (raw));
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetV3Position
     * @description parses one GET /positions-v3 row (per-market aggregate) into a unified position on the market's best-case outcome
     * @param {object} raw the raw position row
     * @returns {object} a [prediction position structure](https://docs.ccxt.com/#/?id=prediction-position-structure)
     */
    parseSxbetV3Position (raw: Dict): PredictionPosition {
        //
        //     {
        //         "marketHash": "0x8120...", "market": {...},
        //         "totalStake": "300000000", "maxWin": "200000000", "maxLoss": "-100000000",
        //         "isOutcomeOneMaxWin": true,
        //         "odds": {"outcomeOne": "40000000000000000000", "outcomeTwo": "50000000000000000000"},
        //         "pnl": null, "tradeCount": 2,
        //         "betTime": "2026-03-13T21:14:02.118Z", "updatedAt": "2026-03-13T22:03:41.502Z"
        //     }
        //
        const marketHash = this.safeString (raw, 'marketHash', '');
        const isOutcomeOneMaxWin = this.safeBool (raw, 'isOutcomeOneMaxWin', true);
        let outcomeSuffix = '';
        if (!isOutcomeOneMaxWin) {
            outcomeSuffix = '-2';
        }
        const outcomeId = marketHash + outcomeSuffix;
        const outcomeObj = this.safeOutcome (outcomeId);
        const oneDenom = '100000000000000000000';
        const usdcDecimals = '1000000';
        const odds = this.safeDict (raw, 'odds', {});
        let ownOdds: Str = undefined;
        if (isOutcomeOneMaxWin) {
            ownOdds = this.safeString (odds, 'outcomeOne');
        } else {
            ownOdds = this.safeString (odds, 'outcomeTwo');
        }
        const entryPrice = (ownOdds !== undefined) ? this.parseNumber (Precise.stringDiv (ownOdds, oneDenom)) : undefined;
        const totalStake = this.safeString (raw, 'totalStake', '0');
        const pnl = this.safeString (raw, 'pnl');
        const timestamp = this.parse8601 (this.safeString (raw, 'betTime'));
        const outcome = this.safeString (outcomeObj, 'outcome');
        const resolvedOutcomeId = this.safeString (outcomeObj, 'outcomeId', outcomeId);
        const label = this.safeString (outcomeObj, 'label');
        const market = this.safeString (outcomeObj, 'market');
        const datetime = this.iso8601 (timestamp);
        const lastUpdateTimestamp = this.parse8601 (this.safeString (raw, 'updatedAt'));
        const contracts = this.parseNumber (Precise.stringDiv (totalStake, usdcDecimals, 6));
        const realizedPnl = (pnl !== undefined) ? this.parseNumber (Precise.stringDiv (pnl, usdcDecimals, 6)) : undefined;
        return this.safePredictionPosition ({
            'outcome': outcome,
            'outcomeId': resolvedOutcomeId,
            'label': label,
            'market': market,
            'timestamp': timestamp,
            'datetime': datetime,
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'contracts': contracts,
            'entryPrice': entryPrice,
            'markPrice': undefined,
            'unrealizedPnl': undefined,
            'realizedPnl': realizedPnl,
            'side': 'long',
            'info': raw,
        });
    }

    /**
     * @method
     * @name sxbet#fetchSettlements
     * @description fetches the account's settled bets — each settled GET /trades-v3 row becomes one settlement with the resolved winner, the payout (stake / odds when won, the stake back when the market voided, zero when lost) and the realized pnl
     * @see https://docs.sx.bet/api-reference/get-trades-v3
     * @param {string} [outcome] filter to a single unified outcome or outcomeId
     * @param {int} [since] timestamp in ms of the earliest settlement to fetch (server-side startDate on the bet time)
     * @param {int} [limit] the maximum number of settlements to fetch (server-side perPage, max 100, default 50)
     * @param {object} [params] extra parameters specific to the exchange API endpoint (e.g. eventId, endDate, sortAsc, nextKey)
     * @returns {object[]} a list of prediction settlement structures
     */
    override async fetchSettlements (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionSettlement[]> {
        this.checkRequiredCredentials ();
        const request: Dict = { 'status': 'SETTLED' };
        let outcomeObj: NullableDict = undefined;
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            outcomeObj = this.outcome (outcome);
            request['marketHash'] = this.safeString (outcomeObj['info'], 'marketHash', '');
        }
        const wantedOutcomeId = this.safeString (outcomeObj, 'outcomeId');
        if (since !== undefined) {
            request['startDate'] = this.iso8601 (since);
        }
        if ((limit !== undefined) && (outcome === undefined)) {
            // the outcome scope narrows rows client-side (the venue filter is per market, not
            // per side) - a server-side page size would under-fill the filtered result
            request['perPage'] = this.clampSxbetPerPage (limit);
        }
        const response = await this.sxbetPrivateGetTradesV3 (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        const rawTrades = this.safeList (data, 'trades', []);
        const result: any[] = [];
        const rawTradesLength = rawTrades.length;
        for (let i = 0; i < rawTradesLength; i++) {
            const settlement = this.parseSettlement (this.safeDict (rawTrades, i, {}));
            if ((wantedOutcomeId === undefined) || (this.safeString (settlement, 'outcomeId') === wantedOutcomeId)) {
                result.push (settlement);
            }
        }
        return result;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSettlement
     * @description parses one settled GET /trades-v3 row into the unified prediction settlement shape. the raw `outcome` field carries the winner, 1 or 2, with 0 for a voided market, and the full payout of a winning bet is stake / odds (the implied probability the bettor received)
     * @param {object} trade the raw settled sx.bet trade
     * @param {object} [market] a resolved outcome/market hint
     * @returns {object} a prediction settlement structure
     */
    parseSettlement (trade: Dict, market: Market = undefined): any {
        //
        //     TradeV3 row with a settlement sub-object:
        //     {
        //         "tradeId": "0xac6b...", "marketHash": "0x1fec...",
        //         "isBettingOutcomeOne": false, "totalStake": "1000000", "totalReturn": "2500000",
        //         "weightedAverageOdds": "40000000000000000000", "status": "SETTLED",
        //         "betTime": "2026-07-31T18:47:09.577Z",
        //         "settlement": { "outcome": 2, "settleReturnAmount": "2500000",
        //                         "settleFeeAmount": "0", "settleCeRefundAmount": "0",
        //                         "settleDate": "2026-08-01T00:10:00.000Z" }
        //     }
        //
        const marketHash = this.safeString (trade, 'marketHash', '');
        const isBettingOutcomeOne = this.safeBool (trade, 'isBettingOutcomeOne', true);
        let outcomeSuffix = '';
        if (!isBettingOutcomeOne) {
            outcomeSuffix = '-2';
        }
        const outcomeId = marketHash + outcomeSuffix;
        const outcomeObj = this.safeOutcome (outcomeId, market);
        const settlement = this.safeDict (trade, 'settlement', {});
        const winner = this.safeInteger (settlement, 'outcome');
        const isVoid = (winner === 0);
        const heldNumber = (isBettingOutcomeOne) ? 1 : 2;
        const won = ((winner !== undefined) && !isVoid) ? (winner === heldNumber) : undefined;
        const usdcDecimals = '1000000';
        const stake = Precise.stringDiv (this.safeString (trade, 'totalStake', '0'), usdcDecimals, 6);
        const payout = Precise.stringDiv (this.safeString (settlement, 'settleReturnAmount', '0'), usdcDecimals, 6);
        const pnl = Precise.stringSub (payout, stake);
        // resolve the winning side's human label through the cached market when available
        let resultLabel: Str = undefined;
        if (isVoid) {
            resultLabel = 'VOID';
        } else if (winner !== undefined) {
            const info = this.safeDict (outcomeObj, 'info', {});
            let labelKey: Str = 'outcomeTwoName';
            if (winner === 1) {
                labelKey = 'outcomeOneName';
            }
            resultLabel = this.safeString (info, labelKey, this.numberToString (winner));
        }
        const timestamp = this.parse8601 (this.safeString (settlement, 'settleDate'));
        let settlePrice: Num = undefined;
        if (won !== undefined) {
            settlePrice = won ? 1 : 0;
        }
        return {
            'info': trade,
            'id': this.safeString (trade, 'tradeId'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': this.safeString (outcomeObj, 'outcome', outcomeId),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', outcomeId),
            'market': this.safeString (outcomeObj, 'market'),
            'event': undefined,
            'result': resultLabel,
            'won': won,
            'amount': this.parseNumber (stake),
            'price': settlePrice,
            'cost': this.parseNumber (stake),
            'payout': this.parseNumber (payout),
            'pnl': this.parseNumber (pnl),
        };
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchSxbetBookSnapshot
     * @description fetches the v3 aggregated order book snapshot of one market ({outcomeOne, outcomeTwo, version} price levels)
     * @see https://docs.sx.bet/api-reference/get-orderbook-snapshot
     * @param {string} marketHash the market hash
     * @returns {object} the raw snapshot data
     */
    async fetchSxbetBookSnapshot (marketHash: Str): Promise<Dict> {
        const request: Dict = { 'marketHash': marketHash };
        const response = await this.sxbetPublicGetOrderbookV3Snapshot (request);
        const data = this.safeDict (response, 'data', {});
        return data;
    }

    /**
     * @method
     * @name sxbet#fetchTicker
     * @description fetches the current best resting odds for a single sx.bet outcome. sx.bet is a peer-to-peer odds book (no matched-trade tape or candles), so bid/ask are the best (highest) percentageOdds resting on this outcome's own side and its mirror (1 - best percentageOdds resting on the opposite outcome)
     * @see https://docs.sx.bet/api-reference/get-orderbook-snapshot
     * @param {string} outcome unified outcome handle or outcomeId (marketHash or marketHash + '-2')
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override async fetchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const marketHash = this.safeString (outcomeObj['info'], 'marketHash');
        // the book snapshot is public and carries the same top of book - the batched best-odds
        // route needs an apiKey, so it only pays off for the multi-market path
        const snapshot = await this.fetchSxbetBookSnapshot (marketHash);
        const raw = this.parseSxbetSnapshotBestOdds (snapshot);
        return this.parsePredictionTicker (raw, outcomeObj as any);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchSxbetBestOdds
     * @description fetches the best resting level of both sides for a set of markets in one request
     * @see https://docs.sx.bet/api-reference/get-best-odds-v3
     * @param {string[]} marketHashes the market hashes to query, at most 100 per call
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} the raw bestOdds rows ({marketHash, outcomeOne, outcomeTwo})
     */
    async fetchSxbetBestOdds (marketHashes: string[], params: Dict = {}): Promise<Dict[]> {
        const request: Dict = { 'marketHashes': marketHashes.join (',') };
        const response = await this.sxbetPrivateGetOrdersV3OddsBest (this.extend (request, params));
        const data = this.safeDict (response, 'data', {});
        return this.safeList (data, 'bestOdds', []);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetSnapshotBestOdds
     * @description reduces a v3 book snapshot to the legacy best-odds shape the ticker parser consumes ({marketHash, outcomeOne: {percentageOdds}, outcomeTwo: {percentageOdds}})
     * @param {object} snapshot the raw snapshot data
     * @returns {object} the best-odds shaped dict
     */
    parseSxbetSnapshotBestOdds (snapshot: Dict): Dict {
        // levels arrive sorted best-first; the best level's odds mirror the v2 best-odds fields
        const oneLevels = this.safeList (snapshot, 'outcomeOne', []);
        const twoLevels = this.safeList (snapshot, 'outcomeTwo', []);
        const bestOne = this.safeDict (oneLevels, 0, {});
        const bestTwo = this.safeDict (twoLevels, 0, {});
        return {
            'marketHash': this.safeString (snapshot, 'marketHash'),
            'outcomeOne': { 'percentageOdds': this.safeString (bestOne, 'percentageOdds') },
            'outcomeTwo': { 'percentageOdds': this.safeString (bestTwo, 'percentageOdds') },
        };
    }

    /**
     * @method
     * @name sxbet#fetchTickers
     * @description fetches the current best resting odds for multiple sx.bet outcomes, one book snapshot per market
     * @see https://docs.sx.bet/api-reference/get-orderbook-snapshot
     * @param {string[]} outcomes unified outcomes - required: sx.bet has thousands of markets and no endpoint returning all of them at once
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a dictionary of [prediction ticker structures](https://docs.ccxt.com/#/?id=prediction-ticker-structure) indexed by outcome
     */
    override async fetchTickers (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionTickers> {
        if (outcomes === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTickers() requires an outcomes argument - sx.bet has thousands of markets and serves best odds per market list');
        }
        const outcomesList: string[] = [];
        const outcomesLength = outcomes.length;
        const hashesOrder: string[] = [];
        const seenHashes: Dict = {};
        for (let i = 0; i < outcomesLength; i++) {
            const outcomeItem = this.safeString (outcomes, i, '');
            await this.loadOutcome (outcomeItem);
            const outcomeObj = this.outcome (outcomeItem);
            const marketHash = this.safeString (outcomeObj['info'], 'marketHash', '');
            if (this.safeBool (seenHashes, marketHash) === undefined) {
                seenHashes[marketHash] = true;
                hashesOrder.push (marketHash);
            }
            outcomesList.push (outcomeItem);
        }
        // both outcomes of a market share one row, and the venue takes at most 100 hashes per call.
        // the batched route is apiKey-authenticated, so fall back to the public per-market
        // snapshots when the instance carries no credentials
        const rowsByHash: Dict = {};
        const hashesLength = hashesOrder.length;
        const hasApiKey = !this.isEmptyString (this.apiKey);
        if (!hasApiKey) {
            for (let i = 0; i < hashesLength; i++) {
                const marketHash = this.safeString (hashesOrder, i, '');
                const snapshot = await this.fetchSxbetBookSnapshot (marketHash);
                rowsByHash[marketHash] = this.parseSxbetSnapshotBestOdds (snapshot);
            }
            return this.parseSxbetTickersByHash (outcomesList, rowsByHash);
        }
        const chunkSize = this.safeInteger (this.options, 'bestOddsBatchSize', 100);
        const paddedLength = this.parseToInt (this.sum (hashesLength, chunkSize - 1));
        const chunkCount = this.parseToInt (paddedLength / chunkSize);
        for (let c = 0; c < chunkCount; c++) {
            const chunkIndex = this.parseToInt (c);
            const chunkWidth = this.parseToInt (chunkSize);
            const start = chunkIndex * chunkWidth;
            const nextChunkIndex = chunkIndex + 1;
            const chunkEnd = nextChunkIndex * chunkWidth;
            let end = chunkEnd;
            if (chunkEnd > hashesLength) {
                end = this.parseToInt (hashesLength);
            }
            const chunk = this.arraySlice (hashesOrder, start, end);
            const rows: Dict[] = await this.fetchSxbetBestOdds (chunk, params);
            const rowsLength = rows.length;
            for (let j = 0; j < rowsLength; j++) {
                const row = rows[j];
                const rowHash = this.safeString (row, 'marketHash');
                if (rowHash !== undefined) {
                    rowsByHash[rowHash] = row;
                }
            }
        }
        return this.parseSxbetTickersByHash (outcomesList, rowsByHash);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetTickersByHash
     * @description assembles the unified tickers dict from best-odds shaped rows keyed by market hash
     * @param {string[]} outcomesList the requested unified outcomes
     * @param {object} rowsByHash best-odds rows indexed by market hash
     * @returns {object} a dictionary of [prediction ticker structures](https://docs.ccxt.com/#/?id=prediction-ticker-structure) indexed by outcome
     */
    parseSxbetTickersByHash (outcomesList: string[], rowsByHash: Dict): PredictionTickers {
        const result: Dict = {};
        const outcomesLength = outcomesList.length;
        for (let i = 0; i < outcomesLength; i++) {
            const outcomeObj = this.outcome (outcomesList[i]);
            const marketHash = this.safeString (outcomeObj['info'], 'marketHash', '');
            const raw = this.safeDict (rowsByHash, marketHash);
            if (raw === undefined) {
                continue;
            }
            const ticker = this.parsePredictionTicker (raw, outcomeObj as any);
            const sym = this.safeString (ticker, 'outcome');
            if (sym !== undefined) {
                result[sym] = ticker;
            }
        }
        return result as any;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parsePredictionTicker
     * @description parses one /orders/odds/best entry into a unified ticker for one side of the market
     * @param {object} raw one bestOdds entry ({ marketHash, baseToken, outcomeOne: { percentageOdds, updatedAt }, outcomeTwo: {...} })
     * @param {object} [market] the outcome object the ticker belongs to
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override parsePredictionTicker (raw: Dict, market: Market = undefined): PredictionTicker {
        //
        //     {
        //         "marketHash": "0x48ce0ef287c59fb3bb3ca6deb80de0d5791eb761ea8e16d6f03c8e93ef28d1de",
        //         "baseToken": "0x6629Ce1Cf35Cc1329ebB4F63202F3f197b3F050B",
        //         "outcomeOne": { "percentageOdds": "50250000000000000000", "updatedAt": 1785697831141 },
        //         "outcomeTwo": { "percentageOdds": "48000000000000000000", "updatedAt": 1785699649869 }
        //     }
        //
        const outcomeObj = this.safeOutcome (this.safeString (market, 'outcome'), market);
        const outcomeId = this.safeString (outcomeObj, 'outcomeId');
        const marketHash = this.safeString (raw, 'marketHash');
        const isOutcomeOne = (outcomeId === marketHash);
        const outcomeOneOdds = this.safeDict (raw, 'outcomeOne', {});
        const outcomeTwoOdds = this.safeDict (raw, 'outcomeTwo', {});
        let ownOdds: Dict = outcomeTwoOdds;
        if (isOutcomeOne) {
            ownOdds = outcomeOneOdds;
        }
        let oppositeOdds: Dict = outcomeOneOdds;
        if (isOutcomeOne) {
            oppositeOdds = outcomeTwoOdds;
        }
        // percentageOdds is the maker's own implied probability * 1e20 (sx.bet protocol format);
        // the opposite side's best resting maker mirrors into this outcome's ask via 1 - p
        const oneDenom = '100000000000000000000';
        const ownPercentage = this.safeString (ownOdds, 'percentageOdds');
        const oppositePercentage = this.safeString (oppositeOdds, 'percentageOdds');
        const bid = (ownPercentage !== undefined) ? this.parseNumber (Precise.stringDiv (ownPercentage, oneDenom)) : undefined;
        const ask = (oppositePercentage !== undefined) ? this.parseNumber (Precise.stringSub ('1', Precise.stringDiv (oppositePercentage, oneDenom))) : undefined;
        const updatedAt = this.safeInteger (ownOdds, 'updatedAt');
        const now = this.milliseconds ();
        const timestamp = (updatedAt !== undefined) ? updatedAt : now;
        let average: Num = undefined;
        if ((bid !== undefined) && (ask !== undefined)) {
            average = this.parseNumber (Precise.stringDiv (Precise.stringAdd (this.numberToString (bid), this.numberToString (ask)), '2'));
        }
        return this.safePredictionTicker ({
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': outcomeId,
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'high': undefined,
            'low': undefined,
            'bid': bid,
            'bidVolume': undefined,
            'ask': ask,
            'askVolume': undefined,
            'open': undefined,
            'close': bid,
            'last': bid,
            'change': undefined,
            'percentage': undefined,
            'average': average,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'info': raw,
        }, market);
    }

    /**
     * @method
     * @name sxbet#fetchOrderBook
     * @description fetches the resting maker order book for a single sx.bet outcome. bids are maker orders already betting on this outcome (priced at each maker's own implied probability, sized by their remaining stake); asks mirror the opposite outcome's maker orders (price = 1 - their implied probability, sized by how much a taker could bet against them, per sx.bet's remaining-taker-space formula) — the same YES/NO-style mirrored construction used across this codebase's other binary prediction venues
     * @see https://docs.sx.bet/api-reference/get-orderbook-snapshot
     * @param {string} outcome unified outcome handle or outcomeId
     * @param {int} [limit] the maximum number of bids/asks to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order book structure](https://docs.ccxt.com/#/?id=prediction-order-book-structure)
     */
    override async fetchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const marketHash = this.safeString (outcomeObj['info'], 'marketHash');
        const outcomeId = this.safeString (outcomeObj, 'outcomeId');
        const isOutcomeOne = (outcomeId === marketHash);
        const request: Dict = { 'marketHash': marketHash };
        const response = await this.sxbetPublicGetOrderbookV3Snapshot (this.extend (request, params));
        const snapshot = this.safeDict (response, 'data', {});
        const sides = this.parseSxbetV3BookSides (snapshot, isOutcomeOne);
        let sortedBids: List = this.safeList (sides, 'bids', []);
        let sortedAsks: List = this.safeList (sides, 'asks', []);
        if (limit !== undefined) {
            const bidsLength = sortedBids.length;
            if (limit < bidsLength) {
                sortedBids = this.arraySlice (sortedBids, 0, limit);
            }
            const asksLength = sortedAsks.length;
            if (limit < asksLength) {
                sortedAsks = this.arraySlice (sortedAsks, 0, limit);
            }
        }
        const timestamp = this.milliseconds ();
        return this.safePredictionOrderBook ({
            'outcome': this.safeString (outcomeObj, 'outcome', outcome),
            'bids': sortedBids,
            'asks': sortedAsks,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'nonce': undefined,
        } as unknown as PredictionOrderBook, outcomeObj);
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetV3BookSides
     * @description converts a v3 aggregated book snapshot into sorted [price, amount] bid/ask levels for one outcome; shared by fetchOrderBook and the websocket book handler
     * @param {object} snapshot the raw snapshot ({outcomeOne, outcomeTwo} level lists of {percentageOdds, size})
     * @param {boolean} isOutcomeOne whether the book is built for the market's outcome one
     * @returns {object} a dict with sorted 'bids' and 'asks' lists
     */
    parseSxbetV3BookSides (snapshot: Dict, isOutcomeOne: boolean): Dict {
        const oneDenom = '100000000000000000000';
        const usdcDecimals = '1000000';
        const ownLevels: List = (isOutcomeOne) ? this.safeList (snapshot, 'outcomeOne', []) : this.safeList (snapshot, 'outcomeTwo', []);
        const oppositeLevels: List = (isOutcomeOne) ? this.safeList (snapshot, 'outcomeTwo', []) : this.safeList (snapshot, 'outcomeOne', []);
        const bids: any[] = [];
        const ownLevelsLength = ownLevels.length;
        for (let i = 0; i < ownLevelsLength; i++) {
            const level = this.safeDict (ownLevels, i);
            const percentageOdds = this.safeString (level, 'percentageOdds');
            const size = this.safeString (level, 'size', '0');
            const price = this.parseNumber (Precise.stringDiv (percentageOdds, oneDenom));
            const amount = this.parseNumber (Precise.stringDiv (size, usdcDecimals, 6));
            bids.push ([ price, amount ]);
        }
        const asks: any[] = [];
        const oppositeLevelsLength = oppositeLevels.length;
        for (let i = 0; i < oppositeLevelsLength; i++) {
            const level = this.safeDict (oppositeLevels, i);
            const percentageOdds = this.safeString (level, 'percentageOdds');
            const size = this.safeString (level, 'size', '0');
            // the opposite side's resting stake mirrors into this outcome's ask - the price is the
            // complement, and the takeable amount follows the remaining-taker-space formula
            const price = this.parseNumber (Precise.stringSub ('1', Precise.stringDiv (percentageOdds, oneDenom)));
            const ratio = Precise.stringDiv (oneDenom, percentageOdds, 12);
            const remainingTaker = Precise.stringSub (Precise.stringMul (size, ratio), size);
            const amount = this.parseNumber (Precise.stringDiv (remainingTaker, usdcDecimals, 6));
            asks.push ([ price, amount ]);
        }
        return {
            'bids': this.sortBy (bids, 0, true),
            'asks': this.sortBy (asks, 0),
        };
    }

    setWsOption (group: string, key: string, value: Str | Dict) {
        const entry: Dict = {};
        entry[key] = value;
        this.options[group] = this.extend (this.safeDict (this.options, group, {}), entry);
    }

    requestId (url: Str): int {
        const existing = this.safeValue (this.options, 'requestId');
        if (existing === undefined) {
            this.options['requestId'] = this.createSafeDictionary ();
        }
        const options: Dict = this.safeDict (this.options, 'requestId', {});
        const previousValue = this.safeInteger (options, url, 0);
        const newValue = this.sum (previousValue, 1);
        if (url !== undefined) {
            options[url] = newValue;
            this.options['requestId'] = options;
        }
        return newValue;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#registerSxbetWsRequest
     * @description tracks an outgoing Centrifugo connect/subscribe command by its request id, so an error reply can be correlated back to the awaiting future and its registered subscription hash (see handleCentrifugoFrame)
     * @param {int} requestId the id sent with the command
     * @param {string} messageHash the future hash the caller awaits
     * @param {string} subscription the subscription hash registered by watch() ('connect' or the channel name)
     */
    registerSxbetWsRequest (requestId: number, messageHash: string, subscription: string) {
        const requestIdString = this.numberToString (requestId);
        this.setWsOption ('wsPendingRequests', requestIdString, { 'messageHash': messageHash, 'subscription': subscription });
    }

    /**
     * @ignore
     * @method
     * @name sxbet#fetchSxbetRealtimeToken
     * @description fetches the short-lived Centrifugo connection token from the relayer; requires the apiKey credential (X-Api-Key header)
     * @see https://docs.sx.bet/developers/realtime-initialization
     * @returns {string} the JWT connection token
     */
    async fetchSxbetRealtimeToken (): Promise<Str> {
        if (this.apiKey === undefined) {
            throw new ArgumentsRequired (this.id + ' websocket streaming requires the apiKey credential - the realtime token endpoint authenticates with the X-Api-Key header');
        }
        const response = await this.sxbetPrivateGetUserRealtimeTokenV3ApiKey ();
        const data = this.safeDict (response, 'data', {});
        return this.safeString2 (data, 'token', 'realtimeToken', this.safeString (response, 'token'));
    }

    async connectSxbetCentrifugo (url: Str): Promise<any> {
        // Centrifugo requires a token-carrying connect command before any subscribe. This sends it once
        // per connection and resolves when the connect reply arrives (see handleCentrifugoFrame). The base
        // clears client.subscriptions on reconnect, so an absent 'connect' marker means a fresh handshake.
        const client = this.client (url);
        const connectSent = this.safeValue (client.subscriptions, 'connect');
        if (connectSent === undefined) {
            this.options['wsConnected'] = false;
            const token = await this.fetchSxbetRealtimeToken ();
            const requestId = this.requestId (url);
            this.registerSxbetWsRequest (requestId, 'centrifugoConnected', 'connect');
            const connectMsg: Dict = { 'connect': { 'token': token, 'name': 'ccxt' }, 'id': requestId };
            return await this.watch (url, 'centrifugoConnected', connectMsg, 'connect');
        }
        if (this.safeBool (this.options, 'wsConnected', false)) {
            // the connect reply already arrived on the current connection - safe to subscribe immediately
            return undefined;
        }
        // connect is in flight, sent by a concurrent subscribe - wait on the shared reply future
        return await client.future ('centrifugoConnected');
    }

    async pong (client: Client) {
        // Centrifugo server pings are empty frames; reply with the same empty frame to keep the link alive
        await client.send ('{}');
    }

    async subscribeSxbetChannel (messageHash: string, channel: string): Promise<any> {
        const url = this.safeString (this.urls['api'] as Dict, 'ws');
        // finish the connect handshake first so the subscribe frame follows the connect reply
        await this.connectSxbetCentrifugo (url);
        const requestId = this.requestId (url);
        this.registerSxbetWsRequest (requestId, messageHash, channel);
        const subscribeMsg: Dict = { 'subscribe': { 'channel': channel }, 'id': requestId };
        return await this.watch (url, messageHash, subscribeMsg, channel);
    }

    override handleTextMessage (client: Client, message: string) {
        const lines = message.split ('\n');
        const linesLength = lines.length;
        for (let i = 0; i < linesLength; i++) {
            const line: string = lines[i];
            if (line.length > 0) {
                this.handleCentrifugoFrame (client, this.extend ({}, JSON.parse (line)));
            }
        }
    }

    override handleMessage (client: Client, message: Dict) {
        // Centrifugo packs several commands per frame joined by newlines; a multi-command frame fails the
        // base JSON.parse and arrives here in raw-string form, a single command arrives already parsed
        this.handleCentrifugoFrame (client, message);
    }

    handleCentrifugoFrame (client: Client, msg: Dict) {
        const keys = Object.keys (msg);
        const keysLength = keys.length;
        if (keysLength === 0) {
            this.spawn (this.pong, client);
            return;
        }
        const requestIdString = this.safeString (msg, 'id');
        const pendingRequests = this.safeDict (this.options, 'wsPendingRequests', {});
        const pendingEntry = this.safeDict (pendingRequests, requestIdString);
        const errorReply = this.safeDict (msg, 'error');
        if (errorReply !== undefined) {
            // a rejected connect (bad or expired realtime token) or subscribe (unauthorized or
            // unknown channel) - fail the awaiting future and clear the subscription hash that
            // watch() registered at send time, so the next call re-sends the command instead
            // of waiting forever behind a marker that will never be served
            const error = new ExchangeError (this.id + ' ' + this.json (msg));
            if (pendingEntry !== undefined) {
                const failedHash = this.safeString (pendingEntry, 'messageHash');
                const subscription = this.safeString (pendingEntry, 'subscription');
                if (subscription === 'connect') {
                    this.options['wsConnected'] = false;
                }
                if ((subscription !== undefined) && (subscription in client.subscriptions)) {
                    delete client.subscriptions[subscription];
                }
                this.options['wsPendingRequests'] = this.omit (pendingRequests, requestIdString);
                client.reject (error, failedHash);
            } else {
                // an error that cannot be correlated to one command fails the whole connection
                client.reject (error);
            }
            return;
        }
        if (pendingEntry !== undefined) {
            // a successful command ack - the tracked request has served its purpose
            this.options['wsPendingRequests'] = this.omit (pendingRequests, requestIdString);
        }
        const connectReply = this.safeDict (msg, 'connect');
        if (connectReply !== undefined) {
            // connect acknowledged - unblock connectSxbetCentrifugo so channel subscribes can be sent
            this.options['wsConnected'] = true;
            client.resolve (true, 'centrifugoConnected');
            return;
        }
        const push = this.safeDict (msg, 'push');
        if (push === undefined) {
            return;
        }
        const channel = this.safeString (push, 'channel');
        if (channel === undefined) {
            return;
        }
        const pub = this.safeDict (push, 'pub', {});
        const data = this.safeValue (pub, 'data');
        if (data === undefined) {
            return;
        }
        // rows arrive either shaped like one object or like an array of objects - normalize to a list
        let rows = [];
        if (Array.isArray (data)) {
            rows = data;
        } else {
            rows = [ data ];
        }
        const parts = channel.split (':');
        const channelType = this.safeString (parts, 0);
        if (channelType === 'orderbook_v3') {
            this.handleOrderBook (client, rows);
        } else if (channelType === 'best_odds_v3') {
            this.handleTicker (client, rows);
        } else if (channelType === 'recent_trades_v3') {
            this.handleTrades (client, rows);
        } else if (channelType === 'account') {
            // per-account channels: account:orders_v3_#addr / account:fills_v3_#addr
            if (channel.indexOf ('orders_v3') >= 0) {
                this.handleOrder (client, rows);
            } else if (channel.indexOf ('fills_v3') >= 0) {
                this.handleMyTrade (client, rows);
            }
        }
    }

    /**
     * @method
     * @name sxbet#watchOrderBook
     * @description streams the order book of an outcome - the v3 channel publishes the entire aggregated book on every update with a monotonic version, so each message replaces the held book
     * @see https://docs.sx.bet/api-reference/channel-orderbook-v3
     * @param {string} outcome unified outcome or outcome token id
     * @param {int} [limit] the maximum number of order book entries to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction order book structure](https://docs.ccxt.com/#/?id=prediction-order-book-structure)
     */
    override async watchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const sym = this.safeString (outcomeObj, 'outcome', '');
        const marketHash = this.safeString (outcomeObj['info'], 'marketHash', '');
        const channel = 'orderbook_v3:' + marketHash;
        const messageHash = 'orderbook::' + sym;
        const url = this.safeString (this.urls['api'] as Dict, 'ws');
        await this.connectSxbetCentrifugo (url);
        const client = this.client (url);
        const isNewSubscription = this.safeValue (client.subscriptions, channel) === undefined;
        if (this.safeValue (this.orderbooks, sym) === undefined) {
            // seed from the REST snapshot so the book is served before the first publication
            this.setWsOption ('wsWatchedBooks', sym, marketHash);
            const snapshot = await this.fetchSxbetBookSnapshot (marketHash);
            this.applySxbetWsSnapshot (snapshot);
            if (this.safeValue (this.orderbooks, sym) === undefined) {
                const emptyBook = this.orderBook ({});
                this.orderbooks[sym as string] = emptyBook;
            }
        }
        const requestId = this.requestId (url);
        this.registerSxbetWsRequest (requestId, messageHash, channel);
        const subscribeMsg: Dict = { 'subscribe': { 'channel': channel }, 'id': requestId };
        const future = this.watch (url, messageHash, subscribeMsg, channel);
        if (isNewSubscription) {
            // return the freshly-seeded book immediately instead of blocking until the next publication
            client.resolve (this.safeValue (this.orderbooks, sym), messageHash);
        }
        const orderbook: WsOrderBook = await future;
        return orderbook.limit ();
    }

    /**
     * @ignore
     * @method
     * @name sxbet#applySxbetWsSnapshot
     * @description applies one full v3 book publication ({marketHash, version, outcomeOne, outcomeTwo}) to every watched outcome of that market, honoring the monotonic version
     * @param {object} snapshot the raw book publication
     * @returns {string[]} the outcome handles whose books were refreshed
     */
    applySxbetWsSnapshot (snapshot: Dict): string[] {
        const marketHash = this.safeString (snapshot, 'marketHash');
        const version = this.safeString (snapshot, 'version', '');
        const refreshed: string[] = [];
        if (marketHash === undefined) {
            return refreshed;
        }
        const held = this.safeString (this.safeDict (this.options, 'wsBookVersions', {}), marketHash, '');
        // versions are fixed-width numeric strings - replace only on a strictly newer publication
        if ((held !== '') && ((version === '') || Precise.stringLe (version, held))) {
            return refreshed;
        }
        this.setWsOption ('wsBookVersions', marketHash, version);
        const watchedBooks = this.safeDict (this.options, 'wsWatchedBooks', {});
        const watchedSyms = Object.keys (watchedBooks);
        const timestamp = this.milliseconds ();
        const watchedSymsLength = watchedSyms.length;
        for (let i = 0; i < watchedSymsLength; i++) {
            const sym = watchedSyms[i];
            if (this.safeString (watchedBooks, sym) !== marketHash) {
                continue;
            }
            const outcomeObj = this.outcome (sym);
            const outcomeId = this.safeString (outcomeObj, 'outcomeId');
            const isOutcomeOne = (outcomeId === marketHash);
            const sides = this.parseSxbetV3BookSides (snapshot, isOutcomeOne);
            let orderbook = this.safeValue (this.orderbooks, sym);
            if (orderbook === undefined) {
                orderbook = this.orderBook ({});
                this.orderbooks[sym] = orderbook;
            }
            const bookSnapshot: Dict = {
                'bids': this.safeList (sides, 'bids', []),
                'asks': this.safeList (sides, 'asks', []),
                'timestamp': timestamp,
                'datetime': this.iso8601 (timestamp),
                'nonce': undefined,
            };
            orderbook.reset (bookSnapshot);
            refreshed.push (sym);
        }
        return refreshed;
    }

    handleOrderBook (client: Client, rows: Dict[]) {
        //
        //     {
        //         "marketHash": "0x...",
        //         "version": "00100000000000010015000",
        //         "outcomeOne": [ { "percentageOdds": "40000000000000000000", "size": "1000000" } ],
        //         "outcomeTwo": []
        //     }
        //
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const refreshed: string[] = this.applySxbetWsSnapshot (rows[i]);
            const refreshedLength = refreshed.length;
            for (let j = 0; j < refreshedLength; j++) {
                const sym = this.safeString (refreshed, j, '');
                client.resolve (this.safeValue (this.orderbooks, sym), 'orderbook::' + sym);
            }
        }
    }

    /**
     * @method
     * @name sxbet#watchTicker
     * @description streams best-odds updates of an outcome; the venue channel is global, entries are filtered down to the requested outcome's market
     * @see https://docs.sx.bet/api-reference/channel-best-odds-v3
     * @param {string} outcome unified outcome or outcome token id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a [prediction ticker structure](https://docs.ccxt.com/#/?id=prediction-ticker-structure)
     */
    override async watchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const sym = this.safeString (outcomeObj, 'outcome', '');
        const marketHash = this.safeString (outcomeObj['info'], 'marketHash');
        const messageHash = 'ticker::' + sym;
        this.setWsOption ('wsWatchedTickers', sym, marketHash);
        const url = this.safeString (this.urls['api'] as Dict, 'ws');
        await this.connectSxbetCentrifugo (url);
        const client = this.client (url);
        const channel = 'best_odds_v3:global';
        let hydrated = false;
        const cachedTickers = this.safeDict (this.options, 'wsTickers', {});
        const cachedTicker = this.safeDict (cachedTickers, sym);
        if (cachedTicker === undefined) {
            // hydrate from the REST snapshot so the first call does not hang until the
            // market's next top-of-book change - the channel is global, so the seed must fire
            // for every newly watched market, not only on a fresh subscription
            const snapshot = await this.fetchSxbetBookSnapshot (marketHash);
            const raw = this.parseSxbetSnapshotBestOdds (snapshot);
            const ticker = this.parsePredictionTicker (raw, outcomeObj as any);
            this.setWsOption ('wsTickers', sym, ticker as any);
            hydrated = true;
        }
        const requestId = this.requestId (url);
        this.registerSxbetWsRequest (requestId, messageHash, channel);
        const subscribeMsg: Dict = { 'subscribe': { 'channel': channel }, 'id': requestId };
        const future = this.watch (url, messageHash, subscribeMsg, channel);
        if (hydrated) {
            client.resolve (this.safeDict (this.safeDict (this.options, 'wsTickers', {}), sym), messageHash);
        }
        const tickerResult = await future;
        return tickerResult as PredictionTicker;
    }

    handleTicker (client: Client, rows: any[]) {
        //
        //     {
        //         "marketHash": "0xbf06...16a2eb",
        //         "outcomeOne": { "percentageOdds": "40000000000000000000", "size": "1000000" },
        //         "outcomeTwo": null
        //     }
        //
        const watchedTickers = this.safeDict (this.options, 'wsWatchedTickers', {});
        const watchedSyms = Object.keys (watchedTickers);
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const entry = this.safeDict (rows, i);
            const marketHash = this.safeString (entry, 'marketHash');
            if (marketHash === undefined) {
                continue;
            }
            // every publication carries BOTH sides (null = no resting liquidity), so the legacy
            // best-odds shape rebuilds directly without any merge cache
            const bestOne = this.safeDict (entry, 'outcomeOne', {});
            const bestTwo = this.safeDict (entry, 'outcomeTwo', {});
            const raw: Dict = {
                'marketHash': marketHash,
                'outcomeOne': { 'percentageOdds': this.safeString (bestOne, 'percentageOdds') },
                'outcomeTwo': { 'percentageOdds': this.safeString (bestTwo, 'percentageOdds') },
            };
            const watchedSymsLength = watchedSyms.length;
            for (let j = 0; j < watchedSymsLength; j++) {
                const sym = watchedSyms[j];
                if (this.safeString (watchedTickers, sym) !== marketHash) {
                    continue;
                }
                const outcomeObj = this.outcome (sym);
                const ticker = this.parsePredictionTicker (raw, outcomeObj);
                this.setWsOption ('wsTickers', sym, ticker as any);
                client.resolve (ticker, 'ticker::' + sym);
            }
        }
    }

    /**
     * @method
     * @name sxbet#watchTrades
     * @description streams public bets of an outcome; the venue channel is global, entries are filtered down to the requested outcome
     * @see https://docs.sx.bet/api-reference/channel-recent-trades-v3
     * @param {string} outcome unified outcome or outcome token id
     * @param {int} [since] timestamp in ms of the earliest trade to return
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async watchTrades (outcome: string, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        await this.loadOutcome (outcome);
        const outcomeObj = this.outcome (outcome);
        const sym = this.safeString (outcomeObj, 'outcome', '');
        const messageHash = 'trades::' + sym;
        const trades = await this.subscribeSxbetChannel (messageHash, 'recent_trades_v3:global');
        return this.filterBySinceLimit (trades, since, limit, 'timestamp', true) as PredictionTrade[];
    }

    /**
     * @ignore
     * @method
     * @name sxbet#parseSxbetV3PublicTrade
     * @description parses one recent_trades_v3 publication (public TradeV3 shape) into a unified trade
     * @param {object} trade the raw public trade row
     * @returns {object} a [prediction trade structure](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    parseSxbetV3PublicTrade (trade: Dict): PredictionTrade {
        const marketHash = this.safeString (trade, 'marketHash', '');
        const isBettingOutcomeOne = this.safeBool (trade, 'isBettingOutcomeOne', true);
        let outcomeSuffix = '';
        if (!isBettingOutcomeOne) {
            outcomeSuffix = '-2';
        }
        const outcomeId = marketHash + outcomeSuffix;
        const outcomeObj = this.safeOutcome (outcomeId);
        const oneDenom = '100000000000000000000';
        const usdcDecimals = '1000000';
        const odds = this.safeString (trade, 'weightedAverageOdds');
        const price = (odds !== undefined) ? this.parseNumber (Precise.stringDiv (odds, oneDenom)) : undefined;
        const stake = this.safeString (trade, 'totalStake', '0');
        const amount = this.parseNumber (Precise.stringDiv (stake, usdcDecimals, 6));
        const timestamp = this.parse8601 (this.safeString (trade, 'betTime'));
        return this.safePredictionTrade ({
            'id': this.safeString (trade, 'tradeId'),
            'info': trade,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId', outcomeId),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'order': undefined,
            'type': undefined,
            'side': 'buy',
            'takerOrMaker': undefined,
            'price': price,
            'amount': amount,
            'cost': amount,
            'fee': undefined,
        });
    }

    handleTrades (client: Client, rows: Dict[]) {
        //
        //     { "trade": { "tradeId": "0xac6b...", "marketHash": "0x1fec...", "isBettingOutcomeOne": true,
        //                  "totalStake": "1000000", "weightedAverageOdds": "40000000000000000000",
        //                  "betTime": "2026-07-31T18:22:41.000Z", ... } }
        //
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const rawRow: any = rows[i];
            const row = this.safeDict (rawRow, 'trade', rawRow);
            const trade = this.parseSxbetV3PublicTrade (row);
            const sym = this.safeString (trade, 'outcome');
            if (sym === undefined) {
                // bet in a market absent from the loaded outcome cache
                continue;
            }
            if (this.trades === undefined) {
                this.trades = this.createSafeDictionary ();
            }
            if (this.safeValue (this.trades, sym) === undefined) {
                const tradesLimit = this.safeInteger (this.options, 'tradesLimit', 1000);
                this.trades[sym] = new ArrayCache (tradesLimit);
            }
            const stored = this.trades[sym];
            stored.append (trade);
            client.resolve (stored, 'trades::' + sym);
        }
    }

    /**
     * @method
     * @name sxbet#watchMyTrades
     * @description streams the authenticated wallet's fills over its per-account v3 channel
     * @see https://docs.sx.bet/api-reference/channel-fills-v3
     * @param {string} [outcome] unified outcome or outcome token id to narrow the stream down to
     * @param {int} [since] timestamp in ms of the earliest trade to return
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction trade structures](https://docs.ccxt.com/#/?id=prediction-trade-structure)
     */
    override async watchMyTrades (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionTrade[]> {
        if (this.walletAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' watchMyTrades() requires a walletAddress');
        }
        let messageHash = 'myTrades';
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            const outcomeObj = this.outcome (outcome);
            const sym = this.safeString (outcomeObj, 'outcome', '');
            messageHash = 'myTrades::' + sym;
        }
        const channel = 'account:fills_v3_#' + this.walletAddress;
        const trades = await this.subscribeSxbetChannel (messageHash, channel);
        return this.filterBySinceLimit (trades, since, limit, 'timestamp', true) as PredictionTrade[];
    }

    handleMyTrade (client: Client, rows: Dict[]) {
        //
        //     FillV3 rows - identical to GET /fills-v3
        //
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const rawRow: any = rows[i];
            const row = this.safeDict (rawRow, 'fill', rawRow);
            const trade = this.parseSxbetV3Fill (row);
            const sym = this.safeString (trade, 'outcome');
            if (sym === undefined) {
                continue;
            }
            if (this.myTrades === undefined) {
                const myTradesLimit = this.safeInteger (this.options, 'myTradesLimit', 1000);
                this.myTrades = new ArrayCacheByOutcomeById (myTradesLimit);
            }
            const stored = this.myTrades;
            stored.append (trade);
            client.resolve (stored, 'myTrades');
            client.resolve (stored, 'myTrades::' + sym);
        }
    }

    /**
     * @method
     * @name sxbet#watchOrders
     * @description streams updates of the authenticated wallet's orders over its per-account v3 channel
     * @see https://docs.sx.bet/api-reference/channel-orders-v3
     * @param {string} [outcome] unified outcome or outcome token id to narrow the stream down to
     * @param {int} [since] timestamp in ms of the earliest order to return
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of [prediction order structures](https://docs.ccxt.com/#/?id=prediction-order-structure)
     */
    override async watchOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        if (this.walletAddress === undefined) {
            throw new ArgumentsRequired (this.id + ' watchOrders() requires a walletAddress');
        }
        let messageHash = 'orders';
        if (outcome !== undefined) {
            await this.loadOutcome (outcome);
            const outcomeObj = this.outcome (outcome);
            const sym = this.safeString (outcomeObj, 'outcome', '');
            messageHash = 'orders::' + sym;
        }
        const channel = 'account:orders_v3_#' + this.walletAddress;
        const orders = await this.subscribeSxbetChannel (messageHash, channel);
        return this.filterBySinceLimit (orders, since, limit, 'timestamp', true) as PredictionOrder[];
    }

    handleOrder (client: Client, rows: Dict[]) {
        //
        //     OrderV3 rows - identical to GET /orders-v3 (plus INACTIVE states with inactiveReason)
        //
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const rawRow: any = rows[i];
            const row = this.safeDict (rawRow, 'order', rawRow);
            const order = this.parsePredictionOrder (this.extend ({}, row));
            if (this.orders === undefined) {
                const cacheLimit = this.safeInteger (this.options, 'ordersLimit', 1000);
                this.orders = new ArrayCacheByOutcomeById (cacheLimit);
            }
            const stored = this.orders;
            stored.append (order);
            client.resolve (stored, 'orders');
            const sym = this.safeString (order, 'outcome');
            if (sym !== undefined) {
                client.resolve (stored, 'orders::' + sym);
            }
        }
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: any, requestHeaders: NullableDict, requestBody: Str): Bool {
        // sx.bet returns { "error": "Bad Request", "message": <code or [strings]>, "statusCode": 4xx };
        // map the known codes to ccxt errors so callers can distinguish a rejected order or a
        // validation problem from a transport outage (the base otherwise maps a bare 4xx to the
        // exchange-not-available error). unmapped codes fall through to the base http-status handling
        if (response === undefined) {
            return undefined;
        }
        // validation failures arrive in string-array form, business errors in single-code-string form
        const messageList: Strings = this.safeStringList (response, [ 'message' ]);
        let messageString = this.safeString (response, 'message');
        if (messageList !== undefined) {
            const messageJoined = messageList.join (', ');
            if (messageJoined !== '') {
                messageString = messageJoined;
            }
        }
        if (messageString === undefined) {
            return undefined;
        }
        const feedback = this.id + ' ' + body;
        this.throwExactlyMatchedException (this.exceptions['exact'], messageString, feedback);
        this.throwBroadlyMatchedException (this.exceptions['broad'], messageString, feedback);
        // a 400 is a client-side bad request (bad params, invalid order), not a transport outage —
        // throw BadRequest instead of letting the base map the bare 400 to a retryable network-unavailable error
        if (code === 400) {
            throw new BadRequest (feedback);
        }
        return undefined;
    }

    /**
     * @ignore
     * @method
     * @name sxbet#sign
     * @description builds the request url and attaches the x-sx-api-key header; every private v3 route authenticates with the apiKey credential, so its absence fails fast instead of surfacing a raw 401
     * @param {string} path the endpoint path
     * @param {string[]} api the api group and access level
     * @param {string} method the http method
     * @param {object} params the request parameters
     * @returns {object} a dict with url, method, body and headers
     */
    override sign (path: string, api: string[] = [ 'sxbet' ], method: string = 'GET', params: Dict = {}) {
        const apiGroup: string = api[0];
        const accessLevel: string = api[1];
        if ((accessLevel === 'private') && (this.apiKey === undefined)) {
            throw new AuthenticationError (this.id + ' ' + path + ' is a private endpoint and requires the apiKey credential (the x-sx-api-key header)');
        }
        let baseUrl: string = this.safeString (this.urls['api'], 'sxbet', '');
        const groupUrl = this.safeString (this.urls['api'], apiGroup);
        if (groupUrl !== undefined) {
            baseUrl = groupUrl;
        }
        let url = baseUrl + '/' + this.implodeParams (path, params);
        const query: Dict = this.extend ({}, this.omit (params, this.extractParams (path)));
        const existingHeaders = {};
        const headersExtended: any = this.extend ({
            'Accept': 'application/json',
            'Content-Type': 'application/json',
        }, existingHeaders);
        if (this.apiKey !== undefined) {
            headersExtended['x-sx-api-key'] = this.apiKey;
        }
        // DELETE /orders-v3 carries its order ids in a JSON body; the other DELETE routes -
        // /orders-v3/all and /orders-v3/event - take query parameters, like every GET
        let sendAsQuery = (method === 'GET');
        if (method === 'DELETE') {
            if ('orders' in query) {
                sendAsQuery = false;
            } else {
                sendAsQuery = true;
            }
        }
        let bodyValue: any = undefined;
        if (sendAsQuery) {
            const querystring = this.urlencode (query);
            if (querystring !== '') {
                url += '?' + querystring;
            }
        } else {
            if (Object.keys (query).length > 0) {
                bodyValue = this.json (query);
            }
        }
        return { 'url': url, 'method': method, 'body': bodyValue, 'headers': headersExtended };
    }
}
