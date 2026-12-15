// ---------------------------------------------------------------------------

import Exchange from '../abstract/prediction/predictasiax.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Precise } from '../base/Precise.js';
import { TICK_SIZE, TRUNCATE, ROUND, DECIMAL_PLACES, NO_PADDING } from '../base/functions/number.js';
import { ArgumentsRequired, AuthenticationError, BadRequest, BadSymbol, DuplicateOrderId, ExchangeError, ExchangeNotAvailable, InsufficientFunds, InvalidNonce, InvalidOrder, MarketClosed, NotSupported, OnMaintenance, OrderImmediatelyFillable, OrderNotFound, PermissionDenied, RateLimitExceeded, RequestTimeout } from '../base/errors.js';
import type { Balances, Bool, Dict, Int, Market, Num, OHLCV, OrderSide, OrderType, Str, Strings, PredictionEvent, fetchEventsParams, PredictionTicker, PredictionTickers, PredictionOrder, PredictionOrderBook, PredictionOrderRequest, PredictionPosition, PredictionOpenInterest, PredictionTradingFee, NullableDict, Endpoint, List, Status, int } from '../base/types.js';

// ---------------------------------------------------------------------------

/**
 * @class predictasiax
 * @augments Exchange
 * @description PredictAsiaX binary prediction markets (USDT). Outcome handles are MARKET:YES / MARKET:NO,
 * where MARKET is the venue market id upper-cased with non-alphanumerics turned into '_'.
 * The venue's order book is quoted from the YES side and already includes NO orders (a NO bid at q
 * is a YES ask at 1 - q), so the NO book is its mirror (NO bid = 1 - YES ask). Prices are
 * 0.0001..0.9999 USDT per share; limit and post-only prices sit on a grid of 0.01 from 0.04 to 0.96
 * and 0.001 outside it.
 */
