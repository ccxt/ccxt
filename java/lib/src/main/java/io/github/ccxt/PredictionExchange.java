package io.github.ccxt;

// ----------------------------------------------------------------------------
// base class for prediction-market exchanges (Polymarket, Kalshi, Limitless, ...)
// the top of this file is hand-written; the methods below the delimiter are
// transpiled from ts/src/base/PredictionExchange.ts
// ----------------------------------------------------------------------------

import io.github.ccxt.base.*;
import io.github.ccxt.errors.*;
import io.github.ccxt.ws.*;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import io.github.ccxt.types.OHLCV;
import io.github.ccxt.types.PredictionEvent;
import io.github.ccxt.types.PredictionOpenInterest;
import io.github.ccxt.types.PredictionOrder;
import io.github.ccxt.types.PredictionOrderBook;
import io.github.ccxt.types.PredictionPosition;
import io.github.ccxt.types.PredictionSettlement;
import io.github.ccxt.types.PredictionTicker;
import io.github.ccxt.types.PredictionTickers;
import io.github.ccxt.types.PredictionTrade;
import io.github.ccxt.types.PredictionTradingFee;
import java.util.stream.Collectors;

public class PredictionExchange extends BaseExchange implements PredictionTypedSurface {
    public volatile Map<String, Object> outcomes = null;
    public volatile Map<String, Object> outcomes_by_id = null;
    public volatile Map<String, Object> events = null;
    public volatile Map<String, Object> events_by_slug = null;

    public PredictionExchange () {
        super();
    }

    public PredictionExchange (Object args) {
        super(args);
    }

    // Venue-specific prediction methods (limitless.redeem) are absent from
    // PredictionExchange.ts; the tier-wide typed surface still needs an
    // core to dispatch to, so unsupported venues throw here.
    public CompletableFuture<Object> redeem(String outcome, Map<String, Object> params) {
        return CompletableFuture.failedFuture(new NotSupported(this.id + " redeem() is not supported yet"));
    }

    // Typed companion for ethRpc so callers bind String or Map without call-site casts.
    @SuppressWarnings("unchecked")
    protected <T> CompletableFuture<T> ethRpcTyped(String rpcUrl, Object method, Object rpcParams) {
        return this.ethRpc(rpcUrl, method, rpcParams).thenApply(res -> (T) res);
    }

    // METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT

    public Map<String, Object> describe() {
        return this.deepExtend(super.describe(), new HashMap<String, Object>() {{ put("has", new HashMap<String, Object>() {{ put("prediction", true); put("approve", false); put("redeem", false); put("fetchEvent", false); put("fetchEvents", false); put("fetchOutcome", false); put("fetchSettlements", false); put("createOrder", false); put("createOrders", false); put("createLimitOrder", false); put("createMarketOrder", false); put("createMarketOrderWs", false); put("createMarketBuyOrderWithCost", false); put("cancelOrder", false); put("cancelOrders", false); put("cancelAllOrders", false); put("editOrder", false); put("fetchBalance", false); put("fetchOrder", false); put("fetchOrders", false); put("fetchOrdersByIds", false); put("fetchOrderTrades", false); put("fetchOpenOrders", false); put("fetchClosedOrders", false); put("fetchCanceledOrders", false); put("fetchMyTrades", false); put("fetchPosition", false); put("fetchPositions", false); put("fetchAccounts", false); put("fetchLedger", false); put("fetchDeposits", false); put("fetchWithdrawals", false); put("fetchMarkets", false); put("fetchCurrencies", false); put("fetchTicker", false); put("fetchTickers", false); put("fetchOrderBook", false); put("fetchL2OrderBook", false); put("fetchOHLCV", false); put("fetchTrades", false); put("fetchStatus", false); put("fetchTime", false); put("fetchOpenInterest", false); put("fetchTradingFee", false); put("watchTicker", false); put("watchTickers", false); put("watchOrderBook", false); put("watchTrades", false); put("watchOrders", false); put("watchMyTrades", false); put("watchOHLCV", false); put("watchPositions", false); }}); }});
    }

    public Object isPrediction() {
        return this.safeBool(this.has, "prediction", false);
    }