export default class predictasiax extends Exchange {
    override describe (): Dict {
        return this.deepExtend (super.describe (), {
            'id': 'predictasiax',
            'name': 'PredictAsiaX',
            'countries': [],
            'version': 'v1',
            'rateLimit': 100, // markets:read allows 600 requests per minute per key
            'certified': false,
            'pro': false,
            'has': {
                'CORS': undefined,
                'spot': false,
                'margin': false,
                'swap': false,
                'future': false,
                'option': false,
                'cancelAllOrders': true,
                'cancelOrder': true,
                'createMarketOrder': true,
                'createOrder': true,
                'createOrders': true,
                'fetchBalance': true,
                'fetchClosedOrders': true,
                'fetchEvent': true,
                'fetchEvents': true,
                'fetchMarkets': true,
                'fetchOHLCV': true,
                'fetchOpenInterest': true,
                'fetchOpenOrders': true,
                'fetchOrder': true,
                'fetchOrderBook': true,
                'fetchOrders': true,
                'fetchOutcome': true,
                'fetchPositions': true,
                'fetchStatus': true,
                'fetchTicker': true,
                'fetchTickers': true,
                'fetchTime': true,
                'fetchTradingFee': true,
                'prediction': true,
            },
            'timeframes': {
                '1m': 60000,
                '5m': 300000,
                '15m': 900000,
                '1h': 3600000,
                '4h': 14400000,
                '1d': 86400000,
            },
            'urls': {
                'logo': 'https://predictasiax.com/favicon-512.png',
                'api': {
                    'rest': 'https://api.predictasiax.com/v1',
                },
                'www': 'https://www.predictasiax.com',
                'doc': [ 'https://docs.predictasiax.com' ],
                'fees': 'https://docs.predictasiax.com/fee-architecture',
            },
            'api': {
                'public': {
                    'get': {
                        'health': { 'cost': 1 } as Endpoint<Dict>,
                        'markets': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/{id}/orderbook': { 'cost': 1 } as Endpoint<Dict>,
                        'markets/{id}/price-history': { 'cost': 1 } as Endpoint<List>,
                        'events': { 'cost': 1 } as Endpoint<Dict>,
                        'events/{id}': { 'cost': 1 } as Endpoint<Dict>,
                        'fees/estimate': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
                'private': {
                    'get': {
                        'balance': { 'cost': 1 } as Endpoint<Dict>,
                        'positions': { 'cost': 1 } as Endpoint<Dict>,
                        'orders': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/{id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'post': {
                        'orders': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/batch': { 'cost': 1 } as Endpoint<Dict>,
                        'orders/cancel-all': { 'cost': 1 } as Endpoint<Dict>,
                    },
                    'delete': {
                        'orders/{id}': { 'cost': 1 } as Endpoint<Dict>,
                    },
                },
            },
            'requiredCredentials': {
                'apiKey': false, // key id (api_...) for HMAC signing; without it the key is sent as a bearer token
                'secret': true, // the sk_live_... key
            },
            'fees': {
                'trading': {
                    'percentage': true,
                    'tierBased': false,
                    // resting (maker) orders pay no platform fee; the taker fee is
                    // clamp (base * 4 * p * (1 - p), floor, ceiling) bps of notional, 20 bps at 0.50
                    'maker': this.parseNumber ('0'),
                    'taker': this.parseNumber ('0.002'),
                },
            },
            'precisionMode': TICK_SIZE,
            'exceptions': {
                'exact': {
                    'AUTH_REQUIRED': AuthenticationError,
                    'AUTH_INVALID': AuthenticationError,
                    'WRONG_ENV_KEY': AuthenticationError,
                    'SIGNATURE_INVALID': AuthenticationError,
                    'TOKEN_EXPIRED': AuthenticationError,
                    'TOKEN_REVOKED': AuthenticationError,
                    'TOKEN_INVALID': AuthenticationError,
                    'missing-api-key': AuthenticationError,
                    'TIMESTAMP_SKEW': InvalidNonce,
                    'NONCE_REUSED': InvalidNonce,
                    'SCOPE_MISSING': PermissionDenied,
                    'SCOPE_NOT_ALLOWED': PermissionDenied,
                    'ACCOUNT_MISMATCH': PermissionDenied,
                    'TIER_UPGRADE_REQUIRED': PermissionDenied,
                    'DELEGATION_MISSING': PermissionDenied,
                    'DELEGATION_EXPIRED': PermissionDenied,
                    'DELEGATION_SCOPE_MISMATCH': PermissionDenied,
                    'JURISDICTION_BLOCKED': PermissionDenied,
                    'SUBACCOUNT_FROZEN': PermissionDenied,
                    'NOT_FOUND': BadRequest,
                    'NOT_SUPPORTED': NotSupported,
                    'MARKET_NOT_FOUND': BadSymbol,
                    'MARKET_HALTED': MarketClosed,
                    'MARKET_CLOSED': MarketClosed,
                    'MARKET_NOT_APPROVED': MarketClosed,
                    'VALIDATION_FAILED': BadRequest,
                    'INVALID_FIELD': BadRequest,
                    'BAD_REQUEST': BadRequest,
                    'BELOW_MIN_NOTIONAL': InvalidOrder,
                    'ABOVE_MAX_NOTIONAL': InvalidOrder,
                    'RISK_LIMIT_BREACH': InvalidOrder,
                    'SELF_TRADE': InvalidOrder,
                    'TIER_LIMIT_EXCEEDED': InvalidOrder,
                    'DELEGATION_DAILY_CAP_EXCEEDED': InvalidOrder,
                    'INSUFFICIENT_BALANCE': InsufficientFunds,
                    'insufficient_balance': InsufficientFunds,
                    'insufficient_position': InsufficientFunds,
                    'post_only_would_cross': OrderImmediatelyFillable,
                    'IDEMPOTENCY_BODY_MISMATCH': DuplicateOrderId,
                    'IDEMPOTENCY_IN_FLIGHT': DuplicateOrderId,
                    'RATE_LIMITED': RateLimitExceeded,
                    'MAINTENANCE': OnMaintenance,
                    'SERVICE_UNAVAILABLE': ExchangeNotAvailable,
                    'DEPENDENCY_NOT_READY': ExchangeNotAvailable,
                    'ACCOUNT_UNAVAILABLE': ExchangeNotAvailable,
                    'UPSTREAM_ERROR': ExchangeNotAvailable,
                    'UPSTREAM_TIMEOUT': RequestTimeout,
                },
                'broad': {
                    'insufficient': InsufficientFunds,
                    'invalid_tick': InvalidOrder,
                },
            },
            'options': {
                'marketsPageLimit': 100, // GET /v1/markets serves at most 100 per page
                'maxMarketPages': 20,
                'ordersPageLimit': 200, // GET /v1/orders serves at most 200 per page
                'fetchOrderMaxPages': 5,
                'clientOrderIdPrefix': 'ccxt-',
                'subaccountSlot': undefined, // 0..63; undefined = the main account
                'paf': { 'base': '20', 'floor': '8', 'ceiling': '25' }, // taker fee curve, bps
                'eventScopeParams': [ 'category' ],
            },
        });
    }

    // ----------------------------------------------------------------- helpers

    marketHandle (marketId: string): string {
        const chars: string[] = this.stringToCharsArray (marketId.toUpperCase ());
        const allowed = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let handle = '';
        const charsLength = chars.length;
        for (let i = 0; i < charsLength; i++) {
            const ch = this.safeString (chars, i, '');
            if (allowed.indexOf (ch) >= 0) {
                handle = handle + ch;
            } else {
                handle = handle + '_';
            }
        }
        return handle;
    }

    dashedId (value: string): string {
        const chars: string[] = this.stringToCharsArray (value);
        let dashed = '';
        const charsLength = chars.length;
        for (let i = 0; i < charsLength; i++) {
            const ch = this.safeString (chars, i, '');
            if (ch === '_') {
                dashed = dashed + '-';
            } else {
                dashed = dashed + ch;
            }
        }
        return dashed;
    }

    checkTick (price: string): void {
        if (Precise.stringLt (price, '0.0001') || Precise.stringGt (price, '0.9999')) {
            throw new InvalidOrder (this.id + ' price must be between 0.0001 and 0.9999');
        }
        const inner = Precise.stringGe (price, '0.04') && Precise.stringLe (price, '0.96');
        let tick = '0.001';
        if (inner) {
            tick = '0.01';
        }
        if (!Precise.stringEq (Precise.stringMod (price, tick), '0')) {
            throw new InvalidOrder (this.id + ' price is off the tick grid (0.01 steps from 0.04 to 0.96, 0.001 steps outside); use ioc or fok for 4-decimal prices');
        }
    }

    decimalString (value: Num): Str {
        // a float such as 0.03 can stringify with binary noise (0.0299999999999999988897769754) in some
        // ports; rounding at 10 decimals drops that noise and keeps every price and size the venue accepts
        let rounded: Str = undefined;
        if (value !== undefined) {
            rounded = this.decimalToPrecision (value, ROUND, 10, DECIMAL_PLACES, NO_PADDING);
        }
        return this.safeString ([ rounded ], 0);
    }

    unwrap (response: Dict): Dict {
        return this.extend ({}, this.safeDict (response, 'data', response));
    }

    withAccount (request: Dict, params: Dict): Dict {
        const slot = this.safeInteger (params, 'subaccount_slot', this.safeInteger (this.options, 'subaccountSlot'));
        const accountRequest: Dict = this.extend ({}, request);
        if (slot !== undefined) {
            accountRequest['subaccount_slot'] = slot;
        }
        return this.extend (accountRequest, this.omit (params, [ 'subaccount_slot' ]));
    }

    withHeaders (params: Dict, headers: Dict): Dict {
        // the implicit request carries no headers: extra ones ride in a reserved param that sign () takes
        // out. Retries re-sign the same params, so the Idempotency-Key stays the same on every attempt
        // while each attempt gets a fresh HMAC timestamp and nonce.
        return this.extend (params, { '_paxHeaders': headers });
    }

    async resolveMarketOutcome (outcome: Str): Promise<Dict> {
        if (outcome === undefined) {
            throw new ArgumentsRequired (this.id + ' requires an outcome');
        }
        // read back as a typed string: ported helper parameters stay untyped
        const outcomeKey = this.safeString ([ outcome ], 0);
        const outcomeObj = await this.loadOutcome (outcomeKey);
        const info = this.safeDict (outcomeObj, 'info', {});
        const marketId = this.safeString (info, 'marketId');
        const side = this.safeStringLower (outcomeObj, 'label');
        if ((marketId === undefined) || (side === undefined)) {
            throw new BadSymbol (this.id + ' could not resolve outcome ' + outcome);
        }
        return { 'outcome': outcomeObj, 'marketId': marketId, 'side': side };
    }

    // ----------------------------------------------------------------- markets

    /**
     * @method
     * @name predictasiax#fetchMarkets
     * @description fetches every listed market (paged, 100 per page)
     * @see https://docs.predictasiax.com/markets
     * @param {object} [params] extra parameters specific to the exchange API endpoint: q (title search), category
     * @returns {object[]} an array of prediction market structures
     */
    override async fetchMarkets (params: Dict = {}): Promise<Market[]> {
        const limit = this.safeInteger (this.options, 'marketsPageLimit', 100);
        const maxPages = this.safeInteger (this.options, 'maxMarketPages', 20);
        let cursor: Str = undefined;
        const result: Market[] = [];
        for (let page = 0; page < maxPages; page++) {
            const request: Dict = { 'limit': limit };
            if (cursor !== undefined) {
                request['cursor'] = cursor;
            }
            const response = await this.publicGetMarkets (this.extend (request, params));
            const data = this.unwrap (response);
            const rows: Dict[] = this.safeList (data, 'markets', []);
            const rowsLength = rows.length;
            for (let i = 0; i < rowsLength; i++) {
                result.push (this.parseMarket (this.safeDict (rows, i, {})));
            }
            cursor = this.safeString (this.safeDict (data, 'page', {}), 'next_cursor');
            if ((cursor === undefined) || (rowsLength === 0)) {
                break;
            }
        }
        return result;
    }

    override parseMarket (raw: Dict): Market {
        //
        //     {
        //         "id": "ada-1-2026", "title": "Will ADA (Cardano) hit $1.00 in 2026?", "category": "Crypto",
        //         "question": "...", "prices": { "yes": 0.28, "no": 0.72 }, "volume_usd": "5.1",
        //         "open_interest_usd": "28.65", "status": "open", "opens_at_ms": null,
        //         "closes_at_ms": 1798675200000, "created_at_ms": 1781009439337
        //     }
        //
        // event rows: id, title, yes_price, volume, settlement_status, settled_outcome, settled_at, void_reason
        //
        const marketId = this.safeString (raw, 'id', '');
        const handle = this.marketHandle (marketId);
        const status = this.safeStringLower2 (raw, 'status', 'settlement_status', 'open');
        const settled = this.safeStringLower (raw, 'settled_outcome');
        const resolved = (settled !== undefined) || this.inArray (status, [ 'resolved', 'settled', 'void', 'voided' ]);
        const active = this.inArray (status, [ 'open', 'active' ]);
        const prices = this.safeDict (raw, 'prices', {});
        const yesPrice = this.safeString (prices, 'yes', this.safeString (raw, 'yes_price'));
        let noPrice = this.safeString (prices, 'no');
        if ((noPrice === undefined) && (yesPrice !== undefined)) {
            noPrice = Precise.stringSub ('1', yesPrice);
        }
        const closes = this.safeInteger (raw, 'closes_at_ms');
        const precision: Dict = {
            'amount': this.parseNumber ('0.000001'),
            'price': this.parseNumber ('0.001'),
        };
        const labels = [ 'YES', 'NO' ];
        const outcomes: Dict[] = [];
        let resolvedOutcome: Str = undefined;
        for (let i = 0; i < 2; i++) {
            const label = this.safeString (labels, i, 'YES');
            const lower = label.toLowerCase ();
            const outcomeHandle = handle + ':' + label;
            let winner: Bool = undefined;
            let settleFraction: Num = undefined;
            if ((settled === 'yes') || (settled === 'no')) {
                winner = (settled === lower);
                settleFraction = (winner) ? 1 : 0;
                if (winner) {
                    resolvedOutcome = outcomeHandle;
                }
            }
            let price = noPrice;
            if (label === 'YES') {
                price = yesPrice;
            }
            outcomes.push ({
                'id': marketId + ':' + lower,
                'outcomeId': marketId + ':' + lower,
                'outcome': outcomeHandle,
                'market': handle,
                'label': label,
                'active': active,
                'winner': winner,
                'settleFraction': settleFraction,
                'price': this.parseNumber (price),
                'precision': precision,
                'info': { 'marketId': marketId, 'side': lower },
            });
        }
        const trading = this.safeDict (this.fees, 'trading', {});
        const market: Dict = {
            'id': marketId,
            'market': handle,
            'base': 'USDT',
            'quote': 'USDT',
            'settle': 'USDT',
            'baseId': marketId,
            'quoteId': 'USDT',
            'settleId': 'USDT',
            'collateral': 'USDT',
            'type': 'prediction',
            'marketType': 'binary',
            'executionModel': undefined,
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
            'expiry': closes,
            'expiryDatetime': this.iso8601 (closes),
            'strike': undefined,
            'optionType': undefined,
            'taker': this.safeNumber (trading, 'taker'),
            'maker': this.safeNumber (trading, 'maker'),
            'percentage': true,
            'tierBased': false,
            'feeSide': 'quote',
            'precision': precision,
            'limits': {
                'leverage': { 'min': 1, 'max': 1 },
                'amount': { 'min': undefined, 'max': undefined },
                'price': { 'min': this.parseNumber ('0.0001'), 'max': this.parseNumber ('0.9999') },
                'cost': { 'min': 1, 'max': 100000 },
            },
            'outcomes': outcomes,
            'created': this.safeInteger (raw, 'created_at_ms'),
            'info': raw,
        };
        return market as unknown as Market;
    }

    /**
     * @method
     * @name predictasiax#fetchOutcome
     * @description resolves one outcome by its market id (GET /v1/markets/{id}) and caches it
     * @see https://docs.predictasiax.com/openapi
     * @param {string} outcomeSymbol outcome handle (MARKET:YES), outcome id (market_id:yes) or market id
     * @returns {object} the outcome
     */
    override async fetchOutcome (outcomeSymbol: string): Promise<any> {
        let marketId = outcomeSymbol;
        let label = 'YES';
        const colon = outcomeSymbol.indexOf (':');
        if (colon >= 0) {
            marketId = outcomeSymbol.slice (0, colon);
            label = outcomeSymbol.slice (colon + 1).toUpperCase ();
        }
        const lowered = marketId.toLowerCase ();
        let candidates: string[] = [ marketId ];
        if (lowered !== marketId) {
            // a handle upper-cases the id and turns '-' into '_': try the common original spellings
            candidates = [ lowered, this.dashedId (lowered), marketId ];
        }
        const candidatesLength = candidates.length;
        for (let i = 0; i < candidatesLength; i++) {
            const market = await this.fetchMarketRow (this.safeString (candidates, i, ''));
            if (this.isEmpty (market)) {
                continue;
            }
            if (this.markets === undefined) {
                this.markets = this.createSafeDictionary ();
            }
            const marketKey: string = this.safeString (market, 'market', '');
            const marketEntry: Dict = {};
            marketEntry[marketKey] = market;
            this.markets = this.extend (this.markets, marketEntry);
            this.indexMarketOutcomes (market);
            if (this.hasOutcome (outcomeSymbol)) {
                return this.safeOutcome (outcomeSymbol);
            }
            const key = marketKey + ':' + label;
            if (this.hasOutcome (key)) {
                return this.safeOutcome (key);
            }
        }
        // a handle whose id mixes '-' and '_' cannot be spelled back: index the full listing once
        if ((this.markets === undefined) || this.isEmpty (this.markets)) {
            await this.loadMarkets ();
            this.populateOutcomes ();
            if (this.hasOutcome (outcomeSymbol)) {
                return this.safeOutcome (outcomeSymbol);
            }
        }
        throw new BadSymbol (this.id + ' could not resolve outcome ' + outcomeSymbol + ' - pass a handle from fetchEvents () or a market id');
    }

    async fetchMarketRow (marketId: string): Promise<Dict> {
        // the parsed market, or an empty dict when the venue does not know the id
        try {
            const response = await this.publicGetMarketsId ({ 'id': marketId });
            const marketRow = this.safeDict (this.unwrap (response), 'market', {});
            return this.extend ({}, this.parseMarket (marketRow));
        } catch (e) {
            if ((e instanceof BadSymbol) || (e instanceof BadRequest)) {
                return {};
            }
            throw e;
        }
    }

    // ----------------------------------------------------------------- events

    parseMarketToEvent (market: Dict): PredictionEvent {
        const info = this.safeDict (market, 'info', {});
        const category = this.safeString (info, 'category');
        const tags: string[] = [];
        if (category !== undefined) {
            tags.push (category);
        }
        const marketId = this.safeString (market, 'id', '');
        const eventRow: Dict = {
            'info': info,
            'id': marketId,
            'event': this.safeString (market, 'market'),
            'title': this.safeString (info, 'title'),
            'description': this.safeString (info, 'question'),
            'slug': marketId,
            'category': category,
            'tags': tags,
            'markets': [ market ],
            'mutuallyExclusive': true,
            'active': this.safeBool (market, 'active'),
            'resolved': this.safeBool (market, 'resolved'),
            'volume': this.safeNumber (info, 'volume_usd'),
            'liquidity': this.safeNumber (info, 'open_interest_usd'),
            'created': this.safeInteger (market, 'created'),
            'createdDatetime': this.iso8601 (this.safeInteger (market, 'created')),
            'end': this.safeInteger (market, 'expiry'),
            'endDatetime': this.safeString (market, 'expiryDatetime'),
            'image': undefined,
            'url': this.safeString (this.urls, 'www', '') + '/market/' + marketId,
        };
        return eventRow as unknown as PredictionEvent;
    }

    parseEvent (raw: Dict): PredictionEvent {
        //
        //     {
        //         "id": "dem-primary-2028-winner", "title": "Who will win ...?", "subtitle": "Politics • US Election",
        //         "description": "...", "category": "Politics", "event_date": "2028-07-31T00:00:00.000Z",
        //         "status": "active", "winning_market_id": null, "image_url": null, "total_volume": "172133.18",
        //         "markets": [ { "id": "harris-2028", "title": "...", "yes_price": "0.12", "volume": "0",
        //                        "settlement_status": "open", "settled_outcome": null } ]
        //     }
        //
        const eventId = this.safeString (raw, 'id', '');
        const rows: Dict[] = this.safeList2 (raw, 'markets', 'top_markets', []);
        const markets: Market[] = [];
        let volume: Str = '0';
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const row = this.safeDict (rows, i, {});
            markets.push (this.parseMarket (row));
            volume = Precise.stringAdd (volume, this.safeString (row, 'volume', '0'));
        }
        const status = this.safeStringLower (raw, 'status', '');
        const end = this.parse8601 (this.safeString (raw, 'event_date'));
        const category = this.safeString (raw, 'category');
        const tags: string[] = [];
        if (category !== undefined) {
            tags.push (category);
        }
        let image = this.safeString (raw, 'image_url');
        if ((image !== undefined) && (image.indexOf ('/') === 0)) {
            image = this.safeString (this.urls, 'www', '') + image;
        }
        const active = (status === 'active') || (status === 'open');
        const resolved = this.safeString (raw, 'winning_market_id') !== undefined;
        const eventRow: Dict = {
            'info': raw,
            'id': eventId,
            'event': this.marketHandle (eventId),
            'title': this.safeString (raw, 'title'),
            'description': this.safeString (raw, 'description'),
            'slug': eventId,
            'category': category,
            'tags': tags,
            'markets': markets,
            'mutuallyExclusive': true,
            'active': active,
            'resolved': resolved,
            'volume': this.parseNumber (this.safeString (raw, 'total_volume', volume)),
            'liquidity': undefined,
            'created': undefined,
            'createdDatetime': undefined,
            'end': end,
            'endDatetime': this.iso8601 (end),
            'image': image,
            'url': this.safeString (this.urls, 'www', '') + '/event/' + eventId,
        };
        return eventRow as unknown as PredictionEvent;
    }

    eventRowMatches (row: Dict, queries: string[], category: Str): boolean {
        // the venue lists grouped events without a search parameter: match them here, on the event's
        // title, subtitle and description and on its markets' titles (case-insensitive)
        if (category !== undefined) {
            const rowCategory: string = this.safeStringLower (row, 'category', '');
            if (rowCategory !== category.toLowerCase ()) {
                return false;
            }
        }
        const queriesLength = queries.length;
        if (queriesLength === 0) {
            return true;
        }
        const texts: string[] = [ this.safeStringLower (row, 'title', ''), this.safeStringLower (row, 'subtitle', ''), this.safeStringLower (row, 'description', '') ];
        const rows: Dict[] = this.safeList2 (row, 'markets', 'top_markets', []);
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            texts.push (this.safeStringLower (this.safeDict (rows, i, {}), 'title', ''));
        }
        const textsLength = texts.length;
        for (let qi = 0; qi < queriesLength; qi++) {
            const needle = this.safeString (queries, qi, '').toLowerCase ();
            for (let ti = 0; ti < textsLength; ti++) {
                const text: string = this.safeString (texts, ti, '');
                if (text.indexOf (needle) >= 0) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * @method
     * @name predictasiax#fetchEvent
     * @description fetches one event by id; a standalone market id comes back as a one-market event
     * @see https://docs.predictasiax.com/openapi
     * @param {string} id event id (e.g. dem-primary-2028-winner) or market id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a prediction event structure
     */
    override async fetchEvent (id: string, params: Dict = {}): Promise<PredictionEvent> {
        const groupedRow = await this.fetchGroupedEventRow (id, params);
        if (!this.isEmpty (groupedRow)) {
            const groupedEvent = this.parseEvent (groupedRow);
            this.setEvents ([ groupedEvent ]);
            this.indexEventOutcomes (groupedEvent);
            return groupedEvent;
        }
        const response = await this.publicGetMarketsId (this.extend ({ 'id': id }, params));
        const market = this.parseMarket (this.safeDict (this.unwrap (response), 'market', {}));
        const marketEvent = this.parseMarketToEvent (market as unknown as Dict);
        this.setEvents ([ marketEvent ]);
        this.indexEventOutcomes (marketEvent);
        return marketEvent;
    }

    async fetchEventDict (id: string, params: Dict = {}): Promise<Dict> {
        // fetchEvent as a plain dict under 'event', for the fetchEvents expansion
        const groupedRow = await this.fetchGroupedEventRow (id, params);
        if (!this.isEmpty (groupedRow)) {
            return { 'event': this.parseEvent (groupedRow) };
        }
        const response = await this.publicGetMarketsId (this.extend ({ 'id': id }, params));
        const market = this.parseMarket (this.safeDict (this.unwrap (response), 'market', {}));
        return { 'event': this.parseMarketToEvent (market as unknown as Dict) };
    }

    async fetchGroupedEventRow (id: string, params: Dict = {}): Promise<Dict> {
        // the raw grouped event, or an empty dict when the id is not a grouped event
        try {
            const response = await this.publicGetEventsId (this.extend ({ 'id': id }, params));
            const raw = this.unwrap (response);
            return this.extend ({}, this.safeDict (raw, 'event', raw));
        } catch (e) {
            if ((e instanceof BadRequest) || (e instanceof BadSymbol)) {
                return {};
            }
            throw e;
        }
    }

    /**
     * @method
     * @name predictasiax#fetchEvents
     * @description finds events: grouped events (GET /v1/events) and standalone markets (GET /v1/markets?q=),
     * each standalone market returned as a one-market event; a market inside a returned grouped event is not repeated
     * @see https://docs.predictasiax.com/openapi
     * @param {object} params query | queries | tags | category | eventId | slug, plus limit, status, sort
     * @returns {object[]} a list of prediction event structures
     */
    override async fetchEvents (params: fetchEventsParams = {}): Promise<PredictionEvent[]> {
        this.requireEventQuery (params);
        const eventId = this.safeString2 (params, 'eventId', 'slug');
        if (eventId !== undefined) {
            const oneResponse = await this.fetchEventDict (eventId);
            const one = this.safeDict (oneResponse, 'event', {});
            this.indexEventOutcomes (one);
            return this.applyEventFetchParams ([ one ], {}, []);
        }
        const queries: string[] = this.parseSearchQueries (params);
        const queriesLength = queries.length;
        const tags: string[] = this.safeList (params, 'tags', []);
        const tagsLength = tags.length;
        let category = this.safeString (params, 'category');
        if ((category === undefined) && (tagsLength === 1)) {
            category = this.safeString (tags, 0);
        }
        const events: PredictionEvent[] = [];
        const seen: Dict = {};
        const listingResponse = await this.publicGetEvents ({ 'limit': 100 });
        const listing = this.unwrap (listingResponse);
        const eventRows: Dict[] = this.safeList (listing, 'events', []);
        const eventRowsLength = eventRows.length;
        for (let i = 0; i < eventRowsLength; i++) {
            const row = this.safeDict (eventRows, i, {});
            const rowId = this.safeString (row, 'id', '');
            if ((rowId in seen) || !this.eventRowMatches (row, queries, category)) {
                continue;
            }
            seen[rowId] = true;
            events.push (this.parseEvent (row));
        }
        const marketRequests: Dict[] = [];
        if (queriesLength > 0) {
            for (let i = 0; i < queriesLength; i++) {
                marketRequests.push ({ 'q': this.safeString (queries, i), 'limit': 100 });
            }
        } else if (category !== undefined) {
            marketRequests.push ({ 'category': category, 'limit': 100 });
        } else {
            marketRequests.push ({ 'limit': 100 });
        }
        const marketRequestsLength = marketRequests.length;
        for (let r = 0; r < marketRequestsLength; r++) {
            const marketsResponse = await this.publicGetMarkets (this.safeDict (marketRequests, r, {}));
            const data = this.unwrap (marketsResponse);
            const rows: Dict[] = this.safeList (data, 'markets', []);
            const rowsLength = rows.length;
            for (let i = 0; i < rowsLength; i++) {
                const row = this.safeDict (rows, i, {});
                const rowId = this.safeString (row, 'id', '');
                if (!(rowId in seen)) {
                    seen[rowId] = true;
                    const market = this.parseMarket (row);
                    events.push (this.parseMarketToEvent (market as unknown as Dict));
                }
            }
        }
        const filtered: Dict[] = this.arrayConcat ([], this.applyEventFetchParams (events, params, queries));
        const full: Dict[] = [];
        const filteredLength = filtered.length;
        for (let i = 0; i < filteredLength; i++) {
            const eventRow = this.safeDict (filtered, i, {});
            const info = this.safeDict (eventRow, 'info', {});
            const topMarkets = this.safeList (info, 'top_markets');
            const allMarkets = this.safeList (info, 'markets');
            if ((topMarkets !== undefined) && (allMarkets === undefined)) {
                const fetchedResponse = await this.fetchEventDict (this.safeString (eventRow, 'id', ''));
                const fetched = this.safeDict (fetchedResponse, 'event', {});
                full.push (fetched);
            } else {
                full.push (eventRow);
            }
        }
        // a market inside a returned grouped event is listed there, not again on its own
        const grouped: Dict = {};
        const singles: boolean[] = [];
        const fullLength = full.length;
        for (let i = 0; i < fullLength; i++) {
            const eventRow = this.safeDict (full, i, {});
            const markets: Dict[] = this.safeList (eventRow, 'markets', []);
            const marketsLength = markets.length;
            const firstMarketId: string = this.safeString (this.safeDict (markets, 0, {}), 'id', '');
            const eventKey: string = this.safeString (eventRow, 'id', '');
            const single = (marketsLength === 1) && (firstMarketId === eventKey);
            singles.push (single);
            if (!single) {
                for (let j = 0; j < marketsLength; j++) {
                    const groupedId: string = this.safeString (this.safeDict (markets, j, {}), 'id', '');
                    grouped[groupedId] = true;
                }
            }
        }
        const deduped: Dict[] = [];
        for (let i = 0; i < fullLength; i++) {
            const eventRow = this.safeDict (full, i, {});
            const eventKey: string = this.safeString (eventRow, 'id', '');
            const single = this.safeBool (singles, i, false);
            if (single && (eventKey in grouped)) {
                continue;
            }
            deduped.push (eventRow);
        }
        const dedupedLength = deduped.length;
        for (let i = 0; i < dedupedLength; i++) {
            this.indexEventOutcomes (this.safeDict (deduped, i, {}));
        }
        // already filtered above: the second pass only caches the rows (setEvents) and types the list
        return this.applyEventFetchParams (deduped, {}, []);
    }

    // ----------------------------------------------------------------- market data

    bookLevels (book: Dict, key: string, mirror: boolean): number[][] {
        const levels: Dict[] = this.safeList (book, key, []);
        const levelsOut: number[][] = [];
        const levelsLength = levels.length;
        for (let i = 0; i < levelsLength; i++) {
            const level = this.safeDict (levels, i, {});
            let price = this.safeString (level, 'price');
            const size = this.safeString (level, 'size');
            if ((price === undefined) || (size === undefined)) {
                continue;
            }
            if (mirror) {
                price = Precise.stringSub ('1', price);
            }
            levelsOut.push ([ this.parseNumber (price), this.parseNumber (size) ]);
        }
        return levelsOut;
    }

    /**
     * @method
     * @name predictasiax#fetchOrderBook
     * @description fetches the order book of one outcome; the NO book mirrors the YES book (NO bid = 1 - YES ask)
     * @see https://docs.predictasiax.com/openapi
     * @param {string} outcome outcome handle (MARKET:YES / MARKET:NO) or outcome id
     * @param {int} [limit] levels per side to keep
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a prediction order book structure
     */
    override async fetchOrderBook (outcome: string, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrderBook> {
        const resolved = await this.resolveMarketOutcome (outcome);
        const outcomeObj = this.safeDict (resolved, 'outcome', {});
        const marketId = this.safeString (resolved, 'marketId');
        const side = this.safeString (resolved, 'side');
        const response = await this.publicGetMarketsIdOrderbook (this.extend ({ 'id': marketId }, params));
        //
        //     { "data": { "bids": [ { "price": "0.9", "size": 83 } ], "asks": [ { "price": "0.94", "size": 79 } ], "mid": "0.92" } }
        //
        const book = this.unwrap (response);
        let bids = this.bookLevels (book, 'bids', false);
        let asks = this.bookLevels (book, 'asks', false);
        if (side === 'no') {
            bids = this.bookLevels (book, 'asks', true);
            asks = this.bookLevels (book, 'bids', true);
        }
        bids = this.sortBy (bids, 0, true);
        asks = this.sortBy (asks, 0);
        if (limit !== undefined) {
            bids = this.arraySlice (bids, 0, limit);
            asks = this.arraySlice (asks, 0, limit);
        }
        const timestamp = this.milliseconds ();
        return this.safePredictionOrderBook ({
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'bids': bids,
            'asks': asks,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'nonce': undefined,
        }, outcomeObj);
    }

    /**
     * @method
     * @name predictasiax#fetchTicker
     * @description fetches the last price, best bid / ask and open interest of one outcome
     * @see https://docs.predictasiax.com/openapi
     * @param {string} outcome outcome handle or outcome id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a prediction ticker structure
     */
    override async fetchTicker (outcome: string, params: Dict = {}): Promise<PredictionTicker> {
        const tickerRow = await this.fetchTickerRow (outcome, params);
        const raw = this.safeDict (tickerRow, 'raw', {});
        const outcomeObj = this.safeDict (tickerRow, 'outcome', {});
        return this.parsePredictionTicker (raw, outcomeObj as unknown as Market);
    }

    async fetchTickerRow (outcome: string, params: Dict = {}): Promise<Dict> {
        // { raw, outcome }: raw is the market row with the venue's book and the outcome side, read by parsePredictionTicker
        const resolved = await this.resolveMarketOutcome (outcome);
        const outcomeObj = this.safeDict (resolved, 'outcome', {});
        const marketId = this.safeString (resolved, 'marketId');
        const side = this.safeString (resolved, 'side');
        const response = await this.publicGetMarketsId (this.extend ({ 'id': marketId }, params));
        const raw = this.safeDict (this.unwrap (response), 'market', {});
        const bookResponse = await this.publicGetMarketsIdOrderbook ({ 'id': marketId });
        const extra: Dict = {
            '_book': this.unwrap (bookResponse),
            '_side': side,
        };
        return {
            'raw': this.extend (raw, extra),
            'outcome': outcomeObj,
        };
    }

    override parsePredictionTicker (raw: Dict, market: Market = undefined): PredictionTicker {
        //
        // the market row with '_book' (the venue's YES-quoted book: bids / asks of { price, size }) and '_side'
        // (yes / no); the NO side mirrors the book: its best bid is 1 - the best YES ask, and the reverse
        //
        const side = this.safeString (raw, '_side', 'yes');
        const book = this.safeDict (raw, '_book', {});
        const prices = this.safeDict (raw, 'prices', {});
        const last = this.safeNumber (prices, side);
        const yesBids: Dict[] = this.safeList (book, 'bids', []);
        const yesAsks: Dict[] = this.safeList (book, 'asks', []);
        const yesBidPrice = this.safeString (this.safeDict (yesBids, 0, {}), 'price');
        const yesBidSize = this.safeString (this.safeDict (yesBids, 0, {}), 'size');
        const yesAskPrice = this.safeString (this.safeDict (yesAsks, 0, {}), 'price');
        const yesAskSize = this.safeString (this.safeDict (yesAsks, 0, {}), 'size');
        let bidPrice = yesBidPrice;
        let bidSize = yesBidSize;
        let askPrice = yesAskPrice;
        let askSize = yesAskSize;
        if (side === 'no') {
            bidPrice = undefined;
            bidSize = yesAskSize;
            askPrice = undefined;
            askSize = yesBidSize;
            if (yesAskPrice !== undefined) {
                bidPrice = Precise.stringSub ('1', yesAskPrice);
            }
            if (yesBidPrice !== undefined) {
                askPrice = Precise.stringSub ('1', yesBidPrice);
            }
        }
        const timestamp = this.safeInteger (book, 'timestamp', this.milliseconds ());
        const info = this.omit (raw, [ '_book', '_side' ]);
        return this.safePredictionTicker ({
            'info': info,
            'outcome': this.safeString (market, 'outcome'),
            'outcomeId': this.safeString (market, 'outcomeId'),
            'label': this.safeString (market, 'label'),
            'market': this.safeString (market, 'market'),
            'event': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'last': last,
            'close': last,
            'bid': this.parseNumber (bidPrice),
            'bidVolume': this.parseNumber (bidSize),
            'ask': this.parseNumber (askPrice),
            'askVolume': this.parseNumber (askSize),
            'high': undefined,
            'low': undefined,
            'open': undefined,
            'change': undefined,
            'percentage': undefined,
            'average': undefined,
            'baseVolume': undefined,
            'quoteVolume': undefined,
            'openInterest': this.safeNumber (info, 'open_interest_usd'),
        }, market);
    }

    /**
     * @method
     * @name predictasiax#fetchTickers
     * @description fetches tickers for a list of outcomes (one market read and one book read per outcome)
     * @see https://docs.predictasiax.com/openapi
     * @param {string[]} outcomes outcome handles
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} tickers keyed by outcome handle
     */
    override async fetchTickers (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionTickers> {
        if (outcomes === undefined) {
            throw new ArgumentsRequired (this.id + ' fetchTickers () requires a list of outcomes');
        }
        const outcomesLength = outcomes.length;
        if (outcomesLength === 0) {
            throw new ArgumentsRequired (this.id + ' fetchTickers () requires a list of outcomes');
        }
        const result: Dict = {};
        for (let i = 0; i < outcomesLength; i++) {
            const tickerRow = await this.fetchTickerRow (this.safeString (outcomes, i, ''), params);
            const raw = this.safeDict (tickerRow, 'raw', {});
            const outcomeObj = this.safeDict (tickerRow, 'outcome', {});
            const ticker = this.parsePredictionTicker (raw, outcomeObj as unknown as Market);
            const key: string = this.safeString (ticker, 'outcome', '');
            result[key] = ticker;
        }
        return result as PredictionTickers;
    }

    /**
     * @method
     * @name predictasiax#fetchOpenInterest
     * @description fetches the open interest (USDT) of an outcome's market
     * @see https://docs.predictasiax.com/openapi
     * @param {string} outcome outcome handle or outcome id
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an open interest structure
     */
    override async fetchOpenInterest (outcome: string, params: Dict = {}): Promise<PredictionOpenInterest> {
        const resolved = await this.resolveMarketOutcome (outcome);
        const outcomeObj = this.safeDict (resolved, 'outcome', {});
        const marketId = this.safeString (resolved, 'marketId');
        const response = await this.publicGetMarketsId (this.extend ({ 'id': marketId }, params));
        const raw = this.safeDict (this.unwrap (response), 'market', {});
        const timestamp = this.milliseconds ();
        const openInterest: Dict = {
            'info': raw,
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'market': this.safeString (outcomeObj, 'market'),
            'openInterestAmount': undefined,
            'openInterestValue': this.safeNumber (raw, 'open_interest_usd'),
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
        };
        return openInterest as unknown as PredictionOpenInterest;
    }

    /**
     * @method
     * @name predictasiax#fetchOHLCV
     * @description builds candles from the probability history (GET /v1/markets/{id}/price-history); the volume column is undefined
     * @see https://docs.predictasiax.com/openapi
     * @param {string} outcome outcome handle
     * @param {string} timeframe 1m, 5m, 15m, 1h, 4h, 1d
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum number of candles to return
     * @param {object} [params] range: 1h, 6h, 1d, 7d, 30d or 90d (chosen from since / limit when omitted)
     * @returns {int[][]} a list of candles ordered as timestamp, open, high, low, close, volume
     */
    override async fetchOHLCV (outcome: string, timeframe: string = '1h', since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<OHLCV[]> {
        const resolved = await this.resolveMarketOutcome (outcome);
        const marketId = this.safeString (resolved, 'marketId');
        const side = this.safeString (resolved, 'side');
        const duration = this.safeInteger (this.timeframes, timeframe);
        if (duration === undefined) {
            throw new BadRequest (this.id + ' fetchOHLCV () timeframe must be one of 1m, 5m, 15m, 1h, 4h, 1d');
        }
        let rangeValue = this.safeString (params, 'range');
        const query = this.omit (params, 'range');
        const now = this.milliseconds ();
        if (rangeValue === undefined) {
            let span = 86400000;
            if (since !== undefined) {
                span = now - since;
            } else if (limit !== undefined) {
                span = limit * duration;
            }
            const rangeNames: string[] = [ '1h', '6h', '1d', '7d', '30d' ];
            const rangeSpans: number[] = [ 3600000, 21600000, 86400000, 604800000, 2592000000 ];
            rangeValue = '90d';
            const rangeNamesLength = rangeNames.length;
            for (let i = 0; i < rangeNamesLength; i++) {
                const rangeSpan = this.safeInteger (rangeSpans, i, 0);
                if (span <= rangeSpan) {
                    rangeValue = this.safeString (rangeNames, i);
                    break;
                }
            }
        }
        const response = await this.publicGetMarketsIdPriceHistory (this.extend ({ 'id': marketId, 'range': rangeValue }, query));
        //
        //     [ { "probability": 0.08, "time": 1796440622510 }, ... ]
        //
        const points = response as Dict[];
        const sorted: Dict[] = this.sortBy (points, 'time');
        const result: OHLCV[] = [];
        const durationString = this.numberToString (duration);
        let bucketStart: Str = '0';
        let hasBucket = false;
        let open: Str = '0';
        let high: Str = '0';
        let low: Str = '0';
        let close: Str = '0';
        const sortedLength = sorted.length;
        for (let i = 0; i < sortedLength; i++) {
            const point = this.safeDict (sorted, i, {});
            const t = this.safeString (point, 'time');
            let p = this.safeString (point, 'probability');
            if ((t === undefined) || (p === undefined)) {
                continue;
            }
            if (side === 'no') {
                p = Precise.stringSub ('1', p);
            }
            const bucket: Str = Precise.stringSub (t, Precise.stringMod (t, durationString));
            if (!hasBucket || !Precise.stringEq (bucketStart, bucket)) {
                if (hasBucket) {
                    result.push ([ this.parseToInt (bucketStart), this.parseNumber (open), this.parseNumber (high), this.parseNumber (low), this.parseNumber (close), undefined ]);
                }
                hasBucket = true;
                bucketStart = bucket;
                open = p;
                high = p;
                low = p;
                close = p;
            } else {
                if (Precise.stringGt (p, high)) {
                    high = p;
                }
                if (Precise.stringLt (p, low)) {
                    low = p;
                }
                close = p;
            }
        }
        if (hasBucket) {
            result.push ([ this.parseToInt (bucketStart), this.parseNumber (open), this.parseNumber (high), this.parseNumber (low), this.parseNumber (close), undefined ]);
        }
        return this.filterBySinceLimit (result, since, limit, 0) as OHLCV[];
    }

    /**
     * @method
     * @name predictasiax#fetchTradingFee
     * @description fetches the taker fee curve (GET /v1/fees/estimate) and the rate at the outcome's price; makers pay none
     * @see https://docs.predictasiax.com/fee-architecture
     * @param {string} outcome outcome handle or outcome id
     * @param {object} [params] price: the price to quote the rate at (defaults to the outcome's last price)
     * @returns {object} a trading fee structure
     */
    override async fetchTradingFee (outcome: string, params: Dict = {}): Promise<PredictionTradingFee> {
        const resolved = await this.resolveMarketOutcome (outcome);
        const outcomeObj = this.safeDict (resolved, 'outcome', {});
        const marketId = this.safeString (resolved, 'marketId');
        const price = this.safeString (params, 'price', this.safeString (outcomeObj, 'price', '0.5'));
        const request: Dict = { 'market_id': marketId, 'size': '10', 'price': price };
        const response = await this.publicGetFeesEstimate (this.extend (request, this.omit (params, 'price')));
        const data = this.unwrap (response);
        const paf = this.safeDict (data, 'paf', {});
        const bps = this.safeString (paf, 'effective_bps', this.safeString (data, 'platform_fee_bps'));
        let taker: Num = undefined;
        if (bps !== undefined) {
            taker = this.parseNumber (Precise.stringDiv (bps, '10000'));
        }
        return {
            'info': data,
            'outcome': this.safeString (outcomeObj, 'outcome', ''),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'market': this.safeString (outcomeObj, 'market'),
            'maker': this.parseNumber ('0'),
            'taker': taker,
            'percentage': true,
            'tierBased': false,
        };
    }

    override calculateFee (symbol: string, type: string, side: string, amount: number, price: number, takerOrMaker = 'taker', params: Dict = {}) {
        if (takerOrMaker === 'maker') {
            return { 'type': takerOrMaker, 'currency': 'USDT', 'rate': 0, 'cost': 0 };
        }
        const paf = this.safeDict (this.options, 'paf', {});
        const p = this.decimalString (price);
        const curve = Precise.stringMul (Precise.stringMul (this.safeString (paf, 'base', '20'), '4'), Precise.stringMul (p, Precise.stringSub ('1', p)));
        const bps = Precise.stringMax (this.safeString (paf, 'floor', '8'), Precise.stringMin (this.safeString (paf, 'ceiling', '25'), curve));
        const rate = Precise.stringDiv (bps, '10000');
        const cost = Precise.stringMul (Precise.stringMul (this.decimalString (amount), p), rate);
        return { 'type': takerOrMaker, 'currency': 'USDT', 'rate': this.parseNumber (rate), 'cost': this.parseNumber (cost) };
    }

    /**
     * @method
     * @name predictasiax#fetchStatus
     * @description the venue status from GET /v1/health
     * @see https://docs.predictasiax.com/openapi
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} a status structure
     */
    override async fetchStatus (params: Dict = {}): Promise<Status> {
        const response = await this.publicGetHealth (params);
        //
        //     { "data": { "status": "ok", "version": "2.7.92", "sandbox": false }, "meta": { "ts_ms": 1796526118115 } }
        //
        const data = this.unwrap (response);
        let status = 'maintenance';
        if (this.safeString (data, 'status') === 'ok') {
            status = 'ok';
        }
        return {
            'status': status,
            'updated': this.safeInteger (this.safeDict (response, 'meta', {}), 'ts_ms'),
            'eta': undefined,
            'url': undefined,
            'info': response,
        };
    }

    /**
     * @method
     * @name predictasiax#fetchTime
     * @description the server time from GET /v1/health
     * @see https://docs.predictasiax.com/openapi
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {int} the current server timestamp in milliseconds
     */
    override async fetchTime (params: Dict = {}): Promise<Int> {
        const response = await this.publicGetHealth (params);
        const meta = this.safeDict (response, 'meta', {});
        return this.safeInteger2 (meta, 'ts_ms', 'timestamp_ms');
    }

    // ----------------------------------------------------------------- account

    /**
     * @method
     * @name predictasiax#fetchBalance
     * @description fetches the trading balance (USDT) of the key's account or subaccount
     * @see https://docs.predictasiax.com/openapi
     * @param {object} [params] subaccount_slot (0..63)
     * @returns {object} a balance structure
     */
    override async fetchBalance (params: Dict = {}): Promise<Balances> {
        const response = await this.privateGetBalance (this.withAccount ({}, params));
        return this.parseBalance (response);
    }

    override parseBalance (response: Dict): Balances {
        //
        //     { "data": { "user_id": "...", "balances": [ { "asset": "USDT", "free": 12.5, "reserved": 2, "total": "14.5" } ] } }
        //
        const data = this.unwrap (response);
        const result: Dict = { 'info': response };
        const rows: Dict[] = this.safeList (data, 'balances', []);
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const row = this.safeDict (rows, i, {});
            const code = this.safeCurrencyCode (this.safeString (row, 'asset'));
            if (code === undefined) {
                continue;
            }
            result[code] = {
                'free': this.safeString (row, 'free'),
                'used': this.safeString (row, 'reserved'),
                'total': this.safeString (row, 'total'),
            };
        }
        return this.safeBalance (result) as Balances;
    }

    /**
     * @method
     * @name predictasiax#fetchPositions
     * @description fetches open positions (shares held per outcome)
     * @see https://docs.predictasiax.com/openapi
     * @param {string[]} [outcomes] keep only these outcomes
     * @param {object} [params] subaccount_slot (0..63)
     * @returns {object[]} a list of prediction position structures
     */
    override async fetchPositions (outcomes: Strings = undefined, params: Dict = {}): Promise<PredictionPosition[]> {
        const request: Dict = {};
        const wanted: Dict = {};
        let filter = false;
        if (outcomes !== undefined) {
            const outcomesLength = outcomes.length;
            const marketIds: Dict = {};
            for (let i = 0; i < outcomesLength; i++) {
                const resolved = await this.resolveMarketOutcome (this.safeString (outcomes, i));
                const wantedId = this.safeString (this.safeDict (resolved, 'outcome', {}), 'outcomeId', '');
                wanted[wantedId] = true;
                const marketKey: string = this.safeString (resolved, 'marketId', '');
                marketIds[marketKey] = true;
                filter = true;
            }
            const keys: string[] = Object.keys (marketIds);
            const keysLength = keys.length;
            if (keysLength === 1) {
                request['market_id'] = this.safeString (keys, 0);
            }
        }
        const response = await this.privateGetPositions (this.withAccount (request, params));
        const data = this.unwrap (response);
        const rows: Dict[] = this.safeList (data, 'positions', []);
        const result: PredictionPosition[] = [];
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const position = this.parsePredictionPosition (this.safeDict (rows, i, {}));
            const positionOutcomeId = this.safeString (position, 'outcomeId', '');
            if (!filter || (positionOutcomeId in wanted)) {
                result.push (position);
            }
        }
        return result;
    }

    outcomeHandleOf (marketId: Str, side: Str, market: Market = undefined): Dict {
        if ((marketId === undefined) || (side === undefined)) {
            return {};
        }
        const outcomeId: string = marketId + ':' + side;
        const outcomeObj = this.safeOutcome (outcomeId, market);
        const known: string = this.safeString (outcomeObj, 'outcome', '');
        let handle: string = known;
        if ((known === '') || (known === outcomeId)) {
            handle = this.marketHandle (marketId) + ':' + side.toUpperCase ();
        }
        return { 'outcome': handle, 'outcomeId': outcomeId, 'label': side.toUpperCase (), 'market': this.marketHandle (marketId) };
    }

    override parsePredictionPosition (position: Dict, market: Market = undefined): PredictionPosition {
        //
        //     { "market_id": "ada-1-2026", "side": "YES", "type": "normal", "lots": 10, "avg_price": 0.28,
        //       "notional": 2.8, "funding_mode": "platform", "collateral_asset": "USDT" }
        //
        const marketId = this.safeString (position, 'market_id');
        const side = this.safeStringLower (position, 'side');
        const ids = this.outcomeHandleOf (marketId, side, market);
        return this.safePredictionPosition ({
            'info': position,
            'id': undefined,
            'outcome': this.safeString (ids, 'outcome'),
            'outcomeId': this.safeString (ids, 'outcomeId'),
            'label': this.safeString (ids, 'label'),
            'market': this.safeString (ids, 'market'),
            'event': undefined,
            'timestamp': undefined,
            'datetime': undefined,
            'side': 'long',
            'contracts': this.safeNumber (position, 'lots'),
            'contractSize': 1,
            'notional': this.safeNumber (position, 'notional'),
            'entryPrice': this.safeNumber (position, 'avg_price'),
            'markPrice': undefined,
            'lastPrice': undefined,
            'unrealizedPnl': undefined,
            'realizedPnl': undefined,
            'percentage': undefined,
            'collateral': undefined,
            'resolved': undefined,
            'won': undefined,
            'settleFraction': undefined,
            'payout': undefined,
        });
    }

    // ----------------------------------------------------------------- orders

    orderTypeOf (type: string, params: Dict): string {
        const timeInForce = this.safeStringUpper (params, 'timeInForce');
        const postOnly = this.safeBool (params, 'postOnly', false);
        if (type === 'market') {
            return 'ioc';
        }
        if (postOnly || (timeInForce === 'PO')) {
            return 'post_only';
        }
        if (timeInForce === 'IOC') {
            return 'ioc';
        }
        if (timeInForce === 'FOK') {
            return 'fok';
        }
        if ((timeInForce !== undefined) && (timeInForce !== 'GTC')) {
            throw new NotSupported (this.id + ' timeInForce must be GTC, IOC, FOK or PO (orders have no time-based expiry)');
        }
        return 'limit';
    }

    async marketablePrice (marketId: string, side: string, action: string, amount: Str): Promise<Dict> {
        // a market order is sent as an immediate-or-cancel order priced at the worst level of the book it
        // needs to fill: that order also fills against the other outcome's orders, which the book includes
        const response = await this.publicGetMarketsIdOrderbook ({ 'id': marketId });
        const book = this.unwrap (response);
        const yesBuy = (action === 'buy') === (side === 'yes');
        let levels: Dict[] = this.safeList (book, 'bids', []);
        if (yesBuy) {
            levels = this.safeList (book, 'asks', []);
        }
        let remaining: Str = amount;
        let worst: Str = undefined;
        const levelsLength = levels.length;
        for (let i = 0; i < levelsLength; i++) {
            const level = this.safeDict (levels, i, {});
            const price = this.safeString (level, 'price');
            const size = this.safeString (level, 'size');
            if ((price === undefined) || (size === undefined)) {
                continue;
            }
            worst = price;
            remaining = Precise.stringSub (remaining, size);
            if (Precise.stringLe (remaining, '0')) {
                break;
            }
        }
        if (worst === undefined) {
            throw new InvalidOrder (this.id + ' market order: the book of ' + marketId + ' has no ' + side + ' liquidity to ' + action);
        }
        if (side === 'no') {
            worst = Precise.stringSub ('1', worst);
        }
        return { 'price': worst };
    }

    createOrderRequest (marketId: string, side: string, type: string, action: string, amount: Num, price: Str, params: Dict): Dict {
        const orderType = this.orderTypeOf (type, params);
        let clientOrderId = this.safeString2 (params, 'clientOrderId', 'client_order_id');
        if (clientOrderId === undefined) {
            clientOrderId = this.safeString (this.options, 'clientOrderIdPrefix', 'ccxt-') + this.uuid22 ();
        }
        const amountString = this.decimalString (amount);
        if ((amountString === undefined) || Precise.stringLe (amountString, '0')) {
            throw new InvalidOrder (this.id + ' amount must be greater than 0');
        }
        if (price === undefined) {
            throw new ArgumentsRequired (this.id + ' createOrder () requires a price for ' + type + ' orders');
        }
        if ((orderType === 'limit') || (orderType === 'post_only')) {
            this.checkTick (price);
        } else if (Precise.stringLt (price, '0.0001') || Precise.stringGt (price, '0.9999')) {
            throw new InvalidOrder (this.id + ' price must be between 0.0001 and 0.9999');
        }
        const request: Dict = {
            'market_id': marketId,
            'side': side,
            'action': action,
            'order_type': orderType,
            'size': this.decimalToPrecision (amountString, TRUNCATE, 6, DECIMAL_PLACES, NO_PADDING),
            'price': price,
            'client_order_id': clientOrderId,
        };
        const rest = this.omit (params, [ 'timeInForce', 'postOnly', 'clientOrderId', 'client_order_id' ]);
        return this.withAccount (request, rest);
    }

    async prepareOrder (outcome: Str, type: string, side: string, amount: Num, price: Num, params: Dict): Promise<Dict> {
        if ((side !== 'buy') && (side !== 'sell')) {
            throw new InvalidOrder (this.id + ' side must be buy or sell');
        }
        if ((type !== 'limit') && (type !== 'market')) {
            throw new InvalidOrder (this.id + ' type must be limit or market');
        }
        const resolved = await this.resolveMarketOutcome (outcome);
        const marketId = this.safeString (resolved, 'marketId', '');
        const outcomeSide = this.safeString (resolved, 'side', '');
        let priceString = this.decimalString (price);
        if ((type === 'market') && (priceString === undefined)) {
            const marketable = await this.marketablePrice (marketId, outcomeSide, side, this.decimalString (amount));
            priceString = this.safeString (marketable, 'price');
        }
        const request = this.createOrderRequest (marketId, outcomeSide, type, side, amount, priceString, params);
        return { 'request': request, 'outcome': this.safeDict (resolved, 'outcome', {}), 'type': type };
    }

    /**
     * @method
     * @name predictasiax#createOrder
     * @description places an order on one outcome; a market order is sent as an immediate-or-cancel order priced at
     * the worst book level it needs (or at price, when given, as the worst acceptable price)
     * @see https://docs.predictasiax.com/getting-started
     * @param {string} outcome outcome handle (MARKET:YES / MARKET:NO) or outcome id
     * @param {string} type 'limit' or 'market'
     * @param {string} side 'buy' opens or adds to the outcome, 'sell' sells shares of it you hold
     * @param {float} amount shares (at most 6 decimals)
     * @param {float} [price] limit price 0.0001..0.9999 (required unless type is market)
     * @param {object} [params] timeInForce (GTC, IOC, FOK, PO), postOnly, clientOrderId, subaccount_slot (0..63),
     * on_behalf_of (a connected user's pxu_... or the bld_... account that approved you)
     * @returns {object} a prediction order structure
     */
    override async createOrder (outcome: string, type: OrderType, side: OrderSide, amount: number, price: Num = undefined, params: Dict = {}): Promise<PredictionOrder> {
        const prepared = await this.prepareOrder (outcome, type, side, amount, price, params);
        const request = this.safeDict (prepared, 'request', {});
        const response = await this.privatePostOrders (this.withHeaders (request, { 'Idempotency-Key': 'ccxt' + this.uuid22 () }));
        const outcomeObj = this.safeDict (prepared, 'outcome', {});
        const placed = this.parsePlacedOrder (response, request, outcomeObj, type, true);
        const order = this.extend ({}, placed);
        return order;
    }

    /**
     * @method
     * @name predictasiax#createOrders
     * @description places up to 20 orders in one request; a failed item comes back with status 'rejected'
     * @see https://docs.predictasiax.com/openapi
     * @param {object[]} orders { outcome, type, side, amount, price, params }
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of prediction order structures
     */
    override async createOrders (orders: PredictionOrderRequest[], params: Dict = {}): Promise<PredictionOrder[]> {
        const ordersLength = orders.length;
        if (ordersLength > 20) {
            throw new BadRequest (this.id + ' createOrders () takes at most 20 orders per call');
        }
        const prepared: Dict[] = [];
        const wire: Dict[] = [];
        for (let i = 0; i < ordersLength; i++) {
            const o = this.safeDict (orders, i);
            const item = await this.prepareOrder (this.safeString (o, 'outcome'), this.safeString (o, 'type', 'limit'), this.safeString (o, 'side', ''), this.safeNumber (o, 'amount'), this.safeNumber (o, 'price'), this.safeDict (o, 'params', {}));
            prepared.push (item);
            wire.push (this.safeDict (item, 'request', {}));
        }
        const response = await this.privatePostOrdersBatch (this.withHeaders (this.extend ({ 'orders': wire }, params), { 'Idempotency-Key': 'ccxt' + this.uuid22 () }));
        //
        //     { "data": { "batch_size": 2, "ok_count": 1, "fail_count": 1, "results": [
        //         { "index": 0, "ok": true, "data": { ...as POST /v1/orders data... } },
        //         { "index": 1, "ok": false, "status": 422, "error": { "code": "...", "message": "..." } } ] } }
        //
        const data = this.unwrap (response);
        const rows: Dict[] = this.safeList (data, 'results', []);
        const byIndex: Dict = {};
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const row = this.safeDict (rows, i, {});
            const indexKey: string = this.safeString (row, 'index', '');
            byIndex[indexKey] = row;
        }
        const result: PredictionOrder[] = [];
        const preparedLength = prepared.length;
        for (let i = 0; i < preparedLength; i++) {
            const rowKey: string = this.numberToString (i);
            const row = this.safeDict (byIndex, rowKey, {});
            const item = this.safeDict (prepared, i, {});
            const request = this.safeDict (item, 'request', {});
            const outcomeObj = this.safeDict (item, 'outcome', {});
            if (this.safeBool (row, 'ok', false)) {
                const placedOrder = this.parsePlacedOrder ({ 'data': this.safeDict (row, 'data', {}) }, request, outcomeObj, this.safeString (item, 'type', 'limit'), false);
                result.push (placedOrder);
            } else {
                result.push (this.safePredictionOrder ({
                    'info': row,
                    'id': undefined,
                    'clientOrderId': this.safeString (request, 'client_order_id'),
                    'outcome': this.safeString (outcomeObj, 'outcome'),
                    'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
                    'label': this.safeString (outcomeObj, 'label'),
                    'market': this.safeString (outcomeObj, 'market'),
                    'status': 'rejected',
                    'side': this.safeString (request, 'action'),
                    'amount': this.safeString (request, 'size'),
                    'price': this.safeString (request, 'price'),
                    'trades': [],
                }, outcomeObj as unknown as Market));
            }
        }
        return result;
    }

    parsePlacedOrder (response: Dict, request: Dict, outcomeObj: Dict, type: string, raiseOnReject: boolean): PredictionOrder {
        //
        //     {
        //         "ok": true,
        //         "data": { "ok": true, "status": "PARTIAL", "order_id": "9f0c...", "resting_size": 4,
        //                   "fills": [ { "maker_id": "...", "size": 6, "price": 0.29, "trade_id": "..." } ] },
        //         "attribution": { "order_id": "9f0c...", "execution_builder_id": "...", ... }
        //     }
        //
        const data = this.unwrap (response);
        const attribution = this.safeDict (response, 'attribution', {});
        const nested = this.safeDict (data, 'order', {});
        const status = this.safeStringUpper (data, 'status', this.safeStringUpper (nested, 'status'));
        const reason = this.safeString2 (data, 'reject_reason', 'rejectReason', 'rejected');
        if ((status === 'REJECTED') && raiseOnReject) {
            const feedback = this.id + ' order rejected: ' + reason + ' ' + this.json (data);
            this.throwExactlyMatchedException (this.exceptions['exact'], reason, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], reason, feedback);
            throw new InvalidOrder (feedback);
        }
        let orderId = this.safeStringN (data, [ 'order_id', 'orderId', 'id' ]);
        if (orderId === undefined) {
            orderId = this.safeString2 (nested, 'order_id', 'id', this.safeString (attribution, 'order_id'));
        }
        const amount = this.safeString (request, 'size');
        // fills against the other outcome's orders are listed apart; their price is this order's own price per share
        const allFills: Dict[] = this.arrayConcat (this.safeList (data, 'fills', []), this.safeList2 (data, 'mint_fills', 'mintFills', []));
        const allFillsLength = allFills.length;
        let filled: Str = undefined;
        let cost: Str = undefined;
        let average: Str = undefined;
        if (allFillsLength > 0) {
            filled = '0';
            cost = '0';
            for (let i = 0; i < allFillsLength; i++) {
                const fill = this.safeDict (allFills, i, {});
                const fillSize = this.safeString (fill, 'size', '0');
                filled = Precise.stringAdd (filled, fillSize);
                cost = Precise.stringAdd (cost, Precise.stringMul (fillSize, this.safeString (fill, 'price', '0')));
            }
            if (Precise.stringGt (filled, '0')) {
                average = Precise.stringDiv (cost, filled);
            }
        }
        const resting = this.safeString2 (data, 'resting_size', 'restingSize');
        if ((filled === undefined) && (status === 'FILLED')) {
            filled = amount;
        }
        if ((filled === undefined) && (resting !== undefined) && (amount !== undefined)) {
            filled = Precise.stringSub (amount, resting);
        }
        const filledSize = this.safeString (nested, 'filled_size', this.safeString (data, 'filled_size'));
        if (filledSize !== undefined) {
            filled = filledSize;
        }
        let remaining = resting;
        const working = (status === 'OPEN') || (status === 'PARTIAL');
        if ((remaining === undefined) && (amount !== undefined) && (filled !== undefined) && working) {
            remaining = Precise.stringSub (amount, filled);
        }
        if (this.inArray (status, [ 'FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED' ])) {
            remaining = '0';
        }
        const timestamp = this.safeInteger (nested, 'created_at_ms', this.milliseconds ());
        const orderType = this.safeString (request, 'order_type');
        let unifiedType = 'limit';
        if (type === 'market') {
            unifiedType = 'market';
        }
        return this.safePredictionOrder ({
            'info': response,
            'id': orderId,
            'clientOrderId': this.safeString (request, 'client_order_id'),
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'label': this.safeString (outcomeObj, 'label'),
            'market': this.safeString (outcomeObj, 'market'),
            'event': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': undefined,
            'status': this.parseOrderStatus (status),
            'type': unifiedType,
            'timeInForce': this.parseTimeInForce (orderType),
            'side': this.safeString (request, 'action'),
            'price': this.safeString (request, 'price'),
            'average': average,
            'amount': amount,
            'filled': filled,
            'remaining': remaining,
            'cost': cost,
            'reduceOnly': undefined,
            'postOnly': orderType === 'post_only',
            'fee': undefined,
            'trades': [],
        }, outcomeObj as unknown as Market);
    }

    parseOrderStatus (status: Str): Str {
        const statuses: Dict = {
            'OPEN': 'open',
            'PARTIAL': 'open',
            'PARTIALLY_FILLED': 'open',
            'FILLED': 'closed',
            'CANCELLED': 'canceled',
            'CANCELED': 'canceled',
            'EXPIRED': 'expired',
            'REJECTED': 'rejected',
            'DUPLICATE': 'open',
        };
        if (status === undefined) {
            return undefined;
        }
        return this.safeString (statuses, status.toUpperCase (), status);
    }

    parseTimeInForce (orderType: Str): Str {
        const kinds: Dict = { 'limit': 'GTC', 'post_only': 'PO', 'ioc': 'IOC', 'fok': 'FOK', 'market': 'IOC' };
        if (orderType === undefined) {
            return undefined;
        }
        return this.safeString (kinds, orderType.toLowerCase ());
    }

    override parsePredictionOrder (order: Dict, market: Market = undefined): PredictionOrder {
        //
        //     { "id": "9f0c...", "market_id": "ada-1-2026", "side": "YES", "action": "BUY", "kind": "LIMIT",
        //       "price": "0.28", "size": "10", "filled_size": "4", "status": "PARTIAL",
        //       "created_at_ms": 1796183714306, "updated_at_ms": 1796183715000 }
        //
        const marketId = this.safeString (order, 'market_id');
        const side = this.safeStringLower (order, 'side');
        const ids = this.outcomeHandleOf (marketId, side, market);
        const outcomeObj = this.safeOutcome (this.safeString (ids, 'outcomeId'), market);
        const amount = this.safeString (order, 'size');
        const filled = this.safeString (order, 'filled_size', '0');
        const status = this.parseOrderStatus (this.safeString (order, 'status'));
        let remaining: Str = '0';
        if ((amount !== undefined) && (status === 'open')) {
            remaining = Precise.stringSub (amount, filled);
        }
        const kind = this.safeStringLower (order, 'kind', 'limit');
        let timestamp = this.safeInteger (order, 'created_at_ms');
        if (timestamp === undefined) {
            timestamp = this.parse8601 (this.safeString (order, 'created_at'));
        }
        let updated = this.safeInteger (order, 'updated_at_ms');
        if (updated === undefined) {
            updated = this.parse8601 (this.safeString (order, 'updated_at'));
        }
        let unifiedType = 'limit';
        if (kind === 'market') {
            unifiedType = 'market';
        }
        return this.safePredictionOrder ({
            'info': order,
            'id': this.safeString (order, 'id'),
            'clientOrderId': this.safeString (order, 'client_order_id'),
            'outcome': this.safeString (ids, 'outcome'),
            'outcomeId': this.safeString (ids, 'outcomeId'),
            'label': this.safeString (ids, 'label'),
            'market': this.safeString (ids, 'market'),
            'event': undefined,
            'timestamp': timestamp,
            'datetime': this.iso8601 (timestamp),
            'lastTradeTimestamp': undefined,
            'lastUpdateTimestamp': updated,
            'status': status,
            'type': unifiedType,
            'timeInForce': this.parseTimeInForce (kind),
            'side': this.safeStringLower (order, 'action'),
            'price': this.omitZero (this.safeString (order, 'price')),
            'average': undefined,
            'amount': amount,
            'filled': filled,
            'remaining': remaining,
            'cost': undefined,
            'reduceOnly': undefined,
            'postOnly': kind === 'post_only',
            'fee': undefined,
            'trades': [],
        }, outcomeObj);
    }

    async fetchOrdersPage (outcome: Str, since: Int, limit: Int, status: Str, params: Dict): Promise<Dict> {
        const request: Dict = {};
        if (status !== undefined) {
            request['status'] = status;
        }
        let wantedId: Str = undefined;
        if (outcome !== undefined) {
            const resolved = await this.resolveMarketOutcome (outcome);
            request['market_id'] = this.safeString (resolved, 'marketId');
            wantedId = this.safeString (this.safeDict (resolved, 'outcome', {}), 'outcomeId');
        }
        if (since !== undefined) {
            request['from_ms'] = since;
        }
        const pageLimit: number = this.safeInteger (this.options, 'ordersPageLimit', 200);
        request['limit'] = pageLimit;
        if (limit !== undefined) {
            const limitValue = this.parseToInt (limit);
            if ((limitValue !== undefined) && (pageLimit !== undefined) && (limitValue < pageLimit)) {
                request['limit'] = limitValue;
            }
        }
        const response = await this.privateGetOrders (this.withAccount (request, params));
        const data = this.unwrap (response);
        const rows: Dict[] = this.safeList (data, 'orders', []);
        // raw rows of the wanted outcome; callers parse them with parsePredictionOrders
        const orders: Dict[] = [];
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const row = this.safeDict (rows, i, {});
            const order = this.parsePredictionOrder (row);
            if ((wantedId === undefined) || (this.safeString (order, 'outcomeId') === wantedId)) {
                orders.push (row);
            }
        }
        return { 'orders': orders, 'cursor': this.safeString (data, 'next_cursor') };
    }

    /**
     * @method
     * @name predictasiax#fetchOrders
     * @description fetches orders of every status
     * @see https://docs.predictasiax.com/openapi
     * @param {string} [outcome] outcome handle to filter by
     * @param {int} [since] earliest order creation time in ms
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] status (comma list of open, partially_filled, filled, cancelled, expired, rejected), cursor, to_ms, subaccount_slot
     * @returns {object[]} a list of prediction order structures
     */
    override async fetchOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const status = this.safeString (params, 'status');
        const page = await this.fetchOrdersPage (outcome, since, limit, status, this.omit (params, 'status'));
        const orders = this.safeList (page, 'orders', []);
        return this.parsePredictionOrders (orders, undefined, since, limit);
    }

    /**
     * @method
     * @name predictasiax#fetchOpenOrders
     * @description fetches open and partially filled orders
     * @see https://docs.predictasiax.com/openapi
     * @param {string} [outcome] outcome handle to filter by
     * @param {int} [since] earliest order creation time in ms
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] cursor, to_ms, subaccount_slot
     * @returns {object[]} a list of prediction order structures
     */
    override async fetchOpenOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const page = await this.fetchOrdersPage (outcome, since, limit, 'open,partially_filled', params);
        const orders = this.safeList (page, 'orders', []);
        return this.parsePredictionOrders (orders, undefined, since, limit);
    }

    /**
     * @method
     * @name predictasiax#fetchClosedOrders
     * @description fetches filled, cancelled, expired and rejected orders
     * @see https://docs.predictasiax.com/openapi
     * @param {string} [outcome] outcome handle to filter by
     * @param {int} [since] earliest order creation time in ms
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] cursor, to_ms, subaccount_slot
     * @returns {object[]} a list of prediction order structures
     */
    override async fetchClosedOrders (outcome: Str = undefined, since: Int = undefined, limit: Int = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const page = await this.fetchOrdersPage (outcome, since, limit, 'filled,cancelled,expired,rejected', params);
        const orders = this.safeList (page, 'orders', []);
        return this.parsePredictionOrders (orders, undefined, since, limit);
    }

    /**
     * @method
     * @name predictasiax#fetchOrder
     * @description fetches one order by id (GET /v1/orders/{id}); a subaccount order, which that endpoint does not
     * serve, is found by paging through GET /v1/orders
     * @see https://docs.predictasiax.com/openapi
     * @param {string} id the order id
     * @param {string} [outcome] outcome handle, narrows the paged search to its market
     * @param {object} [params] subaccount_slot
     * @returns {object} a prediction order structure
     */
    async fetchOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        const slot = this.safeInteger (params, 'subaccount_slot', this.safeInteger (this.options, 'subaccountSlot'));
        if ((slot === undefined) || (slot === 0)) {
            try {
                const response = await this.privateGetOrdersId (this.extend ({ 'id': id }, this.omit (params, 'subaccount_slot')));
                //
                //     { "ok": true, "data": { ...the same fields as a GET /v1/orders item... } }
                //
                const orderRow = this.safeDict (response, 'data', {});
                return this.parsePredictionOrder (orderRow);
            } catch (e) {
                // NOT_FOUND / NOT_SUPPORTED: look through the listing below
                if (!(e instanceof BadRequest) && !(e instanceof NotSupported)) {
                    throw e;
                }
            }
        }
        const maxPages = this.safeInteger (this.options, 'fetchOrderMaxPages', 5);
        let cursor: Str = undefined;
        for (let p = 0; p < maxPages; p++) {
            let pageParams = params;
            if (cursor !== undefined) {
                pageParams = this.extend (params, { 'cursor': cursor });
            }
            const page = await this.fetchOrdersPage (outcome, undefined, undefined, undefined, pageParams);
            const rows: Dict[] = this.safeList (page, 'orders', []);
            const rowsLength = rows.length;
            for (let i = 0; i < rowsLength; i++) {
                const order = this.parsePredictionOrder (this.safeDict (rows, i, {}));
                if (this.safeString (order, 'id') === id) {
                    return order;
                }
            }
            cursor = this.safeString (page, 'cursor');
            if (cursor === undefined) {
                break;
            }
        }
        throw new OrderNotFound (this.id + ' order ' + id + ' not found in the latest orders');
    }