    public List<Object> parseSearchQueries(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // accepts either `query` (a single search string) or `queries` (a list of strings)
        String singleQuery = this.safeString(parameters, "query");
        if (((singleQuery) != null)) {
            return new ArrayList<Object>(Arrays.asList(singleQuery));
        }
        // every element must be a string (a number is stringified like safeString does), so all ports see string[]
        List<Object> rawQueries = (List<Object>) (Object) (this.toArray(this.safeList(parameters, "queries", new ArrayList<Object>())));
        Long rawQueriesLength = Long.valueOf((long) (rawQueries).size());
        List<String> queries = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < java.util.Objects.requireNonNullElse(rawQueriesLength, 0L).intValue(); i++) {
            String query = this.safeString(rawQueries, i);
            if (((query) == null)) {
                throw new BadRequest((this.id + " params.queries must be a list of strings"));
            }
            (queries).add(query);
        }
        return (List<Object>) (Object) (queries);
    }

    public void requireEventQuery(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // fetchEvents must be scoped by at least one selector — an unfiltered call would page the
        // entire exchange. require one of query / queries / tags / eventId / slug, or one of the
        // venue-specific scope params an exchange declares in options['eventScopeParams'],
        // e.g. kalshi's category / series_ticker
        String query = this.safeString(parameters, "query");
        List<Object> queries = this.safeList(parameters, "queries", new ArrayList<Object>());
        List<Object> tags = this.safeList(parameters, "tags", new ArrayList<Object>());
        String eventId = this.safeString(parameters, "eventId");
        String slug = this.safeString(parameters, "slug");
        Long queriesLength = Long.valueOf((long) (queries).size());
        Long tagsLength = Long.valueOf((long) (tags).size());
        if ((((((((((((query) != null))) || ((((queriesLength) != null && ((queriesLength).longValue() > (0L))))))) || ((((tagsLength) != null && ((tagsLength).longValue() > (0L))))))) || ((((eventId) != null))))) || ((((slug) != null))))) {
            return;
        }
        List<Object> extraScopeParams = this.safeList(this.options, "eventScopeParams", new ArrayList<Object>());
        Long extraScopeParamsLength = Long.valueOf((long) (extraScopeParams).size());
        String extraNames = "";
        for (int i = 0; i < java.util.Objects.requireNonNullElse(extraScopeParamsLength, 0L).intValue(); i++) {
            String scopeKey = this.safeString(extraScopeParams, i, "");
            if (((parameters) != null && (parameters).containsKey(scopeKey))) {
                return;
            }
            extraNames = ((extraNames + ", ") + scopeKey);
        }
        throw new ArgumentsRequired((((this.id + " fetchEvents() requires at least one of query, queries, tags, eventId, slug") + extraNames) + " to scope the search"));
    }

    public Object applyEventFetchParams(Object events, Map<String, Object> parameters, Object queries) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // applies the unified fetchEvents options client-side (eventId/slug/status/searchIn/sort/limit)
        // so exchanges whose API can't filter natively still support them consistently.
        // every fetched event lands in the cache before filtering, so loadEvents()/event()
        // serve them later without another request
        this.setEvents(events);
        List<Object> result = (List<Object>) (Object) (events);
        String eventId = this.safeString(parameters, "eventId");
        String slug = this.safeString(parameters, "slug");
        if ((((((eventId) != null))) || ((((slug) != null))))) {
            List<Object> filtered = new ArrayList<Object>();
            for (int i = 0; i < (int) ((long) (result).size()); i++) {
                Map<String, Object> event = this.safeDict(result, i, (Map<String, Object>) null);
                Boolean idMatch = (((((eventId) != null))) && ((java.util.Objects.equals(this.safeString(event, "id"), eventId))));
                Boolean slugMatch = (((((slug) != null))) && ((java.util.Objects.equals(this.safeString(event, "slug"), slug))));
                if (((Boolean.TRUE.equals(idMatch)) || (Boolean.TRUE.equals(slugMatch)))) {
                    (filtered).add(((result) == null || (i) < 0 || (i) >= (result).size() ? null : (result).get(i)));
                }
            }
            result = filtered;
        }
        result = (List<Object>) (Object) (this.filterEventsByStatus(result, this.safeString(parameters, "status")));
        result = (List<Object>) (Object) (this.filterEventsByTags(result, this.safeList(parameters, "tags", (List<Object>) null)));
        // own-line length read so the regex transpiler treats `queries` as an array (count())
        // and not a string (strlen()); guard undefined since the default is undefined
        Long queriesLength = 0L;
        if (((queries) != null)) {
            queriesLength = Long.valueOf((long) ((List<?>) (queries)).size());
        }
        if (((queriesLength) != null && ((queriesLength).longValue() > (0L)))) {
            result = (List<Object>) (Object) (this.filterEventsBySearchIn(result, queries, this.safeString(parameters, "searchIn")));
        }
        String sort = this.safeString(parameters, "sort");
        if (((sort) != null)) {
            String sortKey = "";
            if (java.util.Objects.equals(sort, "volume")) {
                sortKey = "volume";
            } else if (java.util.Objects.equals(sort, "liquidity")) {
                sortKey = "liquidity";
            } else if (java.util.Objects.equals(sort, "newest")) {
                sortKey = "created";
            }
            if (!java.util.Objects.equals(sortKey, "")) {
                // normalize the sort key on every row first — sortBy reads it with a raw
                // subscript, which raises KeyError/undefined-index in Python/PHP when a
                // venue's parsed event omits the field (JS alone tolerates the miss)
                List<Object> sortable = new ArrayList<Object>();
                for (int i2 = 0; i2 < (int) ((long) (result).size()); i2++) {
                    Map<String, Object> sortPatch = new HashMap<String, Object>();
                    (sortPatch).put(sortKey, this.safeNumber(((result) == null || (i2) < 0 || (i2) >= (result).size() ? null : (result).get(i2)), sortKey, 0L));
                    (sortable).add(this.extend(this.safeDict(result, i2, new HashMap<String, Object>()), sortPatch));
                }
                result = (List<Object>) (Object) (this.sortBy(sortable, sortKey, true, 0L));
            }
        }
        Long limit = this.safeInteger(parameters, "limit");
        if (((limit) != null)) {
            // clamp to the result length: arraySlice(x, 0, limit) with limit > length panics in Go
            // via reflect Slice, and throws in C#, unlike JS/Python which return the whole array
            Long resultLength = Long.valueOf((long) (result).size());
            Long limitValue = this.safeInteger(parameters, "limit", 0L);
            Long sliceEnd = resultLength;
            if (((limitValue) != null && (resultLength) != null && ((limitValue).longValue() < (resultLength).longValue()))) {
                sliceEnd = limitValue;
            }
            result = this.arraySlice(result, 0L, sliceEnd);
        }
        return result;
    }

    public Object filterEventsByStatus(Object events, String status) {
        // 'active' | 'inactive' | 'closed' | 'all' — 'inactive' and 'closed' are interchangeable
        if ((((((status) == null))) || ((java.util.Objects.equals(status, "all"))))) {
            return events;
        }
        Boolean wantActive = (java.util.Objects.equals(status, "active"));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (events)).size()); i++) {
            Map<String, Object> event = this.safeDict(events, i, (Map<String, Object>) null);
            Boolean isActive = this.safeBool(event, "active", null);
            // keep events whose status is unknown (already filtered server-side, no `active` field)
            if ((((((isActive) == null))) || ((java.util.Objects.equals(isActive, wantActive))))) {
                (result).add(((events) == null || (i) < 0 || (i) >= ((List<?>) (events)).size() ? null : ((List<?>) (events)).get(i)));
            }
        }
        return result;
    }

    public Object filterEventsBySearchIn(Object events, Object queries, String searchIn) {
        // keep events whose title and/or description contains one of the queries (searchIn defaults to 'both')
        // own-line length read so the regex transpiler uses count() (array) not strlen() (string)
        Long queriesLength = 0L;
        if (((queries) != null)) {
            queriesLength = Long.valueOf((long) ((List<?>) (queries)).size());
        }
        if ((((((searchIn) == null))) || ((java.util.Objects.equals(queriesLength, 0L))))) {
            return events;
        }
        Boolean checkTitle = (((java.util.Objects.equals(searchIn, "title"))) || ((java.util.Objects.equals(searchIn, "both"))));
        Boolean checkDescription = (((java.util.Objects.equals(searchIn, "description"))) || ((java.util.Objects.equals(searchIn, "both"))));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (events)).size()); i++) {
            Map<String, Object> event = this.safeDict(events, i, (Map<String, Object>) null);
            String title = this.safeStringLower(event, "title", "");
            String description = this.safeStringLower(event, "description", "");
            Boolean matched = false;
            for (int qi = 0; qi < java.util.Objects.requireNonNullElse(queriesLength, 0L).intValue(); qi++) {
                String q = (this.safeString(queries, qi, "")).toLowerCase();
                if (((Boolean.TRUE.equals(checkTitle)) && (((((long) ((title) == null ? -1 : (title).indexOf(q))) >= (0L)))))) {
                    matched = true;
                    break;
                }
                if (((Boolean.TRUE.equals(checkDescription)) && (((((long) ((description) == null ? -1 : (description).indexOf(q))) >= (0L)))))) {
                    matched = true;
                    break;
                }
            }
            if (Boolean.TRUE.equals(matched)) {
                (result).add(((events) == null || (i) < 0 || (i) >= ((List<?>) (events)).size() ? null : ((List<?>) (events)).get(i)));
            }
        }
        return result;
    }

    public String normalizeTagKey(Object tag) {
        // reduce a tag to lowercase alphanumeric words joined by single spaces ("Fed Rates" /
        // "fed-rates" / "FED_RATES" all become "fed rates") so label, slug and handle spellings
        // of the same tag compare equal — venues surface tags in different forms and callers
        // pass any of them. keeping the word boundary avoids cross-word false positives that
        // plain concatenation would create ("us open" vs "household")
        String lower = ((String) (tag)).toLowerCase();
        String allowed = "abcdefghijklmnopqrstuvwxyz0123456789";
        List<String> chars = this.stringToCharsArray(lower);
        String s = "";
        Boolean pendingSep = false;
        for (int i = 0; i < (int) ((long) (chars).size()); i++) {
            String ch = ((chars) == null || (i) < 0 || (i) >= (chars).size() ? null : (chars).get(i));
            if ((((long) ((allowed) == null ? -1 : (allowed).indexOf(ch))) >= (0L))) {
                if (((Boolean.TRUE.equals(pendingSep)) && ((!java.util.Objects.equals(s, ""))))) {
                    s = (s + " ");
                }
                s = (s + ch);
                pendingSep = false;
            } else {
                pendingSep = true;
            }
        }
        return s;
    }

    public Object filterEventsByTags(Object events, Object tags) {
        // keep events carrying one of the requested tags; tolerant to string tags and to
        // object tags ({ slug, title, ... }) since venues differ. no-op when no tags requested
        Long tagsLength = 0L;
        if (((tags) != null)) {
            tagsLength = Long.valueOf((long) ((List<?>) (tags)).size());
        }
        if (java.util.Objects.equals(tagsLength, 0L)) {
            return events;
        }
        List<String> wanted = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < java.util.Objects.requireNonNullElse(tagsLength, 0L).intValue(); i++) {
            String wantedKey = this.normalizeTagKey(this.safeString(tags, i, ""));
            if (!java.util.Objects.equals(wantedKey, "")) {
                // an empty normalized key would substring-match every tag
                (wanted).add(wantedKey);
            }
        }
        List<Object> result = new ArrayList<Object>();
        for (int i2 = 0; i2 < (int) ((long) ((List<?>) (events)).size()); i2++) {
            Map<String, Object> event = this.safeDict(events, i2, (Map<String, Object>) null);
            List<Object> eventTags = this.safeList(event, "tags", new ArrayList<Object>());
            Boolean matched = false;
            for (int ti = 0; ti < (int) ((long) (eventTags).size()); ti++) {
                Object tag = ((eventTags) == null || (ti) < 0 || (ti) >= (eventTags).size() ? null : (eventTags).get(ti));
                // a tag without a label reads as '' and normalizes to an empty key, which matches nothing
                String tagLabel = "";
                if (((tag) instanceof String)) {
                    tagLabel = this.safeString(eventTags, ti, "");
                } else {
                    tagLabel = this.safeString2(tag, "slug", "title", "");
                }
                String tagKey = this.normalizeTagKey(tagLabel);
                if (!java.util.Objects.equals(tagKey, "")) {
                    for (int wi = 0; wi < (int) ((long) (wanted).size()); wi++) {
                        if ((((long) ((tagKey) == null ? -1 : (tagKey).indexOf(((wanted) == null || (wi) < 0 || (wi) >= (wanted).size() ? null : (wanted).get(wi))))) >= (0L))) {
                            matched = true;
                            break;
                        }
                    }
                }
                if (Boolean.TRUE.equals(matched)) {
                    break;
                }
            }
            if (Boolean.TRUE.equals(matched)) {
                (result).add(((events) == null || (i2) < 0 || (i2) >= ((List<?>) (events)).size() ? null : ((List<?>) (events)).get(i2)));
            }
        }
        return result;
    }

    public CompletableFuture<List<PredictionEvent>> fetchEvents(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchEvents() is not supported yet")));
    }

    public CompletableFuture<PredictionEvent> fetchEvent(String id, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchEvent() is not supported yet")));
    }

    public Object setEvents(Object events) {
        // merge (not reset) so successive scoped fetchEvents calls accumulate into the cache.
        // index by the unified `event` handle too (that's the identifier every outcome's `event`
        // field carries), so getEvent (handle) resolves without each exchange hand-writing it
        if (((this.events) == null)) {
            this.events = new HashMap<String, Object>();
        }
        if (((this.events_by_slug) == null)) {
            this.events_by_slug = new HashMap<String, Object>();
        }
        for (int i = 0; i < (int) ((long) ((List<?>) (events)).size()); i++) {
            Map<String, Object> event = this.safeDict(events, i, (Map<String, Object>) null);
            if (((event) == null)) {
                continue;
            }
            String id = this.safeString(event, "id");
            String slug = this.safeString(event, "slug");
            String handle = this.safeString(event, "event");
            if (((id) != null)) {
                (this.events).put(id, event);
            }
            if (((handle) != null)) {
                (this.events).put(handle, event);
            }
            if (((slug) != null)) {
                (this.events_by_slug).put(slug, event);
            }
        }
        return this.events;
    }

    public Object eventsList() {
        // the cached events as a list; empty on a cold instance (this.events is keyed by both
        // id and handle, so de-duplicate by identity before returning)
        if (((this.events) == null)) {
            return new ArrayList<Object>();
        }
        List<Object> result = new ArrayList<Object>();
        Map<String, Object> seen = new HashMap<String, Object>();
        Map<String, Object> cachedEvents = this.extend(new HashMap<String, Object>(), this.events);
        List<String> keys = new ArrayList<String>((cachedEvents).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            Object event = ((cachedEvents) == null ? null : (cachedEvents).get(((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i))));
            String identity = this.safeString2(event, "id", "event", ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i)));
            if (!((((seen) != null && (seen).containsKey(identity))))) {
                (seen).put(identity, true);
                (result).add(event);
            }
        }
        return result;
    }

    public CompletableFuture<Object> loadEventsHelper(Boolean reload, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadEventsHelperCore(reload, parameters));
    }

    private Object loadEventsHelperCore(Boolean reload, Map<String, Object> parameters) {
        if (reload == null) { reload = false; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // note: the cache-hit shortcut ignores params, so events fetched under one scope are
        // returned for a later differently-scoped call. events are scoped (unlike global
        // markets), so prefer fetchEvents (params) directly when you need a specific scope
        if (((!(Boolean.TRUE.equals(reload))) && ((((((this.events) != null)) && (((this.events) != null))))))) {
            return this.events;
        }
        List<Object> events = (List<Object>) (Object) ((this.fetchEvents(parameters)).join());
        return this.setEvents(events);
    }

    public CompletableFuture<Object> loadEvents(Boolean reload, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadEventsCore(reload, parameters));
    }

    private Object loadEventsCore(Boolean reload, Map<String, Object> parameters) {
        if (reload == null) { reload = false; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // cached entry point mirroring loadMarkets. unlike loadMarkets there is no cross-call
        // promise coalescing: the promise-sharing idiom is not expressible in the transpiled
        // base, so two truly concurrent first calls may fetch twice (both land in the cache)
        return (this.loadEventsHelper(reload, parameters)).join();
    }

    public Object getEvent(Object eventIdOrSlug) {
        // cache-only event resolver (the event analogue of this.outcome) - the cache fills
        // through fetchEvents; this never fetches
        if ((((((this.events) != null))) && ((((this.events) != null && (this.events).containsKey(eventIdOrSlug)))))) {
            return this.safeDict(this.events, eventIdOrSlug, (Map<String, Object>) null);
        }
        if ((((((this.events_by_slug) != null))) && ((((this.events_by_slug) != null && (this.events_by_slug).containsKey(eventIdOrSlug)))))) {
            return this.safeDict(this.events_by_slug, eventIdOrSlug, (Map<String, Object>) null);
        }
        throw new BadSymbol((((this.id + " has no cached event ") + eventIdOrSlug) + " - call fetchEvents ({ 'query': ... }) first"));
    }

    public Map<String, Object> outcome(String outcomeSymbol) {
        if (((outcomeSymbol) == null)) {
            throw new ArgumentsRequired((this.id + " outcome() requires an outcomeSymbol argument"));
        }
        if ((((((this.outcomes) == null))) || (this.isEmpty(this.outcomes)))) {
            throw new ExchangeError((this.id + " outcomes not loaded - call loadOutcomes () or an outcome-addressed method first"));
        }
        if (((this.outcomes) != null && (this.outcomes).containsKey(outcomeSymbol))) {
            return this.safeDict(this.outcomes, outcomeSymbol, (Map<String, Object>) null);
        }
        if ((((((this.outcomes_by_id) != null))) && ((((this.outcomes_by_id) != null && (this.outcomes_by_id).containsKey(outcomeSymbol)))))) {
            return this.safeDict(this.outcomes_by_id, outcomeSymbol, (Map<String, Object>) null);
        }
        throw new BadSymbol((((this.id + " does not have outcome ") + outcomeSymbol) + " - pass a known outcome handle or outcomeId, or call fetchEvents ()/loadOutcomes () first"));
    }

    public Boolean hasOutcome(String outcomeIdOrSymbol) {
        // sync cache-only membership probe — never throws and never fetches. this is the predicate
        // behind loadOutcome's fast path and loadOutcomes' miss filter; safeOutcome (stub on miss)
        // and outcome (throws on miss) are the accessors
        if (((outcomeIdOrSymbol) == null)) {
            return false;
        }
        if ((((((this.outcomes) != null))) && ((((this.outcomes) != null && (this.outcomes).containsKey(outcomeIdOrSymbol)))))) {
            return true;
        }
        if ((((((this.outcomes_by_id) != null))) && ((((this.outcomes_by_id) != null && (this.outcomes_by_id).containsKey(outcomeIdOrSymbol)))))) {
            return true;
        }
        return false;
    }

    public Map<String, Object> safeOutcome(String outcomeIdOrSymbol, Map<String, Object> market) {
        if (((outcomeIdOrSymbol) != null)) {
            if ((((((this.outcomes) != null))) && ((((this.outcomes) != null && (this.outcomes).containsKey(outcomeIdOrSymbol)))))) {
                return this.safeDict(this.outcomes, outcomeIdOrSymbol, (Map<String, Object>) null);
            }
            if ((((((this.outcomes_by_id) != null))) && ((((this.outcomes_by_id) != null && (this.outcomes_by_id).containsKey(outcomeIdOrSymbol)))))) {
                return this.safeDict(this.outcomes_by_id, outcomeIdOrSymbol, (Map<String, Object>) null);
            }
        }
        if (((market) != null)) {
            return market;
        }
        // stub for an unknown handle; it only carries the identity keys, not the market fields
        Map<String, Object> outcomeObjValue = new HashMap<String, Object>();
        outcomeObjValue.put("outcome", outcomeIdOrSymbol);
        outcomeObjValue.put("outcomeId", outcomeIdOrSymbol);
        outcomeObjValue.put("market", null);
        outcomeObjValue.put("label", null);
        outcomeObjValue.put("event", null);
        outcomeObjValue.put("info", new HashMap<String, Object>());
        return outcomeObjValue;
    }

    public String safeOutcomeSymbol(String outcomeIdOrSymbol, Map<String, Object> outcomeObj) {
        // outcomeObj may be any outcome-shaped dict, not only a market: read it here instead of
        // handing it to safeOutcome (whose fallback slot is a Market)
        if (((!(Boolean.TRUE.equals(this.hasOutcome(outcomeIdOrSymbol)))) && ((((outcomeObj) != null))))) {
            return this.safeString(outcomeObj, "outcome");
        }
        Map<String, Object> outcomeObjValue = this.safeOutcome(outcomeIdOrSymbol, (Map<String, Object>) null);
        return this.safeString(outcomeObjValue, "outcome");
    }

    public String shortenSlug(String slug) {
        Map<String, Object> replacements = new HashMap<String, Object>();
        replacements.put("federal-reserve", "fed");
        replacements.put("interest-rates", "rates");
        replacements.put("interest-rate", "rate");
        replacements.put("basis-points", "bps");
        replacements.put("basis-point", "bp");
        replacements.put("executive-order", "eo");
        replacements.put("united-states", "us");
        replacements.put("united-kingdom", "uk");
        replacements.put("european-union", "eu");
        replacements.put("artificial-intelligence", "ai");
        replacements.put("republican-party", "gop");
        replacements.put("democratic-party", "dems");
        replacements.put("stock-market", "market");
        replacements.put("price-target", "pt");
        replacements.put("market-cap", "mcap");
        replacements.put("increase", "hike");
        replacements.put("decrease", "cut");
        replacements.put("higher", "up");
        replacements.put("lower", "down");
        replacements.put("greater", "gt");
        replacements.put("less", "lt");
        replacements.put("million", "M");
        replacements.put("billion", "B");
        replacements.put("trillion", "T");
        replacements.put("percent", "pct");
        List<String> stopWords = new ArrayList<String>(Arrays.asList("will", "the", "a", "an", "after", "before", "in", "at", "by", "of", "there", "be", "to", "or", "and", "for", "on", "its", "that", "this", "from", "with", "as", "is", "are", "was", "were", "?", "how", "many", "who", "what", "when", "where", "which", "much"));
        String lower = (((((slug) == null))) ? ("") : ((slug).toLowerCase()));
        String allowed = "abcdefghijklmnopqrstuvwxyz0123456789";
        List<String> chars = this.stringToCharsArray(lower);
        String s = "";
        Boolean lastDash = true;
        for (int i = 0; i < (int) ((long) (chars).size()); i++) {
            String ch = ((chars) == null || (i) < 0 || (i) >= (chars).size() ? null : (chars).get(i));
            if ((((long) ((allowed) == null ? -1 : (allowed).indexOf(ch))) >= (0L))) {
                s = (s + ch);
                lastDash = false;
            } else if (!(Boolean.TRUE.equals(lastDash))) {
                s = (s + "-");
                lastDash = true;
            }
        }
        List<String> replacementKeys = new ArrayList<String>((replacements).keySet());
        for (int i2 = 0; i2 < (int) ((long) (replacementKeys).size()); i2++) {
            String replacementKey = ((replacementKeys) == null || (i2) < 0 || (i2) >= (replacementKeys).size() ? null : (replacementKeys).get(i2));
            String replacementValue = this.safeString(replacements, replacementKey);
            if (((replacementValue) != null)) {
                s = (s).replace(replacementKey, replacementValue);
            }
        }
        List<String> rawParts = new ArrayList<String>(Arrays.asList((s).split(java.util.regex.Pattern.quote("-"), -1)));
        List<String> parts = (List<String>) (Object) (new ArrayList<Object>());
        for (int i3 = 0; i3 < (int) ((long) (rawParts).size()); i3++) {
            String w = ((rawParts) == null || (i3) < 0 || (i3) >= (rawParts).size() ? null : (rawParts).get(i3));
            if ((((((long) (w).length()) > (0L))) && (!(this.inArray(w, stopWords))))) {
                (parts).add(w);
            }
        }
        String joined = String.join("_", parts);
        return (joined).toUpperCase();
    }

    public String slugToMarketSymbol(String eventSlug, String marketSlug) {
        // eventSlug is nullable (Str): markets without a parent event (e.g. myriad's 1:1 markets)
        // pass undefined — the body already collapses an absent event to just the market part.
        // a strict `string` param would make PHP/typed transpilers throw on null before the body runs.
        // qualify the market handle with its event so two events that share a market label
        // — e.g. kalshi's KXFEDDECISION-28JAN and -27OCT both list "Cut 25bps" — do NOT collapse
        // to the same handle — a collision silently overwrites markets in this.markets and would
        // resolve an outcome to the wrong event (wrong-market trade). skip the prefix when the
        // event slug is absent or identical to the market slug (e.g. myriad's 1:1 markets), so
        // already-unique handles stay clean.
        String marketPart = this.shortenSlug(marketSlug);
        String eventPart = this.shortenSlug(eventSlug);
        if ((((((((eventPart) == null))) || ((java.util.Objects.equals(eventPart, ""))))) || ((java.util.Objects.equals(eventPart, marketPart))))) {
            return marketPart;
        }
        return ((eventPart + "_") + marketPart);
    }

    public String slugToOutcomeSymbol(String eventSlug, String marketSlug, String outcome) {
        // build on slugToMarketSymbol so the outcome handle stays consistent with the market symbol
        // — both event-qualified or both not — otherwise a qualified market + unqualified outcome mismatch.
        // the label gets a light slug treatment (uppercase alphanumerics joined by '_', no stop-word
        // removal so labels like "UP OR DOWN" survive intact) — venue labels with spaces or
        // currency symbols ("JD Vance", a dollar-sign price) yield clean handles (JD_VANCE, 120)
        // instead of leaking raw text into the outcome handle
        String upper = (((((outcome) == null))) ? ("") : ((outcome).toUpperCase()));
        String allowed = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        List<String> chars = this.stringToCharsArray(upper);
        String label = "";
        Boolean pendingSep = false;
        for (int i = 0; i < (int) ((long) (chars).size()); i++) {
            String ch = ((chars) == null || (i) < 0 || (i) >= (chars).size() ? null : (chars).get(i));
            if ((((long) ((allowed) == null ? -1 : (allowed).indexOf(ch))) >= (0L))) {
                if (((Boolean.TRUE.equals(pendingSep)) && ((!java.util.Objects.equals(label, ""))))) {
                    label = (label + "_");
                }
                label = (label + ch);
                pendingSep = false;
            } else {
                pendingSep = true;
            }
        }
        if (java.util.Objects.equals(label, "")) {
            // a label with no alphanumerics at all (unrealistic, but keep the :LABEL contract)
            label = upper;
        }
        return ((this.slugToMarketSymbol(eventSlug, marketSlug) + ":") + label);
    }

    public Map<String, Object> setMarkets(Object markets, Object currencies) {
        // prediction market rows carry only the unified `market` handle — `symbol` is
        // deprecated there. the base indexer keys this.markets/this.symbols by 'symbol',
        // so alias the handle onto a shallow copy per row; the caller's rows stay symbol-free
        // setMarkets accepts both a list and a symbol-indexed dictionary, including a cold cache.
        List<Object> marketsList = (List<Object>) (Object) (((((((((markets) != null))) && ((((markets) != null)))))) ? (this.toArray(markets)) : (new ArrayList<Object>())));
        List<Object> aliased = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (marketsList).size()); i++) {
            Map<String, Object> row = (Map<String, Object>) (((marketsList) == null || (i) < 0 || (i) >= (marketsList).size() ? null : (marketsList).get(i)));
            Map<String, Object> copy = this.extend(new HashMap<String, Object>(), row);
            (copy).put("symbol", this.safeString2(row, "market", "symbol"));
            (aliased).add(copy);
        }
        Map<String, Object> stored = super.setMarkets(aliased, currencies);
        // strip the alias back off the stored rows — venues assemble user-visible event
        // structures from this.markets (hyperliquid groups its outcome markets that way),
        // so a leftover 'symbol' key would leak the deprecated field back to the caller
        Map<String, Object> storedCopy = this.extend(new HashMap<String, Object>(), stored);
        List<String> marketKeys = new ArrayList<String>((storedCopy).keySet());
        for (int i2 = 0; i2 < (int) ((long) (marketKeys).size()); i2++) {
            String key = ((marketKeys) == null || (i2) < 0 || (i2) >= (marketKeys).size() ? null : (marketKeys).get(i2));
            (stored).put(key, this.omit(this.safeDict(stored, key, new HashMap<String, Object>()), "symbol"));
        }
        this.populateOutcomes();
        return stored;
    }

    public void indexMarketOutcomes(Map<String, Object> market) {
        // index one market's outcome tokens into this.outcomes / this.outcomes_by_id,
        // normalizing each to the canonical identity keys (outcome / outcomeId / market) so
        // consumers and the safe* helpers stay uniform even when an exchange's parseMarket
        // still emits the legacy symbol / id / marketSymbol keys. used both by populateOutcomes
        // for a full rebuild and by on-demand single-market fetches (kalshi fetchOutcome), so a
        // cache miss doesn't force a full O(markets x outcomes) rebuild per new outcome
        if (((this.outcomes) == null)) {
            this.outcomes = new HashMap<String, Object>();
        }
        if (((this.outcomes_by_id) == null)) {
            this.outcomes_by_id = new HashMap<String, Object>();
        }
        List<Object> outcomesList = this.safeList(market, "outcomes", new ArrayList<Object>());
        for (int j = 0; j < (int) ((long) (outcomesList).size()); j++) {
            Map<String, Object> oc = this.safeDict(outcomesList, j, (Map<String, Object>) null);
            if (((oc) == null)) {
                continue;
            }
            String ocSymbol = this.safeString2(oc, "outcome", "symbol");
            String ocId = this.safeString2(oc, "outcomeId", "id");
            // assign unconditionally — safeString2 keeps the canonical key when present
            // and falls back to the legacy one, so this never clobbers and avoids a
            // missing-key access that throws in Python/PHP, unlike TS undefined
            (oc).put("outcomeId", ocId);
            (oc).put("market", this.safeString2(oc, "market", "marketSymbol"));
            if (((ocSymbol) != null)) {
                // shortenSlug is lossy, so two different markets can produce the same handle.
                // on a real collision of same handle but different outcomeId, disambiguate the
                // second one deterministically instead of silently overwriting the first —
                // trading the wrong market would otherwise be indistinguishable
                Map<String, Object> existing = this.safeDict(this.outcomes, ocSymbol, (Map<String, Object>) null);
                if (((existing) != null)) {
                    String existingId = this.safeString(existing, "outcomeId");
                    if ((((((((existingId) != null))) && ((((ocId) != null))))) && ((!java.util.Objects.equals(existingId, ocId))))) {
                        Long idLen = Long.valueOf((long) (ocId).length());
                        String suffix = ocId;
                        if (((idLen) != null && ((idLen).longValue() > (6L)))) {
                            String _sl0 = null;
                            if ((ocId) != null) {
                                int _len1 = (ocId).length();
                                int _st2 = (int) ((java.util.Objects.requireNonNullElse(idLen, 0L).longValue() - 6L));
                                int _fr3 = _st2 < 0 ? Math.max(_len1 + _st2, 0) : Math.min(_st2, _len1);
                                int _to4 = _len1;
                                _sl0 = _fr3 >= _to4 ? "" : (ocId).substring(_fr3, _to4);
                            }
                            suffix = _sl0;
                        }
                        ocSymbol = ((ocSymbol + "_") + (suffix).toUpperCase());
                    }
                }
                (oc).put("outcome", ocSymbol);
                (this.outcomes).put(ocSymbol, oc);
            } else {
                (oc).put("outcome", ocSymbol);
            }
            if (((ocId) != null)) {
                (this.outcomes_by_id).put(ocId, oc);
            }
        }
    }

    public void populateOutcomes() {
        // rebuild the whole outcome lookup cache from this.markets (each market carries its
        // outcome tokens under the outcomes key) so cached market data works offline. no-op on
        // a cold instance where markets are not loaded yet (avoids a null-access crash on the
        // eventId/slug-only fetchEvents path)
        this.outcomes = new HashMap<String, Object>();
        this.outcomes_by_id = new HashMap<String, Object>();
        if (((this.markets) == null)) {
            return;
        }
        List<String> marketKeys = new ArrayList<String>((this.markets).keySet());
        for (int i = 0; i < (int) ((long) (marketKeys).size()); i++) {
            this.indexMarketOutcomes(this.safeDict(this.markets, ((marketKeys) == null || (i) < 0 || (i) >= (marketKeys).size() ? null : (marketKeys).get(i)), (Map<String, Object>) null));
        }
    }

    public void indexEventOutcomes(Map<String, Object> event) {
        // register a single event's markets into this.markets and rebuild the outcome cache so the
        // handles fetchEvent() returns resolve immediately in outcome-addressed methods (fetchTicker,
        // createOrder, ...). without this, on a cold instance or a loadAllOutcomes:false venue
        // such as kalshi, the returned handles are unusable — fetchTicker(ev.markets[0].outcomes[0].outcome)
        // BadSymbols because the outcome was never cached
        if (((this.markets) == null)) {
            this.markets = this.createSafeDictionary();
        }
        List<Object> markets = this.safeList(event, "markets", new ArrayList<Object>());
        Long marketsLength = Long.valueOf((long) (markets).size());
        for (int i = 0; i < java.util.Objects.requireNonNullElse(marketsLength, 0L).intValue(); i++) {
            Object m = ((markets) == null || (i) < 0 || (i) >= (markets).size() ? null : (markets).get(i));
            String marketHandle = this.safeString2(m, "market", "symbol");
            if (((marketHandle) != null)) {
                (this.markets).put(marketHandle, m);
            }
        }
        this.populateOutcomes();
    }

    public CompletableFuture<Object> loadOutcomes(List<String> outcomes, Boolean reload, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadOutcomesCore(outcomes, reload, parameters));
    }

    private Object loadOutcomesCore(List<String> outcomes, Boolean reload, Map<String, Object> parameters) {
        if (reload == null) { reload = false; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // outcome-addressed methods call this first, mirroring loadMarkets(). two modes:
        // - an `outcomes` list (scoped): sync-filter the cache and resolve ONLY the misses through
        //   fetchOutcomes — venues with a batch by-id endpoint (kalshi, polymarket) override it to
        //   collapse all misses into one request; a warm cache returns with zero per-outcome awaits
        // - no `outcomes` (bulk): load the capped markets listing once and index every outcome —
        //   idempotent unless reload; only worth paying on venues whose whole universe is one
        //   cheap request (hyperliquid), or when the user explicitly wants the top-N set
        // loadMarkets()/populateOutcomes() rebuild the lookup caches explicitly (the setMarkets
        // override is not dispatched by the base loadMarkets under the Go/C#/Java transpilers)
        if (((outcomes) != null)) {
            Boolean wasWarm = (((((this.outcomes) != null))) && (!(this.isEmpty(this.outcomes))));
            Boolean loadAll = this.safeBool(this.options, "loadAllOutcomes", false);
            if (((((Boolean.TRUE.equals(loadAll)) && (!(Boolean.TRUE.equals(wasWarm))))) && (!(Boolean.TRUE.equals(reload))))) {
                // same trade-off as loadOutcome: on venues where the whole universe is one cheap
                // request (hyperliquid), a cold miss bulk-warms once instead of fetching per outcome
                Boolean coldMiss = false;
                for (int i = 0; i < (int) ((long) (outcomes).size()); i++) {
                    if (!(Boolean.TRUE.equals(this.hasOutcome(((outcomes) == null || (i) < 0 || (i) >= (outcomes).size() ? null : (outcomes).get(i)))))) {
                        coldMiss = true;
                    }
                }
                if (Boolean.TRUE.equals(coldMiss)) {
                    (this.loadOutcomes((List<String>) null, false, new HashMap<String, Object>())).join();
                }
            }
            List<String> missing = (List<String>) (Object) (new ArrayList<Object>());
            for (int i2 = 0; i2 < (int) ((long) (outcomes).size()); i2++) {
                if (((Boolean.TRUE.equals(reload)) || (!(Boolean.TRUE.equals(this.hasOutcome(((outcomes) == null || (i2) < 0 || (i2) >= (outcomes).size() ? null : (outcomes).get(i2)))))))) {
                    (missing).add(((outcomes) == null || (i2) < 0 || (i2) >= (outcomes).size() ? null : (outcomes).get(i2)));
                }
            }
            Long missingLength = Long.valueOf((long) (missing).size());
            if (((missingLength) != null && ((missingLength).longValue() > (0L)))) {
                (this.fetchOutcomes(missing)).join();
            }
            return this.outcomes;
        }
        if (((((!(Boolean.TRUE.equals(reload))) && ((((this.outcomes) != null))))) && (!(this.isEmpty(this.outcomes))))) {
            return this.outcomes;
        }
        (this.loadMarkets(reload, parameters)).join();
        this.populateOutcomes();
        return this.outcomes;
    }

    /**
     * @ignore
     * @method
     * @name PredictionExchange#fetchOutcomes
     * @description resolves several uncached outcomes. the base has no batch by-id endpoint, so it fetches them one by one through fetchOutcome (which throws BadSymbol for an unresolvable one); venues with a batch endpoint (kalshi, polymarket) override this to collapse the list into one request
     * @param {string[]} outcomeSymbols the uncached outcome handles or ids to resolve
     * @returns {object} the outcome cache
     */
    public CompletableFuture<Object> fetchOutcomes(List<String> outcomeSymbols) {
        return BaseExchange.supplyAsync(() -> this.fetchOutcomesCore(outcomeSymbols));
    }

    private Object fetchOutcomesCore(List<String> outcomeSymbols) {
        for (int i = 0; i < (int) ((long) (outcomeSymbols).size()); i++) {
            (this.fetchOutcome(this.safeString(outcomeSymbols, i, ""))).join();
        }
        return this.outcomes;
    }

    public CompletableFuture<Map<String, Object>> loadOutcome(String outcomeSymbol, Boolean reload) {
        return BaseExchange.supplyAsync(() -> this.loadOutcomeCore(outcomeSymbol, reload));
    }

    private Map<String, Object> loadOutcomeCore(String outcomeSymbol, Boolean reload) {
        if (reload == null) { reload = false; }
        // resolve a single outcome — the per-outcome analogue of loadMarkets()+market(). a cache hit
        // returns at once (pass reload=true to skip the cache and refetch the outcome's metadata).
        // on a miss, fetchOutcome resolves just the requested outcome on demand — a by-id fetch on
        // venues with such an endpoint (kalshi, polymarket) or the venue's scoped search otherwise.
        // options.loadAllOutcomes (default false) opts back into the legacy bulk warm-up: the first
        // miss loads the whole (capped) listing once so later lookups are 0-network hits — only
        // sane on venues whose full universe is one cheap request (hyperliquid)
        if (((outcomeSymbol) == null)) {
            throw new ArgumentsRequired((this.id + " loadOutcome() requires an outcomeSymbol argument"));
        }
        if (!(Boolean.TRUE.equals(reload))) {
            if (Boolean.TRUE.equals(this.hasOutcome(outcomeSymbol))) {
                return this.safeOutcome(outcomeSymbol, (Map<String, Object>) null);
            }
            Boolean wasWarm = (((((this.outcomes) != null))) && (!(this.isEmpty(this.outcomes))));
            // if markets are already loaded (offline-injected, or loaded by loadMarkets/fetchEvents)
            // but the outcome cache is cold, index them for free before hitting the network — this
            // makes cold-cache resolution consistent across languages regardless of loadAllOutcomes
            if (((((!(Boolean.TRUE.equals(wasWarm))) && ((((this.markets) != null))))) && (!(this.isEmpty(this.markets))))) {
                this.populateOutcomes();
                if (Boolean.TRUE.equals(this.hasOutcome(outcomeSymbol))) {
                    return this.safeOutcome(outcomeSymbol, (Map<String, Object>) null);
                }
            }
            Boolean loadAll = this.safeBool(this.options, "loadAllOutcomes", false);
            if ((((Boolean.TRUE.equals(loadAll))) && (!(Boolean.TRUE.equals(wasWarm))))) {
                // a miss on a cold cache: bulk-load once so later lookups are 0-network hits.
                // a miss on an already-warm cache is authoritative — the outcome genuinely isn't
                // listed, so fall through to fetchOutcome (a real BadSymbol) rather than refetching
                // the whole listing (which would mask typos and clobber offline-injected markets)
                (this.loadOutcomes((List<String>) null, false, new HashMap<String, Object>())).join();
                if (Boolean.TRUE.equals(this.hasOutcome(outcomeSymbol))) {
                    return this.safeOutcome(outcomeSymbol, (Map<String, Object>) null);
                }
            }
        }
        return (Map<String, Object>) (Object) ((this.fetchOutcome(outcomeSymbol)).join());
    }

    public String outcomeSearchQuery(Object outcomeSymbol) {
        // derive a human search query from a unified outcome handle (EVENT_MARKET:LABEL) so a
        // cache miss can be resolved through the venue's scoped search instead of a bulk listing
        // download. returns undefined for id-like inputs (numeric token ids, 0x hashes) that
        // carry no searchable words
        String marketPart = (String) (outcomeSymbol);
        Long colonIndex = Long.valueOf((long) (((String) (outcomeSymbol)) == null ? -1 : ((String) (outcomeSymbol)).indexOf(":")));
        if (((colonIndex) != null && ((colonIndex).longValue() >= (0L)))) {
            String _sl0 = null;
            if (((String) (outcomeSymbol)) != null) {
                int _len1 = ((String) (outcomeSymbol)).length();
                int _st2 = 0;
                int _fr3 = _st2 < 0 ? Math.max(_len1 + _st2, 0) : Math.min(_st2, _len1);
                int _en5 = java.util.Objects.requireNonNullElse(colonIndex, 0L).intValue();
                int _to4 = _en5 < 0 ? Math.max(_len1 + _en5, 0) : Math.min(_en5, _len1);
                _sl0 = _fr3 >= _to4 ? "" : ((String) (outcomeSymbol)).substring(_fr3, _to4);
            }
            marketPart = _sl0;
        }
        if ((((long) ((marketPart) == null ? -1 : (marketPart).indexOf("0x"))) == (0L))) {
            return null;
        }
        // handles join words with '_' (slug-derived) or legacy '-' separated inputs (normalized below)
        String normalized = ((marketPart).toLowerCase()).replace("-", "_");
        List<String> rawWords = new ArrayList<String>(Arrays.asList((normalized).split(java.util.regex.Pattern.quote("_"), -1)));
        List<String> words = (List<String>) (Object) (new ArrayList<Object>());
        Boolean hasLetters = false;
        String letters = "abcdefghijklmnopqrstuvwxyz";
        for (int i = 0; i < (int) ((long) (rawWords).size()); i++) {
            String word = ((rawWords) == null || (i) < 0 || (i) >= (rawWords).size() ? null : (rawWords).get(i));
            if ((((long) (word).length()) == (0L))) {
                continue;
            }
            Boolean wordHasLetters = false;
            List<String> chars = this.stringToCharsArray(word);
            for (int ci = 0; ci < (int) ((long) (chars).size()); ci++) {
                if ((((long) ((letters) == null ? -1 : (letters).indexOf(((chars) == null || (ci) < 0 || (ci) >= (chars).size() ? null : (chars).get(ci))))) >= (0L))) {
                    wordHasLetters = true;
                    break;
                }
            }
            // the query is the handle's letter-bearing words only. standalone numeric
            // tokens (slug timestamps, strikes, years) are venue artifacts that title searches don't
            // reliably index — and since the result is re-checked against the EXACT handle,
            // a broader query only adds recall, never a wrong match
            if (!(Boolean.TRUE.equals(wordHasLetters))) {
                continue;
            }
            (words).add(word);
            hasLetters = true;
        }
        Long wordsLength = Long.valueOf((long) (words).size());
        if ((((java.util.Objects.equals(wordsLength, 0L))) || (!(Boolean.TRUE.equals(hasLetters))))) {
            // a purely numeric/symbolic handle is an id, not searchable text
            return null;
        }
        return String.join(" ", words);
    }

    public CompletableFuture<Object> fetchOutcome(Object outcomeSymbol) {
        return BaseExchange.supplyAsync(() -> this.fetchOutcomeCore(outcomeSymbol));
    }

    private Object fetchOutcomeCore(Object outcomeSymbol) {
        // fetch just one outcome on demand — never through a bulk listing download. the base has
        // no generic by-id endpoint, so it derives a search query from the handle and resolves it
        // through the venue's own scoped fetchEvents (which caches everything it finds), then
        // re-checks the cache. venues with a real by-id fetch (kalshi by ticker, polymarket by
        // token id) override this with a cheaper single fetch and fall back to super on a miss.
        String searchQuery = this.outcomeSearchQuery(outcomeSymbol);
        if ((((((searchQuery) != null))) && (Boolean.TRUE.equals(this.safeBool(this.has, "fetchEvents", false))))) {
            Long searchLimit = this.safeInteger(this.options, "fetchOutcomeSearchLimit", 10L);
            try {
                Map<String, Object> _m0 = new HashMap<String, Object>();
                _m0.put("query", searchQuery);
                _m0.put("limit", searchLimit);
                (this.fetchEvents(_m0)).join();
            } catch (Throwable _ex1) {
                Throwable e = (_ex1 instanceof java.util.concurrent.CompletionException && _ex1.getCause() != null) ? _ex1.getCause() : _ex1;
                // a query with zero matches surfaces as BadSymbol on some venues — treat it as a
                // plain miss (the guidance-rich throw below); let real transport errors propagate
                if (!(((((Object) (e)) instanceof BadSymbol)))) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
            if (Boolean.TRUE.equals(this.hasOutcome((String) (outcomeSymbol)))) {
                return this.safeOutcome((String) (outcomeSymbol), (Map<String, Object>) null);
            }
        }
        throw new BadSymbol((((this.id + " could not resolve outcome ") + outcomeSymbol) + " — call fetchEvents ({ 'query': ... }) first, or pass a known outcomeId"));
    }

    /**
     * @method
     * @name fetchTicker
     * @description fetches a price ticker for a single prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    public CompletableFuture<PredictionTicker> fetchTicker(String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTicker() is not supported yet")));
    }

    /**
     * @method
     * @name fetchTickers
     * @description fetches price tickers for multiple prediction outcomes at once
     * @param {string[]} [outcomes] unified outcome handles or outcome ids
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a dictionary of prediction [ticker structures](https://docs.ccxt.com/#/?id=ticker-structure) indexed by outcome
     */
    public CompletableFuture<PredictionTickers> fetchTickers(List<String> outcomes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTickers() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOrderBook
     * @description fetches the order book for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {int} [limit] the maximum number of order book entries to return
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    public CompletableFuture<PredictionOrderBook> fetchOrderBook(String outcome, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderBook() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOHLCV
     * @description fetches historical candlestick data for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {string} timeframe the length of time each candle represents
     * @param {int} [since] timestamp in ms of the earliest candle to fetch
     * @param {int} [limit] the maximum number of candles to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {int[][]} a list of candles ordered as timestamp, open, high, low, close, volume
     */
    public CompletableFuture<List<OHLCV>> fetchOHLCV(String outcome, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOHLCVCore(outcome, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchOHLCVCore(String outcome, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (super.fetchOHLCV(outcome, timeframe, since, limit, parameters)).join();
    }

    /**
     * @method
     * @name fetchTrades
     * @description get the list of most recent trades for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum number of trades to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    public CompletableFuture<List<PredictionTrade>> fetchTrades(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTrades() is not supported yet")));
    }

    /**
     * @method
     * @name createOrder
     * @description create a trade order on a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {string} type 'market' or 'limit'
     * @param {string} side 'buy' or 'sell'
     * @param {float} amount how many shares of the outcome to trade
     * @param {float} [price] the price at which the order is to be filled, in cost per share
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<PredictionOrder> createOrder(String outcome, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrder() is not supported yet")));
    }

    /**
     * @method
     * @name cancelOrder
     * @description cancels an open order
     * @param {string} id order id
     * @param {string} [outcome] unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<PredictionOrder> cancelOrder(String id, String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrder() is not supported yet")));
    }

    /**
     * @method
     * @name watchTicker
     * @description watches a price ticker for a single prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [ticker structure](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    public CompletableFuture<PredictionTicker> watchTicker(String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTicker() is not supported yet")));
    }

    /**
     * @method
     * @name watchOrderBook
     * @description watches the order book for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {int} [limit] the maximum number of order book entries to return
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order book structure](https://docs.ccxt.com/#/?id=order-book-structure)
     */
    public CompletableFuture<PredictionOrderBook> watchOrderBook(String outcome, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrderBook() is not supported yet")));
    }

    /**
     * @method
     * @name watchTrades
     * @description watches the most recent trades for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum number of trades to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    public CompletableFuture<List<PredictionTrade>> watchTrades(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTrades() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOrders
     * @description fetches information on multiple orders made by the user
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest order to fetch
     * @param {int} [limit] the maximum number of orders to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> fetchOrders(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrders() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOpenOrders
     * @description fetches information on the user's open orders
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest order to fetch
     * @param {int} [limit] the maximum number of orders to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> fetchOpenOrders(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenOrders() is not supported yet")));
    }

    /**
     * @method
     * @name fetchClosedOrders
     * @description fetches information on multiple closed orders made by the user
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest order to fetch
     * @param {int} [limit] the maximum number of orders to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> fetchClosedOrders(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchClosedOrders() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOrderTrades
     * @description fetch all the trades made from a single order
     * @param {string} id order id
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum number of trades to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    public CompletableFuture<List<PredictionTrade>> fetchOrderTrades(String id, String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderTrades() is not supported yet")));
    }

    /**
     * @method
     * @name fetchMyTrades
     * @description fetch all trades made by the user
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest trade to fetch
     * @param {int} [limit] the maximum number of trades to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    public CompletableFuture<List<PredictionTrade>> fetchMyTrades(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMyTrades() is not supported yet")));
    }

    /**
     * @method
     * @name fetchPosition
     * @description fetch the open position held on a single prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [position structure](https://docs.ccxt.com/#/?id=position-structure)
     */
    public CompletableFuture<PredictionPosition> fetchPosition(String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPosition() is not supported yet")));
    }

    /**
     * @method
     * @name fetchPositions
     * @description fetches the user's open positions
     * @param {string[]} [outcomes] unified outcome handles to filter by
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    public CompletableFuture<List<PredictionPosition>> fetchPositions(List<String> outcomes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositions() is not supported yet")));
    }

    /**
     * @method
     * @name fetchTradingFee
     * @description fetch the trading fee for a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [fee structure](https://docs.ccxt.com/#/?id=fee-structure)
     */
    public CompletableFuture<PredictionTradingFee> fetchTradingFee(String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingFee() is not supported yet")));
    }

    /**
     * @method
     * @name fetchOpenInterest
     * @description fetch the open interest of a prediction outcome
     * @param {string} outcome unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} an [open interest structure](https://docs.ccxt.com/#/?id=open-interest-structure)
     */
    public CompletableFuture<PredictionOpenInterest> fetchOpenInterest(String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenInterest() is not supported yet")));
    }

    /**
     * @method
     * @name createOrders
     * @description create a list of trade orders
     * @param {object[]} orders a list of PredictionOrderRequest objects, each carrying an `outcome` handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> createOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createOrders() is not supported yet")));
    }

    /**
     * @method
     * @name cancelOrders
     * @description cancel multiple orders
     * @param {string[]} ids order ids
     * @param {string} [outcome] unified outcome handle
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> cancelOrders(List<String> ids, String outcome, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrders() is not supported yet")));
    }

    /**
     * @method
     * @name createMarketBuyOrderWithCost
     * @description create a market buy order on a prediction outcome by providing the cost
     * @param {string} outcome unified outcome handle
     * @param {float} cost how much you want to spend, in cost terms
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<PredictionOrder> createMarketBuyOrderWithCost(String outcome, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketBuyOrderWithCostCore(outcome, cost, parameters));
    }

    private PredictionOrder createMarketBuyOrderWithCostCore(String outcome, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // safeBool, not this.options['...'] — a raw missing-key access throws KeyError in Python/PHP
        // when the option is undeclared (it is for every prediction exchange)
        if (((Boolean.TRUE.equals(this.safeBool(this.options, "createMarketBuyOrderRequiresPrice", false))) || (Boolean.TRUE.equals(this.safeBool(this.has, "createMarketBuyOrderWithCost", false))))) {
            return (this.createOrder(outcome, "market", "buy", cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketBuyOrderWithCost() is not supported yet"));
    }

    /**
     * @method
     * @name createMarketSellOrderWithCost
     * @description create a market sell order on a prediction outcome by providing the cost
     * @param {string} outcome unified outcome handle
     * @param {float} cost how much you want to receive, in cost terms
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a prediction [order structure](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<PredictionOrder> createMarketSellOrderWithCost(String outcome, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketSellOrderWithCostCore(outcome, cost, parameters));
    }

    private PredictionOrder createMarketSellOrderWithCostCore(String outcome, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((Boolean.TRUE.equals(this.safeBool(this.options, "createMarketSellOrderRequiresPrice", false))) || (Boolean.TRUE.equals(this.safeBool(this.has, "createMarketSellOrderWithCost", false))))) {
            return (this.createOrder(outcome, "market", "sell", cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketSellOrderWithCost() is not supported yet"));
    }

    /**
     * @method
     * @name watchTickers
     * @description watches price tickers for multiple prediction outcomes
     * @param {string[]} [outcomes] unified outcome handles to watch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object} a dictionary of prediction [ticker structures](https://docs.ccxt.com/#/?id=ticker-structure)
     */
    public CompletableFuture<PredictionTickers> watchTickers(List<String> outcomes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchTickers() is not supported yet")));
    }

    /**
     * @method
     * @name watchOrders
     * @description watches information on multiple orders made by the user
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest order to watch
     * @param {int} [limit] the maximum number of orders to watch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public CompletableFuture<List<PredictionOrder>> watchOrders(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOrders() is not supported yet")));
    }

    /**
     * @method
     * @name watchMyTrades
     * @description watches all trades made by the user
     * @param {string} [outcome] unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest trade to watch
     * @param {int} [limit] the maximum number of trades to watch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=trade-structure)
     */
    public CompletableFuture<List<PredictionTrade>> watchMyTrades(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMyTrades() is not supported yet")));
    }

    /**
     * @method
     * @name watchPositions
     * @description watches the open positions held by the user
     * @param {string[]} [outcomes] unified outcome handles to watch
     * @param {int} [since] timestamp in ms of the earliest position to watch
     * @param {int} [limit] the maximum number of positions to watch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    public CompletableFuture<List<PredictionPosition>> watchPositions(List<String> outcomes, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchPositions() is not supported yet")));
    }

    /**
     * @method
     * @name fetchSettlements
     * @description fetches the user's settled (resolved) positions — the "close the loop" record after
     * markets resolve, with the collateral paid out and the realized pnl
     * @param {string} [outcome] filter to a single unified outcome handle
     * @param {int} [since] timestamp in ms of the earliest settlement to fetch
     * @param {int} [limit] the maximum number of settlements to fetch
     * @param {object} [params] extra exchange-specific parameters
     * @returns {object[]} a list of prediction settlement structures
     */
    public CompletableFuture<List<PredictionSettlement>> fetchSettlements(String outcome, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchSettlements() is not supported yet")));
    }

    public Map<String, Object> safePredictionOrder(Map<String, Object> outcomeOrder, Map<String, Object> outcomeObj) {
        // build the prediction order directly (do NOT delegate to the crypto safeOrder, which injects
        // ~a dozen derivatives fields — stopPrice/triggerPrice/reduceOnly noise — the prediction type
        // never declares, and whose parseTrades post-filters embedded fills by `symbol`, dropping every
        // outcome-addressed row). prediction is always linear with a contract size of 1.
        String amount = this.omitZero(this.safeString(outcomeOrder, "amount"));
        String filled = this.safeString(outcomeOrder, "filled");
        String remaining = this.safeString(outcomeOrder, "remaining");
        String cost = this.safeString(outcomeOrder, "cost");
        String average = this.omitZero(this.safeString(outcomeOrder, "average"));
        String price = this.omitZero(this.safeString(outcomeOrder, "price"));
        String side = this.safeString(outcomeOrder, "side");
        String status = this.safeString(outcomeOrder, "status");
        Long lastTradeTimestamp = this.safeInteger(outcomeOrder, "lastTradeTimestamp");
        // parse embedded fills with the OUTCOME-aware parser (parseTrades would drop them on the symbol filter)
        List<Object> rawTrades = this.safeList(outcomeOrder, "trades", new ArrayList<Object>());
        List<Object> trades = this.parsePredictionTrades(rawTrades, outcomeObj, null, null, new HashMap<String, Object>());
        Long tradesLength = Long.valueOf((long) (trades).size());
        List<Object> feeList = new ArrayList<Object>();
        if (((tradesLength) != null && ((tradesLength).longValue() > (0L)))) {
            if (((filled) == null)) {
                filled = "0";
            }
            if (((cost) == null)) {
                cost = "0";
            }
            for (int i = 0; i < java.util.Objects.requireNonNullElse(tradesLength, 0L).intValue(); i++) {
                Object trade = ((trades) == null || (i) < 0 || (i) >= (trades).size() ? null : (trades).get(i));
                String tradeAmount = this.safeString(trade, "amount");
                if (((tradeAmount) != null)) {
                    filled = Precise.stringAdd(filled, tradeAmount);
                }
                String tradeCost = this.safeString(trade, "cost");
                if (((tradeCost) != null)) {
                    cost = Precise.stringAdd(cost, tradeCost);
                }
                if (((side) == null)) {
                    side = this.safeString(trade, "side");
                }
                Long tradeTimestamp = this.safeInteger(trade, "timestamp");
                if (((tradeTimestamp) != null)) {
                    if (((lastTradeTimestamp) == null)) {
                        lastTradeTimestamp = tradeTimestamp;
                    } else if (((tradeTimestamp) != null && (lastTradeTimestamp) != null && ((tradeTimestamp).longValue() > (lastTradeTimestamp).longValue()))) {
                        lastTradeTimestamp = tradeTimestamp;
                    }
                }
                Map<String, Object> tradeFee = this.safeDict(trade, "fee", (Map<String, Object>) null);
                if (((tradeFee) != null)) {
                    (feeList).add(tradeFee);
                }
            }
        }
        // fill any totals the venue left undefined (linear, contract size 1)
        if ((((((((filled) == null))) && ((((amount) != null))))) && ((((remaining) != null))))) {
            filled = Precise.stringSub(amount, remaining);
        }
        if ((((((((remaining) == null))) && ((((amount) != null))))) && ((((filled) != null))))) {
            remaining = Precise.stringSub(amount, filled);
        }
        if ((((((((amount) == null))) && ((((filled) != null))))) && ((((remaining) != null))))) {
            amount = Precise.stringAdd(filled, remaining);
        }
        if ((((((((((average) == null))) && ((((filled) != null))))) && ((((cost) != null))))) && (Precise.stringGt(filled, "0")))) {
            average = Precise.stringDiv(cost, filled);
        }
        if ((((((cost) == null))) && ((((filled) != null))))) {
            String multiplyPrice = (((((average) != null))) ? (average) : (price));
            if (((multiplyPrice) != null)) {
                cost = Precise.stringMul(filled, multiplyPrice);
            }
        }
        Map<String, Object> fee = this.safeDict(outcomeOrder, "fee", (Map<String, Object>) null);
        // own-line length reads so the regex transpiler emits count() (array), not strlen()
        Long feeListLength = Long.valueOf((long) (feeList).size());
        if ((((((fee) == null))) && ((((feeListLength) != null && ((feeListLength).longValue() > (0L))))))) {
            fee = this.safeDict(this.reduceFeesByCurrency(feeList), 0L, (Map<String, Object>) null);
        }
        // derive timeInForce/postOnly the same way the crypto safeOrder does (prediction has no
        // trigger orders, so the isTriggerOrSLTp guard collapses): a market order defaults to IOC
        String orderType = this.safeString(outcomeOrder, "type");
        String timeInForce = this.safeString(outcomeOrder, "timeInForce");
        // the venue flag and the derived one are each written once, so neither local widens
        Boolean postOnlyValue = this.safeBool(outcomeOrder, "postOnly", null);
        Boolean derivedPostOnly = null;
        if (((timeInForce) == null)) {
            if (java.util.Objects.equals(orderType, "market")) {
                timeInForce = "IOC";
            }
            if (java.util.Objects.equals(postOnlyValue, true)) {
                timeInForce = "PO";
            }
        } else if (((postOnlyValue) == null)) {
            derivedPostOnly = (java.util.Objects.equals(timeInForce, "PO"));
        }
        Long timestamp = this.safeInteger(outcomeOrder, "timestamp");
        String datetime = this.safeString(outcomeOrder, "datetime");
        if (((datetime) == null)) {
            datetime = this.iso8601(timestamp);
        }
        Boolean postOnly = (((((postOnlyValue) != null))) ? (postOnlyValue) : (derivedPostOnly));
        Map<String, Object> result = new HashMap<String, Object>();
        result.put("id", this.safeString(outcomeOrder, "id"));
        result.put("clientOrderId", this.safeString(outcomeOrder, "clientOrderId"));
        result.put("timestamp", timestamp);
        result.put("datetime", datetime);
        result.put("lastTradeTimestamp", lastTradeTimestamp);
        result.put("lastUpdateTimestamp", this.safeInteger(outcomeOrder, "lastUpdateTimestamp"));
        result.put("status", status);
        result.put("type", orderType);
        result.put("timeInForce", timeInForce);
        result.put("side", side);
        result.put("price", this.parseNumber(price));
        result.put("average", this.parseNumber(average));
        result.put("amount", this.parseNumber(amount));
        result.put("filled", this.parseNumber(filled));
        result.put("remaining", this.parseNumber(remaining));
        result.put("cost", this.parseNumber(cost));
        result.put("fee", fee);
        result.put("reduceOnly", this.safeBool(outcomeOrder, "reduceOnly", null));
        result.put("postOnly", postOnly);
        result.put("trades", trades);
        result.put("outcome", this.safeString(outcomeOrder, "outcome"));
        result.put("outcomeId", this.safeString(outcomeOrder, "outcomeId"));
        result.put("label", this.safeString(outcomeOrder, "label"));
        result.put("market", this.safeString(outcomeOrder, "market"));
        result.put("event", this.safeString(outcomeOrder, "event"));
        result.put("info", this.safeDict(outcomeOrder, "info", outcomeOrder));
        return result;
    }

    public Map<String, Object> safePredictionTrade(Map<String, Object> trade, Object outcomeObj) {
        // build the prediction trade directly (no crypto safeTrade, which leaks fields the type omits)
        String price = this.safeString(trade, "price");
        String amount = this.safeString(trade, "amount");
        String cost = this.safeString(trade, "cost");
        if ((((((((cost) == null))) && ((((price) != null))))) && ((((amount) != null))))) {
            cost = Precise.stringMul(price, amount);
        }
        Long timestamp = this.safeInteger(trade, "timestamp");
        String datetime = this.safeString(trade, "datetime");
        if (((datetime) == null)) {
            datetime = this.iso8601(timestamp);
        }
        Map<String, Object> result = new HashMap<String, Object>();
        result.put("id", this.safeString(trade, "id"));
        result.put("order", this.safeString(trade, "order"));
        result.put("timestamp", timestamp);
        result.put("datetime", datetime);
        result.put("type", this.safeString(trade, "type"));
        result.put("side", this.safeString(trade, "side"));
        result.put("takerOrMaker", this.safeString(trade, "takerOrMaker"));
        result.put("price", this.parseNumber(price));
        result.put("amount", this.parseNumber(amount));
        result.put("cost", this.parseNumber(cost));
        result.put("fee", this.safeDict(trade, "fee", (Map<String, Object>) null));
        result.put("realizedPnl", this.safeNumber(trade, "realizedPnl", null));
        result.put("outcome", this.safeString(trade, "outcome"));
        result.put("outcomeId", this.safeString(trade, "outcomeId"));
        result.put("label", this.safeString(trade, "label"));
        result.put("market", this.safeString(trade, "market"));
        result.put("info", this.safeDict(trade, "info", trade));
        return result;
    }

    public Map<String, Object> safePredictionTicker(Map<String, Object> ticker, Object outcomeObj) {
        // build the prediction ticker directly (no crypto safeTicker, which injects vwap/previousClose/
        // indexPrice/markPrice the type omits). derive change/percentage/average only from open+close —
        // prediction venues report those directly, so the crypto back-derivation from percentage is moot.
        String open = this.omitZero(this.safeString(ticker, "open"));
        String close = this.omitZero(this.safeString2(ticker, "close", "last"));
        String last = this.omitZero(this.safeString2(ticker, "last", "close"));
        String change = this.safeString(ticker, "change");
        String percentage = this.omitZero(this.safeString(ticker, "percentage"));
        String average = this.omitZero(this.safeString(ticker, "average"));
        if ((((((((change) == null))) && ((((open) != null))))) && ((((close) != null))))) {
            change = Precise.stringSub(close, open);
        }
        if ((((((((((percentage) == null))) && ((((change) != null))))) && ((((open) != null))))) && (Precise.stringGt(open, "0")))) {
            percentage = Precise.stringMul(Precise.stringDiv(change, open), "100");
        }
        if ((((((((average) == null))) && ((((open) != null))))) && ((((close) != null))))) {
            average = Precise.stringDiv(Precise.stringAdd(open, close), "2");
        }
        Long timestamp = this.safeInteger(ticker, "timestamp");
        String datetime = this.safeString(ticker, "datetime");
        if (((datetime) == null)) {
            datetime = this.iso8601(timestamp);
        }
        Map<String, Object> result = new HashMap<String, Object>();
        result.put("timestamp", timestamp);
        result.put("datetime", datetime);
        result.put("high", this.safeNumber(ticker, "high", null));
        result.put("low", this.safeNumber(ticker, "low", null));
        result.put("bid", this.parseNumber(this.omitZero(this.safeString(ticker, "bid"))));
        result.put("bidVolume", this.safeNumber(ticker, "bidVolume", null));
        result.put("ask", this.parseNumber(this.omitZero(this.safeString(ticker, "ask"))));
        result.put("askVolume", this.safeNumber(ticker, "askVolume", null));
        result.put("open", this.parseNumber(open));
        result.put("close", this.parseNumber(close));
        result.put("last", this.parseNumber(last));
        result.put("change", this.parseNumber(change));
        result.put("percentage", this.parseNumber(percentage));
        result.put("average", this.parseNumber(average));
        result.put("baseVolume", this.safeNumber(ticker, "baseVolume", null));
        result.put("quoteVolume", this.safeNumber(ticker, "quoteVolume", null));
        result.put("openInterest", this.safeNumber(ticker, "openInterest", null));
        result.put("outcome", this.safeString(ticker, "outcome"));
        result.put("outcomeId", this.safeString(ticker, "outcomeId"));
        result.put("label", this.safeString(ticker, "label"));
        result.put("market", this.safeString(ticker, "market"));
        result.put("event", this.safeString(ticker, "event"));
        result.put("info", this.safeDict(ticker, "info", ticker));
        return result;
    }

    public Map<String, Object> safePredictionPosition(Map<String, Object> position) {
        // build the prediction position directly (no crypto safePosition, which carries the whole
        // leverage/marginMode/liquidation block the prediction type omits)
        Long timestamp = this.safeInteger(position, "timestamp");
        String datetime = this.safeString(position, "datetime");
        if (((datetime) == null)) {
            datetime = this.iso8601(timestamp);
        }
        Map<String, Object> result = new HashMap<String, Object>();
        result.put("id", this.safeString(position, "id"));
        result.put("timestamp", timestamp);
        result.put("datetime", datetime);
        result.put("contracts", this.safeNumber(position, "contracts", null));
        result.put("contractSize", this.safeNumber(position, "contractSize", null));
        result.put("side", this.safeString(position, "side"));
        result.put("notional", this.safeNumber(position, "notional", null));
        result.put("unrealizedPnl", this.safeNumber(position, "unrealizedPnl", null));
        result.put("realizedPnl", this.safeNumber(position, "realizedPnl", null));
        result.put("collateral", this.safeNumber(position, "collateral", null));
        result.put("entryPrice", this.safeNumber(position, "entryPrice", null));
        result.put("markPrice", this.safeNumber(position, "markPrice", null));
        result.put("lastPrice", this.safeNumber(position, "lastPrice", null));
        result.put("percentage", this.safeNumber(position, "percentage", null));
        result.put("resolved", this.safeBool(position, "resolved", null));
        result.put("won", this.safeBool(position, "won", null));
        result.put("settleFraction", this.safeNumber(position, "settleFraction", null));
        result.put("payout", this.safeNumber(position, "payout", null));
        result.put("outcome", this.safeString(position, "outcome"));
        result.put("outcomeId", this.safeString(position, "outcomeId"));
        result.put("label", this.safeString(position, "label"));
        result.put("market", this.safeString(position, "market"));
        result.put("event", this.safeString(position, "event"));
        result.put("info", this.safeDict(position, "info", position));
        return result;
    }

    public Object safePredictionOrderBook(Map<String, Object> orderbook, Object outcomeObj) {
        // normalize a parsed order book to the prediction shape: replace the unified
        // `symbol` with the `outcome` handle and attach the outcome identity fields
        // outcomeId and market - so books match the PredictionOrderBook structure.
        String fallback = this.safeString2(orderbook, "outcome", "symbol");
        String outcome = (((((outcomeObj) == null))) ? (fallback) : (this.safeString(outcomeObj, "outcome", fallback)));
        String outcomeId = (((((outcomeObj) == null))) ? (this.safeString(orderbook, "outcomeId")) : (this.safeString(outcomeObj, "outcomeId")));
        String market = (((((outcomeObj) == null))) ? (this.safeString(orderbook, "market")) : (this.safeString(outcomeObj, "market")));
        Map<String, Object> identity = new HashMap<String, Object>();
        identity.put("outcome", outcome);
        identity.put("outcomeId", outcomeId);
        identity.put("market", market);
        // omit (not delete) — `del dict['symbol']` raises KeyError in python/php when absent
        return this.extend(this.omit(orderbook, "symbol"), identity);
    }

    public Map<String, Object> parsePredictionTicker(Map<String, Object> ticker, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePredictionTicker() is not supported yet"));
    }

    public Map<String, Object> parsePredictionOrder(Map<String, Object> order, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePredictionOrder() is not supported yet"));
    }

    public Map<String, Object> parsePredictionTrade(Map<String, Object> trade, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePredictionTrade() is not supported yet"));
    }

    public Map<String, Object> parsePredictionPosition(Map<String, Object> position, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePredictionPosition() is not supported yet"));
    }

    public Object parsePredictionOpenInterest(Map<String, Object> interest, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePredictionOpenInterest() is not supported yet"));
    }

    /**
     * @ignore
     * @method
     * @name PredictionExchange#parsePredictionTrades
     * @description parses a list of raw trades with the exchange's parsePredictionTrade, sorts them and filters by the outcome handle — the prediction analogue of the base parseTrades
     * @param {object[]} trades the raw trades
     * @param {object} [outcomeObj] the resolved outcome object the trades belong to
     * @param {int} [since] timestamp in ms of the earliest trade to return
     * @param {int} [limit] the maximum number of trades to return
     * @param {object} [params] extra fields to merge into every parsed trade
     * @returns {object[]} a list of prediction [trade structures](https://docs.ccxt.com/#/?id=public-trades)
     */
    public List<Object> parsePredictionTrades(Object trades, Map<String, Object> outcomeObj, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // prediction-market analogue of the base parseTrades: the base aggregator post-filters
        // by the market's `symbol` key, but prediction structures carry an `outcome` handle
        // instead — and an outcome object rebuilt from cached markets may still hold a legacy
        // `symbol` key, which would silently drop every parsed row
        List<Object> rows = (List<Object>) (Object) (this.toArray(trades));
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (rows).size()); i++) {
            Map<String, Object> parsed = this.parsePredictionTrade(this.safeDict(rows, i, new HashMap<String, Object>()), outcomeObj);
            Map<String, Object> trade = this.extend(parsed, parameters);
            (results).add(trade);
        }
        results = (List<Object>) (Object) (this.sortBy2(results, "timestamp", "id"));
        String outcomeHandle = this.safeString(outcomeObj, "outcome");
        return this.filterByValueSinceLimit(results, "outcome", outcomeHandle, since, limit, "timestamp", false);
    }

    /**
     * @ignore
     * @method
     * @name PredictionExchange#parsePredictionOrders
     * @description parses a list of raw orders with the exchange's parsePredictionOrder, sorts them and filters by the outcome handle — the prediction analogue of the base parseOrders
     * @param {object[]} orders the raw orders
     * @param {object} [outcomeObj] the resolved outcome object the orders belong to
     * @param {int} [since] timestamp in ms of the earliest order to return
     * @param {int} [limit] the maximum number of orders to return
     * @param {object} [params] extra fields to merge into every parsed order
     * @returns {object[]} a list of prediction [order structures](https://docs.ccxt.com/#/?id=order-structure)
     */
    public List<Object> parsePredictionOrders(Object orders, Map<String, Object> outcomeObj, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // prediction-market analogue of the base parseOrders — see parsePredictionTrades
        List<Object> rows = (List<Object>) (Object) (this.toArray(orders));
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (rows).size()); i++) {
            Map<String, Object> parsed = this.parsePredictionOrder(this.safeDict(rows, i, new HashMap<String, Object>()), outcomeObj);
            Map<String, Object> order = this.extend(parsed, parameters);
            (results).add(order);
        }
        results = (List<Object>) (Object) (this.sortBy(results, "timestamp"));
        String outcomeHandle = this.safeString(outcomeObj, "outcome");
        return this.filterByOutcomeSinceLimit(results, outcomeHandle, since, limit, false);
    }

    /**
     * @ignore
     * @method
     * @name PredictionExchange#parsePredictionPositions
     * @description parses a list of raw positions with the exchange's parsePredictionPosition — the prediction analogue of the base parsePositions
     * @param {object[]} positions the raw positions
     * @param {object} [params] extra fields to merge into every parsed position
     * @returns {object[]} a list of prediction [position structures](https://docs.ccxt.com/#/?id=position-structure)
     */
    public List<Object> parsePredictionPositions(Object positions, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // prediction-market analogue of the base parsePositions, which resolves its `symbols`
        // argument through marketSymbols() and would throw BadSymbol on outcome handles.
        // venue-specific outcome filtering stays in the exchange (position identity differs
        // per venue: kalshi positions are market-level, polymarket ones are per token)
        List<Object> rows = (List<Object>) (Object) (this.toArray(positions));
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (rows).size()); i++) {
            Map<String, Object> parsed = this.parsePredictionPosition(this.safeDict(rows, i, new HashMap<String, Object>()), (Map<String, Object>) null);
            Map<String, Object> position = this.extend(parsed, parameters);
            (results).add(position);
        }
        return results;
    }

    public List<Object> filterByOutcomeSinceLimit(Object array, String outcome, Long since, Long limit, Boolean tail) {
        if (tail == null) { tail = false; }
        return this.filterByValueSinceLimit(array, "outcome", outcome, since, limit, "timestamp", tail);
    }

    public Object filterByOutcomesSinceLimit(Object array, Object outcomes, Long since, Long limit, Boolean tail) {
        if (tail == null) { tail = false; }
        List<Object> result = (List<Object>) (this.filterByArray(array, "outcome", outcomes, false));
        return this.filterBySinceLimit(result, since, limit, "timestamp", tail);
    }

    public String amountToPredictionPrecision(String outcome, Object amount) {
        Map<String, Object> outcomeObj = this.outcome(outcome);
        String marketSymbol = this.safeString(outcomeObj, "market");
        return this.amountToPrecision(marketSymbol, amount);
    }

    public String priceToPredictionPrecision(String outcome, Object price) {
        Map<String, Object> outcomeObj = this.outcome(outcome);
        String marketSymbol = this.safeString(outcomeObj, "market");
        return this.priceToPrecision(marketSymbol, price);
    }

    public String costToPredictionPrecision(String outcome, Object cost) {
        Map<String, Object> outcomeObj = this.outcome(outcome);
        String marketSymbol = this.safeString(outcomeObj, "market");
        return this.costToPrecision(marketSymbol, cost);
    }

    // ------------------------------------------------------------------------
    // shared EVM helpers — RLP encoding + a minimal JSON-RPC client + raw-tx
    // broadcast, used by the on-chain (EOA) trading paths of EVM prediction
    // venues (limitless, myriad). signEvmTransaction stays per-exchange because
    // it needs the noble crypto imports (keccak/ecdsa/secp256k1) which the
    // per-language prediction base skeletons don't carry; this base
    // sendEvmTransaction dispatches to the exchange's signEvmTransaction override
    public String padHexToEven(String hex) {
        if (java.util.Objects.equals(hex, "")) {
            return "";
        }
        // prepend a nibble so the hex has an even number of characters (whole bytes)
        Long hexLength = Long.valueOf((long) (hex).length());
        if (((((java.util.Objects.requireNonNullElse(hexLength, 0L).longValue() % 2L))) != (0L))) {
            return ("0" + hex);
        }
        return hex;
    }

    public String padHexAddress(String address) {
        if (((address) == null)) {
            return "";
        }
        // left-pads a 20-byte address to a 32-byte ABI word (24 leading zero bytes)
        String stripped = this.remove0xPrefix(address);
        return ("000000000000000000000000" + stripped);
    }

    public String rlpEncodeBytes(String hex) {
        // RLP-encodes a single byte string (hex without 0x) per the Ethereum RLP spec
        Long byteLength = this.parseToInt(((double) ((long) (hex).length()) / 2.0));
        if (((byteLength) == null)) {
            return "";
        }
        if (java.util.Objects.equals(byteLength, 0L)) {
            return "80";
        }
        if ((((java.util.Objects.equals(byteLength, 1L))) && ((((hex) != null && ("80") != null && (hex).compareTo("80") < 0))))) {
            return hex;
        }
        if (((byteLength) != null && ((byteLength).longValue() < (56L)))) {
            return (this.intToBase16((128L + java.util.Objects.requireNonNullElse(byteLength, 0L).longValue())) + hex);
        }
        String lengthHex = this.intToBase16(byteLength);
        Long lengthHexLength = Long.valueOf((long) (lengthHex).length());
        if (((((java.util.Objects.requireNonNullElse(lengthHexLength, 0L).longValue() % 2L))) != (0L))) {
            lengthHex = ("0" + lengthHex);
        }
        Long lengthOfLength = this.parseToInt(((double) ((long) (lengthHex).length()) / 2.0));
        return ((this.intToBase16((183L + java.util.Objects.requireNonNullElse(lengthOfLength, 0L).longValue())) + lengthHex) + hex);
    }

    public String rlpEncodeList(Object items) {
        String concatenated = "";
        for (int i = 0; i < (int) ((long) ((List<?>) (items)).size()); i++) {
            concatenated = (concatenated + this.safeString(items, i, ""));
        }
        Long byteLength = this.parseToInt(((double) ((long) (concatenated).length()) / 2.0));
        if (((byteLength) == null)) {
            return "";
        }
        if (((byteLength) != null && ((byteLength).longValue() < (56L)))) {
            return (this.intToBase16((192L + java.util.Objects.requireNonNullElse(byteLength, 0L).longValue())) + concatenated);
        }
        String lengthHex = this.intToBase16(byteLength);
        Long lengthHexLength = Long.valueOf((long) (lengthHex).length());
        if (((((java.util.Objects.requireNonNullElse(lengthHexLength, 0L).longValue() % 2L))) != (0L))) {
            lengthHex = ("0" + lengthHex);
        }
        Long lengthOfLength = this.parseToInt(((double) ((long) (lengthHex).length()) / 2.0));
        return ((this.intToBase16((247L + java.util.Objects.requireNonNullElse(lengthOfLength, 0L).longValue())) + lengthHex) + concatenated);
    }

    public String intToRlpHex(Long value) {
        if (((value) == null)) {
            throw new ArgumentsRequired((this.id + " intToRlpHex() requires a value argument"));
        }
        // an integer as its minimal big-endian byte hex; 0 is the empty byte string
        if (java.util.Objects.equals(value, 0L)) {
            return "";
        }
        String hex = this.intToBase16(value);
        Long hexLength = Long.valueOf((long) (hex).length());
        if (((((java.util.Objects.requireNonNullElse(hexLength, 0L).longValue() % 2L))) != (0L))) {
            hex = ("0" + hex);
        }
        return hex;
    }

    public String hexToRlpBytes(String hexValue) {
        // a hex value (e.g. an RPC result) as minimal big-endian byte hex; leading zero bytes
        // are stripped and 0 becomes the empty byte string (RLP integer encoding)
        if (((hexValue) == null)) {
            return "";
        }
        String h = this.remove0xPrefix(hexValue);
        Long total = Long.valueOf((long) (h).length());
        for (int i = 0; i < java.util.Objects.requireNonNullElse(total, 0L).intValue(); i++) {
            String _sl0 = null;
            if ((h) != null) {
                int _len1 = (h).length();
                int _st2 = i;
                int _fr3 = _st2 < 0 ? Math.max(_len1 + _st2, 0) : Math.min(_st2, _len1);
                int _en5 = (int) (((long) (i) + 1L));
                int _to4 = _en5 < 0 ? Math.max(_len1 + _en5, 0) : Math.min(_en5, _len1);
                _sl0 = _fr3 >= _to4 ? "" : (h).substring(_fr3, _to4);
            }
            if (java.util.Objects.equals(_sl0, "0")) {
                continue;
            }
            String _sl6 = null;
            if ((h) != null) {
                int _len7 = (h).length();
                int _st8 = i;
                int _fr9 = _st8 < 0 ? Math.max(_len7 + _st8, 0) : Math.min(_st8, _len7);
                int _to10 = _len7;
                _sl6 = _fr9 >= _to10 ? "" : (h).substring(_fr9, _to10);
            }
            return this.padHexToEven(_sl6);
        }
        return "";
    }

    // eslint-disable-next-line no-unused-vars
    public String signEvmTransaction(Map<String, Object> tx, String privateKey) {
        // per-exchange override — needs the noble crypto imports. the base declares it so
        // sendEvmTransaction below can call it; a call on the base itself is unsupported
        throw new NotSupported((this.id + " signEvmTransaction() must be overridden by the exchange"));
    }

    public CompletableFuture<Object> ethRpc(String rpcUrl, Object method, Object rpcParams) {
        return BaseExchange.supplyAsync(() -> this.ethRpcCore(rpcUrl, method, rpcParams));
    }

    private Object ethRpcCore(String rpcUrl, Object method, Object rpcParams) {
        Map<String, Object> payload = new HashMap<String, Object>();
        payload.put("jsonrpc", "2.0");
        payload.put("id", 1L);
        payload.put("method", method);
        payload.put("params", rpcParams);
        Map<String, Object> headers = new HashMap<String, Object>();
        headers.put("Content-Type", "application/json");
        Map<String, Object> response = (Map<String, Object>) (Object) ((this.fetch(rpcUrl, "POST", headers, this.json(payload))).join());
        Map<String, Object> rpcError = this.safeDict(response, "error", (Map<String, Object>) null);
        if (((rpcError) != null)) {
            throw new ExchangeError(((((this.id + " rpc ") + method) + " error: ") + this.json(rpcError)));
        }
        // A receipt is an object; the remaining RPC methods return hex strings.
        if (((this.safeDict(response, "result", (Map<String, Object>) null)) != null)) {
            return ((response) == null ? null : (response).get("result"));
        }
        return this.safeString(response, "result");
    }

    public CompletableFuture<String> sendEvmTransaction(String rpcUrl, Object chainId, String fromAddress, String to, String value, String data, String gasLimit) {
        return BaseExchange.supplyAsync(() -> this.sendEvmTransactionCore(rpcUrl, chainId, fromAddress, to, value, data, gasLimit));
    }

    private String sendEvmTransactionCore(String rpcUrl, Object chainId, String fromAddress, String to, String value, String data, String gasLimit) {
        Object nonce = (this.ethRpc(rpcUrl, "eth_getTransactionCount", new ArrayList<String>(Arrays.asList(fromAddress, "pending")))).join();
        Object gasPrice = (this.ethRpc(rpcUrl, "eth_gasPrice", new ArrayList<Object>())).join();
        Map<String, Object> tx = new HashMap<String, Object>();
        tx.put("chainId", chainId);
        tx.put("nonce", nonce);
        tx.put("maxPriorityFeePerGas", gasPrice);
        tx.put("maxFeePerGas", gasPrice);
        tx.put("gasLimit", gasLimit);
        tx.put("to", to);
        tx.put("value", value);
        tx.put("data", data);
        String signed = this.signEvmTransaction(tx, this.privateKey);
        return (String) ((this.ethRpc(rpcUrl, "eth_sendRawTransaction", new ArrayList<String>(Arrays.asList(signed)))).join());
    }

    public CompletableFuture<Map<String, Object>> waitForTransactionReceipt(String rpcUrl, String txHash, Long timeout) {
        return BaseExchange.supplyAsync(() -> this.waitForTransactionReceiptCore(rpcUrl, txHash, timeout));
    }

    private Map<String, Object> waitForTransactionReceiptCore(String rpcUrl, String txHash, Long timeout) {
        if (timeout == null) { timeout = 60000L; }
        if (((txHash) == null)) {
            throw new ArgumentsRequired((this.id + " waitForTransactionReceipt() requires a txHash argument"));
        }
        Long start = this.milliseconds();
        while (((timeout) != null && ((((java.util.Objects.requireNonNullElse(this.milliseconds(), 0L).longValue() - java.util.Objects.requireNonNullElse(start, 0L).longValue()))) < (timeout).longValue()))) {
            Object receipt = (this.ethRpc(rpcUrl, "eth_getTransactionReceipt", new ArrayList<String>(Arrays.asList(txHash)))).join();
            if ((((((receipt) != null))) && ((((receipt) != null))))) {
                return (Map<String, Object>) (Object) (receipt);
            }
            (this.sleep(2000L)).join();
        }
        throw new ExchangeError((((this.id + " transaction ") + txHash) + " not mined within timeout"));
    }

    public CompletableFuture<PredictionOrder> editOrder(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.editOrderCore(id, symbol, type, side, amount, price, parameters));
    }

    private PredictionOrder editOrderCore(String id, String symbol, String type, String side, Double amount, Double price, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((amount) == null)) {
            throw new ArgumentsRequired((this.id + " editOrder() requires an amount argument"));
        }
        (this.cancelOrder(id, symbol, new HashMap<String, Object>())).join();
        return (this.createOrder(symbol, type, side, amount, price, parameters)).join();
    }

    public CompletableFuture<PredictionOrder> fetchOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrder() is not supported yet")));
    }

    public CompletableFuture<PredictionOrder> createMarketOrderWithCost(String symbol, String side, Double cost, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.createMarketOrderWithCostCore(symbol, side, cost, parameters));
    }

    private PredictionOrder createMarketOrderWithCostCore(String symbol, String side, Double cost, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @method
         * @name createMarketOrderWithCost
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ((((((((((this.has) == null ? null : (this.has).get("createMarketOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketOrderWithCost")), false))))) || (((((((((((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketBuyOrderWithCost")), false))))) && ((((((((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("createMarketSellOrderWithCost")), false)))))))))) {
            return (this.createOrder(symbol, "market", side, cost, 1.0, parameters)).join();
        }
        throw new NotSupported((this.id + " createMarketOrderWithCost() is not supported yet"));
    }

    public CompletableFuture<List<PredictionOrder>> cancelAllOrders(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllOrders() is not supported yet")));
    }

    public CompletableFuture<List<PredictionOrder>> fetchCanceledOrders(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchCanceledOrders() is not supported yet")));
    }
}