    /**
     * @method
     * @name predictasiax#cancelOrder
     * @description cancels one resting order
     * @see https://docs.predictasiax.com/openapi
     * @param {string} id the order id
     * @param {string} [outcome] outcome handle, used only to fill the returned order
     * @param {object} [params] subaccount_slot, on_behalf_of
     * @returns {object} a prediction order structure
     */
    override async cancelOrder (id: string, outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder> {
        const response = await this.privateDeleteOrdersId (this.withAccount ({ 'id': id }, params));
        const data = this.unwrap (response);
        const current = this.safeStringLower (data, 'current_status');
        const cancelled = this.safeBool (data, 'cancelled', false);
        if (!cancelled && (current === 'not_found')) {
            throw new OrderNotFound (this.id + ' order ' + id + ' not found');
        }
        let outcomeObj: Dict = {};
        if (outcome !== undefined) {
            outcomeObj = this.safeOutcome (outcome) as unknown as Dict;
        }
        let status = this.parseOrderStatus (current);
        if (cancelled) {
            status = 'canceled';
        }
        return this.safePredictionOrder ({
            'info': response,
            'id': id,
            'status': status,
            'outcome': this.safeString (outcomeObj, 'outcome'),
            'outcomeId': this.safeString (outcomeObj, 'outcomeId'),
            'market': this.safeString (outcomeObj, 'market'),
            'trades': [],
        }, outcomeObj as unknown as Market);
    }

    /**
     * @method
     * @name predictasiax#cancelAllOrders
     * @description cancels every resting order, or those of one outcome's market
     * @see https://docs.predictasiax.com/openapi
     * @param {string} [outcome] outcome handle; cancels the orders of its market only
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object[]} a list of prediction order structures
     */
    async cancelAllOrders (outcome: Str = undefined, params: Dict = {}): Promise<PredictionOrder[]> {
        const request: Dict = {};
        if (outcome !== undefined) {
            const resolved = await this.resolveMarketOutcome (outcome);
            request['market_id'] = this.safeString (resolved, 'marketId');
        }
        const response = await this.privatePostOrdersCancelAll (this.extend (request, params));
        //
        //     { "ok": true, "data": { "market_id": null, "cancelled_count": 2, "requested": 2, "failed": 0, "truncated": false,
        //                             "results": [ { "ok": true, "order_id": "...", "cancelled": true } ] } }
        //
        const data = this.unwrap (response);
        const rows: Dict[] = this.safeList (data, 'results', []);
        const result: PredictionOrder[] = [];
        const rowsLength = rows.length;
        for (let i = 0; i < rowsLength; i++) {
            const row = this.safeDict (rows, i, {});
            let status: Str = undefined;
            if (this.safeBool (row, 'cancelled', false)) {
                status = 'canceled';
            }
            result.push (this.safePredictionOrder ({
                'info': row,
                'id': this.safeString (row, 'order_id'),
                'status': status,
                'trades': [],
            }));
        }
        return result;
    }

    // ----------------------------------------------------------------- transport

    override sign (path: string, api: string[] = [ 'public' ], method: string = 'GET', params: Dict = {}): Dict {
        const access = this.safeString (api, 0, 'public');
        const extraHeaders = this.safeDict (params, '_paxHeaders', {});
        const implodedPath = this.implodeParams (path, params);
        const query = this.omit (params, this.arrayConcat (this.extractParams (path), [ '_paxHeaders' ]));
        const apiUrls = this.safeDict (this.urls, 'api', {});
        let url = this.safeString (apiUrls, 'rest', '') + '/' + implodedPath;
        let pathWithQuery = '/v1/' + implodedPath;
        const requestHeaders: Dict = this.extend ({ 'Accept': 'application/json' }, extraHeaders);
        let requestBody: Str = undefined;
        let bodyString: string = '';
        if ((method === 'GET') || (method === 'DELETE')) {
            if (!this.isEmpty (query)) {
                const qs = this.urlencode (this.keysort (query));
                url += '?' + qs;
                pathWithQuery += '?' + qs;
            }
        } else {
            bodyString = this.json (query);
            requestBody = bodyString;
            requestHeaders['Content-Type'] = 'application/json';
        }
        if (access === 'private') {
            this.checkRequiredCredentials ();
            const apiKey = this.apiKey;
            const hasKeyId = !this.isEmptyString (apiKey) && (apiKey.indexOf ('api_') === 0);
            if (hasKeyId) {
                // HMAC: base64 (HMAC-SHA256 (secret, timestamp \n nonce \n METHOD \n path?query \n body))
                const timestamp = this.numberToString (this.seconds ());
                const nonce = this.uuid22 () + this.uuid16 ();
                const canonical = timestamp + '\n' + nonce + '\n' + method.toUpperCase () + '\n' + pathWithQuery + '\n' + bodyString;
                requestHeaders['PAX-ADDRESS'] = apiKey;
                requestHeaders['PAX-TIMESTAMP'] = timestamp;
                requestHeaders['PAX-NONCE'] = nonce;
                requestHeaders['PAX-SIGNATURE'] = this.hmac (this.encode (canonical), this.encode (this.secret), sha256, 'base64');
            } else {
                let token = this.secret;
                if (!this.isEmptyString (apiKey) && (apiKey.indexOf ('sk_') === 0)) {
                    token = apiKey;
                }
                requestHeaders['Authorization'] = 'Bearer ' + token;
            }
        }
        return { 'url': url, 'method': method, 'body': requestBody, 'headers': requestHeaders };
    }

    override handleErrors (code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: unknown, requestHeaders: NullableDict, requestBody: Str): Bool {
        //
        //     { "error": { "code": "AUTH_REQUIRED", "message": "...", "trace_id": "..." } }
        //     { "ok": false, "error": "missing-api-key", "meta": { ... } }
        //     { "ok": false, "error": { "code": "MARKET_NOT_FOUND", "message": "market not found" } }
        //
        if (response === undefined) {
            return undefined;
        }
        const errorDict = this.safeDict (response, 'error');
        let errorCode: Str = undefined;
        if (errorDict !== undefined) {
            errorCode = this.safeString (errorDict, 'code');
        } else {
            errorCode = this.safeString (response, 'error');
        }
        const feedback = this.id + ' ' + body;
        if (errorCode !== undefined) {
            this.throwExactlyMatchedException (this.exceptions['exact'], errorCode, feedback);
            this.throwBroadlyMatchedException (this.exceptions['broad'], errorCode, feedback);
            if (code === 404) {
                throw new BadRequest (feedback);
            }
            if (code >= 500) {
                throw new ExchangeNotAvailable (feedback);
            }
            throw new ExchangeError (feedback);
        }
        if (code === 400) {
            throw new BadRequest (feedback);
        }
        return undefined;
    }
}
