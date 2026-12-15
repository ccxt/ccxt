package io.github.ccxt;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.text.NumberFormat;
import java.text.ParseException;
import java.util.Locale;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.util.concurrent.ExecutionException;
import java.security.SecureRandom;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import io.github.ccxt.base.Crypto;
import io.github.ccxt.base.Encode;
import io.github.ccxt.base.JsonHelper;
import io.github.ccxt.base.SafeMethods;
import io.github.ccxt.base.Time;
import io.github.ccxt.base.Precise;
import io.github.ccxt.base.Misc;
import io.github.ccxt.base.Strings;
import io.github.ccxt.errors.*;
import java.util.Random;
import java.lang.reflect.Constructor;
import io.github.ccxt.types.ADL;
import io.github.ccxt.types.Account;
import io.github.ccxt.types.Balance;
import io.github.ccxt.types.Balances;
import io.github.ccxt.types.BorrowInterest;
import io.github.ccxt.types.Conversion;
import io.github.ccxt.types.CrossBorrowRate;
import io.github.ccxt.types.CrossBorrowRates;
import io.github.ccxt.types.Currencies;
import io.github.ccxt.types.DepositAddress;
import io.github.ccxt.types.DepositWithdrawFee;
import io.github.ccxt.types.DepositWithdrawFees;
import io.github.ccxt.types.FundingHistory;
import io.github.ccxt.types.FundingRate;
import io.github.ccxt.types.FundingRateHistory;
import io.github.ccxt.types.FundingRates;
import io.github.ccxt.types.Greeks;
import io.github.ccxt.types.IsolatedBorrowRate;
import io.github.ccxt.types.IsolatedBorrowRates;
import io.github.ccxt.types.LastPrices;
import io.github.ccxt.types.LedgerEntry;
import io.github.ccxt.types.Leverage;
import io.github.ccxt.types.LeverageTier;
import io.github.ccxt.types.LeverageTiers;
import io.github.ccxt.types.Leverages;
import io.github.ccxt.types.Liquidation;
import io.github.ccxt.types.LongShortRatio;
import io.github.ccxt.types.MarginLoan;
import io.github.ccxt.types.MarginMode;
import io.github.ccxt.types.MarginModes;
import io.github.ccxt.types.MarginModification;
import io.github.ccxt.types.OHLCV;
import io.github.ccxt.types.OpenInterest;
import io.github.ccxt.types.OpenInterests;
import io.github.ccxt.types.Option;
import io.github.ccxt.types.OptionChain;
import io.github.ccxt.types.Order;
import io.github.ccxt.types.OrderBooks;
import io.github.ccxt.types.Pair;
import io.github.ccxt.types.PositionModeInfo;
import io.github.ccxt.types.Status;
import io.github.ccxt.types.Tickers;
import io.github.ccxt.types.TradingFees;
import io.github.ccxt.types.Transaction;
import io.github.ccxt.types.TransferEntry;
import java.util.stream.Collectors;
import io.github.ccxt.types.MarketInterface;
import io.github.ccxt.types.OrderBook;
import io.github.ccxt.types.Ticker;
import io.github.ccxt.types.Trade;


public class BaseExchange implements SharedExchangeSurface {

    private java.util.Map<String, long[]> wsBackoffState = new java.util.HashMap<>();

    // exponential reconnect backoff with rng-free jitter, mirrors ts/src/base/Exchange.ts
    // calculateWsBackoffDelay, see https://github.com/ccxt/ccxt/issues/23525
    public int calculateWsBackoffDelay(String urlKey) {
        Map<String, Object> backoff = this.safeDict(this.safeDict(this.options, "ws", null), "backoff", null);
        long base = this.safeInteger(backoff, "base", 1000L);
        long factor = this.safeInteger(backoff, "factor", 2L);
        long maxDelay = this.safeInteger(backoff, "max", 60000L);
        long stableAfter = this.safeInteger(backoff, "stableAfter", 30000L);
        long now = this.milliseconds();
        long attempts = 0L;
        long lastAttempt = 0L;
        long[] state = this.wsBackoffState.get(urlKey);
        if (state != null) {
            attempts = state[0];
            lastAttempt = state[1];
        }
        if ((lastAttempt > 0L) && ((now - lastAttempt) > stableAfter)) {
            attempts = 0L; // the previous connection was healthy long enough, start fresh
        }
        this.wsBackoffState.put(urlKey, new long[] { attempts + 1L, now });
        if (attempts == 0L) {
            return 0; // first dial or recovered, connect immediately
        }
        long delay = base;
        long capped = Math.min(attempts, 20L); // overflow guard
        for (long i = 1L; i < capped; i++) {
            delay = delay * factor;
        }
        long jitterMillis = now % 1000L; // rng-free jitter
        long jittered = (long) (delay * (0.8 + (jitterMillis / 2500.0))); // 0.8x .. 1.2x
        return (int) Math.min(jittered, maxDelay); // the ceiling holds regardless of jitter
    }

    // Virtual thread executor for non-blocking async operations.
    // Virtual threads park at zero cost on .join(), enabling hundreds of concurrent
    // requests without exhausting platform threads.
    public static final java.util.concurrent.ExecutorService VIRTUAL_EXECUTOR =
            java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();

    // Every async method body runs on VIRTUAL_EXECUTOR unless an executor is given explicitly.
    public static <T> CompletableFuture<T> supplyAsync(java.util.function.Supplier<T> supplier) {
        return CompletableFuture.supplyAsync(supplier, VIRTUAL_EXECUTOR);
    }

    public static <T> CompletableFuture<T> supplyAsync(java.util.function.Supplier<T> supplier, java.util.concurrent.Executor executor) {
        return CompletableFuture.supplyAsync(supplier, executor);
    }

    // Block on a CompletableFuture and rethrow any wrapped ccxt BaseError directly.
    public static <T> T joinUnwrapped(CompletableFuture<T> future) {
        try {
            return future.join();
        } catch (java.util.concurrent.CompletionException ce) {
            Throwable t = ce.getCause();
            while (t != null
                    && t.getClass() == RuntimeException.class
                    && t.getCause() instanceof io.github.ccxt.errors.BaseError) {
                t = t.getCause();
            }
            if (t instanceof RuntimeException re) throw re;
            if (t instanceof Error err) throw err;
            throw ce;
        }
    }

    private static boolean isBridgeCause(Throwable cause) {
        for (int i = 0; cause != null && i < 8; i++) {
            if (cause instanceof io.github.ccxt.errors.BaseError
                    || cause instanceof java.util.concurrent.CompletionException
                    || cause instanceof java.util.concurrent.ExecutionException
                    || cause instanceof java.lang.reflect.InvocationTargetException) {
                return true;
            }
            if (cause.getClass() != RuntimeException.class) return false;
            cause = cause.getCause();
        }
        return false;
    }

    // Unwrap nested async/reflection/bridge wrappers to expose the root ccxt error.
    public static Throwable unwrap(Throwable t) {
        int depth = 0;
        while (t != null && t.getCause() != null && depth < 16) {
            Throwable cause = t.getCause();
            if (t instanceof java.util.concurrent.CompletionException
                    || t instanceof java.util.concurrent.ExecutionException
                    || t instanceof java.lang.reflect.InvocationTargetException
                    || (t.getClass() == RuntimeException.class && isBridgeCause(cause))) {
                t = cause;
                depth++;
                continue;
            }
            break;
        }
        return t;
    }

    // ------------------------------------------------------------------------------------------
    // One unit of work run under STATE_LOCK.
    private abstract static class OwnedTask<T> {
        abstract T run ();
    }

    private static final Object STATE_LOCK = new Object ();

    // Mutable header state (options, markets load, counters) is guarded by one monitor.
    private static <T> T owned (OwnedTask<T> task) {
        synchronized (STATE_LOCK) {
            return task.run ();
        }
    }

    public Object timeout = 10000; // default timeout 10s
    // If you have these constants elsewhere, remove these placeholders.
    // HTTP
    public HttpClient httpClient;                         // no default (like C#)
    public Object fetchResponse = null;                   // tmp for response tests
    // response-test mock keyed by url fragment, for methods that call several endpoints
    public Object fetchResponseByUrl = null;

    // Basic info
    public String id = "Exchange";
    public boolean alias = false;
    public String version = "";
    public String userAgent;                              // null by default
    public boolean verbose = false;
    public boolean validateServerSsl = true;
    public boolean enableRateLimit = true;
    // request stamp — owner-confined (see `owned`), written only by the owner thread
    private long lastRestRequestTimestamp = 0L;
    public String url = "";
    public String hostname = "";
    public List<Object> countries = new ArrayList<>();
    public String name = "";
    public boolean pro = false;
    public boolean certified = false;

    // Currencies/markets API structures
    public Map<String, Object> baseCurrencies = new HashMap<>();
    // loadMarkets single-flight + its currency hand-off are owner-confined: see MarketsLoadState

    public Map<String, Object> quoteCurrencies = new HashMap<>();
    public Map<String, Object> api = new HashMap<>();
    public Map<String, Object> transformedApi = new HashMap<>();

    public boolean reduceFees = true;

    public volatile Map<String, Object> markets_by_id = null;

    public volatile List<String> symbols = new ArrayList<>();
    public volatile List<Object> codes = new ArrayList<>();
    @SuppressWarnings({ "rawtypes", "unchecked" })
    public volatile List ids = new ArrayList<>();

    public boolean substituteCommonCurrencyCodes = true;

    public Map<String, Object> commonCurrencies = new HashMap<>();

    public Object limits = new HashMap<String, Object>();
    public int precisionMode = DECIMAL_PLACES;
    public volatile Map<String, Object> currencies_by_id = new HashMap<String, Object>();

    public Object accounts = new HashMap<String, Object>();
    public Object accountsById = new HashMap<String, Object>();
    public Object status = new HashMap<String, Object>();

    public long paddingMode = NO_PADDING;

    public Object number = Float.class;                   // C# typeof(float) → Java Class<?> for Float
    public Map<String, Object> has = new HashMap<>();
    public Map<String, Object> features = new HashMap<>();
    // Single owner of `options`: the map itself lives on the state-owner thread, so a writer
    // hands over its write and a reader takes the reply (a value or an immutable snapshot);
    // there is no lock and no volatile publication, and `put(key, null)` removes the key, which
    // is the element-write contract every options site prints.
    public Map<String, Object> options = new SynchronizedOptions ();

    public static final class SynchronizedOptions extends java.util.AbstractMap<String, Object> {
        // op codes for the owner-side switch: every public Map call becomes one hand-off
        private static final int OP_GET = 0;
        private static final int OP_CONTAINS = 1;
        private static final int OP_SIZE = 2;
        private static final int OP_IS_EMPTY = 3;
        private static final int OP_ENTRY_SET = 4;
        private static final int OP_PUT = 5;
        private static final int OP_REMOVE = 6;
        private static final int OP_PUT_ALL = 7;
        private static final int OP_CLEAR = 8;
        private static final int OP_FILL = 9;

        private final Map<String, Object> owner = new LinkedHashMap<String, Object> ();

        public static SynchronizedOptions of (Map<String, Object> source) {
            SynchronizedOptions store = new SynchronizedOptions ();
            if (source == null) return store;
            store.ownedApply (OP_FILL, null, source);
            return store;
        }

        private Object ownedApply (final int op, final Object key, final Object value) {
            return owned (new OwnedTask<Object> () {
                @Override Object run () { return SynchronizedOptions.this.ownerApply (op, key, value); }
            });
        }

        // runs on the state-owner thread only: `owner` is that thread's map
        private Object ownerApply (int op, Object key, Object value) {
            switch (op) {
                case OP_GET: return this.owner.get (key);
                case OP_CONTAINS: return Boolean.valueOf (this.owner.containsKey (key));
                case OP_SIZE: return Integer.valueOf (this.owner.size ());
                case OP_IS_EMPTY: return Boolean.valueOf (this.owner.isEmpty ());
                case OP_ENTRY_SET: return java.util.Collections.unmodifiableMap (new LinkedHashMap<String, Object> (this.owner)).entrySet ();
                case OP_PUT: return (value == null) ? this.owner.remove (key) : this.owner.put ((String) key, value);
                case OP_REMOVE: return this.owner.remove (key);
                case OP_PUT_ALL:
                case OP_FILL: {
                    Map<?, ?> entries = (Map<?, ?>) value;
                    if (op == OP_FILL) this.owner.clear ();
                    for (Map.Entry<?, ?> entry : entries.entrySet ()) {
                        Object entryKey = entry.getKey ();
                        Object entryValue = entry.getValue ();
                        if (entryKey == null) continue;
                        if (entryValue == null) this.owner.remove (entryKey);
                        else this.owner.put (String.valueOf (entryKey), entryValue);
                    }
                    return (op == OP_FILL) ? this : null;
                }
                case OP_CLEAR: this.owner.clear (); return null;
                default: throw new IllegalArgumentException ("unknown options owner op: " + op);
            }
        }

        @Override public Object get (Object key) { return this.ownedApply (OP_GET, key, null); }
        @Override public boolean containsKey (Object key) { return Boolean.TRUE.equals (this.ownedApply (OP_CONTAINS, key, null)); }
        @Override public int size () { return ((Integer) this.ownedApply (OP_SIZE, null, null)).intValue (); }
        @Override public boolean isEmpty () { return Boolean.TRUE.equals (this.ownedApply (OP_IS_EMPTY, null, null)); }
        @SuppressWarnings("unchecked")
        @Override public java.util.Set<Map.Entry<String, Object>> entrySet () {
            return (java.util.Set<Map.Entry<String, Object>>) this.ownedApply (OP_ENTRY_SET, null, null);
        }

        @Override public Object put (String key, Object value) {
            if (key == null) return null;
            return this.ownedApply (OP_PUT, key, value);
        }

        @Override public Object remove (Object key) {
            return this.ownedApply (OP_REMOVE, key, null);
        }

        @Override public void putAll (Map<? extends String, ? extends Object> entries) {
            this.ownedApply (OP_PUT_ALL, null, entries);
        }

        @Override public void clear () {
            this.ownedApply (OP_CLEAR, null, null);
        }

        /** The backing map itself: owner thread only, for an owner task that is already there. */
        Map<String, Object> ownerMap () { return this.owner; }
    }

    /** The options store as the owner thread sees it: the raw map, never the hand-off view. */
    @SuppressWarnings("unchecked")
    private Map<String, Object> optionsRaw () {
        if (this.options instanceof SynchronizedOptions ownerStore) return ownerStore.ownerMap ();
        return this.options;
    }

    /** One owner task for a whole counter read-modify-write of the options store. */
    public Long nextCounter (final String key, final long step) {
        return this.nextCounterAbove (key, step, null);
    }

    /**
     * As {@link #nextCounter}, but never below {@code floor}. The increment is ONE owner task:
     * two separate options hand-offs would let another writer land between the read and the write,
     * so a monitor is not the right guard and the serialization belongs to the owner thread.
     */
    public Long nextCounterAbove (final String key, final long step, final Long floor) {
        return (Long) owned (new OwnedTask<Object> () {
            @Override Object run () {
                Map<String, Object> store = BaseExchange.this.optionsRaw ();
                Long previous = BaseExchange.this.safeInteger (store, key, 0L);
                Long next = (floor != null && (previous == null || floor > previous))
                        ? floor
                        : Long.valueOf ((previous == null ? 0L : previous.longValue ()) + step);
                store.put (key, next);
                return next;
            }
        });
    }

    /**
     * Map whose contents live on the state-owner thread: every operation is one owner task, so a
     * writer that hands the whole map over needs no concurrent map and no lock. Bulk reads take a
     * copy on the owner; nothing else holds a reference to the backing map.
     */
    public static final class OwnedMap<K, V> extends java.util.AbstractMap<K, V> {
        // op codes for the owner-side switch: every public Map call becomes one hand-off, and an
        // explicit op keeps the hand-off call sites free of closures
        private static final int OP_GET = 0;
        private static final int OP_CONTAINS = 1;
        private static final int OP_SIZE = 2;
        private static final int OP_IS_EMPTY = 3;
        private static final int OP_ENTRY_SET = 4;
        private static final int OP_KEY_SET = 5;
        private static final int OP_VALUES = 6;
        private static final int OP_PUT = 7;
        private static final int OP_PUT_IF_ABSENT = 8;
        private static final int OP_REMOVE = 9;
        private static final int OP_REMOVE_PAIR = 10;
        private static final int OP_CLEAR = 11;
        private static final int OP_COMPUTE = 12;
        private static final int OP_COMPUTE_IF_ABSENT = 13;
        private static final int OP_COMPUTE_IF_PRESENT = 14;
        private static final int OP_GET_OR_DEFAULT = 15;

        private final Map<K, V> owner = new LinkedHashMap<K, V> ();

        private Object ownedApply (final int op, final Object key, final Object value, final Object fn) {
            return owned (new OwnedTask<Object> () {
                @Override Object run () { return OwnedMap.this.ownerApply (op, key, value, fn); }
            });
        }

        // runs on the state-owner thread only: `owner` is that thread's map
        @SuppressWarnings("unchecked")
        private Object ownerApply (int op, Object key, Object value, Object fn) {
            switch (op) {
                case OP_GET: return this.owner.get (key);
                case OP_GET_OR_DEFAULT: {
                    V present = this.owner.get (key);
                    return (present != null) ? present : value;
                }
                case OP_CONTAINS: return Boolean.valueOf (this.owner.containsKey (key));
                case OP_SIZE: return Integer.valueOf (this.owner.size ());
                case OP_IS_EMPTY: return Boolean.valueOf (this.owner.isEmpty ());
                case OP_ENTRY_SET: return java.util.Collections.unmodifiableMap (new LinkedHashMap<K, V> (this.owner)).entrySet ();
                case OP_KEY_SET: return java.util.Collections.unmodifiableMap (new LinkedHashMap<K, V> (this.owner)).keySet ();
                case OP_VALUES: return java.util.Collections.unmodifiableMap (new LinkedHashMap<K, V> (this.owner)).values ();
                case OP_PUT: return this.owner.put ((K) key, (V) value);
                case OP_PUT_IF_ABSENT: return this.owner.putIfAbsent ((K) key, (V) value);
                case OP_REMOVE: return this.owner.remove (key);
                case OP_REMOVE_PAIR: return Boolean.valueOf (this.owner.remove (key, value));
                case OP_CLEAR: this.owner.clear (); return null;
                case OP_COMPUTE: return this.owner.compute ((K) key, (java.util.function.BiFunction<? super K, ? super V, ? extends V>) fn);
                case OP_COMPUTE_IF_ABSENT: return this.owner.computeIfAbsent ((K) key, (java.util.function.Function<? super K, ? extends V>) fn);
                case OP_COMPUTE_IF_PRESENT: return this.owner.computeIfPresent ((K) key, (java.util.function.BiFunction<? super K, ? super V, ? extends V>) fn);
                default: throw new IllegalArgumentException ("unknown owned-map op: " + op);
            }
        }

        @Override public int size () { return ((Integer) this.ownedApply (OP_SIZE, null, null, null)).intValue (); }
        @Override public boolean isEmpty () { return Boolean.TRUE.equals (this.ownedApply (OP_IS_EMPTY, null, null, null)); }
        @Override public boolean containsKey (Object key) { return Boolean.TRUE.equals (this.ownedApply (OP_CONTAINS, key, null, null)); }
        @SuppressWarnings("unchecked")
        @Override public V get (Object key) { return (V) this.ownedApply (OP_GET, key, null, null); }
        @SuppressWarnings("unchecked")
        @Override public V getOrDefault (Object key, V fallback) { return (V) this.ownedApply (OP_GET_OR_DEFAULT, key, fallback, null); }
        @SuppressWarnings("unchecked")
        @Override public V put (K key, V value) { return (V) this.ownedApply (OP_PUT, key, value, null); }
        @SuppressWarnings("unchecked")
        @Override public V putIfAbsent (K key, V value) { return (V) this.ownedApply (OP_PUT_IF_ABSENT, key, value, null); }
        @SuppressWarnings("unchecked")
        @Override public V remove (Object key) { return (V) this.ownedApply (OP_REMOVE, key, null, null); }
        @Override public boolean remove (Object key, Object value) { return Boolean.TRUE.equals (this.ownedApply (OP_REMOVE_PAIR, key, value, null)); }
        @SuppressWarnings("unchecked")
        @Override public V compute (K key, java.util.function.BiFunction<? super K, ? super V, ? extends V> fn) { return (V) this.ownedApply (OP_COMPUTE, key, null, fn); }
        @SuppressWarnings("unchecked")
        @Override public V computeIfAbsent (K key, java.util.function.Function<? super K, ? extends V> fn) { return (V) this.ownedApply (OP_COMPUTE_IF_ABSENT, key, null, fn); }
        @SuppressWarnings("unchecked")
        @Override public V computeIfPresent (K key, java.util.function.BiFunction<? super K, ? super V, ? extends V> fn) { return (V) this.ownedApply (OP_COMPUTE_IF_PRESENT, key, null, fn); }
        @Override public void clear () { this.ownedApply (OP_CLEAR, null, null, null); }
        @SuppressWarnings("unchecked")
        @Override public java.util.Set<Map.Entry<K, V>> entrySet () { return (java.util.Set<Map.Entry<K, V>>) this.ownedApply (OP_ENTRY_SET, null, null, null); }
        @SuppressWarnings("unchecked")
        @Override public java.util.Set<K> keySet () { return (java.util.Set<K>) this.ownedApply (OP_KEY_SET, null, null, null); }
        @SuppressWarnings("unchecked")
        @Override public java.util.Collection<V> values () { return (java.util.Collection<V>) this.ownedApply (OP_VALUES, null, null, null); }
    }
    public boolean isSandboxModeEnabled = false;

    public volatile Map<String, Object> markets = null;
    public volatile Map<String, Object> currencies = new HashMap<String, Object>();
    public Map<String, Object> fees = new HashMap<String, Object>();
    public Map<String, Object> requiredCredentials = new HashMap<String, Object>();
    public Map<String, Object> timeframes = new HashMap<String, Object>();
    public double rateLimit;
    public double rollingWindowSize = 60000;
    public String rateLimiterAlgorithm = "leakyBucket";                        // 0.0 by default
    public Map<String, Object> exceptions = new HashMap<String, Object>();
    public Map<String, Object> urls = new HashMap<String, Object>();
    public Object precision = new HashMap<String, Object>();

    // Credentials
    public String secret;
    public String apiKey;
    public String password;
    public String uid;
    public String accountId;
    public int minFundingAddressLength = 1;
    public java.util.Map<String, Object> networkAliases = new java.util.HashMap<>(java.util.Map.of("ETH", "ERC20", "TRX", "TRC20", "BSC", "BEP20", "BSC20", "BEP20", "CRONOS", "CRC20", "ARB", "ARBITRUM", "ARBONE", "ARBITRUM", "ARBNOVA", "ARBITRUM_NOVA"));

    private static final SecureRandom secureRandom = new SecureRandom();

    // User agents map
    public Map<String, Object> userAgents = new HashMap<>() {
        {
            put("chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36");
            put("chrome39", "Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36");
            put("chrome100", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36");
        }
    };

    // More creds / networking
    public String twofa;
    public String privateKey;
    public String walletAddress;
    public Object token;
    public String login;
    public String proxy;
    public String agent;
    // public Object timeout = 10000;                         // Integer by autoboxing

    // Last responses — written and read on the request's own call chain (the caller sees the
    // value through the request future, not through the field), so no volatile publish is needed
    public Object last_response_headers;
    public Object last_request_headers;
    public Object last_json_response;
    public Object last_http_response;
    public Object last_request_body;
    public Object last_request_url;
    // fetch cache — owner-confined (see `owned`); addFetchCache/getFetchCache hand off
    private final java.util.ArrayDeque<Map<String, Object>> fetchHistoryCache = new java.util.ArrayDeque<>();
    public int fetchHistoryCacheSize = 0;

    public boolean returnResponseHeaders = false;
    public Map<String, Object> headers = new HashMap<>();
    public Object httpExceptions;

    public Object httpProxy = null;
    public Object httpsProxy = null;
    public Object http_proxy = null;
    public Object https_proxy = null;
    public Object socksProxy = null;
    public Object socks_proxy = null;
    public Object wsSocksProxy = null;
    public Object ws_socks_proxy = null;
    public Object wsProxy = null;
    public Object wssProxy = null;

    /** A user proxy callback: `(url, method, headers, body) -> proxy` (TS `this.proxyUrlCallback (url, method, headers, body)`). */
    @FunctionalInterface
    public interface ProxyCallback {
        Object call(Object url, Object method, Object headers, Object body);
    }

    /** An implicit-API endpoint passed by reference (TS `this[endpointMethod] (params)`). */
    @FunctionalInterface
    public interface ApiEndpoint {
        CompletableFuture<?> call(Object... optionalArgs);
    }

    /** A paginated method passed by reference (TS `this[method] (symbol, since, limit, params)`). */
    @FunctionalInterface
    public interface PagedEndpoint {
        CompletableFuture<?> call(String symbol, Long since, Long limit, Map<String, Object> params);
    }

    /** A paginated method with a timeframe passed by reference (TS `this[method] (symbol, timeframe, since, limit, params)`). */
    @FunctionalInterface
    public interface TimeframeEndpoint {
        CompletableFuture<?> call(String symbol, String timeframe, Long since, Long limit, Map<String, Object> params);
    }

    /** Cursor-paged methods passed by reference; S is the symbol slot's type (a String or a symbol list). */
    @FunctionalInterface
    public interface CursorEndpoint<S> {
        CompletableFuture<?> call(S symbol, Long since, Long limit, Map<String, Object> params);
    }

    @FunctionalInterface
    public interface CursorTimeframeEndpoint<S> {
        CompletableFuture<?> call(S symbol, String timeframe, Long since, Long limit, Map<String, Object> params);
    }

    @FunctionalInterface
    public interface CursorSymbolEndpoint<S> {
        CompletableFuture<?> call(S symbol, Map<String, Object> params);
    }

    public ProxyCallback httpsProxyCallback = null;
    public ProxyCallback https_proxy_callback = null;
    public ProxyCallback proxyUrlCallback = null;
    public ProxyCallback socksProxyCallback = null;
    public ProxyCallback socks_proxy_callback = null;
    public ProxyCallback httpProxyCallback = null;
    public ProxyCallback http_proxy_callback = null;
    public ProxyCallback proxy_url_callback = null;
    public Object proxyUrl = null;
    public Object proxy_url = null;
    public Object proxyUrlCallBack = null;

    // per-symbol ws caches: written by ws reader threads while user threads read them
    public Map<String, Object> tickers = new ConcurrentHashMap<>();
    public Map<String, Object> fundingRates = new ConcurrentHashMap<>();
    public Map<String, Object> bidsasks = new ConcurrentHashMap<>();
    public Map<String, Object> balance = new ConcurrentHashMap<>();
    public Object liquidations = null;   // ArrayCache, created by the first handler (TS: undefined)
    public Object myLiquidations = null;
    public Map<String, Object> trades = new ConcurrentHashMap<>();
    public Map<String, io.github.ccxt.ws.WsOrderBook> orderbooks = new ConcurrentHashMap<>();
    // symbol -> timeframe row; every row is a plain HashMap (rows keep null values like JS)
    public Map<String, Map<String, Object>> ohlcvs = new ConcurrentHashMap<>();
    public Map<String, Client> clients = new java.util.concurrent.ConcurrentHashMap<String, Client>();

    // regular maps / misc
    public Object transactions = new LinkedHashMap<String, Object>();
    public Object myTrades;          // left as Object to mirror the C# field
    public Object orders;
    public Object triggerOrders;
    public boolean newUpdates;
    public Object positions;
    public Map<String, io.github.ccxt.ws.ArrayCache> positionsByType = new ConcurrentHashMap<>();

    // properties that had { get; set; } in C#
    // public Object wssProxy = null;
    public Object wss_proxy = null;
    // public Object wsProxy = null;
    public Object ws_proxy = null;

    // to do avoid this dup
    // precisionConstants
    public static final int ROUND = 1;                // rounding mode
    public static final int TRUNCATE = 0;
    public static final int ROUND_UP = 2;
    public static final int ROUND_DOWN = 3;
    public static final int DECIMAL_PLACES = 2;       // digits counting mode
    public static final int SIGNIFICANT_DIGITS = 3;
    public static final int TICK_SIZE = 4;
    public static final int NO_PADDING = 5;           // zero-padding mode
    public static final int PAD_WITH_ZERO = 6;

    // public Object isSandboxModeEnabled = false;

    // RL related
    public Map<String, Object> tokenBucket = null;
    public Long MAX_VALUE = Long.MAX_VALUE;

    // Dictionary<string, object> streaming { get; set; } = new dict();
    private Map<String, Object> streaming = new LinkedHashMap<>();


    // --- Construtor -- //

    private void initExchange(Object userConfig) {
        Map<String, Object>  defaultConfig;

        if (userConfig != null) {
            defaultConfig = (Map<String, Object>) userConfig;
        } else {
            defaultConfig = new HashMap<String, Object>();
        }
        // Do not set java.net.preferIPv4Stack; JVM default dual-stack (no HE delay knob).
        this.initializeProperties(defaultConfig);
        this.initHttpClient();
        this.httpClientProxyFingerprint = currentProxyFingerprint();
        this.afterConstruct(defaultConfig);
        this.transformApiNew(this.api, new ArrayList<>());
    }

    // add to derived files constructor that calls base constructor with userConfig
    public BaseExchange (Object userConfig) {
        this.initExchange(userConfig);
    }

    public BaseExchange() {
        this.initExchange(null);
    }

    public void initializeProperties(Map<String, Object> userConfig) {

        var properties = this.describe();
        Map<String, Object> extendedProperties = this.deepExtend(properties, userConfig);

        this.version = SafeMethods.SafeStringTyped(extendedProperties, "version", "");

        // credentials init
        this.requiredCredentials = (Map<String, Object>) SafeMethods.SafeValue(extendedProperties, "requiredCredentials");
        this.apiKey        = SafeMethods.SafeStringTyped(extendedProperties, "apiKey");
        this.secret        = SafeMethods.SafeStringTyped(extendedProperties, "secret");
        this.password      = SafeMethods.SafeStringTyped(extendedProperties, "password");
        this.login         = SafeMethods.SafeStringTyped(extendedProperties, "login");
        this.twofa         = SafeMethods.SafeStringTyped(extendedProperties, "twofa");
        this.privateKey    = SafeMethods.SafeStringTyped(extendedProperties, "privateKey");
        this.walletAddress = SafeMethods.SafeStringTyped(extendedProperties, "walletAddress");
        this.token         = SafeMethods.SafeStringTyped(extendedProperties, "token");
        this.uid           = SafeMethods.SafeStringTyped(extendedProperties, "uid");
        this.accountId     = SafeMethods.SafeStringTyped(extendedProperties, "accountId");

        var userAgentRes = this.safeValue(extendedProperties, "userAgents", this.userAgents);
        this.userAgents = (Map<String, Object>) userAgentRes;
        this.userAgent  = SafeMethods.SafeStringTyped(extendedProperties, "userAgent", "");
        long timeoutTmp = SafeMethods.SafeIntegerTyped(extendedProperties, "timeout", 10000);
        this.timeout = (timeoutTmp != 0) ? timeoutTmp : 10000;

        this.id = SafeMethods.SafeStringTyped(extendedProperties, "id", "");

        Boolean aliasTmp = (Boolean) this.safeValue(extendedProperties, "alias", Boolean.FALSE);
        this.alias = (aliasTmp != null) ? aliasTmp : false;

        this.api       = (Map<String, Object>) this.safeValue(extendedProperties, "api");
        this.hostname  = SafeMethods.SafeStringTyped(extendedProperties, "hostname");
        this.urls      = (Map<String, Object>) this.safeValue(extendedProperties, "urls");
        this.limits    = (Map<String, Object>) this.safeValue(extendedProperties, "limits");
        this.streaming = (Map<String, Object>) this.safeValue(extendedProperties, "streaming");

        // handle options — one owner store: writers publish snapshots, readers never lock
        // (SharedStateRaceTest pins that contract).
        var extendedOptions = this.safeDict(extendedProperties, "options", null);
        Map<String, Object> initialOptions;
        if (extendedOptions != null) {
            extendedOptions = this.deepExtend(this.getDefaultOptions(), extendedOptions);
            initialOptions = (Map<String, Object>) extendedOptions;
        } else {
            initialOptions = (Map<String, Object>) this.getDefaultOptions();
        }
        // one hand-off fills the store; a null value means "not set" and is dropped
        this.options = SynchronizedOptions.of(initialOptions);

        Boolean verboseTmp = (Boolean) this.safeValue(extendedProperties, "verbose", Boolean.FALSE);
        this.verbose = (verboseTmp != null) ? verboseTmp : false;

        this.timeframes = (Map<String, Object>) this.safeValue(extendedProperties, "timeframes", new HashMap<String, Object>());
        this.fees       = (Map<String, Object>) this.safeValue(extendedProperties, "fees");
        this.has        = (Map<String, Object>) this.safeValue(extendedProperties, "has");
        this.httpExceptions = (Map<String, Object>) this.safeValue(extendedProperties, "httpExceptions");
        this.exceptions     = (Map<String, Object>) this.safeValue(extendedProperties, "exceptions");
        this.markets        = (Map<String, Object>) this.safeValue(extendedProperties, "markets");

        var propCurrencies = (Map<String, Object>) this.safeValue(extendedProperties, "currencies");
        if (propCurrencies != null && !propCurrencies.isEmpty()) {
            this.currencies = propCurrencies;
        }

        var rateLimitTmp = SafeMethods.SafeFloat(extendedProperties, "rateLimit", -1.0);
        this.rateLimit = (rateLimitTmp != null) ? rateLimitTmp : -1.0;

        this.rateLimiterAlgorithm = SafeMethods.SafeStringTyped(extendedProperties, "rateLimiterAlgorithm", this.rateLimiterAlgorithm);
        this.rollingWindowSize = SafeMethods.SafeIntegerTyped(extendedProperties, "rollingWindowSize", this.rollingWindowSize);


        this.status = (Map<String, Object>) this.safeValue(extendedProperties, "status");

        var precisionModeTmp = SafeMethods.SafeIntegerTyped(extendedProperties, "precisionMode", this.precisionMode);
        if (precisionModeTmp != 0) {
            this.precisionMode = (int) precisionModeTmp;
        }

        var paddingModeOp = SafeMethods.SafeIntegerTyped(extendedProperties, "paddingMode", this.paddingMode);
        if (paddingModeOp != 0) {
            this.paddingMode = paddingModeOp;
        }

        this.commonCurrencies = (Map<String, Object>) this.safeValue(extendedProperties, "commonCurrencies");

        Boolean subVal = this.safeBool(extendedProperties, "substituteCommonCurrencyCodes", true);
        this.substituteCommonCurrencyCodes = (subVal != null) ? subVal : true;

        // this.name       = SafeMethods.SafeStringTyped(extendedProperties, "name", "");
        this.httpsProxy = SafeMethods.SafeString(extendedProperties, "httpsProxy");
        this.httpProxy  = SafeMethods.SafeString(extendedProperties, "httpProxy");
        this.proxyUrl   = SafeMethods.SafeString(extendedProperties, "proxyUrl");

        // TS default for newUpdates is `true` (Exchange.ts:414, and the
        // constructor's `... !== undefined ? ... : true` ternary). Passing
        // `false` as the safeValue fallback made Java effectively default
        // to false — `if (this.newUpdates) return filterByArrayTickers(...)`
        // never fired, so watchTickers returned the unfiltered live map
        // and tests received "any" ticker instead of the requested symbol.
        Boolean newUpdatesTmp = (Boolean) SafeMethods.SafeValue(extendedProperties, "newUpdates", true);
        this.newUpdates = (newUpdatesTmp != null) ? newUpdatesTmp : true;
        Object validateServerSslTmp = SafeMethods.SafeValue(extendedProperties, "validateServerSsl", true);
        this.validateServerSsl = !(validateServerSslTmp instanceof Boolean) || (Boolean) validateServerSslTmp;

        this.accounts = (List<Object>) this.safeValue(extendedProperties, "accounts");
        this.features = (Map<String, Object>) this.safeValue(extendedProperties, "features", this.features);
        Boolean returnHeadersTmp = (Boolean) this.safeValue(extendedProperties, "returnResponseHeaders", Boolean.FALSE);
        this.returnResponseHeaders = (returnHeadersTmp != null) ? returnHeadersTmp : false;
    }

    private void transformApiNew(Map<String, Object> api, List<String> paths) {
        if (api == null) {
            return;
        }

        if (paths == null) {
            paths = new ArrayList<>();
        }

        List<String> keyList = new ArrayList<>(api.keySet());

        for (String key : keyList) {
            Object value = api.get(key);

            if (isHttpMethod(key)) {
                Map<String, Object> dictValue = null;
                List<String> endpoints = null;

                if (value instanceof Map) {
                    dictValue = (Map<String, Object>) value;
                    endpoints = new ArrayList<>(dictValue.keySet());
                } else if (value instanceof List) {
                    // when endpoints are a list of strings
                    endpoints = new ArrayList<>();
                    List<?> listValue = (List<?>) value;
                    for (Object item : listValue) {
                        endpoints.add(String.valueOf(item));
                    }
                }

                if (endpoints == null) {
                    continue;
                }

                for (String endpoint : endpoints) {
                    double cost = 1.0;

                    if (dictValue != null) {
                        Object config = dictValue.get(endpoint);

                        if (config instanceof Map) {
                            Map<String, Object> dictConfig = (Map<String, Object>) config;
                            Object rl = dictConfig.get("cost");
                            if (rl != null) {
                                cost = toDoubleSafe(rl, 1.0);
                            }
                        } else {
                            try {
                                if (config != null) {
                                    cost = toDoubleSafe(config, 1.0);
                                }
                            } catch (Exception ignored) {
                            }
                        }
                    }

                    // split endpoint by non-alphanumeric chars
                    String[] result = endpoint.split("[^a-zA-Z0-9]+");

                    // create unified endpoint name
                    List<String> pathParts = new ArrayList<>();
                    pathParts.addAll(paths);
                    pathParts.add(key);
                    for (String part : result) {
                        if (part != null && !part.isEmpty()) {
                            pathParts.add(part);
                        }
                    }

                    if (pathParts.isEmpty()) {
                        continue; // defensive, should not happen
                    }

                    List<String> completePaths = new ArrayList<>();
                    for (String part : pathParts) {
                        if (part.isEmpty()) continue;
                        String normalized = part.substring(0, 1).toUpperCase() +
                                            (part.length() > 1 ? part.substring(1) : "");
                        completePaths.add(normalized);
                    }

                    StringBuilder sb = new StringBuilder();
                    for (String cp : completePaths) {
                        sb.append(cp);
                    }
                    String path = sb.toString();
                    // lowercase first letter
                    path = path.substring(0, 1).toLowerCase() + path.substring(1);

                    List<String> apiObj = new ArrayList<>(paths);

                    Map<String, Object> entry = new HashMap<>();
                    entry.put("method", key.toUpperCase());
                    entry.put("path", endpoint);
                    entry.put("api", apiObj);
                    entry.put("cost", cost);

                    this.transformedApi.put(path, entry);
                }

            } else {
                if (value instanceof Map) {
                    List<String> newPaths = new ArrayList<>(paths);
                    newPaths.add(key);
                    transformApiNew((Map<String, Object>) value, newPaths);
                }
            }
        }
    }


    public static BaseExchange dynamicallyCreateInstance(String className, Object args) {
        return dynamicallyCreateInstance(className, args, false);
    }

    public static BaseExchange dynamicallyCreateInstance(String className, Object args, Boolean isWs) {
        return dynamicallyCreateInstance(className, args, isWs != null && isWs.booleanValue());
    }

    private double toDoubleSafe(Object val, double defaultValue) {
        if (val == null) {
            return defaultValue;
        }
        if (val instanceof Number) {
            return ((Number) val).doubleValue();
        }
        try {
            return Double.parseDouble(val.toString());
        } catch (Exception e) {
            return defaultValue;
        }
    }
    // --- getters / setters to emulate C# auto-properties ---
    public Object getWssProxy() {
        return wssProxy;
    }

    public void setWssProxy(Object v) {
        this.wssProxy = v;
    }

    public Object getWss_proxy() {
        return wss_proxy;
    }

    public void setWss_proxy(Object v) {
        this.wss_proxy = v;
    }

    public void addFetchCache(Object data) {
        @SuppressWarnings("unchecked")
        final Map<String, Object> mapData = (Map<String, Object>) data;
        // the cache and its size knob are owner state: the write is handed over, the entry is
        // dropped oldest-first so the store never holds more than fetchHistoryCacheSize entries
        owned (new OwnedTask<Object> () {
            @Override Object run () {
                if (BaseExchange.this.fetchHistoryCacheSize <= 0) {
                    return null;
                }
                while (BaseExchange.this.fetchHistoryCache.size () >= BaseExchange.this.fetchHistoryCacheSize) {
                    BaseExchange.this.fetchHistoryCache.poll ();
                }
                BaseExchange.this.fetchHistoryCache.offer (mapData);
                return null;
            }
        });
    }

    public List<Map<String, Object>> getFetchCache() {
        return owned (new OwnedTask<List<Map<String, Object>>> () {
            @Override List<Map<String, Object>> run () {
                return new ArrayList<Map<String, Object>> (BaseExchange.this.fetchHistoryCache);
            }
        });
    }

    // === HELPERS === //
// =======================
// Crypto
// =======================

    public String sha1() {  return "sha1"; }
    public String sha256() {  return "sha256"; }
    public String sha384() {return "sha384"; }
    public String sha512() {return "sha512"; }
    public String md5() {return "md5"; }
    public String ed25519() {return "ed25519"; }
    public String keccak() {return "keccak"; }
    public String secp256k1() {return "secp256k1"; }
    public String p256() {return "p256"; }

    public String hmac(Object payload, Object secret) {
        return Crypto.Hmac(payload, secret, null, null);
    }

    public String hmac(Object payload, Object secret, Object algo) {
        return Crypto.Hmac(payload, secret, algo, null);
    }

    public String hmac(Object payload, Object secret, Object algo, Object encoding) {
        return Crypto.Hmac(payload, secret, algo, (String) encoding);
    }

    public String hash(Object payload, Object algo) {
        return Crypto.HashHex(payload, algo);
    }

    public byte[] hashBinary(Object payload, Object algo) {
        return Crypto.HashBinary(payload, algo);
    }

    public Object hash(Object payload, Object algo, Object output) {
        return Crypto.Hash(payload, algo, output);
    }

    public String rsa(Object payload, Object publicKey, Object algo) {
        return Crypto.Rsa(payload, publicKey, algo);
    }

    public String rsa(Object payload, Object publicKey, Object algo, Object padding) {
        return Crypto.Rsa(payload, publicKey, algo, padding);
    }

    public byte[] decryptPrivateKey(Object encryptionPrivKey, Object encryptionSecret) {
        return Crypto.decryptPrivateKey(encryptionPrivKey, encryptionSecret);
    }

    // ------------------------------------------------------------------------
    // file io (read-only in java, same whitelist as the other ports):
    // only files with whitelisted extensions (.ccxtfile, .pem) can be accessed

    public String getTempDir() {
        String tmp = java.nio.file.Paths.get(System.getProperty("java.io.tmpdir")).toAbsolutePath().normalize().toString();
        return tmp.endsWith(java.io.File.separator) ? tmp : tmp + java.io.File.separator;
    }

    public String ensureWhitelistedFile(Object filePath) {
        String resolved = java.nio.file.Paths.get((String) filePath).toAbsolutePath().normalize().toString();
        String[] exts = { "ccxtfile", "pem", "wasm" };
        for (String ext : exts) {
            if (resolved.endsWith("." + ext)) {
                return resolved;
            }
        }
        throw new IllegalArgumentException("invalid file path: " + filePath + ", allowed extensions are: " + String.join(" | ", exts));
    }

    // file io is synchronous in java, nothing to load before the first readFile call
    public CompletableFuture<Object> initFileSystem() {
        return CompletableFuture.completedFuture(null);
    }

    public String readFile(Object filePath) {
        String resolved = this.ensureWhitelistedFile(filePath);
        try {
            return new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(resolved)), StandardCharsets.UTF_8);
        } catch (java.io.IOException e) {
            throw new IllegalArgumentException("File not found: " + filePath, e);
        }
    }

    public String eddsa(Object payload, Object secret, Object algo) {
        return Crypto.Eddsa(payload, secret, algo);
    }

    public String jwt(Object data, Object secret, Object hash, boolean isRsa, Object options2) {
        return Crypto.Jwt(data, secret, hash, isRsa, (Map<String, Object>)options2);
    }

    public String jwt(Object data, Object secret, Object hash) {
        return Crypto.Jwt(data, secret, hash, false, new HashMap<String, Object> ());
    }

    public String jwt(Object data, Object secret, Object hash, boolean isRsa) {
        return Crypto.Jwt(data, secret, hash, isRsa, new HashMap<String, Object> ());
    }

    public static Map<String, Object> ecdsa(Object request, Object secret, Object curve, Object hash) {
        return Crypto.Ecdsa(request, secret, curve, hash);
    }

    private static int[] crc32Table = null;

    public Long crc32(String str, boolean signed) {
        if (crc32Table == null) {
            String tableStr = "00000000 77073096 EE0E612C 990951BA 076DC419 706AF48F E963A535 9E6495A3 0EDB8832 79DCB8A4 E0D5E91E 97D2D988 09B64C2B 7EB17CBD E7B82D07 90BF1D91 "
                + "1DB71064 6AB020F2 F3B97148 84BE41DE 1ADAD47D 6DDDE4EB F4D4B551 83D385C7 136C9856 646BA8C0 FD62F97A 8A65C9EC 14015C4F 63066CD9 FA0F3D63 8D080DF5 "
                + "3B6E20C8 4C69105E D56041E4 A2677172 3C03E4D1 4B04D447 D20D85FD A50AB56B 35B5A8FA 42B2986C DBBBC9D6 ACBCF940 32D86CE3 45DF5C75 DCD60DCF ABD13D59 "
                + "26D930AC 51DE003A C8D75180 BFD06116 21B4F4B5 56B3C423 CFBA9599 B8BDA50F 2802B89E 5F058808 C60CD9B2 B10BE924 2F6F7C87 58684C11 C1611DAB B6662D3D "
                + "76DC4190 01DB7106 98D220BC EFD5102A 71B18589 06B6B51F 9FBFE4A5 E8B8D433 7807C9A2 0F00F934 9609A88E E10E9818 7F6A0DBB 086D3D2D 91646C97 E6635C01 "
                + "6B6B51F4 1C6C6162 856530D8 F262004E 6C0695ED 1B01A57B 8208F4C1 F50FC457 65B0D9C6 12B7E950 8BBEB8EA FCB9887C 62DD1DDF 15DA2D49 8CD37CF3 FBD44C65 "
                + "4DB26158 3AB551CE A3BC0074 D4BB30E2 4ADFA541 3DD895D7 A4D1C46D D3D6F4FB 4369E96A 346ED9FC AD678846 DA60B8D0 44042D73 33031DE5 AA0A4C5F DD0D7CC9 "
                + "5005713C 270241AA BE0B1010 C90C2086 5768B525 206F85B3 B966D409 CE61E49F 5EDEF90E 29D9C998 B0D09822 C7D7A8B4 59B33D17 2EB40D81 B7BD5C3B C0BA6CAD "
                + "EDB88320 9ABFB3B6 03B6E20C 74B1D29A EAD54739 9DD277AF 04DB2615 73DC1683 E3630B12 94643B84 0D6D6A3E 7A6A5AA8 E40ECF0B 9309FF9D 0A00AE27 7D079EB1 "
                + "F00F9344 8708A3D2 1E01F268 6906C2FE F762575D 806567CB 196C3671 6E6B06E7 FED41B76 89D32BE0 10DA7A5A 67DD4ACC F9B9DF6F 8EBEEFF9 17B7BE43 60B08ED5 "
                + "D6D6A3E8 A1D1937E 38D8C2C4 4FDFF252 D1BB67F1 A6BC5767 3FB506DD 48B2364B D80D2BDA AF0A1B4C 36034AF6 41047A60 DF60EFC3 A867DF55 316E8EEF 4669BE79 "
                + "CB61B38C BC66831A 256FD2A0 5268E236 CC0C7795 BB0B4703 220216B9 5505262F C5BA3BBE B2BD0B28 2BB45A92 5CB36A04 C2D7FFA7 B5D0CF31 2CD99E8B 5BDEAE1D "
                + "9B64C2B0 EC63F226 756AA39C 026D930A 9C0906A9 EB0E363F 72076785 05005713 95BF4A82 E2B87A14 7BB12BAE 0CB61B38 92D28E9B E5D5BE0D 7CDCEFB7 0BDBDF21 "
                + "86D3D2D4 F1D4E242 68DDB3F8 1FDA836E 81BE16CD F6B9265B 6FB077E1 18B74777 88085AE6 FF0F6A70 66063BCA 11010B5C 8F659EFF F862AE69 616BFFD3 166CCF45 "
                + "A00AE278 D70DD2EE 4E048354 3903B3C2 A7672661 D06016F7 4969474D 3E6E77DB AED16A4A D9D65ADC 40DF0B66 37D83BF0 A9BCAE53 DEBB9EC5 47B2CF7F 30B5FFE9 "
                + "BDBDF21C CABAC28A 53B39330 24B4A3A6 BAD03605 CDD70693 54DE5729 23D967BF B3667A2E C4614AB8 5D681B02 2A6F2B94 B40BBE37 C30C8EA1 5A05DF1B 2D02EF8D";
            String[] parts = tableStr.split(" ");
            crc32Table = new int[parts.length];
            for (int i = 0; i < parts.length; i++) {
                crc32Table[i] = (int) Long.parseLong(parts[i], 16);
            }
        }
        String s = str;
        int crc = -1;
        for (int i = 0; i < s.length(); i++) {
            crc = (crc >>> 8) ^ crc32Table[(crc ^ s.charAt(i)) & 0xFF];
        }
        long unsigned = ((long)(crc ^ (-1))) & 0xFFFFFFFFL;
        if (signed && unsigned >= 0x80000000L) {
            return unsigned - 0x100000000L;
        }
        return unsigned;
    }

    // =======================
    // Encode
    // =======================

    public byte[] binaryConcat(Object... parts) {
        return Encode.binaryConcat(parts);
    }

    public static byte[] base64ToBinary(Object s) {
        return Encode.base64ToBinary(s);
    }

    public String urlencodeBase64(Object s) {
        return Encode.urlencodeBase64(s);
    }

    public static String binaryToBase16(Object buff2) {
        return Encode.binaryToBase16(buff2);
    }

    public String binaryToString(Object buff) {
        // utf-8 decode of a byte array, mirrors TS binaryToString and the C# base
        return new String((byte[]) buff, java.nio.charset.StandardCharsets.UTF_8);
    }

    public static String binaryToBase64(Object buff) {
        return Encode.binaryToBase64((byte[]) buff);
    }

    public static byte[] base58ToBinary(Object pt) {
        return Encode.Base58ToBinary(pt);
    }

    public void Print(Object s) {
        System.out.println(s);
    }

    public byte[] encode (Object s) {
        // encode() turns a string into its UTF-8 byte representation (matches the JS Uint8Array
        // contract). hash()/hmac() accept either bytes or a string, but binaryToBase16() and the
        // EIP-712 encoders require real bytes, so returning the string unchanged was wrong.
        if (s instanceof byte[]) {
            return (byte[]) s;
        }
        return s.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    public String urlencode(Object obj, boolean... sortParams) {
        return Encode.urlencode(obj, sortParams);
    }

    public String urlencodeWithArrayRepeat(Object obj) {
        return Encode.urlencodeWithArrayRepeat(obj);
    }

    public String encodeURIComponent(Object s) {
        return Encode.encodeURIComponent(s);
    }

    public String urlencodeNested(Object parameters) {
        return Encode.urlencodeNested(parameters);
    }

    public String stringToBase64(Object s) {
        return Encode.StringToBase64(s);
    }

    public String rawencode(Object parameters) {
        return Encode.rawencode(parameters, false);
    }

    public String rawencode(Object parameters, Object sort) {
        return Encode.rawencode(parameters, sort);
    }

    public String intToBase16(Object number) {
        return Encode.intToBase16(number);
    }

    public byte[] base16ToBinary(Object str2) {
        return Encode.base16ToBinary(str2);
    }

    public Object numberToBE(Object n2, Object size2) {
        return Encode.numberToBE(n2, size2);
    }

    public String remove0xPrefix(Object str2) {
        return Encode.remove0xPrefix(str2);
    }

    public byte[] binaryConcatArray(Object arrays2) {
        return Encode.binaryConcatArray(arrays2);
    }

    public String exceptionMessage(Object exc, Object includeStackArg) {
        boolean includeStack = !Boolean.FALSE.equals(includeStackArg);
        if (exc instanceof Throwable t) {
            // Walk the cause chain and include each level's class+message. Without
            // this, reflection-driven failures show as bare "InvocationTargetException"
            // and the real exchange/parser error is hidden one or two `getCause()` levels
            // deep — which made bitmex, deribit, etc. unfixable from logs alone.
            StringBuilder sb = new StringBuilder();
            Throwable cur = t;
            int depth = 0;
            while (cur != null && depth < 5) {
                if (depth > 0) sb.append(" → caused by: ");
                sb.append("[").append(cur.getClass().getSimpleName()).append("] ");
                sb.append(includeStack ? cur.toString() : cur.getMessage());
                cur = cur.getCause();
                depth++;
            }
            String message = sb.toString();
            int length = Math.min(100000, message.length());
            return message.substring(0, length);
        }
        return String.valueOf(exc);
    }

    public boolean isDictionary(Object value)
    {
        return value instanceof java.util.Map;
    }

    public String ethGetAddressFromPrivateKey(Object privateKey) {
        try {
            String cleanKey = this.remove0xPrefix(privateKey);
            java.math.BigInteger privKeyBigInt = new java.math.BigInteger(cleanKey, 16);
            return "0x" + Crypto.secp256k1EthAddress(privKeyBigInt);
        } catch (Exception e) {
            throw new RuntimeException("ethGetAddressFromPrivateKey failed: " + e.getMessage(), e);
        }
    }

    // =======================
    // Functions
    // =======================
    public boolean isHttpMethod(Object method) {
        return io.github.ccxt.base.Functions.isHttpMethod(
                method == null ? null : String.valueOf(method)
        );
    }

    public java.util.Map<String, Object> keysort(Object parameters) {
        return io.github.ccxt.base.Functions.keysort(parameters);
    }

    public java.util.List<String> sort(Object inputList) {
        return io.github.ccxt.base.Functions.sort(inputList);
    }

    // omit overloads
    public Object omit(Object a, Object... keys) {
        return io.github.ccxt.base.Functions.omit(a, keys);
    }

    public Object omit(Object a, Object key) {
        return io.github.ccxt.base.Functions.omit(a, key);
    }

    // a Map source always yields a fresh Map (or null); List/Object sources keep the Object overloads
    public java.util.Map<String, Object> omit(java.util.Map<String, Object> a, String key) {
        return io.github.ccxt.base.Functions.omitMap(a, java.util.Collections.singletonList(key));
    }

    public java.util.Map<String, Object> omit(java.util.Map<String, Object> a, Object keys) {
        return io.github.ccxt.base.Functions.omitMap(a, keys);
    }

    public java.util.Map<String, Object> omit(java.util.Map<String, Object> a, Object... keys) {
        return io.github.ccxt.base.Functions.omitMap(a, java.util.Arrays.asList(keys));
    }

    public java.util.Map<String, Object> omitN(Object a, java.util.List<Object> keys) {
        return io.github.ccxt.base.Functions.omitN(a, keys);
    }

    public <T> java.util.List<T> toArray(Object a) {
        return io.github.ccxt.base.Functions.toArray(a);
    }

    public java.util.List<Object> arrayConcat(Object a, Object b) {
        return io.github.ccxt.base.Functions.arrayConcat(a, b);
    }

    public java.util.List<Object> aggregate(Object bidasks) {
        return io.github.ccxt.base.Functions.aggregate(bidasks);
    }

    public String uuidv1() {
        return io.github.ccxt.base.Functions.uuidv1();
    }

    public String uuid16() {
        return io.github.ccxt.base.Functions.uuid16();
    }

    public String uuid5() {
        throw new RuntimeException("Not implemented");
    }

    public String uuid5(Object a) {
        throw new RuntimeException("Not implemented");
    }

    public String uuid5(Object a, Object b) {
        throw new RuntimeException("Not implemented");
    }

    public java.util.List<Object> extractParams(Object str) {
        return io.github.ccxt.base.Functions.extractParams(str);
    }

    public boolean isJsonEncodedObject(Object str) {
        return io.github.ccxt.base.Functions.isJsonEncodedObject(str);
    }

    public String json(Object obj) {
        return io.github.ccxt.base.Functions.json(obj);
    }

    // keep both casings since both exist
    public String Json(Object obj) {
        return io.github.ccxt.base.Functions.Json(obj);
    }

    public Object ordered(Object ob) {
        return io.github.ccxt.base.Functions.ordered(ob);
    }

    // =======================
    // Generic
    // =======================
    // sortBy / sortBy2
    public <T> java.util.List<T> sortBy(Object array, Object value1) {
        return io.github.ccxt.base.Generic.sortBy(array, value1, null, null);
    }

    public <T> java.util.List<T> sortBy(Object array, Object value1, Object desc) {
        return io.github.ccxt.base.Generic.sortBy(array, value1, desc, null);
    }

    public <T> java.util.List<T> sortBy(Object array, Object value1, Object desc, Object defaultValue) {
        return io.github.ccxt.base.Generic.sortBy(array, value1, desc, defaultValue);
    }

    public <T> java.util.List<T> sortBy2(Object array, Object key1, Object key2, Object desc) {
        return io.github.ccxt.base.Generic.sortBy2(array, key1, key2, desc);
    }

    public <T> java.util.List<T> sortBy2(Object array, Object key1, Object key2) {
        return this.sortBy2(array, key1, key2, null);
    }

    // filterBy
    public <T> java.util.List<T> filterBy(Object aa, Object key, Object value) {
        return io.github.ccxt.base.Generic.filterBy(aa, key, value);
    }

    // extend (shallow merge)
    public java.util.Map<String, Object> extend(Object aa, Object bb) {
        return io.github.ccxt.base.Generic.extend(aa, bb);
    }

    // deepExtend
    public java.util.Map<String, Object> deepExtend(Object... objs) {
        return io.github.ccxt.base.Generic.deepExtend(objs);
    }

    public java.util.Map<String, Object> extend(Object... objs) {
        return io.github.ccxt.base.Generic.deepExtend(objs);
    }

    // inArray
    public boolean inArray(Object elem, Object list2) {
        return io.github.ccxt.base.Generic.inArray(elem, list2);
    }

    // indexBy
    public java.util.Map<String, Object> indexBy(Object a, Object key) {
        return io.github.ccxt.base.Generic.indexBy(a, key);
    }

    // groupBy
    public java.util.Map<String, Object> groupBy(Object trades, Object key) {
        return io.github.ccxt.base.Generic.groupBy(trades, key);
    }

    // omitZero
    public Object omitZero(Object value) {
        return io.github.ccxt.base.Generic.omitZero(value);
    }

    // a String input comes back unchanged or null
    public String omitZero(String value) {
        return (String) io.github.ccxt.base.Generic.omitZero(value);
    }

    // sum (both overloads)
    public Number sum(Object... args) {
        return io.github.ccxt.base.Generic.sum(args);
    }

    public Number sum(Object a, Object b) {
        return io.github.ccxt.base.Generic.sum(a, b);
    }

    // two Long operands: Generic.sum maps null to 0 and boxes the (always whole) double sum as Long
    public Long sum(Long a, Long b) {
        return (Long) io.github.ccxt.base.Generic.sum(a, b);
    }

    public Long sum(Long a, int b) {
        return sum(a, Long.valueOf(b));
    }

    // =======================
    // Number
    // =======================
    public String decimalToPrecision(Object x, Object roundingMode, Object numPrecisionDigits) {
        return this.decimalToPrecision(x, roundingMode, numPrecisionDigits, DECIMAL_PLACES, NO_PADDING);
    }

    public String decimalToPrecision(Object x, Object roundingMode, Object numPrecisionDigits, Object countMode) {
        return this.decimalToPrecision(x, roundingMode, numPrecisionDigits, countMode, NO_PADDING);
    }

    public String decimalToPrecision(Object x, Object roundingMode2, Object numPrecisionDigits2, Object countmode2, Object paddingMode) {
        int countMode = (countmode2 == null) ? DECIMAL_PLACES : numberToInt(countmode2);
        int roundingMode = numberToInt(roundingMode2);
        int padMode = (paddingMode == null) ? NO_PADDING : numberToInt(paddingMode);

        double numPrecisionDigits = numberToDouble(numPrecisionDigits2);

        if (countMode == TICK_SIZE) {
            if (numPrecisionDigits <= 0) {
                throw new IllegalArgumentException("TICK_SIZE cant be used with negative or zero numPrecisionDigits");
            }
        }

        double parsedX = numberToDouble(x);
        return decimalToPrecisionImpl(parsedX, x, roundingMode, numPrecisionDigits, countMode, padMode);
    }

    private static String decimalToPrecisionImpl(double parsedX, Object rawX, int roundingMode, double numPrecisionDigits, int countMode, int padMode) {
        if (numPrecisionDigits < 0) {
            double toNearest = Math.pow(10, Math.abs((int) (-numPrecisionDigits)));
            if (roundingMode == ROUND) {
                String res = decimalToPrecisionImpl(parsedX / toNearest, null, ROUND, 0, DECIMAL_PLACES, padMode);
                double r = Double.parseDouble(res);
                return doubleToPlain(toNearest * r);
            }
            if (roundingMode == TRUNCATE) {
                double v = parsedX - (parsedX % toNearest);
                return doubleToPlain(v);
            }
        }

        if (countMode == TICK_SIZE) {
            int newNumPrecisionDigits = tickPrecision(numPrecisionDigits);
            if (newNumPrecisionDigits < 0) {
                String precisionDigitsString = decimalToPrecisionImpl(numPrecisionDigits, null, ROUND, 22, DECIMAL_PLACES, NO_PADDING);
                newNumPrecisionDigits = precisionFromStringImpl(precisionDigitsString);
            }

            if (roundingMode == TRUNCATE) {
                String xStr = doubleToPlain(parsedX);
                String truncatedX = truncateToString(xStr, Math.max(0, newNumPrecisionDigits));
                parsedX = Double.parseDouble(truncatedX);

                double scale = Math.pow(10, newNumPrecisionDigits);
                long xScaled = Math.round(parsedX * scale);
                long tickScaled = Math.round(numPrecisionDigits * scale);
                long ticks = (long) ((double) xScaled / (double) tickScaled);
                parsedX = (ticks * (double) tickScaled) / scale;

                if (padMode == NO_PADDING) {
                    String result = String.format(Locale.ROOT, "%." + newNumPrecisionDigits + "f", parsedX);
                    return stripTrailingZeros(result);
                }
                return decimalToPrecisionImpl(parsedX, null, ROUND, newNumPrecisionDigits, DECIMAL_PLACES, padMode);
            }

            double missing = parsedX % numPrecisionDigits;
            missing = Double.parseDouble(decimalToPrecisionImpl(missing, null, ROUND, 8, DECIMAL_PLACES, NO_PADDING));
            String fpError = decimalToPrecisionImpl(missing / numPrecisionDigits, null, ROUND, Math.max(newNumPrecisionDigits, 8), DECIMAL_PLACES, NO_PADDING);
            int fpErrorResult = precisionFromStringImpl(fpError);

            if (fpErrorResult != 0) {
                if (roundingMode == ROUND) {
                    if (parsedX > 0) {
                        if (missing >= numPrecisionDigits / 2) {
                            parsedX = parsedX - missing + numPrecisionDigits;
                        } else {
                            parsedX = parsedX - missing;
                        }
                    } else {
                        if (missing >= numPrecisionDigits / 2) {
                            parsedX = parsedX - missing;
                        } else {
                            parsedX = parsedX - missing - numPrecisionDigits;
                        }
                    }
                } else if (roundingMode == TRUNCATE) {
                    parsedX = parsedX - missing;
                }
            }
            return decimalToPrecisionImpl(parsedX, null, ROUND, newNumPrecisionDigits, DECIMAL_PLACES, padMode);
        }

        String str = (rawX == null) ? doubleToPlain(parsedX) : numberToStringImpl(rawX);
        if (str == null) return null;

        boolean isNegative = str.charAt(0) == '-';
        int strStart = isNegative ? 1 : 0;
        int strEnd = str.length();

        int strDot = str.indexOf('.');
        boolean hasDot = (strDot >= 0);
        if (!hasDot) strDot = strEnd;

        final int MINUS = 45;
        final int DOT = 46;
        final int ZERO = 48;
        final int ONE = ZERO + 1;
        final int FIVE = ZERO + 5;
        final int NINE = ZERO + 9;

        int arraySize = (strEnd - strStart) + (hasDot ? 0 : 1);
        byte[] chars = new byte[arraySize];
        chars[0] = ZERO;

        int afterDot = arraySize;
        int digitsStart = -1;
        int digitsEnd = -1;

        for (int i = 1, j = strStart; j < strEnd; i++, j++) {
            char value = str.charAt(j);
            int c = (int) value;
            if ((c >= ZERO) && (c <= NINE)) {
                chars[i] = (byte) c;
                if ((c != ZERO) && (digitsStart < 0)) {
                    digitsStart = i;
                }
            } else if (c == DOT) {
                afterDot = i--;
            } else {
                throw new IllegalArgumentException(str + ": invalid number (contains an illegal character '" + value + "')");
            }
        }
        if (digitsStart < 0) digitsStart = 1;

        int precisionStart = (countMode == DECIMAL_PLACES) ? afterDot : digitsStart;
        int precisionEnd = precisionStart + (int) Math.round(numPrecisionDigits);

        boolean allZeros = true;
        boolean signNeeded = isNegative;

        double cutoff = precisionStart + numPrecisionDigits;
        int cut = Integer.MAX_VALUE;
        if (cutoff <= 0) {
            cut = 0;
        } else if (cutoff <= arraySize) {
            cut = (int) Math.ceil(cutoff);
        }
        int i = arraySize - 1;
        int memo = 0;
        int from = (cut < 1) ? 1 : cut;
        if (from <= i) {
            if ((roundingMode == ROUND) && (chars[from] >= FIVE)) memo = 1;
            Arrays.fill(chars, from, arraySize, (byte) ZERO);
            i = from - 1;
        }
        for (; i >= 0; i--) {
            int c = chars[i];
            if (i != 0) {
                c += memo;
                if (c > NINE) {
                    c = ZERO;
                    memo = 1;
                } else {
                    memo = 0;
                }
            } else if (memo != 0) {
                c = ONE;
            }
            chars[i] = (byte) c;
            if (c != ZERO) {
                allZeros = false;
                digitsStart = i;
                digitsEnd = (digitsEnd < 0) ? (i + 1) : digitsEnd;
            }
        }

        if (countMode == SIGNIFICANT_DIGITS) {
            precisionStart = digitsStart;
            precisionEnd = precisionStart + (int) Math.round(numPrecisionDigits);
        }
        if (allZeros) {
            signNeeded = false;
        }

        int readStart = ((digitsStart >= afterDot) || allZeros) ? (afterDot - 1) : digitsStart;
        int readEnd = (digitsEnd < afterDot) ? (afterDot) : digitsEnd;

        int nSign = (signNeeded ? 1 : 0);
        int nBeforeDot = (nSign + (afterDot - readStart));
        int nAfterDot = Math.max(readEnd - afterDot, 0);
        int actualLength = (readEnd - readStart);
        int desiredLength = (padMode == NO_PADDING) ? (actualLength) : (precisionEnd - readStart);
        int pad = Math.max(desiredLength - actualLength, 0);
        int padStart = (nBeforeDot + 1 + nAfterDot);
        int padEnd = (padStart + pad);
        boolean isInteger = (nAfterDot + pad) == 0;

        int outLen = (nBeforeDot + (isInteger ? 0 : 1) + nAfterDot + pad);
        byte[] outArray = new byte[outLen];

        if (signNeeded) outArray[0] = MINUS;
        System.arraycopy(chars, readStart, outArray, nSign, nBeforeDot - nSign);
        if (!isInteger) {
            outArray[nBeforeDot] = DOT;
            System.arraycopy(chars, afterDot, outArray, nBeforeDot + 1, nAfterDot);
            Arrays.fill(outArray, padStart, padEnd, (byte) ZERO);
        }
        return new String(outArray, StandardCharsets.ISO_8859_1);
    }

    public int precisionFromString(Object value2) {
        if (value2 == null) return 0;
        String value = (value2 instanceof String) ? (String) value2 : String.valueOf(value2);
        return precisionFromStringImpl(value);
    }

    private static int precisionFromStringImpl(String value) {
        if (value == null) return 0;

        int ePos = Math.max(value.indexOf('e'), value.indexOf('E'));
        if (ePos >= 0) {
            int start = ePos + 1;
            int end = value.length();
            while (start < end && value.charAt(start) <= ' ') start++;
            while (end > start && value.charAt(end - 1) <= ' ') end--;
            try {
                int exponent = Integer.parseInt(value, start, end, 10);
                return (-exponent);
            } catch (NumberFormatException ignored) {
                return 0;
            }
        }

        int dot = value.indexOf('.');
        if (dot < 0) return 0;
        int i = value.length();
        while (i > 0 && value.charAt(i - 1) == '0') i--;
        if (i > 0 && value.charAt(i - 1) == '.') i--;
        return (i > dot) ? (i - dot - 1) : 0;
    }

    private static String truncateToString(String numStr, int precision) {
        if (numStr == null) return null;

        if (precision > 0) {
            int len = numStr.length();
            for (int i = 0; i + precision + 2 < len; i++) {
                int j = i;
                while (j < len && numStr.charAt(j) == '-') j++;
                int k = j;
                while (k < len && numStr.charAt(k) >= '0' && numStr.charAt(k) <= '9') k++;
                if (k == j || k >= len || numStr.charAt(k) != '.') continue;
                int end = k + 1 + precision;
                if (end >= len) continue;
                int d = k + 1;
                while (d <= end && numStr.charAt(d) >= '0' && numStr.charAt(d) <= '9') d++;
                if (d > end) return numStr.substring(i, end);
            }
            return numStr;
        }

        int dot = numStr.indexOf('.');
        if (dot >= 0) {
            return numStr.substring(0, dot);
        }
        return numStr;
    }

    public String numberToString(Object number) {
        return numberToStringImpl(number);
    }

    private static String numberToStringImpl(Object number) {
        if (number == null) return null;
        if (number instanceof String) return (String) number;
        if (number instanceof Double) return doubleToPlain((Double) number);
        if (number instanceof Integer || number instanceof Long) return String.valueOf(number);
        if (number instanceof java.math.BigDecimal) {
            return ((java.math.BigDecimal) number).stripTrailingZeros().toPlainString();
        }
        if (number instanceof Number) return doubleToPlain(((Number) number).doubleValue());
        return String.valueOf(number);
    }

    private static String doubleToPlain(double v) {
        if (v == 0.0) return "0";
        long l = (long) v;
        if ((double) l == v && l < 9007199254740992L && l > -9007199254740992L) return Long.toString(l);
        if (Double.isNaN(v) || Double.isInfinite(v)) {
            return java.math.BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
        }
        String s = Double.toString(v);
        int ePos = s.indexOf('E');
        if (ePos < 0) {
            int end = s.length();
            while (s.charAt(end - 1) == '0') end--;
            if (s.charAt(end - 1) == '.') end--;
            return (end == s.length()) ? s : s.substring(0, end);
        }
        return expandSci(s, ePos);
    }

    private static String expandSci(String s, int ePos) {
        int sign = (s.charAt(0) == '-') ? 1 : 0;
        int i = ePos + 1;
        boolean negExp = s.charAt(i) == '-';
        if (negExp || s.charAt(i) == '+') i++;
        int exp = 0;
        int len = s.length();
        while (i < len) exp = exp * 10 + (s.charAt(i++) - '0');
        if (negExp) exp = -exp;
        int digEnd = ePos;
        while (s.charAt(digEnd - 1) == '0') digEnd--;
        int nd = digEnd - sign - 1;
        int pow = exp - nd + 1;
        int outLen;
        int intLen = nd + pow;
        if (pow >= 0) {
            outLen = sign + nd + pow;
        } else if (intLen > 0) {
            outLen = sign + nd + 1;
        } else {
            outLen = sign + 2 - pow;
        }
        char[] out = new char[outLen];
        int k = 0;
        if (sign == 1) out[k++] = '-';
        if (pow < 0 && intLen <= 0) {
            out[k++] = '0';
            out[k++] = '.';
            for (int z = -intLen; z > 0; z--) out[k++] = '0';
        }
        for (int j = 0; j < nd; j++) {
            if (pow < 0 && intLen > 0 && j == intLen) out[k++] = '.';
            out[k++] = (j == 0) ? s.charAt(sign) : s.charAt(sign + 1 + j);
        }
        for (int z = pow; z > 0; z--) out[k++] = '0';
        return new String(out);
    }

    private static final double[] NUMBER_POW10 = {
            1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11,
            1e12, 1e13, 1e14, 1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22
    };

    private static int tickPrecision(double tick) {
        if (tick > 1e-15 && tick < 1e15) {
            for (int n = 0; n < 16; n++) {
                double m = Math.rint(tick * NUMBER_POW10[n]);
                if (Math.abs(m) < 1e15 && m / NUMBER_POW10[n] == tick) return n;
            }
        }
        return -1;
    }

    private static int numberToInt(Object o) {
        if (o instanceof Integer) return (Integer) o;
        if (o instanceof Long) return ((Long) o).intValue();
        if (o instanceof Double) return ((Double) o).intValue();
        if (o instanceof Float) return ((Float) o).intValue();
        if (o instanceof String) return Integer.parseInt(((String) o).trim());
        if (o instanceof java.math.BigDecimal) return ((java.math.BigDecimal) o).intValue();
        throw new IllegalArgumentException("Cannot convert to int: " + o);
    }

    private static double numberToDouble(Object o) {
        if (o instanceof Double) return (Double) o;
        if (o instanceof Float) return ((Float) o).doubleValue();
        if (o instanceof Long) return ((Long) o).doubleValue();
        if (o instanceof Integer) return ((Integer) o).doubleValue();
        if (o instanceof String) return Double.parseDouble(((String) o).trim());
        if (o instanceof java.math.BigDecimal) return ((java.math.BigDecimal) o).doubleValue();
        throw new IllegalArgumentException("Cannot convert to double: " + o);
    }

    private static String stripTrailingZeros(String s) {
        if (s == null) return null;
        if (s.indexOf('.') < 0) return s;
        int i = s.length();
        while (i > 0 && s.charAt(i - 1) == '0') i--;
        if (i > 0 && s.charAt(i - 1) == '.') i--;
        return (i == s.length()) ? s : s.substring(0, i);
    }

    // =======================
    // SafeMethods
    // =======================
    // SafeValue / SafeValueN
    public Object safeValue(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.SafeValue(obj, key, defaultValue);
    }

    // Typed map values (e.g. clients, positionsByType, orderbooks) preserve their value type on 2-arg reads
    @SuppressWarnings("unchecked")
    public <T> T safeValue(java.util.Map<String, T> obj, Object key) {
        return (T) SafeMethods.SafeValue(obj, key);
    }

    // Runtime-checked typed read for concrete WS/handle objects stored in Object-valued maps
    @SuppressWarnings("unchecked")
    public <T> T safeValue(Object obj, Object key, Class<T> type) {
        var value = SafeMethods.SafeValue(obj, key);
        if (type == null) {
            return (T) value;
        }
        return type.isInstance(value) ? type.cast(value) : null;
    }

    public Object safeValue2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeValue2(obj, key1, key2, defaultValue);
    }

    public Object safeValueN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.SafeValueN(obj, keys, defaultValue);
    }

    // SafeString / SafeStringN
    public String safeString(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.SafeString(obj, key, defaultValue);
    }

    public String safeString2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeString2(obj, key1, key2, defaultValue);
    }

    public String safeStringN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.SafeStringN(obj, keys, defaultValue);
    }

    // SafeInteger / SafeIntegerN  (SafeMethods returns Long)
    public Long safeInteger(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.SafeInteger(obj, key, defaultValue);
    }

    public Long safeInteger2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.SafeInteger2(obj, key1, key2, defaultValue);
    }

    public Long safeIntegerN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.SafeIntegerN(obj, keys, defaultValue);
    }

    public Long safeIntegerProduct(Object obj, Object key, Object multiplier, Object... defaultValue) {
        return SafeMethods.safeIntegerProduct(obj, key, multiplier, defaultValue);
    }

    public Long safeIntegerProduct2(Object obj, Object key1, Object key2, Object multipler, Object... defaultValue) {
        return SafeMethods.safeIntegerProduct2(obj, key1, key2, multipler, defaultValue);
    }

    public Long safeIntegerProductN(Object obj, Object keys, Object multiplier, Object... defaultValue) {
        return SafeMethods.safeIntegerProductN(obj, (List<Object>)keys, multiplier, defaultValue);
    }

    public String safeStringUpper(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.safeStringUpper(obj, key, defaultValue);
    }

    public String safeStringUpper2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeStringUpper2(obj, key1, key2, defaultValue);
    }

    public String safeStringUpperN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.safeStringUpperN(obj, keys, defaultValue);
    }

    public String safeStringLower(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.safeStringLower(obj, key, defaultValue);
    }

    public String safeStringLower2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeStringLower2(obj, key1, key2, defaultValue);
    }

    public String safeStringLowerN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.safeStringLowerN(obj, keys, defaultValue);
    }

    public Long safeTimestamp(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.safeTimestamp(obj, key, defaultValue);
    }

    public Long safeTimestamp2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeTimestamp2(obj, key1, key2, defaultValue);
    }

    public Long safeTimestampN(Object obj, List<Object> keys, Object... defaultValue) {
        return SafeMethods.safeTimestampN(obj, keys, defaultValue);
    }

    public static Double safeFloat(Object obj, Object key, Object... defaultValue) {
        return SafeMethods.SafeFloat(obj, key, defaultValue);
    }

    public static Double safeFloat2(Object obj, Object key1, Object key2, Object... defaultValue) {
        return SafeMethods.safeFloat2(obj, key1, key2, defaultValue);
    }

    public static Double safeFloatN(Object obj, Object keys, Object... defaultValue) {
        return SafeMethods.safeFloatN(obj, keys, defaultValue);
    }

    // SafeNumber / SafeNumberN
    // (If your SafeMethods.SafeNumber(...) doesn't exist, point this to SafeFloat(...) instead.)
    // public Double safeNumber(Object obj, Object key, Object... defaultValue) {
    //     return (Double) SafeMethods.SafeNumber(obj, key, defaultValue);
    // }
    // public Object safeNumberN(Object obj, Object keys, Object... defaultValue) {
    //     return SafeMethods.SafeNumberN(obj, keys, defaultValue);
    // }
    // SafeDict / SafeList
    // (These assume you have corresponding methods in SafeMethods that also accept varargs.)
    // public java.util.Map<String, Object> safeDict(Object obj, Object key, Object... defaultValue) {
    //     return SafeMethods.SafeDict(obj, key, defaultValue);
    // }
    // public java.util.List<Object> safeList(Object obj, Object key, Object... defaultValue) {
    //     return SafeMethods.SafeList(obj, key, defaultValue);
    // }
    // =======================
    // Strings
    // =======================
    // public String replaceAll(Object baseString, Object search, Object replacement) {
    //     return Strings.replaceAll(baseString, search, replacement);
    // }
    // public boolean startsWith(Object s, Object prefix) {
    //     return Strings.startsWith(s, prefix);
    // }
    // public boolean endsWith(Object s, Object suffix) {
    //     return Strings.EndsWith(s, suffix);
    // }
    // public String toUpperCase(Object s) {
    //     return Strings.ToUpperCase(s);
    // }
    // public String toLowerCase(Object s) {
    //     return Strings.ToLowerCase(s);
    // }
    // public String trim(Object s) {
    //     return Strings.Trim(s);
    // }
    // public java.util.List<Object> split(Object s, Object delimiter) {
    //     return Strings.Split(s, delimiter);
    // }
    // public String join(java.util.List<?> items, Object delimiter) {
    //     return Strings.Join(items, delimiter);
    // }
    // public String sliceStr(Object s, Object start, Object end) {
    //     return Strings.Slice(s, start, end);
    // }
    public String capitalize(Object str) {
        return Strings.capitalize(str);
    }

    public String uuid22() {
        return Strings.uuid22();
    }

    public String uuid() {
        return Strings.uuid();
    }

    // returns the version of the ccxt library, e.g. "4.5.71"
    public String getCcxtVersion() {
        return Version.VERSION;
    }

    // =======================
    // Time
    // =======================
    public Long milliseconds() {
        return Time.milliseconds();
    }

    public Long seconds() {
        return Time.seconds();
    }

    public long microseconds() {
        return Time.microseconds();
    }

    public String iso8601(Object timestamp) {
        return Time.Iso8601(timestamp);
    }

    public Long parse8601(Object isoString) {
        return Time.parse8601(isoString);
    }

    public String yymmdd(Object timestamp) {
        return Time.yymmdd(timestamp);
    }

    public String yymmdd(Object timestamp, Object infix) {
        return Time.yymmdd(timestamp, infix);
    }

    public String yyyymmdd(Object timestamp) {
        return Time.yyyymmdd(timestamp);
    }

    public String yyyymmdd(Object timestamp, Object infix) {
        return Time.yyyymmdd(timestamp, infix);
    }

    public String ymdhms(Object ts) {
        return Time.ymdhms(ts);
    }

    public String ymdhms(Object ts, Object infix) {
        return Time.ymdhms(ts, infix);
    }

    public String ymd(Object ts) {
        return Time.ymd(ts);
    }

    public String ymd(Object ts, Object infix) {
        return Time.ymd(ts, infix);
    }

    public Long parseDate(Object datetime2) {
        return Time.parseDate(datetime2);
    }
    // public Long nonce() {
    //     return Time.nonce();
    // }

    //=== MISC HELPERS ===//
    public Object roundTimeframe(Object timeframe, Object timestamp) {
        return Misc.roundTimeframe(timeframe, timestamp);
    }

    public Object roundTimeframe(Object timeframe, Object timestamp, Object direction) {
        return Misc.roundTimeframe(timeframe, timestamp, direction);
    }

    public String implodeParams(Object path2, Object parameter2) {
        return Misc.implodeParams(path2, parameter2);
    }

    // public long parseTimeframe(Object timeframe) {
    //     return Misc.parseTimeframe(timeframe);
    // }
    // a Map default: the transpiled safeDict hands back a Map value or this default, so the result is a Map
    public java.util.Map<String, Object> safeDict(Object dictionaryOrList, Object key, java.util.Map<String, Object> defaultValue) {
        return (java.util.Map<String, Object>) this.safeDict(dictionaryOrList, key, (Object) defaultValue);
    }
    // a Map default: the transpiled safeDict2 hands back a Map value or this default, so the result is a Map
    public java.util.Map<String, Object> safeDict2(Object dictionaryOrList, Object key1, Object key2, java.util.Map<String, Object> defaultValue) {
        return (java.util.Map<String, Object>) this.safeDict2(dictionaryOrList, key1, key2, (Object) defaultValue);
    }
    // a List default: the transpiled safeList hands back a List value or this default, so the result is a List
    // (raw, so a `(List<String>)` cast of the call still compiles)
    @SuppressWarnings("rawtypes")
    public java.util.List safeList(Object dictionaryOrList, Object key, java.util.List<Object> defaultValue) {
        return (java.util.List) this.safeList(dictionaryOrList, key, (Object) defaultValue);
    }
    // a List default: the transpiled safeList2 hands back a List value or this default, so the result is a List
    @SuppressWarnings("rawtypes")
    public java.util.List safeList2(Object dictionaryOrList, Object key1, Object key2, java.util.List<Object> defaultValue) {
        return (java.util.List) this.safeList2(dictionaryOrList, key1, key2, (Object) defaultValue);
    }
    // ----- END OF WRAPPERS ----- //
    // when true, sleep() blocks the calling thread and returns an already
    // completed future instead of a delayed one. joining an incomplete future
    // inside a ForkJoinPool worker lets the pool "help" by stealing another
    // queued task onto the same stack (helpAsyncBlocker) — in the static ws
    // test harness that can bury the frame injector beneath a watch task that
    // only the injector itself can release, deadlocking the run. the test
    // runner flips this flag so injector sleeps can never be steal points.
    // process-wide test hook, not exchange state: it stays volatile because an external harness
    // may flip it while worker threads are already running (out of this unit's ownership scope).
    public static volatile boolean syncSleep = false;

    public CompletableFuture<Object> sleep(Object milliseconds) {
        long ms;
        if (milliseconds instanceof Integer) {
            ms = ((Integer) milliseconds).longValue();
        } else if (milliseconds instanceof Long) {
            ms = (Long) milliseconds;
        } else if (milliseconds instanceof String) {
            ms = Long.valueOf((String) milliseconds);
        } else if (milliseconds instanceof Double) {
            ms = ((Double) milliseconds).longValue();
        } else {
            throw new IllegalArgumentException("milliseconds must be Integer, Long, Double, or String");
        }
        if (syncSleep) {
            try {
                Thread.sleep(ms);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return CompletableFuture.completedFuture(null);
        }
        return CompletableFuture.supplyAsync(() -> null,
                CompletableFuture.delayedExecutor(ms, java.util.concurrent.TimeUnit.MILLISECONDS, VIRTUAL_EXECUTOR));
    }

    public HashMap<String, Object> createSafeDictionary() {
        return new HashMap<>();
    }

    public <V> Map<String, V> createSafeDictionary(boolean isWs) {
        return isWs ? new ConcurrentHashMap<>() : new HashMap<>();
    }

    public Map<String, Object> convertToSafeDictionary(Object obj) {
        return (Map<String, Object>) obj; // to do safety checks
    }

    // reads a PEM-encoded DH parameters file (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string
    public String readDhParam(Object path) {
        String pem;
        try {
            pem = this.readFile(String.valueOf(path)); // goes through the file whitelist
        } catch (IllegalArgumentException e) {
            throw new ExchangeError(this.id + " readDhParam() could not read the DH_param file: " + path);
        }
        byte[] der = java.util.Base64.getDecoder().decode(pem.replaceAll("-----[^-]+-----|\\s", ""));
        int[] pos = {0};
        if (readDerByte(der, pos) != 0x30) {
            throw new ExchangeError(this.id + " readDhParam() expected SEQUENCE while reading DH_param file");
        }
        readDerLength(der, pos);
        String prime = readDerIntegerHex(der, pos);
        readDerIntegerHex(der, pos); // generator
        return prime;
    }

    private int readDerByte(byte[] der, int[] pos) {
        if (pos[0] >= der.length) {
            throw new ExchangeError(this.id + " readDhParam() unexpected end of the DH_param file");
        }
        return der[pos[0]++] & 0xff;
    }

    private int readDerLength(byte[] der, int[] pos) {
        int len = readDerByte(der, pos);
        if ((len & 0x80) != 0) {
            int n = len & 0x7f;
            len = 0;
            for (int i = 0; i < n; i++) {
                len = (len << 8) | readDerByte(der, pos);
            }
        }
        return len;
    }

    private String readDerIntegerHex(byte[] der, int[] pos) {
        if (readDerByte(der, pos) != 0x02) {
            throw new ExchangeError(this.id + " readDhParam() expected INTEGER while reading DH_param file");
        }
        int len = readDerLength(der, pos);
        if (pos[0] + len > der.length) {
            throw new ExchangeError(this.id + " readDhParam() unexpected end of the DH_param file");
        }
        StringBuilder sb = new StringBuilder(len * 2);
        for (int i = pos[0]; i < pos[0] + len; i++) {
            sb.append(String.format("%02x", der[i] & 0xff));
        }
        pos[0] += len;
        String hex = sb.toString();
        return hex.startsWith("00") ? hex.substring(2) : hex; // strip sign byte
    }

    private static BigInteger toUnsignedBigInteger(Object value) {
        if (value instanceof BigInteger bi) {
            return bi;
        }
        if (value instanceof String str) {
            if (str.startsWith("0x") || str.startsWith("0X")) {
                return new BigInteger(str.substring(2), 16);
            }
            return new BigInteger(str);
        }
        if (value instanceof Number n) {
            return BigInteger.valueOf(n.longValue());
        }
        throw new IllegalArgumentException("cannot convert to BigInteger: " + value);
    }

    public BigInteger modPow(Object base, Object exponent, Object modulus) {
        return toUnsignedBigInteger(base).modPow(toUnsignedBigInteger(exponent), toUnsignedBigInteger(modulus));
    }

    // big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
    public byte[] bigToBytes(Object value) {
        return toUnsignedBigInteger(value).toByteArray();
    }

    // a present option value of another type is a user error: throw instead of coercing
    public String checkOptionString(Object methodName, Object optionName, Object value) {
        if (value == null || value instanceof String) {
            return value == null ? null : value.toString();
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be a string");
    }

    public Boolean checkOptionBool(Object methodName, Object optionName, Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Boolean b) {
            return b;
        }
        // "true"/"false" strings and 1/0 numbers read as booleans; anything else throws
        if ("true".equals(value) || ((value instanceof Integer || value instanceof Long || value instanceof Double) && ((Number) value).doubleValue() == 1)) {
            return true;
        }
        if ("false".equals(value) || ((value instanceof Integer || value instanceof Long || value instanceof Double) && ((Number) value).doubleValue() == 0)) {
            return false;
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be a boolean");
    }

    // any JS number box (Integer, Long, Double) with an integral value reads as Long; fractions, strings and others throw
    public Long checkOptionInteger(Object methodName, Object optionName, Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Long l) {
            return l;
        }
        if (value instanceof Integer i) {
            return i.longValue();
        }
        if (value instanceof Double d && Math.floor(d) == d && !Double.isInfinite(d)) {
            return d.longValue();
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be an integer");
    }

    public boolean valueIsDefined(Object value) {
        return value != null;
    }

    public String convertToBigInt(String value) {
        return value;
    }

    public Object convertToBigInt(Object value) {
        if (value == null) {
            return null;
        }
        // mirror the intent: if it's a floating type, coerce to long (BigInt-ish)
        if (value instanceof Float) {
            return ((Float) value).longValue();
        }
        // (optional) if you also want to catch doubles, uncomment:
        // if (value instanceof Double) {
        //     return ((Double) value).longValue();
        // }
        return value;
    }

    public List<Object> arraySlice(Object array, Object first, Object second) {
        int firstInt = toInt(first);

        // ----- byte[] case -----
        if (array instanceof byte[]) {
            byte[] byteArray = (byte[]) array;

            if (second == null) {
                // handle negative first
                int index = firstInt;
                if (firstInt < 0) {
                    index = byteArray.length + firstInt;
                    if (index < 0) {
                        index = 0;
                    }
                }
                // slice [index..end) and return as List<Object> of Byte
                List<Object> result = new ArrayList<>(byteArray.length - index);
                for (int i = index; i < byteArray.length; i++) {
                    result.add(byteArray[i]);
                }
                return result;
            } else {
                int secondInt = toInt(second);
                // slice [firstInt..secondInt) and return as List<Object> of Byte
                int from = firstInt;
                int to = secondInt;
                if (from < 0 || to < from || to > byteArray.length) {
                    throw new IndexOutOfBoundsException(
                            "Invalid slice range: " + from + ".." + to + " for length " + byteArray.length
                    );
                }
                List<Object> result = new ArrayList<>(to - from);
                for (int i = from; i < to; i++) {
                    result.add(byteArray[i]);
                }
                return result;
            }
        }

        // ----- List<?> case -----
        if (!(array instanceof List<?>)) {
            throw new IllegalArgumentException("array must be byte[] or List, got: " + array.getClass());
        }

        // ArrayCache mutates from the WS thread. subList captures modCount
        // non-atomically — under JMM that read can be stale, so the wrapping
        // `new ArrayList<>(view)` silently null-pads or skips CME. Materialize
        // a stable copy under the cache monitor first.
        if (array instanceof io.github.ccxt.ws.ArrayCache cache) {
            array = cache.snapshot();
        }

        List<?> parsedArray = (List<?>) array;

        if (second == null) {
            if (firstInt < 0) {
                int index = parsedArray.size() + firstInt;
                if (index < 0) {
                    index = 0;
                }
                // [index..end)
                return new ArrayList<>(parsedArray.subList(index, parsedArray.size()));
            } else {
                // [firstInt..end)
                return new ArrayList<>(parsedArray.subList(firstInt, parsedArray.size()));
            }
        } else {
            int secondInt = toInt(second);
            // [firstInt..secondInt)
            return new ArrayList<>(parsedArray.subList(firstInt, secondInt));
        }
    }

    private static int toInt(Object value) {
        if (value == null) {
            throw new IllegalArgumentException("Index argument cannot be null");
        }
        if (value instanceof Number) {
            return ((Number) value).intValue();
        }
        return Integer.parseInt(value.toString());
    }
    // overload matching the C# default parameter (second = null)
    public List<Object> arraySlice(Object array, Object first) {
        return arraySlice(array, first, null);
    }

    public List<String> stringToCharsArray(Object str) {
        if (str == null) {
            return null;
        }
        char[] chars = String.valueOf(str).toCharArray();
        List<String> res = new ArrayList<>(chars.length);
        for (char c : chars) {
            res.add(String.valueOf(c));
        }
        return res;
    }

    public static List<Object> unique(Object obj) {
        if (!(obj instanceof List<?> list)) {
            return null; // not a []string equivalent
        }

        // ensure it's actually a List<String>
        for (Object e : list) {
            if (!(e instanceof String)) {
                return null;
            }
        }

        // preserve order while deduplicating
        var seen = new LinkedHashSet<Object>();
        for (Object e : list) {
            seen.add((String) e);
        }
        return new ArrayList<Object>(seen);
    }

    public int parseTimeframe(Object timeframe2) {
        if (timeframe2 == null) {
            throw new IllegalArgumentException("timeframe cannot be null");
        }
        String timeframe = String.valueOf(timeframe2);
        if (timeframe.length() < 2) {
            throw new IllegalArgumentException("Invalid timeframe: " + timeframe);
        }

        String amountStr = timeframe.substring(0, timeframe.length() - 1);
        String unit = timeframe.substring(timeframe.length() - 1); // last char as 1-length string

        int amount;
        try {
            amount = Integer.parseInt(amountStr);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Invalid timeframe amount: " + timeframe, e);
        }

        int scale;
        switch (unit) {
            case "y":
                scale = 60 * 60 * 24 * 365;
                break;
            case "M":
                scale = 60 * 60 * 24 * 30;
                break; // months
            case "w":
                scale = 60 * 60 * 24 * 7;
                break;
            case "d":
                scale = 60 * 60 * 24;
                break;
            case "h":
                scale = 60 * 60;
                break;
            case "m":
                scale = 60;
                break;
            case "s":
                scale = 1;
                break;
            default:
                throw new IllegalArgumentException("Invalid timeframe unit: " + timeframe);
        }

        return amount * scale;
    }

    public static Double parseNumber(Object value) {
        return parseNumber(value, null);
    }

    public static Double parseNumber(Object value, Object defaultValue) {
        if (value == null) {
//            return (Double) defaultValue;
            if (defaultValue == null) {
                return null;
            }
            return Double.parseDouble(defaultValue.toString());
        }

        if (value instanceof Number) {
            return ((Number) value).doubleValue();
        }

        if (value instanceof Boolean) {
            return (Boolean) value ? 1.0 : 0.0;
        }

        if (value instanceof String) {
            String s = ((String) value).trim();
            if (s.isEmpty()) {
                return (Double) defaultValue;
            }
            try {
                return Double.parseDouble(s);
            } catch (NumberFormatException ex) {
                try {
                    NumberFormat nf = NumberFormat.getInstance(Locale.US);
                    nf.setGroupingUsed(true); // allow "1,234.56"
                    Number n = nf.parse(s);
                    return n.doubleValue();
                } catch (ParseException ignored) {
                    return (Double) defaultValue;
                }
            }
        }

        return (Double) defaultValue;
    }

    public Map<String, Object> mapToSafeMap(Object obj) {
        if (obj instanceof Map<?, ?>) {
            // Optionally, you could validate keys are Strings here.
            @SuppressWarnings("unchecked")
            Map<String, Object> casted = (Map<String, Object>) obj;
            return casted;
        }
        return null;
    }

    public void log(Object s) {
        System.out.println(String.valueOf(s));
    }

    public String totp(Object a) {
        return "";
    }

    public Object parseJson(Object input) {
        return JsonHelper.deserialize((String) input);
    }

    @SuppressWarnings("unchecked")
    public java.util.Map<String, Object> parseJsonDict(Object input) {
        return (this.parseJson(input) instanceof java.util.Map<?, ?> m) ? (java.util.Map<String, Object>) m : null;
    }

    @SuppressWarnings("unchecked")
    public java.util.List<Object> parseJsonList(Object input) {
        return (this.parseJson(input) instanceof java.util.List<?> l) ? (java.util.List<Object>) l : null;
    }

    // The loadMarkets single-flight and the currencies it hands to setMarkets are owner state:
    // only the state-owner thread touches these fields, and a caller reads them through the
    // owner's reply, so the hand-off needs neither a lock nor a volatile field.
    private static final class MarketsLoadState {
        private Map<String, Object> pendingCurrencies = null;
        private CompletableFuture<Object> inFlight = null;
        private boolean running = false;
        private boolean loaded = false;
    }

    private final MarketsLoadState loadState = new MarketsLoadState();

    public Map<String, Object> cachedCurrenciesForLoad() {
        return owned (new OwnedTask<Map<String, Object>> () {
            @Override Map<String, Object> run () { return BaseExchange.this.loadState.pendingCurrencies; }
        });
    }

    public Map<String, Object> cachedCurrenciesForLoadOrEmpty() {
        Map<String, Object> currencies = this.cachedCurrenciesForLoad ();
        return (currencies == null) ? new java.util.HashMap<String, Object>() : currencies;
    }

    // the only writer of the hand-off: the load chain sets it, the same chain clears it
    private void setPendingCurrencies (final Map<String, Object> currencies) {
        owned (new OwnedTask<Object> () {
            @Override Object run () { BaseExchange.this.loadState.pendingCurrencies = currencies; return null; }
        });
    }

    public java.util.concurrent.CompletableFuture<Object> loadMarketsHelper(boolean reload) throws ExecutionException, InterruptedException {

        if (!reload && this.markets != null) {
            if (this.markets_by_id == null) {
                return java.util.concurrent.CompletableFuture.completedFuture(this.setMarkets(this.markets, null));
            }
            return java.util.concurrent.CompletableFuture.completedFuture(this.markets);
        }

        this.setPendingCurrencies (null);

        // Chain: fetchCurrencies (if supported) → fetchMarkets → setMarkets
        // No thread blocked at any point
        // The base describe() sets has['fetchCurrencies'] to "emulated" (a String) for
        // exchanges that don't override it (e.g., bit2c, bitbns, coincheck). A direct
        // (Boolean) cast on that String throws ClassCastException. Mirror the TS form
        // `this.has['fetchCurrencies'] === true`: only treat as true when the value is
        // an actual Boolean true.
        Object fetchCurrenciesFlag = (this.has != null) ? this.has.get("fetchCurrencies") : null;
        boolean hasFetchCurrencies = (fetchCurrenciesFlag instanceof Boolean) && (Boolean) fetchCurrenciesFlag;

        java.util.concurrent.CompletableFuture<Map<String, Object>> currenciesFuture;
        if (hasFetchCurrencies) {
            currenciesFuture = this.fetchCurrencies(new java.util.HashMap<String, Object>());
        } else {
            currenciesFuture = java.util.concurrent.CompletableFuture.completedFuture(null);
        }

        return currenciesFuture.thenCompose(this::fetchAndSetMarketsWithCurrencies);

    }

    private java.util.concurrent.CompletableFuture<Object> fetchAndSetMarketsWithCurrencies(Map<String, Object> currencies) {
        this.setPendingCurrencies(currencies);
        return this.fetchMarkets(new java.util.HashMap<String, Object>()).thenApply(markets -> completePendingCurrencies(markets, currencies));
    }

    private Object completePendingCurrencies(List<Object> markets, Map<String, Object> currencies) {
        this.setPendingCurrencies(null);
        // Pass currencies through so setMarkets() can merge fetched currencies
        return this.setMarkets(markets, currencies);
    }

    // `incrementingNonce` hands its whole read-modify-write to the state owner (nextCounterAbove),
    // so the sequence needs neither a monitor nor a lock. These two only exist because the ts base
    // declares them; a caller that still brackets the counter with them would be unserialized, so
    // they fail loudly instead of pretending to guard.
    public void lockLastNonce() {
        throw new IllegalStateException("incrementingNonce is owner-serialized: nextCounterAbove");
    }

    public void unlockLastNonce() {
        throw new IllegalStateException("incrementingNonce is owner-serialized: nextCounterAbove");
    }

    // TS `loadMarkets (reload = false, params: Dict = {})`; venues override it with this signature
    public java.util.concurrent.CompletableFuture<Object> loadMarkets(Object reload2, java.util.Map<String, Object> params) {

        boolean reload = Boolean.TRUE.equals(reload2);
        // One owner task decides: serve the in-flight load, or claim the right to start one by
        // publishing its placeholder future. The loser gets the winner's future as the reply,
        // which is the single-flight — no lock, and the caller that claimed starts the fetch
        // outside the owner so venue code never runs on the owner thread.
        final CompletableFuture<Object> claim = new CompletableFuture<Object>();
        CompletableFuture<Object> inFlight = owned (new OwnedTask<CompletableFuture<Object>> () {
            @Override CompletableFuture<Object> run () {
                if (BaseExchange.this.loadState.loaded && !reload && BaseExchange.this.loadState.inFlight != null) {
                    return BaseExchange.this.loadState.inFlight;
                }
                if (BaseExchange.this.loadState.running) {
                    return BaseExchange.this.loadState.inFlight;
                }
                BaseExchange.this.loadState.running = true;
                BaseExchange.this.loadState.inFlight = claim;
                return null;
            }
        });
        if (inFlight != null) {
            return inFlight;
        }
        try {
            this.loadMarketsHelper(reload).whenComplete((result, failure) -> completeLoadMarketsClaim(claim, result, failure));
        } catch (ExecutionException | InterruptedException e) {
            owned (new OwnedTask<Object> () {
                @Override Object run () {
                    BaseExchange.this.loadState.running = false;
                    BaseExchange.this.loadState.inFlight = null;
                    return null;
                }
            });
            throw new RuntimeException(e);
        }
        return claim;
    }

    public CompletableFuture<Map<String, Object>> fetchCurrencies(Map<String, Object> params) {
        return CompletableFuture.completedFuture(this.currencies);
    }

    public CompletableFuture<List<Object>> fetchMarkets(Map<String, Object> params) {
        return CompletableFuture.completedFuture(new ArrayList<Object>(this.markets.values()));
    }

    public Throttler throttler = null;

    public void initThrottler() {
        this.throttler = new Throttler(this.tokenBucket);
    }

    public java.util.concurrent.CompletableFuture<Void> throttle(Object... args) {
        if (this.throttler == null) {
            return CompletableFuture.completedFuture(null);
        }
        double cost = 1.0;
        if (args.length > 0 && args[0] != null) {
            if (args[0] instanceof Number n) {
                cost = n.doubleValue();
            }
        }
        return this.throttler.throttle(cost);
    }

    public Object clone(Object s) {
        return s; // check later
    }

    // ─── WebSocket Bridge (matches C# Exchange.WsBridge.cs) ───

    /** The ws client registry. */
    private Map<String, Client> clientsMap() {
        return this.clients;
    }

    @SuppressWarnings("unchecked")
    public Client client(Object url2) {
        return this.client(url2.toString());
    }

    @SuppressWarnings("unchecked")
    public Client client(String url) {
        return this.clientsMap().computeIfAbsent(url, this::createWsClient);
    }

    @SuppressWarnings("unchecked")
    private Client createWsClient(String u) {
        Map<String, Object> wsOptions = this.safeDict(this.safeDict(this.options, "ws", new java.util.HashMap<String, Object>()), "options", new java.util.HashMap<String, Object>());
        long keepAlive = 30000;
        if (this.safeValue(wsOptions, "keepAlive") instanceof Number n) keepAlive = n.longValue();
        boolean decompressBin = true;
        if (this.safeValue(this.options, "decompressBinary") instanceof Boolean b) decompressBin = b;

        var result = this.checkWsProxySettings();
        String proxy = null;
        if (result instanceof java.util.List<?> proxies) {
            for (Object p : proxies) {
                if (p != null) { proxy = p.toString(); break; }
            }
        }

        Client created = new Client(u, proxy,
                (client, msg) -> this.routeMessage((Client) client, msg),
                (client) -> this.ping((Client) client),
                (client, err) -> this.onClose((Client) client, err),
                (client, err) -> this.onError((Client) client, err),
                this.verbose, keepAlive, decompressBin,
                this.validateServerSsl);

        // Forward options.ws.options.headers to the upgrade request — required
        // by exchanges that gate on User-Agent (weex) or send custom headers.
        if (this.safeValue(wsOptions, "headers") instanceof java.util.Map<?, ?> m) {
            java.util.Map<String, String> hh = new java.util.HashMap<>();
            for (java.util.Map.Entry<?, ?> e : m.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                hh.put(e.getKey().toString(), e.getValue().toString());
            }
            if (!hh.isEmpty()) {
                created.handshakeHeaders = hh;
            }
        }

        return created;
    }

    private void completeLoadMarketsClaim(CompletableFuture<Object> claim, Object result, Throwable failure) {
        owned (new OwnedTask<Object> () {
            @Override Object run () {
                BaseExchange.this.loadState.running = false;
                if (failure != null) {
                    BaseExchange.this.loadState.inFlight = null;
                } else {
                    BaseExchange.this.loadState.loaded = true;
                }
                return null;
            }
        });
        if (failure != null) {
            claim.completeExceptionally(failure);
        } else {
            claim.complete(result);
        }
    }

    // T is the class the handlers resolve for messageHash (ArrayCache, WsOrderBook, ...), bound per call site
    @SuppressWarnings("unchecked")
    public <T> CompletableFuture<T> watch(Object url, Object messageHash2, Object message, Object subscribeHash2, Object subscription) {
        String messageHash = messageHash2.toString();
        String subscribeHash = subscribeHash2 != null ? subscribeHash2.toString() : messageHash;
        String urlKey = url.toString();
        var client = this.client(urlKey);

        // register the subscription before the future: a frame handler that routes by
        // client.subscriptions (e.g. luno) must never see a pending future without it,
        // another thread can deliver a frame as soon as the future is observable
        boolean isNewSubscription = client.subscriptionsMap().putIfAbsent(subscribeHash, subscription != null ? subscription : true) == null;
        io.github.ccxt.ws.Future future = client.future(messageHash);

        if (isNewSubscription) {
            int backoffDelay = 0;
            if (!client.startedConnecting) {
                // count real dials only, see https://github.com/ccxt/ccxt/pull/29627
                backoffDelay = this.calculateWsBackoffDelay(url.toString());
            }
            client.connect(backoffDelay)
                    .thenAccept(connected -> sendWatchMessage(client, message, subscribeHash, future))
                    .exceptionally(ex -> rejectWatchFuture(client, subscribeHash, future, ex));
        }
        return (CompletableFuture<T>) future.getFuture();
    }

    // Note: a single subscribe message is sent for all symbols, matching JS/C# design.
    // Exchange-specific code is responsible for building the message with all symbols.
    @SuppressWarnings("unchecked")
    public <T> CompletableFuture<T> watchMultiple(Object url, Object messageHashes2, Object message, Object subscribeHashes2, Object subscription) {
        var client = this.client(url);

        // subscriptions before futures, see watch()
        List<String> missingSubscriptions = new java.util.ArrayList<>();
        if (subscribeHashes2 instanceof List<?> subscribeHashes) {
            for (Object sh : subscribeHashes) {
                if (sh == null) continue;
                String subHash = sh.toString();
                if (client.subscriptionsMap().putIfAbsent(subHash, subscription != null ? subscription : true) == null) {
                    missingSubscriptions.add(subHash);
                }
            }
        }

        List<Object> messageHashes = (List<Object>) messageHashes2;
        io.github.ccxt.ws.Future[] futures = new io.github.ccxt.ws.Future[messageHashes.size()];
        for (int i = 0; i < messageHashes.size(); i++) {
            futures[i] = client.future(messageHashes.get(i).toString());
        }
        var raceFuture = io.github.ccxt.ws.Future.race(futures);

        if (subscribeHashes2 == null || !missingSubscriptions.isEmpty()) {
            int backoffDelay = 0;
            if (!client.startedConnecting) {
                // count real dials only, see https://github.com/ccxt/ccxt/pull/29627
                backoffDelay = this.calculateWsBackoffDelay(url.toString());
            }
            client.connect(backoffDelay)
                    .thenAccept(connected -> sendWatchMultipleMessage(client, message, missingSubscriptions, raceFuture))
                    .exceptionally(ex -> rejectWatchMultipleFuture(client, missingSubscriptions, raceFuture, ex));
        }

        return (CompletableFuture<T>) raceFuture.getFuture();
    }

    private void sendWatchMessage(Client client, Object message, String subscribeHash, io.github.ccxt.ws.Future future) {
        if (message != null) {
            try {
                client.send(message);
            } catch (Exception ex) {
                client.subscriptionsMap().remove(subscribeHash);
                future.reject(ex);
            }
        }
    }

    private Void rejectWatchFuture(Client client, String subscribeHash, io.github.ccxt.ws.Future future, Throwable ex) {
        client.subscriptionsMap().remove(subscribeHash);
        future.reject(ex);
        return null;
    }

    private void sendWatchMultipleMessage(Client client, Object message, java.util.List<String> missingSubscriptions, io.github.ccxt.ws.Future raceFuture) {
        if (message != null) {
            try {
                client.send(message);
            } catch (Exception ex) {
                for (String subHash : missingSubscriptions) {
                    client.subscriptionsMap().remove(subHash);
                }
                raceFuture.reject(ex);
            }
        }
    }

    private Void rejectWatchMultipleFuture(Client client, java.util.List<String> missingSubscriptions, io.github.ccxt.ws.Future raceFuture, Throwable ex) {
        for (String subHash : missingSubscriptions) {
            client.subscriptionsMap().remove(subHash);
        }
        raceFuture.reject(ex);
        return null;
    }

    public void handleMessage(Client client, Map<String, Object> message) {
        // Base implementation — overridden by pro exchange classes
    }

    public void handleTextMessage(Client client, String message) {
        // Base implementation — overridden by exchanges that receive text frames
    }

    public void handleListMessage(Client client, List<Object> message) {
        // Base implementation — overridden by exchanges that receive json array frames
    }

    public void handleBinaryMessage(Client client, Object message) {
        // Base implementation — overridden by exchanges that receive raw binary frames
    }

    /** Hands a parsed frame to the handler that takes its shape: text, json array, raw bytes or json object. */
    @SuppressWarnings("unchecked")
    public void routeMessage(Client client, Object message) {
        if (message instanceof String text) {
            this.handleTextMessage(client, text);
        } else if (message instanceof List<?>) {
            this.handleListMessage(client, (List<Object>) message);
        } else if (message instanceof byte[]) {
            this.handleBinaryMessage(client, message);
        } else if (message instanceof Map<?, ?>) {
            this.handleMessage(client, (Map<String, Object>) message);
        }
    }

    public Object ping(Client client) {
        // Base implementation — overridden by exchanges with custom ping
        return null;
    }

    public void onClose(Client client, Object error) {
        if (client.error == null) {
            // server disconnected a working connection
            Object reason = (error != null)
                    ? wrapAsNetworkError(error)
                    : new io.github.ccxt.errors.NetworkError("connection closed by remote server");
            client.subscriptionsMap().clear();
            client.reject(reason);
            this.cleanupWsClient(client, error);
        }
    }

    public void onError(Client client, Object error) {
        this.cleanupWsClient(client, error);
    }

    @SuppressWarnings("unchecked")
    private void cleanupWsClient(Client client, Object error) {
        // detach the client that errored, by reference: a reconnect may have
        // installed a healthy replacement under the same url in the meantime.
        // see https://github.com/ccxt/ccxt/issues/30463
        this.clientsMap().remove(client.url, client);
        // no client.close() here: its executor shutdown races in-flight handleMessage
        client.scheduleExecutorShutdown();
    }

    /**
     * Wrap raw Netty / I/O exceptions in a CCXT NetworkError so the test harness's
     * isTemporaryFailure() check (instanceof OperationFailed) treats them as
     * transient — matches Python's WS client behaviour, which raises
     * `NetworkError(str(exception))` from connection failures (handshake 4xx,
     * SSL errors, timeouts, socket resets). Without this, a transient endpoint
     * blip (e.g. aftermath returning 404 on /stream/orderbook) propagates as a
     * `WebSocketClientHandshakeException` — which isn't an OperationFailed — and
     * the test treats it as a fatal assertion failure instead of looping.
     * Already-CCXT errors (BaseError descendants) and plain strings pass through.
     */
    private Object wrapAsNetworkError(Object error) {
        if (error instanceof io.github.ccxt.errors.BaseError) {
            return error;
        }
        if (error instanceof Throwable t) {
            String pkg = t.getClass().getName();
            boolean isNetwork =
                pkg.startsWith("io.netty.")
                || t instanceof java.net.SocketException
                || t instanceof java.net.UnknownHostException
                || t instanceof java.io.IOException
                || t instanceof java.util.concurrent.TimeoutException
                || t instanceof javax.net.ssl.SSLException;
            if (isNetwork) {
                String msg = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
                io.github.ccxt.errors.NetworkError wrapped =
                        new io.github.ccxt.errors.NetworkError(msg);
                wrapped.initCause(t);
                return wrapped;
            }
        }
        return error;
    }

    // spawn tasks: the arguments are passed by value, so the call site captures no local
    public interface Task1<A> { void run(A a); }
    public interface Task2<A, B> { void run(A a, B b); }
    public interface Task3<A, B, C> { void run(A a, B b, C c); }
    public interface Task4<A, B, C, D> { void run(A a, B b, C c, D d); }
    public interface Task5<A, B, C, D, E> { void run(A a, B b, C c, D d, E e); }
    public interface Task6<A, B, C, D, E, F> { void run(A a, B b, C c, D d, E e, F f); }

    // spawnWithResult calls: same by-value binding, and the call's value is kept
    public interface Call1<A> { Object call(A a) throws Exception; }
    public interface Call2<A, B> { Object call(A a, B b) throws Exception; }
    public interface Call3<A, B, C> { Object call(A a, B b, C c) throws Exception; }
    public interface Call4<A, B, C, D> { Object call(A a, B b, C c, D d) throws Exception; }

    /**
     * Fire-and-forget async task (matches JS spawn() / C# Task.Run()).
     * Used for fetching order book snapshots while WS loop continues.
     */
    public void spawn(Runnable task) {
        VIRTUAL_EXECUTOR.execute(task);
    }

    // `this.spawn(this::m, a..)`: the arguments are bound by value, so the call site holds no lambda
    public <A> void spawn(Task1<A> f, A a) { spawn(() -> f.run(a)); }
    public <A, B> void spawn(Task2<A, B> f, A a, B b) { spawn(() -> f.run(a, b)); }
    public <A, B, C> void spawn(Task3<A, B, C> f, A a, B b, C c) { spawn(() -> f.run(a, b, c)); }
    public <A, B, C, D> void spawn(Task4<A, B, C, D> f, A a, B b, C c, D d) { spawn(() -> f.run(a, b, c, d)); }
    public <A, B, C, D, E> void spawn(Task5<A, B, C, D, E> f, A a, B b, C c, D d, E e) { spawn(() -> f.run(a, b, c, d, e)); }
    public <A, B, C, D, E, F> void spawn(Task6<A, B, C, D, E, F> f, A a, B b, C c, D d, E e, F g) { spawn(() -> f.run(a, b, c, d, e, g)); }

    /**
     * Run a task on the virtual executor after a delay (TS `this.delay(ms, this.method, ...args)`).
     * The typed forms bind the arguments by value, so the call site captures no local.
     */
    public void scheduleCallback(Object delayMs, Runnable task) {
        // never on the ws owner: the sleep would park frame handling for the exchange
        VIRTUAL_EXECUTOR.execute(() -> runDelayedCallback(delayMs, task));
    }

    private static void runDelayedCallback(Object delayMs, Runnable task) {
        try {
            Thread.sleep(((Number) delayMs).longValue());
            task.run();
        } catch (Exception ignored) {
        }
    }
    public <A> void scheduleCallback(Object delayMs, Task1<A> f, A a) { scheduleCallback(delayMs, () -> f.run(a)); }
    public <A, B> void scheduleCallback(Object delayMs, Task2<A, B> f, A a, B b) { scheduleCallback(delayMs, () -> f.run(a, b)); }
    public <A, B, C> void scheduleCallback(Object delayMs, Task3<A, B, C> f, A a, B b, C c) { scheduleCallback(delayMs, () -> f.run(a, b, c)); }
    public <A, B, C, D> void scheduleCallback(Object delayMs, Task4<A, B, C, D> f, A a, B b, C c, D d) { scheduleCallback(delayMs, () -> f.run(a, b, c, d)); }
    public <A, B, C, D, E> void scheduleCallback(Object delayMs, Task5<A, B, C, D, E> f, A a, B b, C c, D d, E e) { scheduleCallback(delayMs, () -> f.run(a, b, c, d, e)); }
    public <A, B, C, D, E, F> void scheduleCallback(Object delayMs, Task6<A, B, C, D, E, F> f, A a, B b, C c, D d, E e, F g) { scheduleCallback(delayMs, () -> f.run(a, b, c, d, e, g)); }

    /**
     * Start an async call on the virtual executor and return a Future that resolves with
     * its result or is rejected on failure (TS `this.spawn(this.method, ...args)` whose
     * value is kept). The typed forms bind the arguments by value.
     */
    public io.github.ccxt.ws.Future spawnWithResult(java.util.concurrent.Callable<?> call) {
        io.github.ccxt.ws.Future fut = new io.github.ccxt.ws.Future();
        // never on the ws owner: the body joins, and the join may need a later frame
        VIRTUAL_EXECUTOR.execute(() -> executeSpawnWithResult(call, fut));
        return fut;
    }

    private static void executeSpawnWithResult(java.util.concurrent.Callable<?> call, io.github.ccxt.ws.Future fut) {
        try {
            Object result = call.call();
            if (result instanceof java.util.concurrent.CompletableFuture<?> cf) {
                result = cf.join();
            }
            fut.resolve(result);
        } catch (Exception e) {
            fut.reject(e);
        }
    }
    public <A> io.github.ccxt.ws.Future spawnWithResult(Call1<A> f, A a) { return spawnWithResult(() -> f.call(a)); }
    public <A, B> io.github.ccxt.ws.Future spawnWithResult(Call2<A, B> f, A a, B b) { return spawnWithResult(() -> f.call(a, b)); }
    public <A, B, C> io.github.ccxt.ws.Future spawnWithResult(Call3<A, B, C> f, A a, B b, C c) { return spawnWithResult(() -> f.call(a, b, c)); }
    public <A, B, C, D> io.github.ccxt.ws.Future spawnWithResult(Call4<A, B, C, D> f, A a, B b, C c, D d) { return spawnWithResult(() -> f.call(a, b, c, d)); }

    // NOTE: loadOrderBook (hand-written, void, WS-snapshot friendly) lives in Exchange.java
    // together with fetchRestOrderBookSafe, since both belong to the Exchange trading tier
    // (BaseExchange no longer declares fetchRestOrderBookSafe/fetchOrderBook that it depends on).

    /** Hand-written (not transpiled): the request stamp is owner state — the write is handed to
     *  the state-owner thread and read back through the same hand-off, so no volatile is needed. */
    public void setLastRestRequestTimestamp() {
        final long now = this.milliseconds();
        owned (new OwnedTask<Object> () {
            @Override Object run () { BaseExchange.this.lastRestRequestTimestamp = now; return null; }
        });
    }

    public long getLastRestRequestTimestamp() {
        return owned (new OwnedTask<Long> () {
            @Override Long run () { return Long.valueOf (BaseExchange.this.lastRestRequestTimestamp); }
        });
    }

    /** Hand-written (not transpiled): the last_request_* fields are written and read on the
     *  request's own call chain, so plain assignments need no volatile publication. */
    public void setLastRequest(Map<String, Object> request) {
        this.last_request_headers = request.get("headers");
        this.last_request_body = request.get("body");
        this.last_request_url = request.get("url");
    }

    /** Check if a message is binary (byte array). */
    public boolean isBinaryMessage(Object message) {
        return message instanceof byte[];
    }

    /** Decode a protobuf message. Override in exchange-specific classes if needed. */
    public Object decodeProtoMsg(Object data) {
        throw new RuntimeException(this.id + " decodeProtoMsg is not supported in Java yet");
    }

    // OrderBook factory methods — varargs for flexible calling from transpiled code
    public io.github.ccxt.ws.WsOrderBook orderBook(Object... args) {
        Object snapshot = args.length > 0 ? args[0] : null;
        Object depth = args.length > 1 ? args[1] : null;
        return new io.github.ccxt.ws.WsOrderBook(snapshot, depth);
    }

    public io.github.ccxt.ws.WsOrderBook.IndexedOrderBook indexedOrderBook(Object... args) {
        Object snapshot = args.length > 0 ? args[0] : null;
        Object depth = args.length > 1 ? args[1] : null;
        return new io.github.ccxt.ws.WsOrderBook.IndexedOrderBook(snapshot, depth);
    }

    public io.github.ccxt.ws.WsOrderBook.CountedOrderBook countedOrderBook(Object... args) {
        Object snapshot = args.length > 0 ? args[0] : null;
        Object depth = args.length > 1 ? args[1] : null;
        return new io.github.ccxt.ws.WsOrderBook.CountedOrderBook(snapshot, depth);
    }

    private String httpClientProxyFingerprint = "__init__";

    private String currentProxyFingerprint() {
        String h = (this.httpProxy == null) ? "" : this.httpProxy.toString();
        String hs = (this.httpsProxy == null) ? "" : this.httpsProxy.toString();
        String s = (this.socksProxy == null) ? "" : this.socksProxy.toString();
        return h + "|" + hs + "|" + s + "|" + this.validateServerSsl;
    }

    // enables or disables server ssl certificate validation for REST and WS connections;
    // part of the proxy fingerprint above, so a flip rebuilds the http client on the next request
    public void setValidateServerSsl(boolean validate) {
        this.validateServerSsl = validate;
    }

    // accepts any certificate, the X509ExtendedTrustManager form also skips the hostname check
    private static javax.net.ssl.SSLContext insecureSslContext() {
        try {
            var trustAll = new javax.net.ssl.X509ExtendedTrustManager() {
                @Override public void checkClientTrusted(java.security.cert.X509Certificate[] chain, String authType) {}
                @Override public void checkServerTrusted(java.security.cert.X509Certificate[] chain, String authType) {}
                @Override public void checkClientTrusted(java.security.cert.X509Certificate[] chain, String authType, java.net.Socket socket) {}
                @Override public void checkServerTrusted(java.security.cert.X509Certificate[] chain, String authType, java.net.Socket socket) {}
                @Override public void checkClientTrusted(java.security.cert.X509Certificate[] chain, String authType, javax.net.ssl.SSLEngine engine) {}
                @Override public void checkServerTrusted(java.security.cert.X509Certificate[] chain, String authType, javax.net.ssl.SSLEngine engine) {}
                @Override public java.security.cert.X509Certificate[] getAcceptedIssuers() { return new java.security.cert.X509Certificate[0]; }
            };
            var context = javax.net.ssl.SSLContext.getInstance("TLS");
            context.init(null, new javax.net.ssl.TrustManager[] { trustAll }, new SecureRandom());
            return context;
        } catch (java.security.GeneralSecurityException e) {
            throw new RuntimeException("could not create an ssl context for validateServerSsl = false", e);
        }
    }

    private void ensureHttpClientUpToDate() {
        // Tests (and library users) set httpProxy/httpsProxy/socksProxy AFTER
        // exchange construction. The builder we configured in initHttpClient
        // captured proxy state at construct time, so a later change had no
        // effect — bullish, paradex, and other proxy-required exchanges then
        // hit upstream APIs directly and got 403/geo-blocked. Rebuild the
        // HttpClient if the proxy fingerprint has changed since last build.
        String fp = currentProxyFingerprint();
        if (!fp.equals(this.httpClientProxyFingerprint)) {
            initHttpClient();
            this.httpClientProxyFingerprint = fp;
        }
    }

    private void initHttpClient() {
        // HttpClient uses JVM default dual-stack DNS (no preferIPv4Stack).
        var builder = HttpClient.newBuilder();
        // Java's HttpClient defaults to Redirect.NEVER, but TS/Node fetch and
        // browsers transparently follow 3xx. Without this, requests against
        // endpoints that redirect (e.g. gemini's exchange.gemini.com → 303 to
        // a signed-in URL) come back with an empty body, leaving downstream
        // parsers (fetchCurrenciesFromWeb populating options['tradingPairs'])
        // empty-handed and silently degrading market metadata.
        builder.followRedirects(HttpClient.Redirect.NORMAL);
        if (!this.validateServerSsl) {
            builder.sslContext(insecureSslContext());
        }

        boolean httpsProxySet = this.httpsProxy != null && !this.httpsProxy.toString().isEmpty();
        boolean httpProxySet = this.httpProxy != null && !this.httpProxy.toString().isEmpty();
        boolean socksProxySet = this.socksProxy != null && !this.socksProxy.toString().isEmpty();

        if (!httpsProxySet && !httpProxySet && !socksProxySet) {
            this.httpClient = builder.build();
            return;
        }

        if (socksProxySet) {
            // SOCKS proxy requires a custom ProxySelector with Proxy.Type.SOCKS
            String proxyString = this.socksProxy.toString();
            java.net.URI proxyUri = java.net.URI.create(proxyString);
            String host = proxyUri.getHost();
            int port = (proxyUri.getPort() != -1) ? proxyUri.getPort() : 1080;
            java.net.InetSocketAddress socksAddr = new java.net.InetSocketAddress(host, port);
            builder.proxy(new java.net.ProxySelector() {
                @Override
                public java.util.List<java.net.Proxy> select(java.net.URI uri) {
                    return java.util.List.of(new java.net.Proxy(java.net.Proxy.Type.SOCKS, socksAddr));
                }
                @Override
                public void connectFailed(java.net.URI uri, java.net.SocketAddress sa, java.io.IOException ioe) {}
            });
        } else {
            // HTTP/HTTPS proxy
            Object proxyUrl = httpsProxySet ? this.httpsProxy : this.httpProxy;
            String proxyString = proxyUrl.toString();
            java.net.URI proxyUri = java.net.URI.create(proxyString);
            String host = proxyUri.getHost();
            int port = (proxyUri.getPort() != -1) ? proxyUri.getPort() : 80;
            builder.proxy(java.net.ProxySelector.of(new java.net.InetSocketAddress(host, port)));
        }

        this.httpClient = builder.build();
    }

    public CompletableFuture<Object> fetch(Object url2, Object method2, Object headers2, Object body2) {
        if (this.fetchResponseByUrl != null) {
            @SuppressWarnings("unchecked")
            Map<String, Object> byUrl = (Map<String, Object>) this.fetchResponseByUrl;
            String mockUrl = String.valueOf(url2);
            Object firstBody = null;
            for (Map.Entry<String, Object> entry : byUrl.entrySet()) {
                if (firstBody == null) {
                    firstBody = entry.getValue();
                }
                if (mockUrl.contains(entry.getKey())) {
                    return CompletableFuture.completedFuture(entry.getValue());
                }
            }
            return CompletableFuture.completedFuture(firstBody);
        }
        if (this.fetchResponse != null) {
            return CompletableFuture.completedFuture(this.fetchResponse);
        }
        ensureHttpClientUpToDate();

        String url = (String) url2;
        String method = (String) method2;
        @SuppressWarnings("unchecked")
        Map<String, Object> headersArg = (headers2 instanceof Map) ? (Map<String, Object>) headers2 : null;
        @SuppressWarnings("unchecked")
        Map<String, Object> headers = (Map<String, Object>) this.extend(this.headers, headersArg);
        String body = (String) body2;

        Object proxyUrlObj = this.checkProxyUrlSettings(url, method, headers, body);
        if (proxyUrlObj != null) {
            String proxyUrl = proxyUrlObj.toString();
            url = proxyUrl + this.urlEncoderForProxyUrl(url).toString();
        }

        if (this.verbose) {
            this.log(
                    "fetch Request:\n"
                    + this.id + " " + method + " " + url
                    + "\nRequestHeaders:\n" + this.json(headers)
                    + "\nRequestBody:\n" + this.json(body) + "\n"
            );
        }

         this.checkProxySettings(url, method, headers, body);

        List<String> headerKeys = new java.util.ArrayList<>(headers.keySet());
        String contentType = "";

        HttpRequest.Builder requestBuilder = HttpRequest.newBuilder();
        // Java's URI.create is strict (RFC 3986) and rejects characters like
        // ", |, {, }, ^, `, <, > in the query, even though Node fetch / axios
        // accept them. Some exchanges (e.g. coinsph parseArrayParam) emit
        // partially-encoded queries — `?symbols=%5B"BTCUSDT"%5D` — that round-
        // trip through TS but throw URISyntaxException here. Percent-encode
        // any remaining illegal chars before parsing.
        requestBuilder.uri(URI.create(escapeIllegalUriChars(url)));

        // Apply HTTP timeout
        if (this.timeout != null) {
            long timeoutMs;
            if (this.timeout instanceof Number) {
                timeoutMs = ((Number) this.timeout).longValue();
            } else {
                timeoutMs = Long.parseLong(this.timeout.toString());
            }
            if (timeoutMs > 0) {
                requestBuilder.timeout(java.time.Duration.ofMillis(timeoutMs));
            }
        }

        if (this.userAgent != null && this.userAgent.length() > 0) {
            requestBuilder.header("User-Agent", this.userAgent);
        }

        for (String key : headerKeys) {
            if (!key.toLowerCase().equals("content-type")) {
                Object v = headers.get(key);
                if (v != null) {
                    requestBuilder.header(key, v.toString());
                }
            } else {
                Object v = headers.get(key);
                if (v != null) {
                    contentType = v.toString();
                }
            }
        }

        // Build the HTTP request synchronously (no need to defer to a thread)
        if ("GET".equalsIgnoreCase(method)) {
            requestBuilder.GET();
        } else {
            String requestBody = (body != null) ? body : "";
            HttpRequest.BodyPublisher publisher = HttpRequest.BodyPublishers.ofString(requestBody, java.nio.charset.StandardCharsets.UTF_8);
            // only send Content-Type when the exchange set one, or there is an actual body.
            // forcing application/json on a body-less request (e.g. limitless DELETE
            // /orders/{id}) makes some APIs reject with "Body cannot be empty when
            // content-type is set to 'application/json'" — matches the other langs' HTTP clients
            if (!contentType.isEmpty()) {
                requestBuilder.header("Content-Type", contentType);
            } else if (!requestBody.isEmpty()) {
                requestBuilder.header("Content-Type", "application/json");
            }
            if ("POST".equalsIgnoreCase(method)) {
                requestBuilder.POST(publisher);
            } else if ("PUT".equalsIgnoreCase(method)) {
                requestBuilder.PUT(publisher);
            } else if ("DELETE".equalsIgnoreCase(method)) {
                requestBuilder.method("DELETE", publisher);
            } else if ("PATCH".equalsIgnoreCase(method)) {
                requestBuilder.method("PATCH", publisher);
            } else {
                requestBuilder.method(method, publisher);
            }
        }

        HttpRequest request = requestBuilder.build();

        final String finalMethod = method;
        final String finalUrl = url;
        final Map<String, Object> finalHeaders = headers;

        // Use sendAsync for non-blocking I/O — no thread is blocked during network I/O
        return this.httpClient.sendAsync(request, java.net.http.HttpResponse.BodyHandlers.ofByteArray())
                .thenApply(response -> processResponse(response, finalUrl, finalMethod, finalHeaders, body))
                .exceptionally(e -> throwMappedNetworkException(e, finalMethod, finalUrl));
    }

    private Object throwMappedNetworkException(Throwable e, String method, String url) {
        throw mapNetworkException(e, method, url);
    }

    private Object processResponse(HttpResponse<byte[]> response, String url, String method, Map<String, Object> requestHeaders, String body) {
        String result;
        byte[] bodyBytes = response.body();
        List<String> encHeader = response.headers().allValues("Content-Encoding");
        boolean gzip = false;
        for (String encVal : encHeader) {
            if (encVal.toLowerCase().contains("gzip")) {
                gzip = true;
                break;
            }
        }

        if (gzip) {
            try (java.io.ByteArrayInputStream bais = new java.io.ByteArrayInputStream(bodyBytes);
                 java.util.zip.GZIPInputStream gis = new java.util.zip.GZIPInputStream(bais)) {
                result = new String(gis.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            } catch (Exception inner) {
                throw new RuntimeException(inner);
            }
        } else {
            result = new String(bodyBytes, java.nio.charset.StandardCharsets.UTF_8);
        }

        Map<String, Object> responseHeaders = null;
        int httpStatusCode = -1;
        String httpStatusText = null;

        try {
            Map<String, List<String>> map = response.headers().map();
            responseHeaders = new java.util.HashMap<>();
            for (Map.Entry<String, List<String>> entry : map.entrySet()) {
                if (entry.getValue() != null && !entry.getValue().isEmpty()) {
                    responseHeaders.put(entry.getKey(), entry.getValue().get(0));
                }
            }
            this.last_response_headers = responseHeaders;
            this.last_request_headers = requestHeaders;
            httpStatusCode = response.statusCode();
            httpStatusText = null;
        } catch (Exception ignored) {
        }

        if (this.verbose) {
            this.log(
                    "handleRestResponse:\n"
                    + this.id + " " + method + " " + url + " " + httpStatusCode + " " + httpStatusText
                    + "\nResponseHeaders:\n" + this.json(responseHeaders)
                    + "\nResponseBody:\n" + result + "\n"
            );
        }

        Object responseBody;
        try {
            responseBody = JsonHelper.deserialize(result);
            if (this.returnResponseHeaders && responseBody instanceof Map) {
                @SuppressWarnings("unchecked")
                Map<String, Object> dict = (Map<String, Object>) responseBody;
                dict.put("headers", responseHeaders);
                responseBody = dict;
            }
        } catch (Exception parseErr) {
            responseBody = result;
        }

        Object res = handleErrors((long) httpStatusCode, httpStatusText, url, method, responseHeaders, result, responseBody, requestHeaders, body);
        if (res == null) {
            handleHttpStatusCode(httpStatusCode, httpStatusText, url, method, result);
        }

        return responseBody;
    }

    /**
     * Percent-encode the small set of characters that are legal in browser/Node
     * URLs but rejected by java.net.URI's strict RFC 3986 parser. Already-
     * encoded sequences (%XX) are left alone — we only touch raw illegal
     * chars. Scheme/authority/path/query are not parsed; this is a byte-level
     * pass over the URL string.
     */
    private static String escapeIllegalUriChars(String url) {
        if (url == null) return null;
        StringBuilder out = null;
        for (int i = 0; i < url.length(); i++) {
            char c = url.charAt(i);
            boolean illegal = (c == '"' || c == '<' || c == '>' || c == '\\'
                    || c == '^' || c == '`' || c == '{' || c == '|' || c == '}'
                    || c == ' ');
            if (!illegal) {
                if (out != null) out.append(c);
                continue;
            }
            if (out == null) {
                out = new StringBuilder(url.length() + 16);
                out.append(url, 0, i);
            }
            out.append('%');
            out.append(String.format("%02X", (int) c));
        }
        return (out == null) ? url : out.toString();
    }

    private RuntimeException mapNetworkException(Throwable e, String method, String url) {
        // Unwrap CompletionException if needed
        Throwable cause = e;
        while (cause instanceof java.util.concurrent.CompletionException && cause.getCause() != null) {
            cause = cause.getCause();
        }
        if (cause instanceof java.net.http.HttpTimeoutException) {
            String errorMessage = this.id + " " + method + " " + url + " " + cause.getMessage();
            return new RequestTimeout(errorMessage);
        }
        if (cause instanceof java.net.ConnectException
                || cause instanceof java.net.UnknownHostException
                || cause instanceof java.net.SocketException
                || cause instanceof java.io.IOException) {
            String errorMessage = this.id + " " + method + " " + url + " " + cause.getMessage();
            return new NetworkError(errorMessage);
        }
        if (cause instanceof RuntimeException) {
            return (RuntimeException) cause;
        }
        return new RuntimeException(cause);
    }

    public CompletableFuture<Object> fetch(Object url2, Object method2, Object headers2) {
        return fetch(url2, method2, headers2, null);
    }

    public CompletableFuture<Object> fetch(Object url2, Object method2) {
        return fetch(url2, method2, null, null);
    }

    public CompletableFuture<Object> fetch(Object url2) {
        return fetch(url2, null, null, null);
    }

    public void handleHttpStatusCode(Object code, Object reason, Object url, Object method, Object body) {
        String codeString = String.valueOf(code);

        Object codeInHttpExceptions = this.safeValue(this.httpExceptions, codeString);
        if (codeInHttpExceptions != null) {
            String errorMessage
                    = this.id + " "
                    + String.valueOf(method) + " "
                    + String.valueOf(url) + " "
                    + codeString + " "
                    + String.valueOf(reason) + " "
                    + String.valueOf(body);

            Throwable ex;
            if (codeInHttpExceptions instanceof Class) {
                Class<?> exClass = (Class<?>) codeInHttpExceptions;
                ex = newException(exClass, errorMessage);
            } else {
                ex = new RuntimeException(errorMessage);
            }

            if (ex instanceof RuntimeException) {
                throw (RuntimeException) ex;
            }
            throw new RuntimeException(ex);
        }
    }

    public void throwExactlyMatchedException(Map<String, Object> exact, String str, String message) {
        if (str == null) {
            return;
        }
        if (exact.containsKey(str)) {
            throw this.matchedException(exact.get(str), message);
        }
    }

    public void throwBroadlyMatchedException(Map<String, Object> broad, String str, String message) {
        if (str == null) {
            return;
        }
        // first key contained in the string wins, in the table's own key order
        for (String broadKey : new ArrayList<String>(broad.keySet())) {
            if (str.indexOf(broadKey) >= 0) {
                throw this.matchedException(broad.get(broadKey), message);
            }
        }
    }

    // builds the error an exceptions table maps a key to; a null entry is a plain RuntimeException
    private RuntimeException matchedException(Object errorClass, String message) {
        if (errorClass == null) {
            return new RuntimeException(String.valueOf(message));
        }
        if (!(errorClass instanceof Class<?> exClass)) {
            return new IllegalArgumentException("exception must be a Class");
        }
        Throwable ex = newException(exClass, String.valueOf(message));
        return (ex instanceof RuntimeException runtime) ? runtime : new RuntimeException(ex);
    }

    private Throwable newException(Class<?> exClass, String message) {
        try {
            try {
                var ctor = exClass.getDeclaredConstructor(String.class);
                ctor.setAccessible(true);
                Object obj = ctor.newInstance(message);
                if (obj instanceof Throwable) {
                    return (Throwable) obj;
                }
            } catch (NoSuchMethodException ignored) {
            }

            var defaultCtor = exClass.getDeclaredConstructor();
            defaultCtor.setAccessible(true);
            Object obj = defaultCtor.newInstance();
            if (obj instanceof Throwable) {
                return (Throwable) obj;
            }

            return new RuntimeException(message);
        } catch (Exception e) {
            return new RuntimeException(message, e);
        }
    }

    /**
     * Calls one implicit API endpoint by its generated name.
     *
     * <p>The type argument is the shape the endpoint's api leaf declares in the
     * TypeScript source (`{ 'cost': 1 } as Endpoint&lt;List&gt;`), which
     * build/generateImplicitAPI.ts writes onto every generated
     * io.github.ccxt.api method. It is a claim about the decoded JSON body, so
     * it is unchecked here for the same reason the rest of this class casts
     * unchecked: erasure means nothing is verified until a caller assigns the
     * value to a typed local, and the generated callers all widen to Object.
     *
     * <p>A response body that fails to parse as JSON is handed back as the raw
     * String (see handleRestResponse), so a T of Map/List is the documented
     * happy path rather than a runtime guarantee.
     */
    @SuppressWarnings("unchecked")
    public <T> CompletableFuture<T> callAsync(Object implicitEndpoint2, Object... args) {
        // First optional arg is "parameters"
        Object parameters = (args != null && args.length > 0) ? args[0] : null;

        if (parameters == null) {
            parameters = new HashMap<String, Object>();
        }

        String implicitEndpoint = (String) implicitEndpoint2;

        Object info = this.transformedApi.get(implicitEndpoint);
        if (info instanceof Map) {
            @SuppressWarnings("unchecked")
            Map<String, Object> endpointInfo = (Map<String, Object>) info;

            String method = (String) endpointInfo.get("method");
            String path   = (String) endpointInfo.get("path");
            @SuppressWarnings("unchecked")
            List<String> api = (List<String>) endpointInfo.get("api"); // transformApiNew stores a List<String> copy of the path

            Object costObj = endpointInfo.get("cost");
            Object cost = (costObj != null) ? costObj : 1;

            Map<String, Object> costMap  = new HashMap<>();
            costMap.put("cost", cost);

            // route through request () like the ts abstract classes do, so exchange overrides of
            // request () (session renewal, retries, validateServerSsl toggles, ...) apply to implicit endpoints too
            return (CompletableFuture<T>) (CompletableFuture<?>) this.request(path, api, method, parameters, costMap);

        }

        CompletableFuture<T> failed = new CompletableFuture<>();
        failed.completeExceptionally(new RuntimeException("Endpoint not found!"));
        return failed;
    }

    public boolean isEmpty(Object a) {
        if (a == null) {
            return true;
        }
        if (a instanceof String) {
            return ((String) a).isEmpty();
        }
        if (a instanceof java.util.List) {
            return ((java.util.List<?>) a).isEmpty();
        }
        if (a instanceof java.util.Map) {
            return ((java.util.Map<?, ?>) a).isEmpty();
        }
        return false;
    }

    public static void setProperty(Object obj, Object property, Object defaultValue) {
        if (obj == null || property == null) {
            return;
        }

        try {
            String propName = property.toString();
            // walk the superclass chain: base fields now live on BaseExchange (the parent of the
            // thin Exchange class), so getDeclaredField on the runtime class alone would miss them
            for (Class<?> clazz = obj.getClass(); clazz != null; clazz = clazz.getSuperclass()) {
                try {
                    java.lang.reflect.Field field = clazz.getDeclaredField(propName);
                    field.setAccessible(true);
                    field.set(obj, defaultValue);
                    return;
                } catch (NoSuchFieldException ignored) {}
            }
        }
        catch (Exception e) {
        }
    }

    public String fixStringifiedJsonMembers(Object content) {
        String str = (String)content;
        str = str.replace("\\", "");
        str = str.replace("\"{", "{");
        str = str.replace("}\"", "}");
        return str;
    }

    public String randomBytes(int length) {

        if (length <= 0) {
            throw new IllegalArgumentException("length must be greater than 0");
        }

        byte[] x = new byte[length];
        secureRandom.nextBytes(x);

        return bytesToHex(x);
    }

    private String bytesToHex(byte[] bytes) {
        return java.util.HexFormat.of().formatHex(bytes);
    }

    // EIP-712 typed-data encoder. Returns the pre-digest bytes
    // (0x1901 || domainSeparator || hashStruct(message)) that the caller
    // keccak256-hashes to get the signing digest. Implemented manually
    // rather than via web3j's StructuredDataEncoder because some exchanges
    // (e.g. Aster) use field names containing spaces, which web3j rejects
    // as invalid Solidity identifiers — the EIP-712 spec itself doesn't
    // require that restriction.
    @SuppressWarnings("unchecked")
    public byte[] ethEncodeStructuredData(Object domain2, Object messageTypes2, Object messageData2) {
        try {
            Map<String, Object> domain = (Map<String, Object>) domain2;
            Map<String, Object> messageTypes = (Map<String, Object>) messageTypes2;
            Map<String, Object> messageData = (Map<String, Object>) messageData2;

            // Infer EIP712Domain field set from the domain fields actually present.
            // Order is the canonical one (name, version, chainId, verifyingContract, salt).
            LinkedHashMap<String, String> canonicalDomainFields = new LinkedHashMap<>();
            canonicalDomainFields.put("name", "string");
            canonicalDomainFields.put("version", "string");
            canonicalDomainFields.put("chainId", "uint256");
            canonicalDomainFields.put("verifyingContract", "address");
            canonicalDomainFields.put("salt", "bytes32");
            List<Map<String, String>> eip712DomainType = new ArrayList<>();
            for (Map.Entry<String, String> e : canonicalDomainFields.entrySet()) {
                if (domain.containsKey(e.getKey())) {
                    LinkedHashMap<String, String> field = new LinkedHashMap<>();
                    field.put("name", e.getKey());
                    field.put("type", e.getValue());
                    eip712DomainType.add(field);
                }
            }

            LinkedHashMap<String, List<Map<String, String>>> types = new LinkedHashMap<>();
            types.put("EIP712Domain", eip712DomainType);
            for (Map.Entry<String, Object> e : messageTypes.entrySet()) {
                types.put(e.getKey(), (List<Map<String, String>>) e.getValue());
            }

            // The primary type is the EIP-712 root: the struct not referenced as a field type by
            // any other struct. Java maps don't preserve insertion order, so taking the first key
            // is unreliable and broke nested typed data (ERC-7739 TypedDataSign(Order contents,...))
            // by hashing the wrong struct. Resolve the root by reference analysis instead.
            java.util.Set<String> referencedTypes = new java.util.HashSet<>();
            for (Map.Entry<String, Object> e : messageTypes.entrySet()) {
                for (Map<String, String> field : (List<Map<String, String>>) e.getValue()) {
                    String referencedType = field.get("type");
                    int bracket = referencedType.indexOf("[");
                    if (bracket >= 0) {
                        referencedType = referencedType.substring(0, bracket);
                    }
                    if (messageTypes.containsKey(referencedType)) {
                        referencedTypes.add(referencedType);
                    }
                }
            }
            String primaryType = null;
            for (String typeName : messageTypes.keySet()) {
                if (!referencedTypes.contains(typeName)) {
                    primaryType = typeName;
                    break;
                }
            }
            if (primaryType == null) {
                primaryType = messageTypes.keySet().iterator().next();
            }

            byte[] domainSeparator = hashStruct("EIP712Domain", domain, types);
            byte[] messageHash = hashStruct(primaryType, messageData, types);

            byte[] result = new byte[2 + 32 + 32];
            result[0] = (byte) 0x19;
            result[1] = (byte) 0x01;
            System.arraycopy(domainSeparator, 0, result, 2, 32);
            System.arraycopy(messageHash, 0, result, 34, 32);
            return result;
        } catch (Exception e) {
            throw new RuntimeException("ethEncodeStructuredData failed: " + e.getMessage(), e);
        }
    }

    private static byte[] hashStruct(String primaryType, Map<String, Object> data, Map<String, List<Map<String, String>>> types) {
        String typeString = encodeType(primaryType, types);
        byte[] typeHash = keccak256(typeString.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        byte[] encodedData = encodeData(primaryType, data, types);
        byte[] buf = new byte[typeHash.length + encodedData.length];
        System.arraycopy(typeHash, 0, buf, 0, typeHash.length);
        System.arraycopy(encodedData, 0, buf, typeHash.length, encodedData.length);
        return keccak256(buf);
    }

    // encodeType per EIP-712: primaryType followed by sorted dependent struct types.
    private static String encodeType(String primaryType, Map<String, List<Map<String, String>>> types) {
        LinkedHashSet<String> deps = new LinkedHashSet<>();
        collectDependencies(primaryType, types, deps);
        deps.remove(primaryType);
        List<String> sortedDeps = new ArrayList<>(deps);
        java.util.Collections.sort(sortedDeps);
        sortedDeps.add(0, primaryType);
        StringBuilder sb = new StringBuilder();
        for (String typeName : sortedDeps) {
            sb.append(typeName).append("(");
            List<Map<String, String>> fields = types.get(typeName);
            for (int i = 0; i < fields.size(); i++) {
                if (i > 0) sb.append(",");
                Map<String, String> field = fields.get(i);
                sb.append(field.get("type")).append(" ").append(field.get("name"));
            }
            sb.append(")");
        }
        return sb.toString();
    }

    private static void collectDependencies(String typeName, Map<String, List<Map<String, String>>> types, LinkedHashSet<String> deps) {
        if (!types.containsKey(typeName) || deps.contains(typeName)) return;
        deps.add(typeName);
        for (Map<String, String> field : types.get(typeName)) {
            String fieldType = field.get("type");
            // Strip array suffix
            int idx = fieldType.indexOf('[');
            if (idx >= 0) fieldType = fieldType.substring(0, idx);
            if (types.containsKey(fieldType)) {
                collectDependencies(fieldType, types, deps);
            }
        }
    }

    private static byte[] encodeData(String primaryType, Map<String, Object> data, Map<String, List<Map<String, String>>> types) {
        List<byte[]> chunks = new ArrayList<>();
        for (Map<String, String> field : types.get(primaryType)) {
            String fieldName = field.get("name");
            String fieldType = field.get("type");
            chunks.add(encodeValue(fieldType, data.get(fieldName), types));
        }
        int total = 0;
        for (byte[] c : chunks) total += c.length;
        byte[] out = new byte[total];
        int pos = 0;
        for (byte[] c : chunks) {
            System.arraycopy(c, 0, out, pos, c.length);
            pos += c.length;
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static byte[] encodeValue(String type, Object value, Map<String, List<Map<String, String>>> types) {
        // Custom struct
        if (types.containsKey(type)) {
            return hashStruct(type, (Map<String, Object>) value, types);
        }
        // Array type
        if (type.endsWith("[]")) {
            String baseType = type.substring(0, type.length() - 2);
            List<Object> list = (List<Object>) value;
            List<byte[]> encoded = new ArrayList<>();
            int total = 0;
            for (Object item : list) {
                byte[] e = encodeValue(baseType, item, types);
                encoded.add(e);
                total += e.length;
            }
            byte[] buf = new byte[total];
            int pos = 0;
            for (byte[] e : encoded) {
                System.arraycopy(e, 0, buf, pos, e.length);
                pos += e.length;
            }
            return keccak256(buf);
        }
        // string: keccak256 of UTF-8 bytes
        if (type.equals("string")) {
            String s = value == null ? "" : value.toString();
            return keccak256(s.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        // dynamic bytes: keccak256 of the bytes
        if (type.equals("bytes")) {
            byte[] bytes = bytesFromValue(value);
            return keccak256(bytes);
        }
        // bytes1..bytes32: right-padded to 32
        if (type.startsWith("bytes")) {
            byte[] bytes = bytesFromValue(value);
            byte[] padded = new byte[32];
            System.arraycopy(bytes, 0, padded, 0, Math.min(bytes.length, 32));
            return padded;
        }
        // address: 20 bytes left-padded to 32
        if (type.equals("address")) {
            byte[] addr = bytesFromValue(value);
            byte[] padded = new byte[32];
            int copyLen = Math.min(addr.length, 20);
            System.arraycopy(addr, addr.length - copyLen, padded, 32 - copyLen, copyLen);
            return padded;
        }
        // bool
        if (type.equals("bool")) {
            byte[] padded = new byte[32];
            if (Boolean.TRUE.equals(value)) padded[31] = 1;
            return padded;
        }
        // uintNN / intNN
        if (type.startsWith("uint") || type.startsWith("int")) {
            java.math.BigInteger n;
            if (value instanceof java.math.BigInteger) n = (java.math.BigInteger) value;
            else if (value instanceof Number) n = java.math.BigInteger.valueOf(((Number) value).longValue());
            else if (value instanceof Boolean) n = ((Boolean) value) ? java.math.BigInteger.ONE : java.math.BigInteger.ZERO;
            else if (value instanceof String) {
                String s = (String) value;
                n = s.startsWith("0x") ? new java.math.BigInteger(s.substring(2), 16) : new java.math.BigInteger(s);
            } else {
                throw new RuntimeException("Unsupported numeric value for " + type + ": " + (value == null ? "null" : value.getClass()));
            }
            byte[] raw = n.toByteArray();
            byte[] padded = new byte[32];
            // Two's complement sign extension via signByte
            byte signByte = (n.signum() < 0) ? (byte) 0xff : (byte) 0x00;
            java.util.Arrays.fill(padded, signByte);
            int copyLen = Math.min(raw.length, 32);
            System.arraycopy(raw, raw.length - copyLen, padded, 32 - copyLen, copyLen);
            return padded;
        }
        throw new RuntimeException("Unsupported EIP-712 type: " + type);
    }

    private static byte[] bytesFromValue(Object value) {
        if (value instanceof byte[]) return (byte[]) value;
        if (value instanceof String) {
            String s = (String) value;
            if (s.startsWith("0x") || s.startsWith("0X")) s = s.substring(2);
            if (s.length() % 2 != 0) s = "0" + s;
            byte[] out = new byte[s.length() / 2];
            for (int i = 0; i < out.length; i++) {
                out[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
            }
            return out;
        }
        throw new RuntimeException("Cannot interpret value as bytes: " + (value == null ? "null" : value.getClass()));
    }

    private static byte[] keccak256(byte[] input) {
        return Crypto.keccakDigest(input);
    }

    public Object packb(Object data) {
        try (java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
             java.io.DataOutputStream packer = new java.io.DataOutputStream(out)) {
            // Java Maps don't preserve insertion order, but msgpack signatures
            // (e.g. Hyperliquid) require a canonical field order. Match the Go
            // port's strategy (go/v4/exchange_eth.go): per-exchange schemas
            // reorder action dicts before packing. Schemas are looked up by
            // the value of the "type" key and applied recursively (nested
            // orders, builder, trigger spec, etc.).
            Object normalized = applyMsgpackSchema(data, null);
            packValue(packer, normalized);
            packer.flush();
            return out.toByteArray();
        } catch (java.io.IOException e) {
            throw new RuntimeException("packb failed", e);
        }
    }

    // A msgpack schema declares the canonical field order for a Map value
    // and, for fields whose value is itself a Map or a List of Maps, an
    // optional nested schema. Mirrors the typed structs in
    // go/v4/exchange_eth.go (OrderMessage, OrderHyperliquid, etc.).
    private static final class MsgpackSchema {
        final String[] fields;
        final Map<String, MsgpackSchema> children = new HashMap<>();
        MsgpackSchema(String... fields) { this.fields = fields; }
        MsgpackSchema with(String field, MsgpackSchema child) { children.put(field, child); return this; }
    }

    private static final Map<String, MsgpackSchema> HYPERLIQUID_SCHEMAS = buildHyperliquidSchemas();

    private static Map<String, MsgpackSchema> buildHyperliquidSchemas() {
        // Nested types (no "type" discriminator — referenced from parents).
        MsgpackSchema timeInForce = new MsgpackSchema("tif");
        MsgpackSchema triggerSpec = new MsgpackSchema("isMarket", "triggerPx", "tpsl");
        MsgpackSchema orderKind = new MsgpackSchema("limit", "trigger")
            .with("limit", timeInForce)
            .with("trigger", triggerSpec);
        MsgpackSchema orderHyperliquid = new MsgpackSchema("a", "b", "p", "s", "r", "t", "c")
            .with("t", orderKind);
        MsgpackSchema builder = new MsgpackSchema("b", "f");
        MsgpackSchema cancel = new MsgpackSchema("a", "o");
        MsgpackSchema modify = new MsgpackSchema("oid", "order")
            .with("order", orderHyperliquid);
        MsgpackSchema cancelByCloidItem = new MsgpackSchema("asset", "cloid");
        MsgpackSchema twapSpec = new MsgpackSchema("a", "b", "s", "r", "m", "t");

        // Top-level action schemas (keyed by the value of the "type" field).
        Map<String, MsgpackSchema> schemas = new HashMap<>();
        schemas.put("order", new MsgpackSchema("type", "orders", "grouping", "builder")
            .with("orders", orderHyperliquid)
            .with("builder", builder));
        // "f" is the optional fast flag, only present when true (absent keys are skipped)
        schemas.put("cancel", new MsgpackSchema("type", "cancels", "f")
            .with("cancels", cancel));
        schemas.put("cancelByCloid", new MsgpackSchema("type", "cancels", "f")
            .with("cancels", cancelByCloidItem));
        schemas.put("batchModify", new MsgpackSchema("type", "modifies")
            .with("modifies", modify));
        schemas.put("withdraw3", new MsgpackSchema("hyperliquidChain", "signatureChainId", "destination", "amount", "time", "type"));
        schemas.put("usdSend", new MsgpackSchema("hyperliquidChain", "signatureChainId", "destination", "amount", "time", "type"));
        schemas.put("usdClassTransfer", new MsgpackSchema("hyperliquidChain", "signatureChainId", "type", "amount", "toPerp", "nonce"));
        schemas.put("spotSend", new MsgpackSchema("hyperliquidChain", "signatureChainId", "destination", "token", "amount", "time", "type"));
        schemas.put("subAccountTransfer", new MsgpackSchema("type", "subAccountUser", "isDeposit", "usd"));
        schemas.put("subAccountSpotTransfer", new MsgpackSchema("type", "subAccountUser", "isDeposit", "token", "amount"));
        schemas.put("vaultTransfer", new MsgpackSchema("type", "vaultAddress", "isDeposit", "usd"));
        schemas.put("createSubAccount", new MsgpackSchema("type", "name"));
        schemas.put("createVault", new MsgpackSchema("type", "name", "description", "initialUsd", "nonce"));
        schemas.put("updateLeverage", new MsgpackSchema("type", "asset", "isCross", "leverage"));
        schemas.put("updateIsolatedMargin", new MsgpackSchema("type", "asset", "isBuy", "Ntli"));
        schemas.put("twapOrder", new MsgpackSchema("type", "twap").with("twap", twapSpec));
        schemas.put("twapCancel", new MsgpackSchema("type", "a", "t"));
        schemas.put("scheduleCancel", new MsgpackSchema("type", "time"));
        schemas.put("setReferrer", new MsgpackSchema("type", "code"));
        schemas.put("agentSetAbstraction", new MsgpackSchema("type", "abstraction"));
        schemas.put("reserveRequestWeight", new MsgpackSchema("type", "weight"));
        return schemas;
    }

    // Recursively reorders Maps according to the per-exchange schema so that
    // msgpack output matches the byte order the exchange's signature verifier
    // expects. Top-level entry uses schema=null and resolves via the value's
    // "type" field; deeper levels pass an explicit schema for nested values.
    @SuppressWarnings("unchecked")
    private Object applyMsgpackSchema(Object value, MsgpackSchema schema) {
        if (value instanceof Map) {
            Map<String, Object> map = (Map<String, Object>) value;
            // Top-level: look up the schema by the "type" field if applicable.
            if (schema == null) {
                schema = lookupTopLevelSchema(map);
            }
            if (schema != null) {
                java.util.LinkedHashMap<String, Object> ordered = new java.util.LinkedHashMap<>();
                for (String field : schema.fields) {
                    if (map.containsKey(field)) {
                        ordered.put(field, applyMsgpackSchema(map.get(field), schema.children.get(field)));
                    }
                }
                return ordered;
            }
            // No schema: keep existing iteration order but recurse into values.
            java.util.LinkedHashMap<String, Object> copy = new java.util.LinkedHashMap<>();
            for (Map.Entry<String, Object> entry : map.entrySet()) {
                copy.put(entry.getKey(), applyMsgpackSchema(entry.getValue(), null));
            }
            return copy;
        }
        if (value instanceof List) {
            List<Object> list = (List<Object>) value;
            List<Object> copy = new ArrayList<>();
            for (Object item : list) {
                // List items inherit the parent field's schema.
                copy.add(applyMsgpackSchema(item, schema));
            }
            return copy;
        }
        return value;
    }

    private MsgpackSchema lookupTopLevelSchema(Map<String, Object> map) {
        if (!"hyperliquid".equals(this.id)) return null;
        Object typeValue = map.get("type");
        if (typeValue instanceof String) {
            return HYPERLIQUID_SCHEMAS.get(typeValue);
        }
        return null;
    }

    // Write-only MessagePack encoder; byte-identical to msgpack-core's default MessagePacker.
    @SuppressWarnings("unchecked")
    private static void packValue(java.io.DataOutputStream out, Object value) throws java.io.IOException {
        if (value == null) {
            out.writeByte(0xc0);
        } else if (value instanceof Boolean) {
            out.writeByte((Boolean) value ? 0xc3 : 0xc2);
        } else if (value instanceof Byte || value instanceof Short || value instanceof Integer || value instanceof Long) {
            packLong(out, ((Number) value).longValue());
        } else if (value instanceof java.math.BigInteger) {
            java.math.BigInteger big = (java.math.BigInteger) value;
            if (big.bitLength() <= 63) {
                packLong(out, big.longValue());
            } else if (big.bitLength() == 64 && big.signum() == 1) {
                out.writeByte(0xcf);
                out.writeLong(big.longValue());
            } else {
                throw new IllegalArgumentException("MessagePack cannot serialize BigInteger larger than 2^64-1");
            }
        } else if (value instanceof Float) {
            out.writeByte(0xca);
            out.writeFloat((Float) value);
        } else if (value instanceof Double) {
            out.writeByte(0xcb);
            out.writeDouble((Double) value);
        } else if (value instanceof String) {
            byte[] bytes = ((String) value).getBytes(StandardCharsets.UTF_8);
            packHeader(out, bytes.length, 0xa0, 32, 0xd9, 0xda);
            out.write(bytes);
        } else if (value instanceof byte[]) {
            byte[] bytes = (byte[]) value;
            packHeader(out, bytes.length, -1, 0, 0xc4, 0xc5);
            out.write(bytes);
        } else if (value instanceof Map) {
            Map<Object, Object> map = (Map<Object, Object>) value;
            packHeader(out, map.size(), 0x80, 16, -1, 0xde);
            for (Map.Entry<Object, Object> entry : map.entrySet()) {
                packValue(out, entry.getKey());
                packValue(out, entry.getValue());
            }
        } else if (value instanceof List) {
            List<Object> list = (List<Object>) value;
            packHeader(out, list.size(), 0x90, 16, -1, 0xdc);
            for (Object item : list) {
                packValue(out, item);
            }
        } else {
            // Best-effort fallback for unknown types
            packValue(out, value.toString());
        }
    }

    private static void packLong(java.io.DataOutputStream out, long v) throws java.io.IOException {
        if (v >= -32 && v < 128) { out.writeByte((int) v); }
        else if (v >= 0) {
            if (v < 256) { out.writeByte(0xcc); out.writeByte((int) v); }
            else if (v < 65536) { out.writeByte(0xcd); out.writeShort((int) v); }
            else if (v < 4294967296L) { out.writeByte(0xce); out.writeInt((int) v); }
            else { out.writeByte(0xcf); out.writeLong(v); }
        }
        else if (v >= -128) { out.writeByte(0xd0); out.writeByte((int) v); }
        else if (v >= -32768) { out.writeByte(0xd1); out.writeShort((int) v); }
        else if (v >= Integer.MIN_VALUE) { out.writeByte(0xd2); out.writeInt((int) v); }
        else { out.writeByte(0xd3); out.writeLong(v); }
    }

    // fix (code|n below fixLimit, fixCode < 0 = none), then 8-bit (code8 < 0 = none), 16-bit, 32-bit (code16 + 1).
    private static void packHeader(java.io.DataOutputStream out, int n, int fixCode, int fixLimit, int code8, int code16) throws java.io.IOException {
        if (fixCode >= 0 && n < fixLimit) { out.writeByte(fixCode | n); }
        else if (code8 >= 0 && n < 256) { out.writeByte(code8); out.writeByte(n); }
        else if (n < 65536) { out.writeByte(code16); out.writeShort(n); }
        else { out.writeByte(code16 + 1); out.writeInt(n); }
    }

    public int binaryLength(Object binary) {
        if (binary instanceof byte[]) {
            return ((byte[]) binary).length;

        } else if (binary instanceof String) {
            return ((String) binary).length();

        } else {
            throw new IllegalArgumentException(
                "unsupported binary: " + binary.getClass()
            );
        }
    }

    @SuppressWarnings("unchecked")
    public byte[] ethAbiEncode(Object types2, Object args2)
    {
        // static abi.encode: each argument becomes a 32-byte word, concatenated. Reuses the
        // EIP-712 word encoder (encodeValue) which already left-pads uint/address and right-pads
        // bytesN exactly as abi.encode does for static types (the only types used here: bytes32,
        // uint256, address, uint8). The caller keccak-hashes the result.
        List<Object> types = (List<Object>) types2;
        List<Object> args = (List<Object>) args2;
        Map<String, List<Map<String, String>>> noStructs = new java.util.HashMap<>();
        List<byte[]> words = new ArrayList<>();
        int total = 0;
        for (int i = 0; i < types.size(); i++) {
            byte[] word = encodeValue((String) types.get(i), args.get(i), noStructs);
            words.add(word);
            total += word.length;
        }
        byte[] out = new byte[total];
        int pos = 0;
        for (byte[] w : words) {
            System.arraycopy(w, 0, out, pos, w.length);
            pos += w.length;
        }
        return out;
    }

    public String starknetEncodeStructuredData(Object domain2, Object messageTypes2, Object messageData2, Object address)
    {
        // throw new RuntimeException("Not implemented");
        return ""; // to do later
    }

    public String starknetSign(Object msgHash, Object privateKey)
    {
        // throw new RuntimeException("Not implemented");
        return ""; // to do later
    }

    public String extendedStarknetSign(Object msgHash, Object privateKey)
    {
        BigInteger hash = extendedParseStarknetBigInteger(msgHash);
        BigInteger key = extendedParseStarknetBigInteger(privateKey);
        BigInteger[] signature = extendedStarknetSignBigInteger(hash, key);
        return this.json(new ArrayList<Object>(Arrays.asList(signature[0].toString(), signature[1].toString())));
    }

    public String extendedStarknetGetSelectorFromName(Object name)
    {
        String functionName = name.toString();
        if (functionName.equals("__default__") || functionName.equals("__l1_default__")) {
            return "0";
        }
        byte[] digest = keccak256(functionName.getBytes(StandardCharsets.US_ASCII));
        return extendedField(extendedBigIntegerFromUnsignedBytes(digest), EXTENDED_STARKNET_SELECTOR_MASK).toString();
    }

    public String extendedStarknetComputePoseidonHashOnElements(Object data)
    {
        if (!(data instanceof Iterable<?>)) {
            throw new RuntimeException("extendedStarknetComputePoseidonHashOnElements() requires an array");
        }
        ArrayList<BigInteger> padded = new ArrayList<>();
        for (Object value : (Iterable<?>) data) {
            padded.add(extendedParseStarknetBigInteger(value));
        }
        padded.add(BigInteger.ONE);
        while ((padded.size() % EXTENDED_STARKNET_POSEIDON_RATE) != 0) {
            padded.add(BigInteger.ZERO);
        }
        BigInteger[] state = new BigInteger[] { BigInteger.ZERO, BigInteger.ZERO, BigInteger.ZERO };
        for (int i = 0; i < padded.size(); i += EXTENDED_STARKNET_POSEIDON_RATE) {
            for (int j = 0; j < EXTENDED_STARKNET_POSEIDON_RATE; j++) {
                state[j] = state[j].add(padded.get(i + j));
            }
            state = extendedPoseidonHash(state);
        }
        return state[0].toString();
    }

    private static final BigInteger EXTENDED_STARKNET_FIELD_PRIME = new BigInteger("3618502788666131213697322783095070105623107215331596699973092056135872020481");
    private static final BigInteger EXTENDED_STARKNET_ALPHA = BigInteger.ONE;
    private static final BigInteger EXTENDED_STARKNET_BETA = new BigInteger("3141592653589793238462643383279502884197169399375105820974944592307816406665");
    private static final BigInteger EXTENDED_STARKNET_EC_ORDER = new BigInteger("3618502788666131213697322783095070105526743751716087489154079457884512865583");
    private static final BigInteger EXTENDED_STARKNET_EC_GEN_X = new BigInteger("874739451078007766457464989774322083649278607533249481151382481072868806602");
    private static final BigInteger EXTENDED_STARKNET_EC_GEN_Y = new BigInteger("152666792071518830868575557812948353041420400780739481342941381225525861407");
    private static final BigInteger EXTENDED_STARKNET_SELECTOR_MASK = BigInteger.ONE.shiftLeft(250);
    private static final int EXTENDED_STARKNET_ELEMENT_BITS_ECDSA = 251;
    private static final int EXTENDED_STARKNET_POSEIDON_RATE = 2;
    private static final int EXTENDED_STARKNET_POSEIDON_CAPACITY = 1;
    private static final int EXTENDED_STARKNET_POSEIDON_ROUNDS_FULL = 8;
    private static final int EXTENDED_STARKNET_POSEIDON_ROUNDS_PARTIAL = 83;
    private static final BigInteger[][] EXTENDED_STARKNET_POSEIDON_ROUND_CONSTANTS = extendedBuildPoseidonRoundConstants();
    private static final BigInteger[][] EXTENDED_STARKNET_POSEIDON_MDS = new BigInteger[][] {
        new BigInteger[] { BigInteger.valueOf(3), BigInteger.ONE, BigInteger.ONE },
        new BigInteger[] { BigInteger.ONE, BigInteger.valueOf(-1), BigInteger.ONE },
        new BigInteger[] { BigInteger.ONE, BigInteger.ONE, BigInteger.valueOf(-2) },
    };

    private static BigInteger extendedParseStarknetBigInteger(Object value)
    {
        if (value == null) {
            throw new RuntimeException("invalid starknet integer");
        }
        if (value instanceof BigInteger) {
            return (BigInteger) value;
        }
        if (value instanceof Number) {
            return BigInteger.valueOf(((Number) value).longValue());
        }
        String text = value.toString().trim();
        if (text.startsWith("0x") || text.startsWith("0X")) {
            return new BigInteger(text.substring(2), 16);
        }
        return new BigInteger(text, 10);
    }

    private static BigInteger extendedField(BigInteger value)
    {
        return extendedField(value, EXTENDED_STARKNET_FIELD_PRIME);
    }

    private static BigInteger extendedField(BigInteger value, BigInteger modulus)
    {
        BigInteger result = value.mod(modulus);
        return (result.signum() < 0) ? result.add(modulus) : result;
    }

    private static BigInteger extendedBigIntegerFromUnsignedBytes(byte[] bytes)
    {
        return new BigInteger(1, bytes);
    }

    private static byte[] extendedUnsignedBytes(BigInteger value)
    {
        byte[] bytes = value.toByteArray();
        if ((bytes.length > 1) && (bytes[0] == 0)) {
            return Arrays.copyOfRange(bytes, 1, bytes.length);
        }
        return bytes;
    }

    private static byte[] extendedPrepareMessageHash(BigInteger msgHash)
    {
        if ((msgHash.bitLength() % 8 >= 1) && (msgHash.bitLength() % 8 <= 4) && (msgHash.bitLength() >= 248)) {
            msgHash = msgHash.shiftLeft(4);
        }
        return extendedUnsignedBytes(msgHash);
    }

    private static BigInteger[] extendedStarknetSignBigInteger(BigInteger msgHash, BigInteger privateKey)
    {
        if ((msgHash.signum() < 0) || (msgHash.compareTo(BigInteger.ONE.shiftLeft(EXTENDED_STARKNET_ELEMENT_BITS_ECDSA)) >= 0)) {
            throw new RuntimeException("Message not signable.");
        }
        BigInteger seed = BigInteger.valueOf(32);
        while (true) {
            BigInteger k = extendedGenerateKRFC6979(msgHash, privateKey, seed);
            seed = seed.add(BigInteger.ONE);
            BigInteger r = extendedEcMult(k, new ExtendedStarknetPoint(EXTENDED_STARKNET_EC_GEN_X, EXTENDED_STARKNET_EC_GEN_Y)).x;
            if (extendedIsInvalidSignatureValue(r)) {
                continue;
            }
            BigInteger temp = msgHash.add(r.multiply(privateKey)).mod(EXTENDED_STARKNET_EC_ORDER);
            if (temp.equals(BigInteger.ZERO)) {
                continue;
            }
            BigInteger w = extendedDivMod(k, temp, EXTENDED_STARKNET_EC_ORDER);
            BigInteger s = extendedDivMod(BigInteger.ONE, w, EXTENDED_STARKNET_EC_ORDER);
            if (extendedIsInvalidSignatureValue(s)) {
                continue;
            }
            return new BigInteger[] { r, s };
        }
    }

    private static BigInteger extendedGenerateKRFC6979(BigInteger msgHash, BigInteger privateKey, BigInteger seed)
    {
        return extendedGenerateKRFC6979(EXTENDED_STARKNET_EC_ORDER, privateKey, extendedPrepareMessageHash(msgHash), extendedUnsignedBytes(seed));
    }

    private static BigInteger extendedGenerateKRFC6979(BigInteger order, BigInteger secretExponent, byte[] data, byte[] extraEntropy)
    {
        int qlen = order.bitLength();
        int holen = 32;
        int rolen = (qlen + 7) / 8;
        byte[] bx = extendedBytesConcat(extendedNumberToString(secretExponent, order), extendedBits2Octets(data, order), extraEntropy);
        byte[] v = new byte[holen];
        Arrays.fill(v, (byte) 1);
        byte[] k = new byte[holen];
        k = extendedHmacSha256(k, extendedBytesConcat(v, new byte[] { 0 }, bx));
        v = extendedHmacSha256(k, v);
        k = extendedHmacSha256(k, extendedBytesConcat(v, new byte[] { 1 }, bx));
        v = extendedHmacSha256(k, v);
        while (true) {
            java.io.ByteArrayOutputStream t = new java.io.ByteArrayOutputStream();
            while (t.size() < rolen) {
                v = extendedHmacSha256(k, v);
                try {
                    t.write(v);
                } catch (java.io.IOException e) {
                    throw new RuntimeException(e);
                }
            }
            BigInteger secret = extendedBits2Int(t.toByteArray(), qlen);
            if ((secret.compareTo(BigInteger.ONE) >= 0) && (secret.compareTo(order) < 0)) {
                return secret;
            }
            k = extendedHmacSha256(k, extendedBytesConcat(v, new byte[] { 0 }));
            v = extendedHmacSha256(k, v);
        }
    }

    private static byte[] extendedHmacSha256(byte[] key, byte[] data)
    {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static byte[] extendedBytesConcat(byte[]... arrays)
    {
        int length = 0;
        for (byte[] array : arrays) {
            length += array.length;
        }
        byte[] result = new byte[length];
        int offset = 0;
        for (byte[] array : arrays) {
            System.arraycopy(array, 0, result, offset, array.length);
            offset += array.length;
        }
        return result;
    }

    private static int extendedOrderLength(BigInteger order)
    {
        return (1 + order.toString(16).length()) / 2;
    }

    private static byte[] extendedNumberToString(BigInteger value, BigInteger order)
    {
        int length = extendedOrderLength(order);
        byte[] bytes = extendedUnsignedBytes(value);
        if (bytes.length == length) {
            return bytes;
        }
        byte[] result = new byte[length];
        if (bytes.length > length) {
            System.arraycopy(bytes, bytes.length - length, result, 0, length);
        } else {
            System.arraycopy(bytes, 0, result, length - bytes.length, bytes.length);
        }
        return result;
    }

    private static byte[] extendedNumberToStringCrop(BigInteger value, BigInteger order)
    {
        byte[] bytes = extendedNumberToString(value, order);
        int length = extendedOrderLength(order);
        return (bytes.length == length) ? bytes : Arrays.copyOf(bytes, length);
    }

    private static BigInteger extendedBits2Int(byte[] data, int qlen)
    {
        BigInteger x = extendedBigIntegerFromUnsignedBytes(data);
        int bitLength = data.length * 8;
        if (bitLength > qlen) {
            return x.shiftRight(bitLength - qlen);
        }
        return x;
    }

    private static byte[] extendedBits2Octets(byte[] data, BigInteger order)
    {
        BigInteger z1 = extendedBits2Int(data, order.bitLength());
        BigInteger z2 = z1.subtract(order);
        if (z2.signum() < 0) {
            z2 = z1;
        }
        return extendedNumberToStringCrop(z2, order);
    }

    private static boolean extendedIsInvalidSignatureValue(BigInteger value)
    {
        return (value.signum() <= 0) || (value.compareTo(BigInteger.ONE.shiftLeft(EXTENDED_STARKNET_ELEMENT_BITS_ECDSA)) >= 0);
    }

    private static BigInteger extendedDivMod(BigInteger n, BigInteger m, BigInteger p)
    {
        return extendedField(n.multiply(m.modInverse(p)), p);
    }

    private static ExtendedStarknetPoint extendedEcAdd(ExtendedStarknetPoint point1, ExtendedStarknetPoint point2)
    {
        if (point1.x.subtract(point2.x).mod(EXTENDED_STARKNET_FIELD_PRIME).equals(BigInteger.ZERO)) {
            throw new RuntimeException("Points must have different x coordinates.");
        }
        BigInteger slope = extendedDivMod(point1.y.subtract(point2.y), point1.x.subtract(point2.x), EXTENDED_STARKNET_FIELD_PRIME);
        BigInteger x = extendedField(slope.multiply(slope).subtract(point1.x).subtract(point2.x));
        BigInteger y = extendedField(slope.multiply(point1.x.subtract(x)).subtract(point1.y));
        return new ExtendedStarknetPoint(x, y);
    }

    private static ExtendedStarknetPoint extendedEcDouble(ExtendedStarknetPoint point)
    {
        if (point.y.mod(EXTENDED_STARKNET_FIELD_PRIME).equals(BigInteger.ZERO)) {
            throw new RuntimeException("Point y coordinate cannot be zero.");
        }
        BigInteger slope = extendedDivMod(BigInteger.valueOf(3).multiply(point.x).multiply(point.x).add(EXTENDED_STARKNET_ALPHA), BigInteger.valueOf(2).multiply(point.y), EXTENDED_STARKNET_FIELD_PRIME);
        BigInteger x = extendedField(slope.multiply(slope).subtract(BigInteger.valueOf(2).multiply(point.x)));
        BigInteger y = extendedField(slope.multiply(point.x.subtract(x)).subtract(point.y));
        return new ExtendedStarknetPoint(x, y);
    }

    private static ExtendedStarknetPoint extendedEcMult(BigInteger scalar, ExtendedStarknetPoint point)
    {
        if (scalar.equals(BigInteger.ONE)) {
            return point;
        }
        if (scalar.mod(BigInteger.valueOf(2)).equals(BigInteger.ZERO)) {
            return extendedEcMult(scalar.divide(BigInteger.valueOf(2)), extendedEcDouble(point));
        }
        return extendedEcAdd(extendedEcMult(scalar.subtract(BigInteger.ONE), point), point);
    }

    private static class ExtendedStarknetPoint {
        BigInteger x;
        BigInteger y;
        ExtendedStarknetPoint(BigInteger x, BigInteger y) {
            this.x = x;
            this.y = y;
        }
    }

    private static BigInteger[][] extendedBuildPoseidonRoundConstants()
    {
        int rounds = EXTENDED_STARKNET_POSEIDON_ROUNDS_FULL + EXTENDED_STARKNET_POSEIDON_ROUNDS_PARTIAL;
        int width = EXTENDED_STARKNET_POSEIDON_RATE + EXTENDED_STARKNET_POSEIDON_CAPACITY;
        BigInteger[][] constants = new BigInteger[rounds][width];
        for (int i = 0; i < rounds; i++) {
            for (int j = 0; j < width; j++) {
                constants[i][j] = extendedPoseidonRoundConstant("Hades", width * i + j);
            }
        }
        return constants;
    }

    private static BigInteger extendedPoseidonRoundConstant(String name, int index)
    {
        try {
            java.security.MessageDigest sha256 = java.security.MessageDigest.getInstance("SHA-256");
            byte[] digest = sha256.digest((name + Integer.toString(index)).getBytes(StandardCharsets.UTF_8));
            return extendedField(extendedBigIntegerFromUnsignedBytes(digest));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new RuntimeException(e);
        }
    }

    private static BigInteger extendedPoseidonSbox(BigInteger value)
    {
        return value.modPow(BigInteger.valueOf(3), EXTENDED_STARKNET_FIELD_PRIME);
    }

    private static BigInteger[] extendedPoseidonRound(BigInteger[] values, boolean isFull, int index)
    {
        BigInteger[] current = new BigInteger[values.length];
        for (int i = 0; i < values.length; i++) {
            current[i] = extendedField(values[i].add(EXTENDED_STARKNET_POSEIDON_ROUND_CONSTANTS[index][i]));
        }
        if (isFull) {
            for (int i = 0; i < current.length; i++) {
                current[i] = extendedPoseidonSbox(current[i]);
            }
        } else {
            current[current.length - 1] = extendedPoseidonSbox(current[current.length - 1]);
        }
        BigInteger[] result = new BigInteger[EXTENDED_STARKNET_POSEIDON_MDS.length];
        for (int row = 0; row < EXTENDED_STARKNET_POSEIDON_MDS.length; row++) {
            BigInteger acc = BigInteger.ZERO;
            for (int i = 0; i < current.length; i++) {
                acc = acc.add(EXTENDED_STARKNET_POSEIDON_MDS[row][i].multiply(current[i]));
            }
            result[row] = extendedField(acc);
        }
        return result;
    }

    private static BigInteger[] extendedPoseidonHash(BigInteger[] values)
    {
        if (values.length != (EXTENDED_STARKNET_POSEIDON_RATE + EXTENDED_STARKNET_POSEIDON_CAPACITY)) {
            throw new RuntimeException("Poseidon: wrong values length");
        }
        BigInteger[] current = new BigInteger[values.length];
        for (int i = 0; i < values.length; i++) {
            current[i] = extendedField(values[i]);
        }
        int roundIndex = 0;
        int halfRoundsFull = EXTENDED_STARKNET_POSEIDON_ROUNDS_FULL / 2;
        for (int i = 0; i < halfRoundsFull; i++) {
            current = extendedPoseidonRound(current, true, roundIndex++);
        }
        for (int i = 0; i < EXTENDED_STARKNET_POSEIDON_ROUNDS_PARTIAL; i++) {
            current = extendedPoseidonRound(current, false, roundIndex++);
        }
        for (int i = 0; i < halfRoundsFull; i++) {
            current = extendedPoseidonRound(current, true, roundIndex++);
        }
        return current;
    }

    // public Object starknetEncodeStructuredData(Object domain2, Object messageTypes2, Object messageData2, Object address)
    // {
    //     throw new RuntimeException("Not implemented");
    // }

    public Object retrieveStarkAccount(Object signature, Object accountClassHash, Object accountProxyClassHash)
    {
        // Starknet signing is not ported to Java; keep the base's account-map shape with no keys set
        return new HashMap<String, Object>();
    }

    public void checkRequiredDependencies()
    {
        // stub to implement later
    }

    public Object retrieveDydxCredentials(Object entropy)
    {
        // throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
        return "";
    }

    public int randNumber(int size) {
        if (size <= 0) {
            return 0;
        }
        StringBuilder number = new StringBuilder(size);
        // Leading digit 1-9 so Integer.parseInt round-trips the requested width.
        number.append(1 + secureRandom.nextInt(9));
        for (int i = 1; i < size; i++) {
            number.append(secureRandom.nextInt(10));
        }
        return Integer.parseInt(number.toString());
    }

    public CompletableFuture<Void> loadDydxProtos()
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public String encodeDydxTxForSimulation(
        Object message,
        Object memo,
        Object sequence,
        Object publicKey)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public Long toDydxLong(Object numStr)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public Object encodeDydxTxForSigning(
        Object message,
        Object memo,
        Object chainId,
        Object account,
        Object authenticators,
        Object fee)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public String encodeDydxTxRaw(Object signDoc, Object signature)
    {
        throw new RuntimeException("Dydx currently does not support create order / transfer asset in java language");
    }

    public CompletableFuture<Void> getZKTransferSignatureObj(Object seed, Object parameters)
    {
        throw new RuntimeException("Apex currently does not support create order in java language");
    }

    public CompletableFuture<Void> getZKContractSignatureObj(Object seed, Object parameters)
    {
        throw new RuntimeException("Apex currently does not support create order in java language");
    }

    public CompletableFuture<Object> loadLighterLibrary(Object libraryPath,  Object chainId,  Object privateKey,  Object apiKeyIndex,  Object accountIndex,  Object createClient)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterCreateClient(Object signer, Object chainId, Object privateKey, Object apiKeyIndex, Object accountIndex)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignApproveIntegrator(Object signer, Object request)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterGenerateApiKey(Object signer)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignChangePubkey(Object signer, Object request)
    {
        throw new NotSupported(this.id + " lighter is not supported in java yet");
    }

    public Object lighterSignCreateGroupedOrders(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCreateOrder(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCancelOrder(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignWithdraw(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCreateSubAccount(Object signer, Object request)
    {
        return null;
    }

    public Object lighterSignCancelAllOrders(Object signer, Object request)
    {
        return null;
    }


    public Object lighterSignModifyOrder(Object signer, Object request)
    {
        return null;
    }


    public Object lighterSignTransfer(Object signer, Object request)
    {
        return null;
    }


    public Object lighterSignUpdateLeverage(Object signer, Object request)
    {
        return null;
    }


    public String lighterCreateAuthToken(Object signer, Object request)
    {
        return null;
    }


    public Object lighterSignUpdateMargin(Object signer, Object request)
    {
        return null;
    }

    public String strip(Object str) {
        var str2 = (String)str;
        return str2.trim();
    }

    public String decode(Object str) {
        return (String)str;
    }

    public String binaryToBase58(Object buff2) {
        // bitcoin-alphabet base58, mirrors TS `binaryToBase58 = base58.encode` (@scure/base);
        // used by pacifica request signing — must NOT be hex
        return Encode.binaryToBase58(buff2);
    }

    public static Object getProperty(Object obj, Object property, Object defaultValue) {
        if (obj == null || property == null) {
            return defaultValue;
        }

        String propName = property.toString();
        // walk the superclass chain: base fields now live on BaseExchange (the parent of the
        // thin Exchange class), so getDeclaredField on the runtime class alone would miss them
        for (Class<?> clazz = obj.getClass(); clazz != null; clazz = clazz.getSuperclass()) {
            try {
                Field field = clazz.getDeclaredField(propName);
                field.setAccessible(true);
                return field.get(obj);
            } catch (NoSuchFieldException e) {
                // try the parent class
            } catch (IllegalAccessException e) {
                return defaultValue;
            }
        }
        return defaultValue;
    }

    public static Object getProperty(Object obj, Object property) {
        return BaseExchange.getProperty(obj, property, null);
    }

    public void setFetchResponse(Object response) {
        this.fetchResponse = response;
        this.fetchResponseByUrl = null; // a plain body (or the null reset) drops any url-keyed mock
    }

    public void setFetchResponseByUrl(Object responsesByUrl) {
        this.fetchResponseByUrl = responsesByUrl;
    }

    public static BaseExchange dynamicallyCreateInstance(String className, Object args, boolean isWs) {
        return dynamicallyCreateInstance(className, args, isWs, false);
    }

    public static BaseExchange dynamicallyCreateInstance(String className, Object args, boolean isWs, boolean forcePrediction) {
        if (className == null || className.trim().isEmpty()) return null;

        String EXCHANGES_PKG = "io.github.ccxt.exchanges.";

        String EXCHANGES_PKG_PRO = "io.github.ccxt.exchanges.pro.";

        // prediction-market exchanges (Polymarket, Kalshi, Limitless, Myriad, ...)
        // live in their own package; resolved as a fallback when no regular class
        // of the same id exists. `hyperliquid` exists in both packages — the
        // regular class wins for the bare id since this fallback only runs when
        // Class.forName on the regular fqcn throws ClassNotFoundException.
        String EXCHANGES_PKG_PREDICTION = "io.github.ccxt.exchanges.prediction.";
        String EXCHANGES_PKG_PREDICTION_PRO = "io.github.ccxt.exchanges.prediction.pro.";

        String name = className.trim();

        name = name.substring(0, 1).toUpperCase() + name.substring(1);

        String fqcn = (isWs ? EXCHANGES_PKG_PRO : EXCHANGES_PKG) + name;

        if (args == null) args = new HashMap<String, Object>();

        String predictionFqcn = (isWs ? EXCHANGES_PKG_PREDICTION_PRO : EXCHANGES_PKG_PREDICTION) + name;

        try {
            // resolution candidates in order of preference: the requested package first,
            // then the prediction-markets package (prediction venues carry their watch*
            // methods on the main class, so --prediction uses the non-pro package for ws too)
            java.util.List<String> candidates = new java.util.ArrayList<>();
            if (forcePrediction) {
                candidates.add(EXCHANGES_PKG_PREDICTION + name);
                candidates.add(fqcn);
            } else {
                candidates.add(fqcn);
                candidates.add(predictionFqcn);
            }
            Class<?> clazz = null;
            for (String candidate : candidates) {
                try {
                    clazz = Class.forName(candidate);
                    fqcn = candidate;
                    break;
                } catch (ClassNotFoundException miss) {
                    // fall through to the next candidate
                }
            }
            if (clazz == null) {
                throw new ClassNotFoundException(String.join(", ", candidates));
            }

            if (!BaseExchange.class.isAssignableFrom(clazz)) return null;

            // Prefer ctor(Object)
            try {
                Constructor<?> ctor = clazz.getConstructor(Object.class);
                return (BaseExchange) ctor.newInstance(args);
            } catch (NoSuchMethodException ignored) {
            } catch (java.lang.reflect.InvocationTargetException ite) {
                Throwable root = ite.getCause() != null ? ite.getCause() : ite;
                System.err.println("[ccxt] " + fqcn + "(Object) constructor threw: " + root);
                root.printStackTrace(System.err);
            }

            // Try ctor(Map)
            if (args instanceof Map) {
                try {
                    @SuppressWarnings("rawtypes")
                    Constructor<?> ctor = clazz.getConstructor(Map.class);
                    return (BaseExchange) ctor.newInstance(args);
                } catch (NoSuchMethodException ignored) {
                } catch (java.lang.reflect.InvocationTargetException ite) {
                    Throwable root = ite.getCause() != null ? ite.getCause() : ite;
                    System.err.println("[ccxt] " + fqcn + "(Map) constructor threw: " + root);
                    root.printStackTrace(System.err);
                }
            }

            // Fallback no-arg ctor
            try {
                Constructor<?> ctor = clazz.getConstructor();
                return (BaseExchange) ctor.newInstance();
            } catch (NoSuchMethodException ignored) {
            } catch (java.lang.reflect.InvocationTargetException ite) {
                Throwable root = ite.getCause() != null ? ite.getCause() : ite;
                System.err.println("[ccxt] " + fqcn + "() constructor threw: " + root);
                root.printStackTrace(System.err);
            }

            System.err.println("[ccxt] dynamicallyCreateInstance returning null — no constructor of " + fqcn + " was invocable");
            return null;

        } catch (ClassNotFoundException cnfe) {
            System.err.println("[ccxt] dynamicallyCreateInstance: class not found, tried: " + cnfe.getMessage());
            return null;
        } catch (Exception e) {
            System.err.println("[ccxt] dynamicallyCreateInstance: unexpected error for " + fqcn + ": " + e);
            e.printStackTrace(System.err);
            return null;
        }
    }

    public void extendExchangeOptions(Object options) {
        if (options instanceof Map) {
            @SuppressWarnings("unchecked")
            Map<String, Object> optionsMap = (Map<String, Object>) options;
            // a fresh store per merge: the test harness snapshots the previous map by reference
            this.options = SynchronizedOptions.of((Map<String, Object>) this.extend(this.options, optionsMap));
        }
    }

    // ------------------------------------------------------------------------
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########        ########################        ########################
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########                        ########                        ########
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ########        ########        ########                        ########
    // ################        ########################        ################
    // ################        ########################        ################
    // ################        ########################        ################
    // ################        ########################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########        ########        ################        ################
    // ########################################################################
    // ########################################################################
    // ########################################################################
    // ########################################################################

    /**
     * Mirrors TS Exchange.close() (ts/src/base/Exchange.ts:1537). Tags every
     * tracked WsClient with a typed ExchangeClosedByUser so its in-flight
     * futures reject with that exception (rather than a bare RuntimeException),
     * then closes each client and clears the tracking map. Returns a
     * CompletableFuture so transpiled tests can `.join()` on it the way the
     * TS source `await`s — keeps cross-language test code consistent.
     * Always hand-written: TS source has close() above the transpile delimiter.
     */
    @SuppressWarnings("unchecked")
    public java.util.concurrent.CompletableFuture<Object> close(boolean cleanInstanceData) {
        // a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests)
        this.beforeClose();
        closeWsClients().join();
        // [WS]
        if (cleanInstanceData) {
            this.cleanWsData();
        }
        // [REST]
        if (cleanInstanceData) {
            this.cleanRestData();
        }
        return java.util.concurrent.CompletableFuture.completedFuture(null);
    }

    public java.util.concurrent.CompletableFuture<Object> close() {
        return close(false);
    }

    @SuppressWarnings("unchecked")
    public java.util.concurrent.CompletableFuture<Object> closeWsClients() {
        Map<String, Client> clientsMap = this.clients;
        if (clientsMap == null || clientsMap.isEmpty()) {
            return java.util.concurrent.CompletableFuture.completedFuture(null);
        }
        // Snapshot first — close() removes entries from the map and we mustn't
        // iterate while mutating.
        List<Object> snapshot = new ArrayList<>(clientsMap.values());
        Throwable closeReason = new io.github.ccxt.errors.ExchangeClosedByUser(
                this.id + " closedByUser");
        for (Object c : snapshot) {
            if (c instanceof io.github.ccxt.ws.WsClient wsc) {
                wsc.closeReason = closeReason;
                wsc.close();
            }
        }
        clientsMap.clear();
        return java.util.concurrent.CompletableFuture.completedFuture(null);
    }

    // handle*AndParams returning a typed [value, params] Pair (the option lookup of handleOptionAndParams on a Map params bag)
    private Pair<Object, java.util.Map<String, Object>> optionAndParams(java.util.Map<String, Object> parameters, Object methodName, Object optionName, Object defaultValue) {
        String defaultOptionName = ("default" + this.capitalize(optionName));
        Object value = this.safeValue2(parameters, optionName, defaultOptionName);
        if (value != null) {
            return new Pair<>(value, this.omit(parameters, new ArrayList<Object>(Arrays.asList(optionName, defaultOptionName))));
        }
        // routed methods like "watchTrades > watchTradesForSymbols" (handleParamString of callerMethodName)
        String callerMethodName = this.safeString(parameters, "callerMethodName", java.util.Objects.toString(methodName, null));
        java.util.Map<String, Object> paramsCallerMethodName = (callerMethodName != null) ? this.omit(parameters, "callerMethodName") : parameters;
        Map<String, Object> exchangeWideMethodOptions = this.safeDict(this.options, callerMethodName, null);
        if (exchangeWideMethodOptions != null) {
            value = this.safeValue2(exchangeWideMethodOptions, optionName, defaultOptionName);
        }
        if (value == null) {
            value = this.safeValue2(this.options, optionName, defaultOptionName);
        }
        return new Pair<>((value != null) ? value : defaultValue, paramsCallerMethodName);
    }

    private Pair<Object, java.util.Map<String, Object>> optionAndParams2(java.util.Map<String, Object> parameters, Object methodName1, Object optionName1, Object optionName2, Object defaultValue) {
        Pair<Object, java.util.Map<String, Object>> option1 = this.optionAndParams(parameters, methodName1, optionName1, null);
        if (option1.first() != null) {
            return new Pair<>(option1.first(), this.omit(option1.second(), optionName2));
        }
        return this.optionAndParams(option1.second(), methodName1, optionName2, defaultValue);
    }

    public Pair<String, java.util.Map<String, Object>> handleOptionStringAndParams(java.util.Map<String, Object> parameters, Object methodName, Object optionName, String defaultValue) {
        Pair<Object, java.util.Map<String, Object>> option = this.optionAndParams(parameters, methodName, optionName, defaultValue);
        return new Pair<>(this.checkOptionString(methodName, optionName, option.first()), option.second());
    }

    public Pair<String, java.util.Map<String, Object>> handleOptionStringAndParams2(java.util.Map<String, Object> parameters, Object methodName, Object optionName1, Object optionName2, String defaultValue) {
        Pair<Object, java.util.Map<String, Object>> option = this.optionAndParams2(parameters, methodName, optionName1, optionName2, defaultValue);
        return new Pair<>(this.checkOptionString(methodName, optionName1, option.first()), option.second());
    }

    public Pair<Boolean, java.util.Map<String, Object>> handleOptionBoolAndParams(java.util.Map<String, Object> parameters, Object methodName, Object optionName, Object defaultValue) {
        Pair<Object, java.util.Map<String, Object>> option = this.optionAndParams(parameters, methodName, optionName, defaultValue);
        return new Pair<>(this.checkOptionBool(methodName, optionName, option.first()), option.second());
    }

    public Pair<Boolean, java.util.Map<String, Object>> handleOptionBoolAndParams2(java.util.Map<String, Object> parameters, Object methodName, Object optionName1, Object optionName2, Object defaultValue) {
        Pair<Object, java.util.Map<String, Object>> option = this.optionAndParams2(parameters, methodName, optionName1, optionName2, defaultValue);
        return new Pair<>(this.checkOptionBool(methodName, optionName1, option.first()), option.second());
    }

    public Boolean handleOptionBool(Object methodName, Object optionName, Object defaultValue) {
        return (this.handleOption(methodName, optionName, defaultValue) instanceof Boolean b) ? b : null;
    }

    public String handleOptionString(Object methodName, Object optionName, Object defaultValue) {
        var value = this.handleOption(methodName, optionName, defaultValue);
        if (value == null) {
            return null;
        }
        return (value instanceof String s) ? s : String.valueOf(value);
    }

    public Long handleOptionInteger(Object methodName, Object optionName, Object defaultValue) {
        var value = this.handleOption(methodName, optionName, defaultValue);
        return (value == null) ? null : this.parseToInt(value);
    }

    @SuppressWarnings("unchecked")
    public java.util.Map<String, Object> handleOptionDict(Object methodName, Object optionName, Object defaultValue) {
        return (this.handleOption(methodName, optionName, defaultValue) instanceof java.util.Map<?, ?> m) ? (java.util.Map<String, Object>) m : null;
    }

    @SuppressWarnings("unchecked")
    public java.util.List<Object> handleOptionList(Object methodName, Object optionName, Object defaultValue) {
        return (this.handleOption(methodName, optionName, defaultValue) instanceof java.util.List<?> l) ? (java.util.List<Object>) l : null;
    }

    public Pair<String, java.util.Map<String, Object>> handleMarginModeAndParams(String methodName, java.util.Map<String, Object> parameters, String defaultValue) {
        return this.handleOptionStringAndParams(parameters, methodName, "marginMode", defaultValue);
    }

    public Pair<String, java.util.Map<String, Object>> handleMarketTypeAndParams(Object methodName, java.util.Map<String, Object> market, java.util.Map<String, Object> parameters, String defaultValue) {
        // type from params, then market, then the caller's default, then options[methodName], then options
        String type = this.safeString2(parameters, "defaultType", "type");
        if (type != null) {
            return new Pair<>(type, this.omit(parameters, new ArrayList<Object>(Arrays.asList("defaultType", "type"))));
        }
        if (market != null) {
            return new Pair<>(this.safeString(market, "type"), parameters);
        }
        if (defaultValue != null) {
            return new Pair<>(defaultValue, parameters);
        }
        Object methodOptions = this.safeDict(this.options, methodName, (Object) null);
        if (methodOptions != null) {
            if (methodOptions instanceof String methodType) {
                return new Pair<>(methodType, parameters);
            }
            String typeFromMethod = this.safeString2(methodOptions, "defaultType", "type");
            if (typeFromMethod != null) {
                return new Pair<>(typeFromMethod, parameters);
            }
        }
        return new Pair<>(this.safeString2(this.options, "defaultType", "type", "spot"), parameters);
    }

    // element 0 is an unchecked option value when neither params nor market name the sub type
    public Pair<Object, java.util.Map<String, Object>> handleSubTypeAndParams(Object methodName, java.util.Map<String, Object> market, java.util.Map<String, Object> parameters, Object defaultValue) {
        Object subType = null;
        String subTypeInParams = this.safeString2(parameters, "subType", "defaultSubType");
        if (subTypeInParams != null) {
            if (subTypeInParams.equals("linear") || subTypeInParams.equals("inverse")) {
                subType = subTypeInParams;
            }
            return new Pair<>(subType, this.omit(parameters, new ArrayList<Object>(Arrays.asList("subType", "defaultSubType"))));
        }
        if (market != null) {
            if (java.util.Objects.equals(market.get("linear"), true)) {
                subType = "linear";
            } else if (java.util.Objects.equals(market.get("inverse"), true)) {
                subType = "inverse";
            }
        }
        if (subType == null) {
            subType = this.optionAndParams(new HashMap<String, Object>(), methodName, "subType", defaultValue).first();
        }
        return new Pair<>(subType, parameters);
    }

    public Pair<java.util.Map<String, Object>, java.util.Map<String, Object>> handleUntilOption(Object key, java.util.Map<String, Object> request, java.util.Map<String, Object> parameters, double multiplier) {
        Long until = this.safeInteger2(parameters, "until", "till");
        if (until != null) {
            request.put((String) key, this.parseToInt(until * multiplier));
            return new Pair<>(request, this.omit(parameters, new ArrayList<Object>(Arrays.asList("until", "till"))));
        }
        return new Pair<>(request, parameters);
    }

    // element 1 is the caller's params, or a fresh omit of them when postOnly is set
    public Pair<Boolean, java.util.Map<String, Object>> handlePostOnly(Object isMarketOrder, Object exchangeSpecificPostOnlyOption, java.util.Map<String, Object> parameters) {
        String timeInForce = this.safeStringUpper(parameters, "timeInForce");
        boolean ioc = java.util.Objects.equals(timeInForce, "IOC");
        boolean fok = java.util.Objects.equals(timeInForce, "FOK");
        boolean po = java.util.Objects.equals(timeInForce, "PO");
        boolean postOnly = Boolean.TRUE.equals(this.safeBool(parameters, "postOnly", false)) || po || Boolean.TRUE.equals(exchangeSpecificPostOnlyOption);
        if (!postOnly) {
            return new Pair<>(false, parameters);
        }
        if (ioc || fok) {
            throw new InvalidOrder(((this.id + " postOnly orders cannot have timeInForce equal to ") + timeInForce));
        }
        if (Boolean.TRUE.equals(isMarketOrder)) {
            throw new InvalidOrder((this.id + " market orders cannot be postOnly"));
        }
        List<Object> keysToOmit = po ? new ArrayList<Object>(Arrays.asList("timeInForce", "postOnly")) : new ArrayList<Object>(Arrays.asList("postOnly"));
        return new Pair<>(true, this.omit(parameters, keysToOmit));
    }

    // every credential named in requiredCredentials is one of these declared fields; an unknown name reads as unset
    public Boolean checkRequiredCredentials(Boolean error) {
        boolean raise = error == null || error;
        for (String key : new ArrayList<String>(this.requiredCredentials.keySet())) {
            if (!Boolean.TRUE.equals(this.requiredCredentials.get(key))) {
                continue;
            }
            Object credentialValue = null;
            if (key.equals("apiKey")) {
                credentialValue = this.apiKey;
            } else if (key.equals("secret")) {
                credentialValue = this.secret;
            } else if (key.equals("uid")) {
                credentialValue = this.uid;
            } else if (key.equals("login")) {
                credentialValue = this.login;
            } else if (key.equals("password")) {
                credentialValue = this.password;
            } else if (key.equals("twofa")) {
                credentialValue = this.twofa;
            } else if (key.equals("privateKey")) {
                credentialValue = this.privateKey;
            } else if (key.equals("walletAddress")) {
                credentialValue = this.walletAddress;
            } else if (key.equals("token")) {
                credentialValue = this.token;
            } else if (key.equals("accountId")) {
                credentialValue = this.accountId;
            }
            if (credentialValue == null || Boolean.FALSE.equals(credentialValue) || "".equals(credentialValue)) {
                if (raise) {
                    throw new AuthenticationError(this.id + " requires \"" + key + "\" credential");
                }
                return false;
            }
        }
        return true;
    }

    // the boolean readers: a found Boolean, else the caller's default (a Bool in ts/src, so Boolean or null)
    public Boolean safeBool(Object dictionaryOrList, Object key, Object defaultValue) {
        return this.safeValue(dictionaryOrList, key, defaultValue) instanceof Boolean value ? value : (defaultValue instanceof Boolean fallback ? fallback : null);
    }

    public Boolean safeBool2(Object dictionaryOrList, Object key1, Object key2, Object defaultValue) {
        if (this.safeValue(dictionaryOrList, key1) instanceof Boolean value) {
            return value;
        }
        return this.safeValue(dictionaryOrList, key2) instanceof Boolean value2 ? value2 : (defaultValue instanceof Boolean fallback ? fallback : null);
    }

    public Boolean safeBoolN(Object dictionaryOrList, Object keys, Object defaultValue) {
        return this.safeValueN(dictionaryOrList, keys, defaultValue) instanceof Boolean value ? value : (defaultValue instanceof Boolean fallback ? fallback : null);
    }

    public Boolean isRoundNumber(Object value) {
        if (value == null) {
            return false;
        }
        double numeric;
        if (value instanceof Long || value instanceof Integer || value instanceof Double) {
            numeric = ((Number) value).doubleValue();
        } else if (value instanceof String str) {
            try {
                numeric = Double.parseDouble(str);
            } catch (NumberFormatException e) {
                numeric = 0.0;
            }
        } else {
            return false;
        }
        String remainder = this.numberToString(numeric % 1.0);
        return "0".equals(remainder) || "-0".equals(remainder);
    }

    public Object findNearestCeiling(List<Object> arr, Object providedValue) {
        int length = arr.size();
        for (int i = 0; i < length; i++) {
            Object current = arr.get(i);
            if (isNumericGreaterOrEqual(current, providedValue)) {
                return current;
            }
        }
        int last = length - 1;
        return (last < 0 || last >= length) ? null : arr.get(last);
    }

    private static boolean isNumericGreaterOrEqual(Object a, Object b) {
        if (a == null && b == null) {
            return true;
        }
        if (a != null && b == null) {
            return true;
        }
        if (a == null) {
            return false;
        }
        if ((a instanceof Long || a instanceof Integer) && (b instanceof Long || b instanceof Integer)) {
            return ((Number) a).longValue() >= ((Number) b).longValue();
        }
        double da = (a instanceof Number n) ? n.doubleValue() : parseDoubleOrZero(a);
        double db = (b instanceof Number n) ? n.doubleValue() : parseDoubleOrZero(b);
        return da >= db;
    }

    private static double parseDoubleOrZero(Object o) {
        try {
            return Double.parseDouble(String.valueOf(o));
        } catch (NumberFormatException e) {
            return 0.0;
        }
    }

    private Map<String, Object> signEmpty() {
        return new HashMap<String, Object>() {{
            put("url", null);
            put("method", null);
            put("headers", null);
            put("body", null);
        }};
    }

    private static final java.util.concurrent.ConcurrentHashMap<Class<?>, Boolean> SIGN_HAS_MAP_OVERRIDE = new java.util.concurrent.ConcurrentHashMap<>();

    private boolean hasMapSignOverride() {
        Class<?> cls = this.getClass();
        Boolean cached = SIGN_HAS_MAP_OVERRIDE.get(cls);
        if (cached != null) {
            return cached;
        }
        boolean result;
        try {
            result = cls.getMethod("sign", String.class, List.class, String.class, Map.class).getDeclaringClass() != BaseExchange.class;
        } catch (NoSuchMethodException e) {
            result = false;
        }
        SIGN_HAS_MAP_OVERRIDE.put(cls, result);
        return result;
    }

    // Dict-only subclasses override the Map overload; list-capable subclasses override this Object front directly
    @SuppressWarnings("unchecked")
    public Map<String, Object> sign(String path, List<String> api, String method, Object parameters) {
        if (this.hasMapSignOverride() && (parameters == null || parameters instanceof Map<?, ?>)) {
            return this.sign(path, api, method, (Map<String, Object>) parameters);
        }
        return this.signEmpty();
    }

    public Map<String, Object> sign(String path, List<String> api, String method, Map<String, Object> parameters) {
        return this.sign(path, api, method, (Object) parameters);
    }

    // ------------------------------------------------------------------------
    // METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT

public Map<String, Object> describe()
    {
        return new HashMap<String, Object>() {{
            put( "id", BaseExchange.this.id );
            put( "name", BaseExchange.this.name );
            put( "countries", BaseExchange.this.countries );
            put( "enableRateLimit", BaseExchange.this.enableRateLimit );
            put( "rateLimit", BaseExchange.this.rateLimit );
            put( "rateLimiterAlgorithm", BaseExchange.this.rateLimiterAlgorithm );
            put( "timeout", BaseExchange.this.timeout );
            put( "certified", BaseExchange.this.certified );
            put( "pro", BaseExchange.this.pro );
            put( "alias", BaseExchange.this.alias );
            put( "dex", false );
            put( "has", new HashMap<String, Object>() {{
                put( "publicAPI", true );
                put( "privateAPI", true );
                put( "CORS", null );
                put( "sandbox", null );
                put( "spot", null );
                put( "margin", null );
                put( "swap", null );
                put( "future", null );
                put( "option", null );
                put( "index", null );
                put( "addMargin", null );
                put( "borrowCrossMargin", null );
                put( "borrowIsolatedMargin", null );
                put( "borrowMargin", null );
                put( "cancelAllOrders", null );
                put( "cancelAllOrdersWs", null );
                put( "cancelOrder", null );
                put( "cancelOrderWithClientOrderId", null );
                put( "cancelOrderWs", null );
                put( "cancelOrders", null );
                put( "cancelOrdersWithClientOrderId", null );
                put( "cancelOrdersWs", null );
                put( "closeAllPositions", null );
                put( "closePosition", null );
                put( "createDepositAddress", null );
                put( "createLimitBuyOrder", null );
                put( "createLimitBuyOrderWs", null );
                put( "createLimitOrder", null );
                put( "createLimitOrderWs", null );
                put( "createLimitSellOrder", null );
                put( "createLimitSellOrderWs", null );
                put( "createMarketBuyOrder", null );
                put( "createMarketBuyOrderWs", null );
                put( "createMarketBuyOrderWithCost", null );
                put( "createMarketBuyOrderWithCostWs", null );
                put( "createMarketOrder", null );
                put( "createMarketOrderWs", null );
                put( "createMarketOrderWithCost", null );
                put( "createMarketOrderWithCostWs", null );
                put( "createMarketSellOrder", null );
                put( "createMarketSellOrderWs", null );
                put( "createMarketSellOrderWithCost", null );
                put( "createMarketSellOrderWithCostWs", null );
                put( "createOrder", null );
                put( "createOrderWs", null );
                put( "createOrders", null );
                put( "createOrderWithTakeProfitAndStopLoss", null );
                put( "createOrderWithTakeProfitAndStopLossWs", null );
                put( "createPostOnlyOrder", null );
                put( "createPostOnlyOrderWs", null );
                put( "createReduceOnlyOrder", null );
                put( "createReduceOnlyOrderWs", null );
                put( "createStopLimitOrder", null );
                put( "createStopLimitOrderWs", null );
                put( "createStopLossOrder", null );
                put( "createStopLossOrderWs", null );
                put( "createStopMarketOrder", null );
                put( "createStopMarketOrderWs", null );
                put( "createStopOrder", null );
                put( "createStopOrderWs", null );
                put( "createTakeProfitOrder", null );
                put( "createTakeProfitOrderWs", null );
                put( "createTrailingAmountOrder", null );
                put( "createTrailingAmountOrderWs", null );
                put( "createTrailingPercentOrder", null );
                put( "createTrailingPercentOrderWs", null );
                put( "createTriggerOrder", null );
                put( "createTriggerOrderWs", null );
                put( "deposit", null );
                put( "editOrder", "emulated" );
                put( "editOrderWithClientOrderId", null );
                put( "editOrders", null );
                put( "editOrderWs", null );
                put( "fetchAccounts", null );
                put( "fetchADLRank", null );
                put( "fetchBalance", null );
                put( "fetchBalanceWs", null );
                put( "fetchBidsAsks", null );
                put( "fetchBorrowInterest", null );
                put( "fetchBorrowRate", null );
                put( "fetchBorrowRateHistories", null );
                put( "fetchBorrowRateHistory", null );
                put( "fetchBorrowRates", null );
                put( "fetchBorrowRatesPerSymbol", null );
                put( "fetchCanceledAndClosedOrders", null );
                put( "fetchCanceledOrders", null );
                put( "fetchClosedOrder", null );
                put( "fetchClosedOrders", null );
                put( "fetchClosedOrdersWs", null );
                put( "fetchConvertCurrencies", null );
                put( "fetchConvertQuote", null );
                put( "fetchConvertTrade", null );
                put( "fetchConvertTradeHistory", null );
                put( "fetchCrossBorrowRate", null );
                put( "fetchCrossBorrowRates", null );
                put( "fetchCurrencies", "emulated" );
                put( "fetchCurrenciesWs", "emulated" );
                put( "fetchDeposit", null );
                put( "fetchDepositAddress", null );
                put( "fetchDepositAddresses", null );
                put( "fetchDepositAddressesByNetwork", null );
                put( "fetchDeposits", null );
                put( "fetchDepositsWithdrawals", null );
                put( "fetchDepositsWs", null );
                put( "fetchDepositWithdrawFee", null );
                put( "fetchDepositWithdrawFees", null );
                put( "fetchFundingHistory", null );
                put( "fetchFundingRate", null );
                put( "fetchFundingRateHistory", null );
                put( "fetchFundingInterval", null );
                put( "fetchFundingIntervals", null );
                put( "fetchFundingRates", null );
                put( "fetchGreeks", null );
                put( "fetchIndexOHLCV", null );
                put( "fetchIsolatedBorrowRate", null );
                put( "fetchIsolatedBorrowRates", null );
                put( "fetchMarginAdjustmentHistory", null );
                put( "fetchIsolatedPositions", null );
                put( "fetchL2OrderBook", null );
                put( "fetchL3OrderBook", null );
                put( "fetchLastPrices", null );
                put( "fetchLedger", null );
                put( "fetchLedgerEntry", null );
                put( "fetchLeverage", null );
                put( "fetchLeverages", null );
                put( "fetchLeverageTiers", null );
                put( "fetchLiquidations", null );
                put( "fetchLongShortRatio", null );
                put( "fetchLongShortRatioHistory", null );
                put( "fetchMarginMode", null );
                put( "fetchMarginModes", null );
                put( "fetchMarketLeverageTiers", null );
                put( "fetchMarkets", true );
                put( "fetchMarketsWs", null );
                put( "fetchMarkOHLCV", null );
                put( "fetchMyLiquidations", null );
                put( "fetchMySettlementHistory", null );
                put( "fetchMyTrades", null );
                put( "fetchMyTradesWs", null );
                put( "fetchOHLCV", null );
                put( "fetchOHLCVWs", null );
                put( "fetchOpenInterest", null );
                put( "fetchOpenInterests", null );
                put( "fetchOpenInterestHistory", null );
                put( "fetchOpenOrder", null );
                put( "fetchOpenOrders", null );
                put( "fetchOpenOrdersWs", null );
                put( "fetchOption", null );
                put( "fetchOptionChain", null );
                put( "fetchOrder", null );
                put( "fetchOrderWithClientOrderId", null );
                put( "fetchOrderBook", null );
                put( "fetchOrderBooks", null );
                put( "fetchOrderBookWs", null );
                put( "fetchOrders", null );
                put( "fetchOrdersByStatus", null );
                put( "fetchOrdersWs", null );
                put( "fetchOrderTrades", null );
                put( "fetchOrderWs", null );
                put( "fetchPosition", null );
                put( "fetchPositionADLRank", null );
                put( "fetchPositionsADLRank", null );
                put( "fetchPositionHistory", null );
                put( "fetchPositionsHistory", null );
                put( "fetchPositionWs", null );
                put( "fetchPositionMode", null );
                put( "fetchPositions", null );
                put( "fetchPositionsWs", null );
                put( "fetchPositionsForSymbol", null );
                put( "fetchPositionsForSymbolWs", null );
                put( "fetchPositionsRisk", null );
                put( "fetchPremiumIndexOHLCV", null );
                put( "fetchSettlementHistory", null );
                put( "fetchStatus", null );
                put( "fetchTicker", "emulated" );
                put( "fetchTickerWs", null );
                put( "fetchTickers", null );
                put( "fetchMarkPrices", null );
                put( "fetchTickersWs", null );
                put( "fetchTime", null );
                put( "fetchTrades", null );
                put( "fetchTradesWs", null );
                put( "fetchTradingFee", null );
                put( "fetchTradingFees", null );
                put( "fetchTradingFeesWs", null );
                put( "fetchTradingLimits", null );
                put( "fetchTransactionFee", null );
                put( "fetchTransactionFees", null );
                put( "fetchTransactions", null );
                put( "fetchTransfer", null );
                put( "fetchTransfers", null );
                put( "fetchUnderlyingAssets", null );
                put( "fetchVolatilityHistory", null );
                put( "fetchWithdrawAddresses", null );
                put( "fetchWithdrawal", null );
                put( "fetchWithdrawals", null );
                put( "fetchWithdrawalsWs", null );
                put( "fetchWithdrawalWhitelist", null );
                put( "reduceMargin", null );
                put( "repayCrossMargin", null );
                put( "repayIsolatedMargin", null );
                put( "setLeverage", null );
                put( "setMargin", null );
                put( "setMarginMode", null );
                put( "setPositionMode", null );
                put( "signIn", null );
                put( "transfer", null );
                put( "watchBalance", null );
                put( "watchMyTrades", null );
                put( "watchOHLCV", null );
                put( "watchOHLCVForSymbols", null );
                put( "watchOrderBook", null );
                put( "watchBidsAsks", null );
                put( "watchOrderBookForSymbols", null );
                put( "watchOrders", null );
                put( "watchOrdersForSymbols", null );
                put( "watchPosition", null );
                put( "watchPositions", null );
                put( "watchStatus", null );
                put( "watchTicker", null );
                put( "watchTickers", null );
                put( "watchTrades", null );
                put( "watchTradesForSymbols", null );
                put( "watchLiquidations", null );
                put( "watchLiquidationsForSymbols", null );
                put( "watchMyLiquidations", null );
                put( "unWatchOrders", null );
                put( "unWatchTrades", null );
                put( "unWatchTradesForSymbols", null );
                put( "unWatchOHLCVForSymbols", null );
                put( "unWatchOrderBookForSymbols", null );
                put( "unWatchPositions", null );
                put( "unWatchOrderBook", null );
                put( "unWatchTickers", null );
                put( "unWatchMyTrades", null );
                put( "unWatchTicker", null );
                put( "unWatchOHLCV", null );
                put( "watchMyLiquidationsForSymbols", null );
                put( "withdraw", null );
                put( "ws", null );
            }} );
            put( "urls", new HashMap<String, Object>() {{
                put( "logo", null );
                put( "api", null );
                put( "test", null );
                put( "www", null );
                put( "doc", null );
                put( "api_management", null );
                put( "fees", null );
                put( "referral", null );
            }} );
            put( "api", null );
            put( "requiredCredentials", new HashMap<String, Object>() {{
                put( "apiKey", true );
                put( "secret", true );
                put( "uid", false );
                put( "accountId", false );
                put( "login", false );
                put( "password", false );
                put( "twofa", false );
                put( "privateKey", false );
                put( "walletAddress", false );
                put( "token", false );
            }} );
            put( "markets", null );
            put( "currencies", new HashMap<String, Object>() {{}} );
            put( "timeframes", null );
            put( "fees", new HashMap<String, Object>() {{
                put( "trading", new HashMap<String, Object>() {{
                    put( "tierBased", null );
                    put( "percentage", null );
                    put( "taker", null );
                    put( "maker", null );
                }} );
                put( "funding", new HashMap<String, Object>() {{
                    put( "tierBased", null );
                    put( "percentage", null );
                    put( "withdraw", new HashMap<String, Object>() {{}} );
                    put( "deposit", new HashMap<String, Object>() {{}} );
                }} );
            }} );
            put( "status", new HashMap<String, Object>() {{
                put( "status", "ok" );
                put( "updated", null );
                put( "eta", null );
                put( "url", null );
                put( "info", null );
            }} );
            put( "exceptions", null );
            put( "httpExceptions", new HashMap<String, Object>() {{
                put( "422", ExchangeError.class );
                put( "418", DDoSProtection.class );
                put( "429", RateLimitExceeded.class );
                put( "404", ExchangeNotAvailable.class );
                put( "409", ExchangeNotAvailable.class );
                put( "410", ExchangeNotAvailable.class );
                put( "451", ExchangeNotAvailable.class );
                put( "500", ExchangeNotAvailable.class );
                put( "501", ExchangeNotAvailable.class );
                put( "502", ExchangeNotAvailable.class );
                put( "520", ExchangeNotAvailable.class );
                put( "521", ExchangeNotAvailable.class );
                put( "522", ExchangeNotAvailable.class );
                put( "525", ExchangeNotAvailable.class );
                put( "526", ExchangeNotAvailable.class );
                put( "400", ExchangeNotAvailable.class );
                put( "403", ExchangeNotAvailable.class );
                put( "405", ExchangeNotAvailable.class );
                put( "503", ExchangeNotAvailable.class );
                put( "530", ExchangeNotAvailable.class );
                put( "408", RequestTimeout.class );
                put( "504", RequestTimeout.class );
                put( "401", AuthenticationError.class );
                put( "407", AuthenticationError.class );
                put( "511", AuthenticationError.class );
            }} );
            put( "commonCurrencies", new HashMap<String, Object>() {{
                put( "XBT", "BTC" );
                put( "BCHSV", "BSV" );
            }} );
            put( "precisionMode", TICK_SIZE );
            put( "paddingMode", NO_PADDING );
            put( "limits", new HashMap<String, Object>() {{
                put( "leverage", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "amount", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "price", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "cost", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
            }} );
            put( "rollingWindowSize", 60000 );
        }};
    }

    public void cleanRestData()
    {
        this.ids = null;
        this.markets = null;
        this.markets_by_id = null;
        this.symbols = new ArrayList<String>(Arrays.asList());
        this.codes = null;
        this.currencies = this.createSafeDictionary();
        this.currencies_by_id = null;
        this.baseCurrencies = null;
        this.quoteCurrencies = null;
        this.last_http_response = null;
        // this.last_json_response = undefined; // not unified prop
        this.last_response_headers = null;
        this.last_request_headers = null;
    }

    public void cleanWsData()
    {
        this.balance = this.createSafeDictionary(true);
        this.orderbooks = this.createSafeDictionary(true);
        this.tickers = this.createSafeDictionary(true);
        this.liquidations = null;
        this.myLiquidations = null;
        this.orders = null;
        this.trades = this.createSafeDictionary(true);
        this.transactions = this.createSafeDictionary();
        this.ohlcvs = this.createSafeDictionary(true);
        this.myTrades = null;
        this.positions = null;
        this.positionsByType = new java.util.concurrent.ConcurrentHashMap<String, io.github.ccxt.ws.ArrayCache>();
    }

    public Object beforeClose()
    {
        // called first by close (), a derived exchange overrides it to stop its own background loops
        // (e.g. scheduled keep-alive requests that would otherwise keep the event loop alive)
        return null;
    }




    public Object safeDictN(Object dictionaryOrList, Object keys, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (this.isDictionary(value))
        {
            return value;
        }
        return defaultValue;
    }

    public Object safeDict(Object dictionaryOrList, Object key, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (this.isDictionary(value))
        {
            return value;
        }
        return defaultValue;
    }

    public Object safeDict2(Object dictionaryOrList, Object key1, Object key2, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key1);
        if (this.isDictionary(value))
        {
            return value;
        }
        Object value2 = this.safeValue(dictionaryOrList, key2);
        if (this.isDictionary(value2))
        {
            return value2;
        }
        return defaultValue;
    }

    public Object safeListN(Object dictionaryOrList, Object keys, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (java.util.Objects.equals(value, null))
        {
            return defaultValue;
        }
        if ((value instanceof List))
        {
            return value;
        }
        return defaultValue;
    }

    public Object safeList2(Object dictionaryOrList, Object key1, Object key2, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key1);
        if ((!java.util.Objects.equals(value, null)) && (value instanceof List))
        {
            return value;
        }
        Object value2 = this.safeValue(dictionaryOrList, key2);
        if ((!java.util.Objects.equals(value2, null)) && (value2 instanceof List))
        {
            return value2;
        }
        return defaultValue;
    }

    public List<Object> safeStringList(Object dictionaryOrList, Object keys)
    {
        /**
         * @ignore
         * @method
         * @description a value that is a string or a list of strings by API contract, read as a list (a string becomes a one-element list)
         * @returns {string[]|undefined}
         */
        String str = this.safeStringN(dictionaryOrList, keys);
        if (!java.util.Objects.equals(str, null))
        {
            return new ArrayList<Object>(Arrays.asList(str));
        }
        return (List<Object>) (this.safeListN(dictionaryOrList, keys, null));
    }

    public Object safeList(Object dictionaryOrList, Object key, Object defaultValue)
    {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (java.util.Objects.equals(value, null))
        {
            return defaultValue;
        }
        if ((value instanceof List))
        {
            return value;
        }
        return defaultValue;
    }

    public void handleDeltas(io.github.ccxt.ws.OrderBookSide bookside, List<Object> deltas)
    {
        for (var i = 0; i < deltas.size(); i++)
        {
            this.handleDelta(bookside, this.safeValue(deltas, i));
        }
    }

    public void handleDelta(io.github.ccxt.ws.OrderBookSide bookside, Object delta)
    {
        throw new NotSupported((this.id + " handleDelta not supported yet")) ;
    }

    public void handleBookDeltas(io.github.ccxt.ws.WsOrderBook orderbook, List<Object> deltas)
    {
        for (var i = 0; i < deltas.size(); i++)
        {
            this.handleBookDelta(orderbook, this.safeValue(deltas, i));
        }
    }

    public void handleBookDelta(io.github.ccxt.ws.WsOrderBook orderbook, Object delta)
    {
        throw new NotSupported((this.id + " handleBookDelta not supported yet")) ;
    }

    public void handleDeltasWithKeys(Object bookSide, Object deltas, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        for (var i = 0; i < ((List<?>)deltas).size(); i++)
        {
            List<Object> bidAsk = (List<Object>) this.parseOrderBookBidAsk(this.safeValue(deltas, i), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2));
            ((IOrderBookSide)bookSide).storeArray(bidAsk);
        }
    }

    public Long getCacheIndex(Object orderbook, Object deltas)
    {
        // return the first index of the cache that can be applied to the orderbook or -1 if not possible.
        return (long) (-1);
    }

    public List<Object> arraysConcat(Object arraysOfArrays)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)arraysOfArrays).size(); i++)
        {
            result = this.arrayConcat(result, (arraysOfArrays == null || i < 0 || i >= ((List<?>)arraysOfArrays).size() ? null : ((List<?>)arraysOfArrays).get(i)));
        }
        return result;
    }

    public String findTimeframe(String timeframe, Object timeframes)
    {
        Map<String, Object> timeframesResolved = (Map<String, Object>) ((((java.util.Objects.equals(timeframes, null)))) ? this.timeframes : timeframes);
        List<String> keys = new ArrayList<String>(timeframesResolved.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            if (java.util.Objects.equals(this.safeString(timeframesResolved, key), timeframe))
            {
                return key;
            }
        }
        return null;
    }

    public Object checkProxyUrlSettings(String url, String method, Object headers, Object body)
    {
        List<String> usedProxies = new ArrayList<String>(Arrays.asList());
        Object proxyUrl = null;
        if (!java.util.Objects.equals(this.proxyUrl, null))
        {
            usedProxies.add("proxyUrl");
            proxyUrl = this.proxyUrl;
        }
        if (!java.util.Objects.equals(this.proxy_url, null))
        {
            usedProxies.add("proxy_url");
            proxyUrl = this.proxy_url;
        }
        if (!java.util.Objects.equals(this.proxyUrlCallback, null))
        {
            usedProxies.add("proxyUrlCallback");
            proxyUrl = this.proxyUrlCallback.call(url, method, headers, body);
        }
        if (!java.util.Objects.equals(this.proxy_url_callback, null))
        {
            usedProxies.add("proxy_url_callback");
            proxyUrl = this.proxy_url_callback.call(url, method, headers, body);
        }
        // backwards-compatibility
        if (!java.util.Objects.equals(this.proxy, null))
        {
            usedProxies.add("proxy");
            proxyUrl = this.proxy;
        }
        Integer length = usedProxies.size();
        if ((length != null && length > 1))
        {
            String joinedProxyNames = String.join(",", (List<String>)usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from : proxyUrl, proxy_url, proxyUrlCallback, proxy_url_callback")) ;
        }
        return proxyUrl;
    }

    public Object urlEncoderForProxyUrl(Object targetUrl)
    {
        // to be overriden
        if (((String)targetUrl).indexOf("?") >= 0)
        {
            return this.encodeURIComponent(targetUrl);
        }
        return targetUrl;
    }

    public Object checkProxySettings(String url, String method, Object headers, Object body)
    {
        List<String> usedProxies = new ArrayList<String>(Arrays.asList());
        Object httpProxy = null;
        Object httpsProxy = null;
        Object socksProxy = null;
        // httpProxy
        Boolean isHttpProxyDefined = this.valueIsDefined(this.httpProxy);
        Boolean isHttp_proxy_defined = this.valueIsDefined(this.http_proxy);
        if (Boolean.TRUE.equals(isHttpProxyDefined) || Boolean.TRUE.equals(isHttp_proxy_defined))
        {
            usedProxies.add("httpProxy");
            httpProxy = ((Boolean.TRUE.equals(isHttpProxyDefined))) ? this.httpProxy : this.http_proxy;
        }
        Boolean ishttpProxyCallbackDefined = this.valueIsDefined(this.httpProxyCallback);
        Boolean ishttp_proxy_callback_defined = this.valueIsDefined(this.http_proxy_callback);
        if (Boolean.TRUE.equals(ishttpProxyCallbackDefined) || Boolean.TRUE.equals(ishttp_proxy_callback_defined))
        {
            usedProxies.add("httpProxyCallback");
            httpProxy = ((Boolean.TRUE.equals(ishttpProxyCallbackDefined))) ? this.httpProxyCallback.call(url, method, headers, body) : this.http_proxy_callback.call(url, method, headers, body);
        }
        // httpsProxy
        Boolean isHttpsProxyDefined = this.valueIsDefined(this.httpsProxy);
        Boolean isHttps_proxy_defined = this.valueIsDefined(this.https_proxy);
        if (Boolean.TRUE.equals(isHttpsProxyDefined) || Boolean.TRUE.equals(isHttps_proxy_defined))
        {
            usedProxies.add("httpsProxy");
            httpsProxy = ((Boolean.TRUE.equals(isHttpsProxyDefined))) ? this.httpsProxy : this.https_proxy;
        }
        Boolean ishttpsProxyCallbackDefined = this.valueIsDefined(this.httpsProxyCallback);
        Boolean ishttps_proxy_callback_defined = this.valueIsDefined(this.https_proxy_callback);
        if (Boolean.TRUE.equals(ishttpsProxyCallbackDefined) || Boolean.TRUE.equals(ishttps_proxy_callback_defined))
        {
            usedProxies.add("httpsProxyCallback");
            httpsProxy = ((Boolean.TRUE.equals(ishttpsProxyCallbackDefined))) ? this.httpsProxyCallback.call(url, method, headers, body) : this.https_proxy_callback.call(url, method, headers, body);
        }
        // socksProxy
        Boolean isSocksProxyDefined = this.valueIsDefined(this.socksProxy);
        Boolean isSocks_proxy_defined = this.valueIsDefined(this.socks_proxy);
        if (Boolean.TRUE.equals(isSocksProxyDefined) || Boolean.TRUE.equals(isSocks_proxy_defined))
        {
            usedProxies.add("socksProxy");
            socksProxy = ((Boolean.TRUE.equals(isSocksProxyDefined))) ? this.socksProxy : this.socks_proxy;
        }
        Boolean issocksProxyCallbackDefined = this.valueIsDefined(this.socksProxyCallback);
        Boolean issocks_proxy_callback_defined = this.valueIsDefined(this.socks_proxy_callback);
        if (Boolean.TRUE.equals(issocksProxyCallbackDefined) || Boolean.TRUE.equals(issocks_proxy_callback_defined))
        {
            usedProxies.add("socksProxyCallback");
            socksProxy = ((Boolean.TRUE.equals(issocksProxyCallbackDefined))) ? this.socksProxyCallback.call(url, method, headers, body) : this.socks_proxy_callback.call(url, method, headers, body);
        }
        // check
        Integer length = usedProxies.size();
        if ((length != null && length > 1))
        {
            String joinedProxyNames = String.join(",", (List<String>)usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from: httpProxy, httpsProxy, httpProxyCallback, httpsProxyCallback, socksProxy, socksProxyCallback")) ;
        }
        return new ArrayList<Object>(Arrays.asList(httpProxy, httpsProxy, socksProxy));
    }

    public Object checkWsProxySettings()
    {
        List<String> usedProxies = new ArrayList<String>(Arrays.asList());
        Object wsProxy = null;
        Object wssProxy = null;
        Object wsSocksProxy = null;
        // ws proxy
        Boolean isWsProxyDefined = this.valueIsDefined(this.wsProxy);
        Boolean is_ws_proxy_defined = this.valueIsDefined(this.ws_proxy);
        if (Boolean.TRUE.equals(isWsProxyDefined) || Boolean.TRUE.equals(is_ws_proxy_defined))
        {
            usedProxies.add("wsProxy");
            wsProxy = ((Boolean.TRUE.equals(isWsProxyDefined))) ? this.wsProxy : this.ws_proxy;
        }
        // wss proxy
        Boolean isWssProxyDefined = this.valueIsDefined(this.wssProxy);
        Boolean is_wss_proxy_defined = this.valueIsDefined(this.wss_proxy);
        if (Boolean.TRUE.equals(isWssProxyDefined) || Boolean.TRUE.equals(is_wss_proxy_defined))
        {
            usedProxies.add("wssProxy");
            wssProxy = ((Boolean.TRUE.equals(isWssProxyDefined))) ? this.wssProxy : this.wss_proxy;
        }
        // ws socks proxy
        Boolean isWsSocksProxyDefined = this.valueIsDefined(this.wsSocksProxy);
        Boolean is_ws_socks_proxy_defined = this.valueIsDefined(this.ws_socks_proxy);
        if (Boolean.TRUE.equals(isWsSocksProxyDefined) || Boolean.TRUE.equals(is_ws_socks_proxy_defined))
        {
            usedProxies.add("wsSocksProxy");
            wsSocksProxy = ((Boolean.TRUE.equals(isWsSocksProxyDefined))) ? this.wsSocksProxy : this.ws_socks_proxy;
        }
        // check
        Integer length = usedProxies.size();
        if ((length != null && length > 1))
        {
            String joinedProxyNames = String.join(",", (List<String>)usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from: wsProxy, wssProxy, wsSocksProxy")) ;
        }
        return new ArrayList<Object>(Arrays.asList(wsProxy, wssProxy, wsSocksProxy));
    }

    public void checkConflictingProxies(String proxyAgentSet, String proxyUrlSet)
    {
        Boolean proxyAgentIsSet = (!java.util.Objects.equals(proxyAgentSet, null)) && (!java.util.Objects.equals(proxyAgentSet, null)) && (!java.util.Objects.equals(proxyAgentSet, ""));
        Boolean proxyUrlIsSet = (!java.util.Objects.equals(proxyUrlSet, null)) && (!java.util.Objects.equals(proxyUrlSet, null)) && (!java.util.Objects.equals(proxyUrlSet, ""));
        if (Boolean.TRUE.equals(proxyAgentIsSet) && Boolean.TRUE.equals(proxyUrlIsSet))
        {
            throw new InvalidProxySettings((this.id + " you have multiple conflicting proxy settings, please use only one from : proxyUrl, httpProxy, httpsProxy, socksProxy")) ;
        }
    }

    public Object checkAddress(String address, String code, String tag)
    {
        if (java.util.Objects.equals(address, null))
        {
            throw new InvalidAddress((this.id + " address is undefined")) ;
        }
        // check the address is not the same letter like 'aaaaa' nor too short nor has a space
        List<Object> uniqChars = (this.unique(this.stringToCharsArray(address)));
        Integer length = uniqChars.size(); // py transpiler trick
        if (java.util.Objects.equals(length, 1) || (address.length() < this.minFundingAddressLength) || address.indexOf(" ") > -1)
        {
            throw new InvalidAddress((((((this.id + " address is invalid or has less than ") + String.valueOf(this.minFundingAddressLength)) + " characters: \"") + String.valueOf(address)) + "\"")) ;
        }
        if (!java.util.Objects.equals(code, null))
        {
            List<Object> tagRequiredCurrencies = this.safeList(this.options, "withdrawTagRequiredCurrencies", new ArrayList<Object>(Arrays.asList()));
            if (this.inArray(code, tagRequiredCurrencies))
            {
                if (java.util.Objects.equals(tag, null))
                {
                    throw new ArgumentsRequired(((this.id + " withdraw() requires params[\"tag\"] for ") + code)) ;
                }
            }
        }
        return address;
    }

    public List<Object> findMessageHashes(Client client, Object element)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        List<String> messageHashes = new ArrayList<String>(client.futures.keySet());
        for (var i = 0; i < messageHashes.size(); i++)
        {
            String messageHash = (messageHashes == null || i < 0 || i >= messageHashes.size() ? null : messageHashes.get(i));
            if (messageHash.indexOf(((String)element)) >= 0)
            {
                result.add(messageHash);
            }
        }
        return result;
    }

    public List<Object> filterByLimit(List<Object> array, Long limit, Object key, Object fromStart)
    {
        if (!java.util.Objects.equals(limit, null) && !java.util.Objects.equals(limit, null))
        {
            Integer arrayLength = array.size();
            if ((arrayLength != null && arrayLength > 0))
            {
                Boolean ascending = true;
                // a missing key reads as undefined, so no presence test is needed
                Double first = this.safeFloat((array == null || 0 >= ((List<?>)array).size() ? null : ((List<?>)array).get(0)), java.util.Objects.requireNonNullElse(key, "timestamp"));
                Double last = this.safeFloat((array == null || ((int) (((long) arrayLength) - 1L)) < 0 || ((int) (((long) arrayLength) - 1L)) >= array.size() ? null : array.get(((int) (((long) arrayLength) - 1L)))), java.util.Objects.requireNonNullElse(key, "timestamp"));
                if (!java.util.Objects.equals(first, null) && !java.util.Objects.equals(last, null))
                {
                    ascending = ((last == null && first == null) || last != null && (first == null || last >= first)); // true if array is sorted in ascending order based on 'timestamp'
                }
                if (Boolean.TRUE.equals(java.util.Objects.requireNonNullElse(fromStart, false)))
                {
                    if (Boolean.TRUE.equals(ascending))
                    {
                        Number limitResolved = (((((arrayLength == null || limit > arrayLength))))) ? arrayLength : limit;
                        return (List<Object>) this.arraySlice(array, 0, limitResolved);
                    }
                } else if (!Boolean.TRUE.equals(ascending))
                {
                    return (List<Object>) this.arraySlice(array, 0, limit);
                }
                return (List<Object>) this.arraySlice(array, (-limit));
            }
        }
        return (List<Object>) array;
    }

    public List<Object> filterBySinceLimit(Object array, Long since, Long limit, Object key, Object tail)
    {
        if (java.util.Objects.equals(array, null))
        {
            return new ArrayList<Object>(Arrays.asList());
        }
        Boolean sinceIsDefined = !java.util.Objects.equals(since, null) && !java.util.Objects.equals(since, null);
        List<Object> parsedArray = this.toArray(array);
        List<Object> result = parsedArray;
        if (Boolean.TRUE.equals(sinceIsDefined))
        {
            result = new ArrayList<Object>(Arrays.asList());
            for (var i = 0; i < parsedArray.size(); i++)
            {
                Object entry = (parsedArray == null || i < 0 || i >= parsedArray.size() ? null : parsedArray.get(i));
                Long value = this.safeInteger(entry, java.util.Objects.requireNonNullElse(key, "timestamp"));
                if ((!java.util.Objects.equals(value, null)) && ((value == null || value != 0)) && ((since == null || (value != null && value >= since))))
                {
                    result.add(entry);
                }
            }
        }
        if (Boolean.TRUE.equals(java.util.Objects.requireNonNullElse(tail, false)) && !java.util.Objects.equals(limit, null))
        {
            return (List<Object>) this.arraySlice(result, (-limit));
        }
        // if the user provided a 'since' argument
        // we want to limit the result starting from the 'since'
        Boolean shouldFilterFromStart = !Boolean.TRUE.equals(java.util.Objects.requireNonNullElse(tail, false)) && Boolean.TRUE.equals(sinceIsDefined);
        return this.filterByLimit(result, limit, java.util.Objects.requireNonNullElse(key, "timestamp"), shouldFilterFromStart);
    }

    public List<Object> filterByValueSinceLimit(Object array, Object field, String value, Long since, Long limit, Object key, Boolean tail)
    {
        Boolean valueIsDefined = this.valueIsDefined(value);
        Boolean sinceIsDefined = !java.util.Objects.equals(since, null) && !java.util.Objects.equals(since, null);
        List<Object> parsedArray = this.toArray(array);
        List<Object> result = parsedArray;
        // single-pass filter for both symbol and since
        if (Boolean.TRUE.equals(valueIsDefined) || Boolean.TRUE.equals(sinceIsDefined))
        {
            result = new ArrayList<Object>(Arrays.asList());
            for (var i = 0; i < parsedArray.size(); i++)
            {
                Object entry = (parsedArray == null || i < 0 || i >= parsedArray.size() ? null : parsedArray.get(i));
                // safeString (not entry[field]) so a missing field is a non-match, not a
                // KeyError in python/php — prediction structures key on outcome, not symbol
                Boolean entryFiledEqualValue = java.util.Objects.equals(this.safeString(entry, field), value);
                Boolean firstCondition = !Boolean.TRUE.equals(valueIsDefined) || Boolean.TRUE.equals(entryFiledEqualValue);
                Long entryKeyValue = this.safeInteger(entry, java.util.Objects.requireNonNullElse(key, "timestamp"));
                Boolean entryKeyGESince = (!java.util.Objects.equals(entryKeyValue, null)) && ((entryKeyValue == null || entryKeyValue != 0)) && (!java.util.Objects.equals(since, null)) && (((entryKeyValue != null && entryKeyValue >= since)));
                Boolean secondCondition = !Boolean.TRUE.equals(sinceIsDefined) || Boolean.TRUE.equals(entryKeyGESince);
                if (Boolean.TRUE.equals(firstCondition) && Boolean.TRUE.equals(secondCondition))
                {
                    result.add(entry);
                }
            }
        }
        if (java.util.Objects.requireNonNullElse(tail, false) && !java.util.Objects.equals(limit, null))
        {
            return (List<Object>) this.arraySlice(result, (-limit));
        }
        return this.filterByLimit(result, limit, java.util.Objects.requireNonNullElse(key, "timestamp"), sinceIsDefined);
    }

    /**
     * @method
     * @name Exchange#setSandboxMode
     * @description set the sandbox mode for the exchange
     * @param {boolean} enabled true to enable sandbox mode, false to disable it
     */
    public void setSandboxMode(Boolean enabled)
    {
        if (Boolean.TRUE.equals(enabled))
        {
            if (this.urls.containsKey("test"))
            {
                if ((this.urls.get("api") instanceof String))
                {
                    this.urls.put("apiBackup", this.urls.get("api"));
                    this.urls.put("api", BaseExchange.this.urls.get("test"));
                } else
                {
                    this.urls.put("apiBackup", this.clone(this.urls.get("api")));
                    this.urls.put("api", this.clone(this.urls.get("test")));
                }
            } else
            {
                throw new NotSupported((this.id + " does not have a sandbox URL")) ;
            }
            // set flag
            this.isSandboxModeEnabled = true;
        } else if (this.urls.containsKey("apiBackup"))
        {
            if ((this.urls.get("api") instanceof String))
            {
                this.urls.put("api", ((Object)this.urls.get("apiBackup")));
            } else
            {
                this.urls.put("api", this.clone(this.urls.get("apiBackup")));
            }
            Map<String, Object> newUrls = this.omit(this.urls, "apiBackup");
            this.urls = newUrls;
            // set flag
            this.isSandboxModeEnabled = false;
        }
    }

    /**
     * @method
     * @name Exchange#enableDemoTrading
     * @description enables or disables demo trading mode
     * @param {boolean} [enable] true if demo trading should be enabled, false otherwise
     */
    public void enableDemoTrading(Boolean enable)
    {
        if (this.isSandboxModeEnabled)
        {
            throw new NotSupported((this.id + " demo trading does not support in sandbox environment. Please check https://www.binance.com/en/support/faq/detail/9be58f73e5e14338809e3b705b9687dd to see the differences")) ;
        }
        if (Boolean.TRUE.equals(enable))
        {
            this.urls.put("apiBackupDemoTrading", BaseExchange.this.urls.get("api"));
            this.urls.put("api", this.urls.get("demo"));
        } else if (this.urls.containsKey("apiBackupDemoTrading"))
        {
            this.urls.put("api", ((Object)this.urls.get("apiBackupDemoTrading")));
            Map<String, Object> newUrls = this.omit(this.urls, "apiBackupDemoTrading");
            this.urls = newUrls;
        }
        this.options.put("enableDemoTrading", enable);
    }


    public CompletableFuture<List<Account>> fetchAccounts(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchAccounts() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Account::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Liquidation>> watchLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.watchLiquidationsCore(symbol, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));
    }

    private Object watchLiquidationsCore(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("watchLiquidationsForSymbols"), null) && !java.util.Objects.equals(this.has.get("watchLiquidationsForSymbols"), false))
        {
            return (this.watchLiquidationsForSymbols(new ArrayList<String>(Arrays.asList(symbol)), since, limit, parameters)).join();
        }
        throw new NotSupported((this.id + " watchLiquidations() is not supported yet")) ;

    }

    public CompletableFuture<List<Liquidation>> watchLiquidationsForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchLiquidationsForSymbols() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Liquidation>> watchMyLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.watchMyLiquidationsCore(symbol, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));
    }

    private Object watchMyLiquidationsCore(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("watchMyLiquidationsForSymbols"), null) && !java.util.Objects.equals(this.has.get("watchMyLiquidationsForSymbols"), false))
        {
            return (this.watchMyLiquidationsForSymbols(new ArrayList<String>(Arrays.asList(symbol)), since, limit, parameters)).join();
        }
        throw new NotSupported((this.id + " watchMyLiquidations() is not supported yet")) ;

    }

    public CompletableFuture<List<Liquidation>> watchMyLiquidationsForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMyLiquidationsForSymbols() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Object> unWatchOrders(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrders() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchTrades(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTrades() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchTradesForSymbols(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTradesForSymbols() is not supported yet")));

    }

    public CompletableFuture<Map<String, Object>> watchOHLCVForSymbols(List<?> symbolsAndTimeframes, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " watchOHLCVForSymbols() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchOHLCVForSymbols(List<?> symbolsAndTimeframes, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOHLCVForSymbols() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchOrderBookForSymbols(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrderBookForSymbols() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchPositions(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchPositions() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchTicker(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTicker() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchMarkPrice(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMarkPrice() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchMarkPrices(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMarkPrices() is not supported yet")));

    }

    public CompletableFuture<List<DepositAddress>> fetchDepositAddresses(List<String> codes, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositAddresses() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(DepositAddress::new).collect(Collectors.toList()));

    }

    public CompletableFuture<MarginMode> fetchMarginMode(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchMarginModeCore(symbol, parameters)).thenApply(MarginMode::new);
    }

    private Object fetchMarginModeCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchMarginModes"), null) && !java.util.Objects.equals(this.has.get("fetchMarginModes"), false))
        {
            MarginModes marginModes = (this.fetchMarginModes(new ArrayList<String>(Arrays.asList(symbol)), parameters)).join();
            Map<String, Object> marginMode = this.safeDict(marginModes, symbol, null);
            return marginMode;
        } else
        {
            throw new NotSupported((this.id + " fetchMarginMode() is not supported yet")) ;
        }

    }

    public CompletableFuture<MarginModes> fetchMarginModes(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMarginModes () is not supported yet"))).thenApply(MarginModes::new);

    }

    public CompletableFuture<Object> unWatchOrderBook(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrderBook() is not supported yet")));

    }

    public CompletableFuture<Long> fetchTime(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTime() is not supported yet"))).thenApply(res -> (res instanceof Number n) ? n.longValue() : null);

    }

    public CompletableFuture<Map<String, Object>> fetchTradingLimits(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " fetchTradingLimits() is not supported yet")));

    }

    public io.github.ccxt.types.CurrencyInterface parseCurrency(Object rawCurrency)
    {
        throw new NotSupported((this.id + " parseCurrency() is not supported yet")) ;
    }

    public Map<String, Object> parseCurrencies(Object rawCurrencies)
    {
        Map<String, Object> result = new HashMap<String, Object>() {{}};
        List<Object> arr = this.toArray(rawCurrencies);
        for (var i = 0; i < arr.size(); i++)
        {
            io.github.ccxt.types.CurrencyInterface parsed = this.parseCurrency((arr == null || i < 0 || i >= arr.size() ? null : arr.get(i)));
            if (java.util.Objects.equals(parsed, null))
            {
                continue;
            }
            String code = this.safeString(parsed, "code");
            if (!java.util.Objects.equals(code, null))
            {
                result.put(code, parsed);
            }
        }
        return result;
    }

    public MarketInterface parseMarket(Object market)
    {
        throw new NotSupported((this.id + " parseMarket() is not supported yet")) ;
    }

    public List<Object> parseMarkets(List<Object> markets)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < markets.size(); i++)
        {
            MarketInterface market = this.parseMarket((markets == null || i < 0 || i >= markets.size() ? null : markets.get(i)));
            // parseMarket returns undefined for a market it cannot build (e.g. unknown base or quote)
            if (!java.util.Objects.equals(market, null) && !java.util.Objects.equals(this.safeString(market, "id"), null))
            {
                result.add(market);
            }
        }
        return result;
    }

    public Ticker parseTicker(Map<String, Object> ticker, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseTicker() is not supported yet")) ;
    }

    public Map<String, Object> parseDepositAddress(Map<String, Object> depositAddress, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseDepositAddress() is not supported yet")) ;
    }

    public Trade parseTrade(Object trade, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseTrade() is not supported yet")) ;
    }

    public Map<String, Object> parseTransaction(Map<String, Object> transaction, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseTransaction() is not supported yet")) ;
    }

    public Map<String, Object> parseTransfer(Map<String, Object> transfer, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseTransfer() is not supported yet")) ;
    }

    public Map<String, Object> parseAccount(Map<String, Object> account)
    {
        throw new NotSupported((this.id + " parseAccount() is not supported yet")) ;
    }

    public Map<String, Object> parseLedgerEntry(Map<String, Object> item, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseLedgerEntry() is not supported yet")) ;
    }

    public Order parseOrder(Map<String, Object> order, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseOrder() is not supported yet")) ;
    }

    public CompletableFuture<CrossBorrowRates> fetchCrossBorrowRates(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchCrossBorrowRates() is not supported yet"))).thenApply(CrossBorrowRates::new);

    }

    public CompletableFuture<IsolatedBorrowRates> fetchIsolatedBorrowRates(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchIsolatedBorrowRates() is not supported yet"))).thenApply(IsolatedBorrowRates::new);

    }

    public List<Object> parseMarketLeverageTiers(Object info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseMarketLeverageTiers() is not supported yet")) ;
    }

    public CompletableFuture<LeverageTiers> fetchLeverageTiers(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLeverageTiers() is not supported yet"))).thenApply(LeverageTiers::new);

    }

    public Map<String, Object> parsePosition(Map<String, Object> position, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parsePosition() is not supported yet")) ;
    }

    public Map<String, Object> parseFundingRateHistory(Map<String, Object> info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseFundingRateHistory() is not supported yet")) ;
    }

    public Map<String, Object> parseBorrowInterest(Map<String, Object> info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseBorrowInterest() is not supported yet")) ;
    }

    public Object parseIsolatedBorrowRate(Map<String, Object> info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseIsolatedBorrowRate() is not supported yet")) ;
    }

    public Trade parseWsTrade(Map<String, Object> trade, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseWsTrade() is not supported yet")) ;
    }

    public Order parseWsOrder(Map<String, Object> order, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseWsOrder() is not supported yet")) ;
    }

    public Trade parseWsOrderTrade(Map<String, Object> trade, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseWsOrderTrade() is not supported yet")) ;
    }

    public List<Object> parseWsOHLCV(Object ohlcv, Map<String, Object> market)
    {
        return this.parseOHLCV(ohlcv, market);
    }

    public CompletableFuture<FundingRates> fetchFundingRates(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingRates() is not supported yet"))).thenApply(FundingRates::new);

    }

    public CompletableFuture<FundingRates> fetchFundingIntervals(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingIntervals() is not supported yet"))).thenApply(FundingRates::new);

    }

    public CompletableFuture<FundingRate> watchFundingRate(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchFundingRate() is not supported yet"))).thenApply(FundingRate::new);

    }

    public CompletableFuture<FundingRates> watchFundingRates(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchFundingRates() is not supported yet"))).thenApply(FundingRates::new);

    }

    public CompletableFuture<Object> unWatchFundingRates(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchFundingRates() is not supported yet")));

    }

    public CompletableFuture<FundingRates> watchFundingRatesForSymbols(List<String> symbols, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.watchFundingRatesForSymbolsCore(symbols, parameters)).thenApply(FundingRates::new);
    }

    private Object watchFundingRatesForSymbolsCore(List<String> symbols, Map<String, Object> parameters)
    {

        return (this.watchFundingRates(symbols, parameters)).join();

    }

    public CompletableFuture<TransferEntry> transfer(String code, Double amount, String fromAccount, String toAccount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " transfer() is not supported yet"))).thenApply(TransferEntry::new);

    }

    public CompletableFuture<Transaction> withdraw(String code, Double amount, String address, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " withdraw() is not supported yet"))).thenApply(Transaction::new);

    }

    public CompletableFuture<DepositAddress> createDepositAddress(String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " createDepositAddress() is not supported yet"))).thenApply(DepositAddress::new);

    }

    public CompletableFuture<Map<String, Object>> setLeverage(Long leverage, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " setLeverage() is not supported yet")));

    }

    public CompletableFuture<Leverage> fetchLeverage(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchLeverageCore(symbol, parameters)).thenApply(Leverage::new);
    }

    private Object fetchLeverageCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchLeverages"), null) && !java.util.Objects.equals(this.has.get("fetchLeverages"), false))
        {
            Leverages leverages = (this.fetchLeverages(new ArrayList<String>(Arrays.asList(symbol)), parameters)).join();
            Map<String, Object> leverage = this.safeDict(leverages, symbol, null);
            return leverage;
        } else
        {
            throw new NotSupported((this.id + " fetchLeverage() is not supported yet")) ;
        }

    }

    public CompletableFuture<Leverages> fetchLeverages(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLeverages() is not supported yet"))).thenApply(Leverages::new);

    }

    public CompletableFuture<Map<String, Object>> setPositionMode(Boolean hedged, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " setPositionMode() is not supported yet")));

    }

    public CompletableFuture<MarginModification> addMargin(String symbol, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " addMargin() is not supported yet"))).thenApply(MarginModification::new);

    }

    public CompletableFuture<MarginModification> reduceMargin(String symbol, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " reduceMargin() is not supported yet"))).thenApply(MarginModification::new);

    }

    public CompletableFuture<MarginModification> setMargin(String symbol, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " setMargin() is not supported yet"))).thenApply(MarginModification::new);

    }

    public CompletableFuture<LongShortRatio> fetchLongShortRatio(String symbol, String timeframe, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLongShortRatio() is not supported yet"))).thenApply(LongShortRatio::new);

    }

    public CompletableFuture<List<LongShortRatio>> fetchLongShortRatioHistory(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLongShortRatioHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(LongShortRatio::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<MarginModification>> fetchMarginAdjustmentHistory(String symbol, String type, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMarginAdjustmentHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(MarginModification::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Map<String, Object>> setMarginMode(String marginMode, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " setMarginMode() is not supported yet")));

    }

    public CompletableFuture<Map<String, Object>> fetchDepositAddressesByNetwork(String code, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " fetchDepositAddressesByNetwork() is not supported yet")));

    }

    public CompletableFuture<List<OpenInterest>> fetchOpenInterestHistory(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenInterestHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(OpenInterest::new).collect(Collectors.toList()));

    }

    public CompletableFuture<OpenInterests> fetchOpenInterests(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenInterests() is not supported yet"))).thenApply(OpenInterests::new);

    }

    public CompletableFuture<Object> signIn(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " signIn() is not supported yet")));

    }

    public CompletableFuture<Object> fetchPaymentMethods(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPaymentMethods() is not supported yet")));

    }

    public Long parseToInt(Object number)
    {
        // Solve Common parseInt misuse ex: parseInt ((since / 1000).toString ())
        // using a number as parameter which is not valid in ts
        // numberToString is typed as nullable under strictNullChecks; cast to string
        // the cast is erased at transpile-time, so output matches every target language, rather than
        // branching to a bare `NaN` literal, which has no symbol in Go/Java/C#
        String stringifiedNumber = this.numberToString(number);
        Object convertedNumber = Double.parseDouble(stringifiedNumber);
        return ((Number)convertedNumber).longValue();
    }

    public Number parseToNumeric(Object number)
    {
        String stringVersion = this.numberToString(number); // this will convert 1.0 and 1 to "1" and 1.1 to "1.1"
        // keep this in mind:
        // in JS:     1 === 1.0 is true
        // in Python: 1 == 1.0 is true
        // in PHP:    1 == 1.0 is true, but 1 === 1.0 is false.
        if (((String)stringVersion).indexOf(".") >= 0)
        {
            return Double.parseDouble(stringVersion);
        }
        return Long.parseLong(stringVersion);
    }


    public Boolean isEmptyString(Object value)
    {
        return !this.valueIsDefined(value) || java.util.Objects.equals(value, "");
    }

    public Object safeNumberOmitZero(Object obj, Object key, Object defaultValue)
    {
        String value = this.safeString(obj, key);
        Double finalVar = this.parseNumber(this.omitZero(value));
        return (((java.util.Objects.equals(finalVar, null)))) ? defaultValue : finalVar;
    }

    public Object safeIntegerOmitZero(Object obj, Object key, Long defaultValue)
    {
        Long timestamp = this.safeInteger(obj, key, defaultValue);
        if (java.util.Objects.equals(timestamp, null) || (timestamp != null && timestamp == 0))
        {
            return null;
        }
        return timestamp;
    }

    public void afterConstruct(Map<String, Object> userConfig)
    {
        // networksById: inverse of options.networks, explicit options.networksById entries win
        Map<String, Object> networkIdsToCodesGenerated = this.invertFlatStringDictionary(this.safeDict(this.options, "networks", new HashMap<String, Object>() {{}}));
        this.options.put("networksById", BaseExchange.this.extend(networkIdsToCodesGenerated, this.safeDict(this.options, "networksById", new HashMap<String, Object>() {{}})));
        this.featuresGenerator();
        this.hasAutocorrect();
        // init predefined markets if any
        if (!java.util.Objects.equals(this.markets, null))
        {
            this.setMarkets(this.markets, null);
        }
        // init the request rate limiter
        this.initRestRateLimiter();
        // sanbox mode
        Boolean isSandbox = this.safeBool2(this.options, "sandbox", "testnet", false);
        if (Boolean.TRUE.equals(isSandbox))
        {
            this.setSandboxMode(true);
        }
        // compatibility for sandbox/testnet options in userConfig
        if ((Boolean.TRUE.equals((this.safeBool(userConfig, "sandbox", false))) || Boolean.TRUE.equals((this.safeBool(userConfig, "testnet", false)))))
        {
            this.setSandboxMode(true);
        }
    }

    public void hasAutocorrect()
    {
        Map<String, Object> fallbacks = new HashMap<String, Object>() {{
            put( "fetchL2OrderBook", "fetchOrderBook" );
            put( "createLimitOrder", "createOrder" );
            put( "createMarketOrder", "createOrder" );
            put( "createLimitOrderWs", "createOrderWs" );
            put( "createMarketOrderWs", "createOrderWs" );
        }};
        List<String> targets = new ArrayList<String>(fallbacks.keySet());
        for (var i = 0; i < targets.size(); i++)
        {
            String target = (targets == null || i < 0 || i >= targets.size() ? null : targets.get(i));
            String source = this.safeString(fallbacks, target, "");
            Boolean sourceDefined = (((Map<?, ?>)this.has).containsKey(source)) && (!java.util.Objects.equals((this.has == null || source == null ? null : this.has.get(source)), null));
            Boolean targetDefined = (((Map<?, ?>)this.has).containsKey(target)) && (!java.util.Objects.equals((this.has == null || target == null ? null : this.has.get(target)), null));
            if (Boolean.TRUE.equals(sourceDefined) && !Boolean.TRUE.equals(targetDefined))
            {
                this.has.put(target, (this.has == null || source == null ? null : this.has.get(source)));
            }
        }
    }

    public void initRestRateLimiter()
    {
        if (java.util.Objects.equals(this.rateLimit, null) || (!java.util.Objects.equals(this.id, null) && (this.rateLimit == -1)))
        {
            throw new ExchangeError((this.id + ".rateLimit property is not configured")) ;
        }
        Object refillRate = this.MAX_VALUE;
        if ((this.rateLimit > 0))
        {
            refillRate = (((double) 1) / this.rateLimit);
        }
        Boolean useLeaky = ((this.rollingWindowSize == 0)) || (java.util.Objects.equals(this.rateLimiterAlgorithm, "leakyBucket"));
        String algorithm = ((Boolean.TRUE.equals(useLeaky))) ? "leakyBucket" : "rollingWindow";
        Map<String, Object> defaultBucket = new HashMap<String, Object>();
        defaultBucket.put("delay", 0.001);
        defaultBucket.put("capacity", 1);
        defaultBucket.put("cost", 1);
        defaultBucket.put("refillRate", refillRate);
        defaultBucket.put("algorithm", algorithm);
        defaultBucket.put("windowSize", this.rollingWindowSize);
        defaultBucket.put("rateLimit", this.rateLimit);
        Map<String, Object> existingBucket = (((java.util.Objects.equals(this.tokenBucket, null)))) ? new HashMap<String, Object>() {{}} : this.tokenBucket;
        this.tokenBucket = this.extend(defaultBucket, existingBucket);
        this.initThrottler();
    }

    public void featuresGenerator()
    {
        //
        // in the exchange-specific features can be something like this, where we support 'string' aliases too:
        //
        //     {
        //         'my' : {
        //             'createOrder' : {...},
        //         },
        //         'swap': {
        //             'linear': {
        //                 'extends': my',
        //             },
        //         },
        //     }
        //
        if (java.util.Objects.equals(this.features, null))
        {
            return;
        }
        // reconstruct
        Map<String, Object> initialFeatures = this.features;
        this.features = new HashMap<String, Object>() {{}};
        List<String> unifiedMarketTypes = new ArrayList<String>(Arrays.asList("spot", "swap", "future", "option"));
        List<String> subTypes = new ArrayList<String>(Arrays.asList("linear", "inverse"));
        // atm only support basic methods, eg: 'createOrder', 'fetchOrder', 'fetchOrders', 'fetchMyTrades'
        for (var i = 0; i < unifiedMarketTypes.size(); i++)
        {
            String marketType = (String) (unifiedMarketTypes == null || i < 0 || i >= unifiedMarketTypes.size() ? null : unifiedMarketTypes.get(i));
            // if marketType is not filled for this exchange, don't add that in `features`
            if (!(initialFeatures.containsKey(marketType)))
            {
                this.features.put(marketType, null);
            } else
            {
                if (java.util.Objects.equals(marketType, "spot"))
                {
                    this.features.put(marketType, this.featuresMapper(initialFeatures, marketType, null));
                } else
                {
                    Map<String, Object> subTypeFeatures = new HashMap<String, Object>() {{}};
                    for (var j = 0; j < subTypes.size(); j++)
                    {
                        String subType = (String) (subTypes == null || j < 0 || j >= subTypes.size() ? null : subTypes.get(j));
                        subTypeFeatures.put(subType, this.featuresMapper(initialFeatures, marketType, subType));
                    }
                    this.features.put(marketType, subTypeFeatures);
                }
            }
        }
    }

    public Map<String, Object> featuresMapper(Map<String, Object> initialFeatures, String marketType, String subType)
    {
        Map<String, Object> featuresObj = this.safeDict(initialFeatures, marketType, null);
        if (!java.util.Objects.equals(subType, null))
        {
            featuresObj = (Map<String, Object>) this.safeDict(featuresObj, subType, null);
        }
        String extendsStr = this.safeString(featuresObj, "extends");
        if (!java.util.Objects.equals(extendsStr, null))
        {
            featuresObj = this.omit(featuresObj, "extends");
            Map<String, Object> extendObj = this.featuresMapper(initialFeatures, extendsStr, null);
            featuresObj = this.deepExtend(extendObj, featuresObj);
        }
        // if exchange does not have that market-type (eg. future>inverse)
        if (java.util.Objects.equals(featuresObj, null))
        {
            return null;
        }
        //
        // ### corrections ###
        //
        // createOrder
        if (featuresObj.containsKey("createOrder"))
        {
            Map<String, Object> createOrder = this.extend(new HashMap<String, Object>() {{}}, featuresObj.get("createOrder"));
            Map<String, Object> value = this.safeDict(createOrder, "attachedStopLossTakeProfit", null);
            createOrder.put("stopLoss", value);
            createOrder.put("takeProfit", value);
            if (java.util.Objects.equals(marketType, "spot"))
            {
                // default 'hedged': false
                createOrder.put("hedged", false);
                // default 'leverage': false
                if (!(createOrder.containsKey("leverage")))
                {
                    createOrder.put("leverage", false);
                }
            }
            // default 'GTC' to true
            if (java.util.Objects.equals(this.safeBool(createOrder.get("timeInForce"), "GTC", null), null))
            {
                createOrder.put("timeInForce", BaseExchange.this.extend(this.safeDict(createOrder, "timeInForce", new HashMap<String, Object>() {{}}), new HashMap<String, Object>() {{
    put( "GTC", true );
}}));
            }
            featuresObj.put("createOrder", createOrder);
        }
        // other methods
        List<String> keys = new ArrayList<String>(featuresObj.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            Object featureBlock = (featuresObj == null || key == null ? null : featuresObj.get(key));
            if (!this.inArray(key, new ArrayList<Object>(Arrays.asList("sandbox"))) && !java.util.Objects.equals(featureBlock, null))
            {
                // default "symbolRequired" to false to all methods (except `createOrder`)
                if (!((switch ((Object)(featureBlock)) { case List<?> j39v2 -> j39v2.contains("symbolRequired"); case Map<?, ?> j39v1 -> j39v1.containsKey("symbolRequired"); case null, default -> false; })))
                {
                    ((Map<String, Object>)featureBlock).put("symbolRequired", BaseExchange.this.inArray(key, new ArrayList<Object>(Arrays.asList("createOrder", "createOrders", "fetchOHLCV"))));
                }
            }
        }
        return featuresObj;
    }

    public Object featureValue(Object symbol, String methodName, String paramName, Object defaultValue)
    {
        /**
         * @method
         * @name exchange#featureValue
         * @description this method is a very deterministic to help users to know what feature is supported by the exchange
         * @param {string} [symbol] unified symbol
         * @param {string} [methodName] view currently supported methods: https://docs.ccxt.com/README?id=features
         * @param {string} [paramName] unified param value, like: `triggerPrice`, `stopLoss.triggerPrice` (check docs for supported param names)
         * @param {object} [defaultValue] return default value if no result found
         * @returns {object} returns feature value
         */
        Map<String, Object> market = this.market(symbol);
        return this.featureValueByType(this.safeString(market, "type", ""), this.safeString(market, "subType"), methodName, paramName, defaultValue);
    }

    public Object featureValueByType(Object marketType, String subType, String methodName, String paramName, Object defaultValue)
    {
        /**
         * @method
         * @name exchange#featureValueByType
         * @description this method is a very deterministic to help users to know what feature is supported by the exchange
         * @param {string} [marketType] supported only: "spot", "swap", "future"
         * @param {string} [subType] supported only: "linear", "inverse"
         * @param {string} [methodName] view currently supported methods: https://docs.ccxt.com/README?id=features
         * @param {string} [paramName] unified param value (check docs for supported param names)
         * @param {object} [defaultValue] return default value if no result found
         * @returns {object} returns feature value
         */
        // if exchange does not yet have features manually implemented
        if (java.util.Objects.equals(this.features, null))
        {
            return defaultValue;
        }
        if (java.util.Objects.equals(marketType, null))
        {
            return defaultValue;  // marketType is required
        }
        // if marketType (e.g. 'option') does not exist in features
        if (!(((Map<?, ?>)this.features).containsKey(marketType)))
        {
            return defaultValue;  // unsupported marketType, check "exchange.features" for details
        }
        Map<String, Object> methodsContainer = this.safeDict(this.features, marketType, null);
        // if marketType dict undefined
        if (java.util.Objects.equals(methodsContainer, null))
        {
            return defaultValue;
        }
        if (java.util.Objects.equals(subType, null))
        {
            if (!java.util.Objects.equals(marketType, "spot"))
            {
                return defaultValue;  // subType is required for non-spot markets
            }
        } else
        {
            if (!(methodsContainer.containsKey(subType)))
            {
                return defaultValue;  // unsupported subType, check "exchange.features" for details
            }
            methodsContainer = (Map<String, Object>) this.safeDict(methodsContainer, subType, null);
            // if subType dict undefined
            if (java.util.Objects.equals(methodsContainer, null))
            {
                return defaultValue;
            }
        }
        // if user wanted only marketType and didn't provide methodName, eg: featureIsSupported('spot')
        if (java.util.Objects.equals(methodName, null))
        {
            if (!java.util.Objects.equals(defaultValue, null))
            {
                return defaultValue;
            }
            return methodsContainer;
        }
        if (!(methodsContainer.containsKey(methodName)))
        {
            return defaultValue;  // unsupported method, check "exchange.features" for details');
        }
        // if user wanted only method and didn't provide `paramName`, eg: featureIsSupported('swap', 'linear', 'createOrder')
        if (java.util.Objects.equals(paramName, null))
        {
            if (!java.util.Objects.equals(defaultValue, null))
            {
                return defaultValue;
            }
            return (methodsContainer == null || methodName == null ? null : methodsContainer.get(methodName));
        }
        Map<String, Object> methodDict = this.safeDict(methodsContainer, methodName, null);
        if (java.util.Objects.equals(methodDict, null))
        {
            return defaultValue;
        }
        List<String> splited = new ArrayList<String>(Arrays.asList(paramName.split(java.util.regex.Pattern.quote(".")))); // can be only parent key (`stopLoss`) or with child (`stopLoss.triggerPrice`)
        String parentKey = (splited == null || 0 >= splited.size() ? null : splited.get(0));
        String subKey = this.safeString(splited, 1);
        if (!(methodDict.containsKey(parentKey)))
        {
            return defaultValue;  // unsupported paramName, check "exchange.features" for details');
        }
        Map<String, Object> dictionary = this.safeDict(methodDict, parentKey, null);
        if (java.util.Objects.equals(dictionary, null))
        {
            // if the value is not dictionary but a scalar value (or undefined), return as is
            return (methodDict == null || parentKey == null ? null : methodDict.get(parentKey));
        }
        // return as is, when calling without subKey eg: featureValueByType('spot', undefined, 'createOrder', 'stopLoss')
        if (java.util.Objects.equals(subKey, null))
        {
            return (methodDict == null || parentKey == null ? null : methodDict.get(parentKey));
        }
        // throw an exception for unsupported subKey
        if (!(dictionary.containsKey(subKey)))
        {
            return defaultValue;  // unsupported subKey, check "exchange.features" for details
        }
        return this.safeValue(dictionary, subKey);
    }

    public String orderbookChecksumMessage(String symbol)
    {
        if (java.util.Objects.equals(symbol, null))
        {
            throw new ArgumentsRequired((this.id + " orderbookChecksumMessage() requires a symbol argument")) ;
        }
        return (symbol + " : orderbook data checksum validation failed. You can reconnect by calling watchOrderBook again or you can mute the error by setting exchange.options[\"watchOrderBook\"][\"checksum\"] = false");
    }

    public Object getDefaultOptions()
    {
        return new HashMap<String, Object>() {{
            put( "withdrawTagRequiredCurrencies", new ArrayList<Object>(Arrays.asList("XRP", "XLM", "EOS", "ATOM", "HBAR", "TON", "KAVA", "STX", "XEM", "IOST", "OSMO", "WAXP")) );
        }};
    }

    public Map<String, Object> safeLedgerEntry(Object entry, Map<String, Object> currency)
    {
        Map<String, Object> currencyResolved = this.safeCurrency(null, currency);
        String direction = this.safeString(entry, "direction");
        String before = this.safeString(entry, "before");
        String after = this.safeString(entry, "after");
        String amount = this.safeString(entry, "amount");
        if (!java.util.Objects.equals(amount, null))
        {
            if (java.util.Objects.equals(before, null) && !java.util.Objects.equals(after, null))
            {
                before = Precise.stringSub(after, amount);
            } else if (!java.util.Objects.equals(before, null) && java.util.Objects.equals(after, null))
            {
                after = Precise.stringAdd(before, amount);
            }
        }
        if (!java.util.Objects.equals(before, null) && !java.util.Objects.equals(after, null))
        {
            if (java.util.Objects.equals(direction, null))
            {
                if (Precise.stringGt(before, after))
                {
                    direction = "out";
                }
                if (Precise.stringGt(after, before))
                {
                    direction = "in";
                }
            }
        }
        Map<String, Object> fee = this.safeDict(entry, "fee", null);
        if (!java.util.Objects.equals(fee, null))
        {
            fee = this.parseFeeNumeric(fee);
        }
        Long timestamp = this.safeInteger(entry, "timestamp");
        Map<String, Object> info = this.safeDict(entry, "info", new HashMap<String, Object>() {{}});
        {
            HashMap<String, Object> h2kMap0 = new HashMap<String, Object>();
            h2kMap0.put("id", this.safeString(entry, "id"));
            h2kMap0.put("timestamp", timestamp);
            h2kMap0.put("datetime", this.iso8601(timestamp));
            h2kMap0.put("direction", direction);
            h2kMap0.put("account", this.safeString(entry, "account"));
            h2kMap0.put("referenceId", this.safeString(entry, "referenceId"));
            h2kMap0.put("referenceAccount", this.safeString(entry, "referenceAccount"));
            h2kMap0.put("type", this.safeString(entry, "type"));
            h2kMap0.put("currency", currencyResolved.get("code"));
            h2kMap0.put("amount", this.parseNumber(amount));
            h2kMap0.put("before", this.parseNumber(before));
            h2kMap0.put("after", this.parseNumber(after));
            h2kMap0.put("status", this.safeString(entry, "status"));
            h2kMap0.put("fee", fee);
            h2kMap0.put("info", info);
            return h2kMap0;
        }
    }

    public io.github.ccxt.types.CurrencyInterface safeCurrencyStructure(Map<String, Object> currency)
    {
        // derive data from networks: deposit, withdraw, active, fee, limits, precision
        Map<String, Object> networks = this.safeDict(currency, "networks", new HashMap<String, Object>() {{}});
        List<String> keys = new ArrayList<String>(networks.keySet());
        Integer length = keys.size();
        if (!java.util.Objects.equals(length, 0))
        {
            for (var i = 0; (length != null && i < length); i++)
            {
                String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
                Map<String, Object> network = this.safeDict(networks, key, new HashMap<String, Object>() {{}});
                Boolean deposit = this.safeBool(network, "deposit", null);
                Boolean currencyDeposit = this.safeBool(currency, "deposit", null);
                if (java.util.Objects.equals(currencyDeposit, null) || (java.util.Objects.equals(deposit, true)))
                {
                    currency.put("deposit", deposit);
                }
                Boolean withdraw = this.safeBool(network, "withdraw", null);
                Boolean currencyWithdraw = this.safeBool(currency, "withdraw", null);
                if (java.util.Objects.equals(currencyWithdraw, null) || (java.util.Objects.equals(withdraw, true)))
                {
                    currency.put("withdraw", withdraw);
                }
                // find lowest fee (which is more desired)
                String fee = this.safeString(network, "fee");
                String feeMain = this.safeString(currency, "fee");
                if (java.util.Objects.equals(feeMain, null) || Precise.stringLt(fee, feeMain))
                {
                    currency.put("fee", BaseExchange.this.parseNumber(fee));
                }
                // find lowest precision (which is more desired)
                String precision = this.safeString(network, "precision");
                String precisionMain = this.safeString(currency, "precision");
                if (java.util.Objects.equals(precisionMain, null) || Precise.stringGt(precision, precisionMain))
                {
                    currency.put("precision", BaseExchange.this.parseNumber(precision));
                }
                // limits
                Map<String, Object> limits = this.safeDict(network, "limits", null);
                Map<String, Object> limitsMain = this.safeDict(currency, "limits", new HashMap<String, Object>() {{}});
                // deposits
                Map<String, Object> limitsDeposit = this.safeDict(limits, "deposit", null);
                Map<String, Object> limitsDepositMain = this.safeDict(limitsMain, "deposit", new HashMap<String, Object>() {{}});
                Map<String, Object> limitsDepositNew = new HashMap<String, Object>() {{}};
                String limitsDepositMin = this.safeString(limitsDeposit, "min");
                String limitsDepositMax = this.safeString(limitsDeposit, "max");
                String limitsDepositMinMain = this.safeString(limitsDepositMain, "min");
                String limitsDepositMaxMain = this.safeString(limitsDepositMain, "max");
                // find min
                if (java.util.Objects.equals(limitsDepositMinMain, null) || Precise.stringLt(limitsDepositMin, limitsDepositMinMain))
                {
                    limitsDepositNew.put("min", BaseExchange.this.parseNumber(limitsDepositMin));
                }
                // find max
                if (java.util.Objects.equals(limitsDepositMaxMain, null) || Precise.stringGt(limitsDepositMax, limitsDepositMaxMain))
                {
                    limitsDepositNew.put("max", BaseExchange.this.parseNumber(limitsDepositMax));
                }
                // withdrawals
                Map<String, Object> limitsWithdraw = this.safeDict(limits, "withdraw", null);
                Map<String, Object> limitsWithdrawMain = this.safeDict(limitsMain, "withdraw", new HashMap<String, Object>() {{}});
                Map<String, Object> limitsWithdrawNew = new HashMap<String, Object>() {{}};
                String limitsWithdrawMin = this.safeString(limitsWithdraw, "min");
                String limitsWithdrawMax = this.safeString(limitsWithdraw, "max");
                String limitsWithdrawMinMain = this.safeString(limitsWithdrawMain, "min");
                String limitsWithdrawMaxMain = this.safeString(limitsWithdrawMain, "max");
                // find min
                if (java.util.Objects.equals(limitsWithdrawMinMain, null) || Precise.stringLt(limitsWithdrawMin, limitsWithdrawMinMain))
                {
                    limitsWithdrawNew.put("min", BaseExchange.this.parseNumber(limitsWithdrawMin));
                }
                // find max
                if (java.util.Objects.equals(limitsWithdrawMaxMain, null) || Precise.stringGt(limitsWithdrawMax, limitsWithdrawMaxMain))
                {
                    limitsWithdrawNew.put("max", BaseExchange.this.parseNumber(limitsWithdrawMax));
                }
                currency.put("limits", BaseExchange.this.extend(limitsMain, new HashMap<String, Object>() {{
    put( "deposit", BaseExchange.this.extend(limitsDepositMain, limitsDepositNew) );
    put( "withdraw", BaseExchange.this.extend(limitsWithdrawMain, limitsWithdrawNew) );
}}));
            }
        }
        return new io.github.ccxt.types.CurrencyInterface(this.extend(new HashMap<String, Object>() {{
            put( "info", null );
            put( "id", null );
            put( "numericId", null );
            put( "code", null );
            put( "precision", null );
            put( "type", null );
            put( "name", null );
            put( "active", null );
            put( "deposit", null );
            put( "withdraw", null );
            put( "fee", null );
            put( "fees", new HashMap<String, Object>() {{}} );
            put( "networks", new HashMap<String, Object>() {{}} );
            put( "limits", new HashMap<String, Object>() {{
                put( "deposit", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "withdraw", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
            }} );
        }}, currency));
    }

    public MarketInterface safeMarketStructure(Object market)
    {
        Map<String, Object> cleanStructure = new HashMap<String, Object>() {{
            put( "id", null );
            put( "lowercaseId", null );
            put( "symbol", null );
            put( "base", null );
            put( "quote", null );
            put( "settle", null );
            put( "baseId", null );
            put( "quoteId", null );
            put( "settleId", null );
            put( "type", null );
            put( "spot", false );
            put( "margin", null );
            put( "swap", false );
            put( "future", false );
            put( "option", false );
            put( "index", null );
            put( "active", null );
            put( "contract", false );
            put( "linear", null );
            put( "inverse", null );
            put( "subType", null );
            put( "taker", null );
            put( "maker", null );
            put( "contractSize", null );
            put( "expiry", null );
            put( "expiryDatetime", null );
            put( "strike", null );
            put( "optionType", null );
            put( "precision", new HashMap<String, Object>() {{
                put( "amount", null );
                put( "price", null );
                put( "cost", null );
                put( "base", null );
                put( "quote", null );
            }} );
            put( "limits", new HashMap<String, Object>() {{
                put( "leverage", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "amount", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "price", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
                put( "cost", new HashMap<String, Object>() {{
                    put( "min", null );
                    put( "max", null );
                }} );
            }} );
            put( "marginModes", new HashMap<String, Object>() {{
                put( "cross", null );
                put( "isolated", null );
            }} );
            put( "created", null );
            put( "info", null );
        }};
        if (!java.util.Objects.equals(market, null))
        {
            Map<String, Object> result = this.extend(cleanStructure, market);
            // set undefined swap/future/etc
            if (Boolean.TRUE.equals(this.safeBool(result, "spot", false)))
            {
                if (java.util.Objects.equals(this.safeBool(result, "contract", null), null))
                {
                    result.put("contract", false);
                }
                if (java.util.Objects.equals(this.safeBool(result, "swap", null), null))
                {
                    result.put("swap", false);
                }
                if (java.util.Objects.equals(this.safeBool(result, "future", null), null))
                {
                    result.put("future", false);
                }
                if (java.util.Objects.equals(this.safeBool(result, "option", null), null))
                {
                    result.put("option", false);
                }
                if (java.util.Objects.equals(this.safeBool(result, "index", null), null))
                {
                    result.put("index", false);
                }
            }
            return new MarketInterface(result);
        }
        return new MarketInterface(this.extend(cleanStructure));
    }

    public Map<String, Object> setMarkets(Object markets, Object currencies)
    {
        List<Map<String, Object>> values = new ArrayList<Map<String, Object>>();
        // build the id index locally and publish it in one swap, so ws handlers never see a half-built table
        Map<String, Object> marketsById = new HashMap<String, Object>() {{}};
        // handle marketId conflicts
        // we insert spot markets first
        List<Object> marketValues = this.sortBy(this.toArray(markets), "spot", true, true);
        for (var i = 0; i < marketValues.size(); i++)
        {
            Map<String, Object> value = this.safeDict(marketValues, i, new HashMap<String, Object>() {{}});
            String id = this.safeString(value, "id", "");
            if (!(marketsById.containsKey(id)))
            {
                marketsById.put(id, new ArrayList<Object>(Arrays.asList()));
            }
            ((List<Object>)(marketsById == null || id == null ? null : marketsById.get(id))).add(value);
            // strip undefined-valued keys from the parsed market before deepExtend,
            // otherwise an explicit `taker: undefined` (from safeMarketStructure)
            // would clobber the fee defaults from this.fees['trading'] in the merge
            Map<String, Object> valueDefined = new HashMap<String, Object>() {{}};
            List<String> valueKeys = new ArrayList<String>(value.keySet());
            for (var j = 0; j < valueKeys.size(); j++)
            {
                String valueKey = (valueKeys == null || j < 0 || j >= valueKeys.size() ? null : valueKeys.get(j));
                if (!java.util.Objects.equals((value == null || valueKey == null ? null : value.get(valueKey)), null))
                {
                    valueDefined.put(valueKey, (value == null || valueKey == null ? null : value.get(valueKey)));
                }
            }
            Map<String,Object> market = this.deepExtend(this.safeMarketStructure(null), new HashMap<String, Object>() {{
                put( "precision", BaseExchange.this.precision );
                put( "limits", BaseExchange.this.limits );
            }}, (this.fees == null ? null : ((Map<?, ?>)this.fees).get("trading")), valueDefined);
            if (Boolean.TRUE.equals(this.safeBool(market, "linear", false)))
            {
                market.put("subType", "linear");
            } else if (Boolean.TRUE.equals(this.safeBool(market, "inverse", false)))
            {
                market.put("subType", "inverse");
            } else
            {
                market.put("subType", null);
            }
            values.add(market);
        }
        this.markets = this.mapToSafeMap(this.indexBy(values, "symbol"));
        this.markets_by_id = this.mapToSafeMap(marketsById);
        Map<String,Object> marketsSortedBySymbol = this.keysort(this.markets);
        Map<String,Object> marketsSortedById = this.keysort(this.markets_by_id);
        this.symbols = new ArrayList<String>(marketsSortedBySymbol.keySet());
        this.ids = new ArrayList<Object>(marketsSortedById.keySet());
        Integer numCurrencies = 0;
        if (!java.util.Objects.equals(currencies, null))
        {
            Map<String, Object> currenciesDict = this.extend(new HashMap<String, Object>() {{}}, currencies);
            List<String> keys = new ArrayList<String>(currenciesDict.keySet());
            numCurrencies = keys.size();
        }
        if ((numCurrencies != null && numCurrencies > 0))
        {
            // currencies is always undefined when called in constructor but not when called from loadMarkets
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, currencies));
        } else
        {
            List<Object> baseCurrencies = new ArrayList<Object>(Arrays.asList());
            List<Object> quoteCurrencies = new ArrayList<Object>(Arrays.asList());
            for (var i = 0; i < values.size(); i++)
            {
                Map<String, Object> market = (values == null || i < 0 || i >= values.size() ? null : values.get(i));
                Double defaultCurrencyPrecision = ((((this.precisionMode == DECIMAL_PLACES)))) ? 8 : this.parseNumber("1e-8");
                Map<String, Object> marketPrecision = this.safeDict(market, "precision", new HashMap<String, Object>() {{}});
                if (((Map<?, ?>)market).containsKey("base"))
                {
                    Map<String, Object> currency = (Map<String, Object>) this.safeCurrencyStructure(new HashMap<String, Object>() {{
                        put( "id", BaseExchange.this.safeString2(market, "baseId", "base") );
                        put( "numericId", BaseExchange.this.safeInteger(market, "baseNumericId") );
                        put( "code", BaseExchange.this.safeString(market, "base") );
                        put( "precision", BaseExchange.this.safeValue2(marketPrecision, "base", "amount", defaultCurrencyPrecision) );
                    }});
                    baseCurrencies.add(currency);
                }
                if (((Map<?, ?>)market).containsKey("quote"))
                {
                    Map<String, Object> currency = (Map<String, Object>) this.safeCurrencyStructure(new HashMap<String, Object>() {{
                        put( "id", BaseExchange.this.safeString2(market, "quoteId", "quote") );
                        put( "numericId", BaseExchange.this.safeInteger(market, "quoteNumericId") );
                        put( "code", BaseExchange.this.safeString(market, "quote") );
                        put( "precision", BaseExchange.this.safeValue2(marketPrecision, "quote", "price", defaultCurrencyPrecision) );
                    }});
                    quoteCurrencies.add(currency);
                }
            }
            baseCurrencies = this.sortBy(baseCurrencies, "code", false, "");
            quoteCurrencies = this.sortBy(quoteCurrencies, "code", false, "");
            this.baseCurrencies = this.mapToSafeMap(this.indexBy(baseCurrencies, "code"));
            this.quoteCurrencies = this.mapToSafeMap(this.indexBy(quoteCurrencies, "code"));
            Map<String,Object> groupedCurrencies = this.groupBy(this.arrayConcat(baseCurrencies, quoteCurrencies), "code");
            List<String> codes = new ArrayList<String>(groupedCurrencies.keySet());
            List<Object> resultingCurrencies = new ArrayList<Object>(Arrays.asList());
            for (var i = 0; i < codes.size(); i++)
            {
                String code = (codes == null || i < 0 || i >= codes.size() ? null : codes.get(i));
                List<Map<String, Object>> groupedCurrenciesCode = this.safeList(groupedCurrencies, code, new ArrayList<Object>(Arrays.asList()));
                Map<String, Object> highestPrecisionCurrency = this.safeDict(groupedCurrenciesCode, 0, null);
                for (var j = 1; j < (groupedCurrenciesCode == null ? 0 : ((List<?>)groupedCurrenciesCode).size()); j++)
                {
                    Map<String, Object> currentCurrency = (groupedCurrenciesCode == null || j < 0 || j >= groupedCurrenciesCode.size() ? null : groupedCurrenciesCode.get(j));
                    Double currentPrecision = this.safeNumber(currentCurrency, "precision", null);
                    Double highestPrecision = this.safeNumber(highestPrecisionCurrency, "precision", null);
                    if ((java.util.Objects.equals(currentPrecision, null)) || (java.util.Objects.equals(highestPrecision, null)))
                    {
                        continue;
                    }
                    if ((this.precisionMode == TICK_SIZE))
                    {
                        if ((highestPrecision != null && (currentPrecision == null || highestPrecision > currentPrecision)))
                        {
                            highestPrecisionCurrency = currentCurrency;
                        }
                    } else if ((currentPrecision != null && (highestPrecision == null || currentPrecision > highestPrecision)))
                    {
                        highestPrecisionCurrency = currentCurrency;
                    }
                }
                resultingCurrencies.add(highestPrecisionCurrency);
            }
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, this.indexBy(this.sortBy(resultingCurrencies, "code"), "code")));
        }
        this.currencies_by_id = this.indexBy(this.currencies, "id");
        Map<String,Object> currenciesSortedByCode = this.keysort(this.currencies);
        this.codes = new ArrayList<Object>(currenciesSortedByCode.keySet());
        if (java.util.Objects.equals(this.markets, null))
        {
            throw new ExchangeError((this.id + " setMarkets() markets not set")) ;
        }
        return this.markets;
    }

    public Object setMarketsFromExchange(BaseExchange sourceExchange)
    {
        // Validate that both exchanges are of the same type
        if (!java.util.Objects.equals(this.id, sourceExchange.id))
        {
            throw new ArgumentsRequired((((this.id + " shareMarkets() can only share markets with exchanges of the same type (got ") + sourceExchange.id) + ")")) ;
        }
        // Validate that source exchange has loaded markets
        if ((java.util.Objects.equals(sourceExchange.markets, null)) || (java.util.Objects.equals(sourceExchange.markets, null)))
        {
            throw new ExchangeError("setMarketsFromExchange() source exchange must have loaded markets first. Can call by using loadMarkets function") ;
        }
        // Set all market-related data
        this.markets = sourceExchange.markets;
        this.markets_by_id = sourceExchange.markets_by_id;
        this.symbols = sourceExchange.symbols;
        this.ids = sourceExchange.ids;
        this.currencies = sourceExchange.currencies;
        this.currencies_by_id = sourceExchange.currencies_by_id;
        this.baseCurrencies = sourceExchange.baseCurrencies;
        this.quoteCurrencies = sourceExchange.quoteCurrencies;
        this.codes = sourceExchange.codes;
        // check marketHelperProps
        List<Object> sourceExchangeHelpers = this.safeList(sourceExchange.options, "marketHelperProps", new ArrayList<Object>(Arrays.asList()));
        for (var i = 0; i < (sourceExchangeHelpers == null ? 0 : ((List<?>)sourceExchangeHelpers).size()); i++)
        {
            String helper = this.safeString(sourceExchangeHelpers, i, "");
            if (!java.util.Objects.equals((sourceExchange == null || sourceExchange.options == null || !(helper instanceof String) ? null : sourceExchange.options.get(helper)), null))
            {
                this.options.put(helper, (sourceExchange == null || sourceExchange.options == null || !(helper instanceof String) ? null : sourceExchange.options.get(helper)));
            }
        }
        return this;
    }

    public Object getDescribeForExtendedWsExchange(Object currentRestInstance, Object parentRestInstance, Object wsBaseDescribe)
    {
        Map<String,Object> extendedRestDescribe = this.deepExtend(((BaseExchange)parentRestInstance).describe(), ((BaseExchange)currentRestInstance).describe());
        Map<String,Object> superWithRestDescribe = this.deepExtend(extendedRestDescribe, wsBaseDescribe);
        return superWithRestDescribe;
    }

    public Balances safeBalance(Object balance)
    {
        Map<String, Object> balances = (Map<String, Object>) this.omit(balance, new ArrayList<Object>(Arrays.asList("info", "timestamp", "datetime", "free", "used", "total")));
        List<String> codes = new ArrayList<String>(balances.keySet());
        Map<String, Object> freeBalance = new HashMap<String, Object>() {{}};
        Map<String, Object> usedBalance = new HashMap<String, Object>() {{}};
        Map<String, Object> totalBalance = new HashMap<String, Object>() {{}};
        Map<String, Object> debtBalance = new HashMap<String, Object>() {{}};
        for (var i = 0; i < codes.size(); i++)
        {
            String code = (codes == null || i < 0 || i >= codes.size() ? null : codes.get(i));
            String total = this.safeString((balances == null || code == null ? null : balances.get(code)), "total");
            String free = this.safeString((balances == null || code == null ? null : balances.get(code)), "free");
            String used = this.safeString((balances == null || code == null ? null : balances.get(code)), "used");
            String debt = this.safeString((balances == null || code == null ? null : balances.get(code)), "debt");
            if ((java.util.Objects.equals(total, null)) && (!java.util.Objects.equals(free, null)) && (!java.util.Objects.equals(used, null)))
            {
                total = Precise.stringAdd(free, used);
            }
            if ((java.util.Objects.equals(free, null)) && (!java.util.Objects.equals(total, null)) && (!java.util.Objects.equals(used, null)))
            {
                free = Precise.stringSub(total, used);
            }
            if ((java.util.Objects.equals(used, null)) && (!java.util.Objects.equals(total, null)) && (!java.util.Objects.equals(free, null)))
            {
                used = Precise.stringSub(total, free);
            }
            freeBalance.put(code, this.parseNumber(free));
            usedBalance.put(code, this.parseNumber(used));
            totalBalance.put(code, this.parseNumber(total));
            Map<String, Object> entry = new HashMap<String, Object>() {{
                put( "free", (freeBalance == null || code == null ? null : freeBalance.get(code)) );
                put( "used", (usedBalance == null || code == null ? null : usedBalance.get(code)) );
                put( "total", (totalBalance == null || code == null ? null : totalBalance.get(code)) );
            }};
            if (!java.util.Objects.equals(debt, null))
            {
                debtBalance.put(code, this.parseNumber(debt));
                entry.put("debt", (debtBalance == null || code == null ? null : debtBalance.get(code)));
            }
            ((Map<String, Object>)balance).put(code, this.extend((balances == null || code == null ? null : balances.get(code)), entry));
        }
        ((Map<String, Object>)balance).put("free", freeBalance);
        ((Map<String, Object>)balance).put("used", usedBalance);
        ((Map<String, Object>)balance).put("total", totalBalance);
        List<String> debtBalanceArray = new ArrayList<String>(debtBalance.keySet());
        Integer length = debtBalanceArray.size();
        if (!java.util.Objects.equals(length, 0))
        {
            ((Map<String, Object>)balance).put("debt", debtBalance);
        }
        return new Balances(balance);
    }

    public Order safeOrder(Map<String, Object> order, Map<String, Object> market)
    {
        // parses numbers as strings
        // * it is important pass the trades as unparsed rawTrades
        Map<String, Object> orderDict = order;
        if (java.util.Objects.equals(order, null))
        {
            orderDict = new HashMap<String, Object>() {{}};
        }
        String amount = this.omitZero(this.safeString(orderDict, "amount"));
        String remaining = this.safeString(orderDict, "remaining");
        String filled = this.safeString(orderDict, "filled");
        String cost = this.safeString(orderDict, "cost");
        String average = this.omitZero(this.safeString(orderDict, "average"));
        String price = this.omitZero(this.safeString(orderDict, "price"));
        Long lastTradeTimeTimestamp = this.safeInteger(orderDict, "lastTradeTimestamp");
        String symbol = this.safeString(orderDict, "symbol");
        String side = this.safeString(orderDict, "side");
        String status = this.safeString(orderDict, "status");
        Boolean parseFilled = (java.util.Objects.equals(filled, null));
        Boolean parseCost = (java.util.Objects.equals(cost, null));
        Boolean parseLastTradeTimeTimestamp = (java.util.Objects.equals(lastTradeTimeTimestamp, null));
        Map<String, Object> fee = this.safeDict(orderDict, "fee", null);
        Boolean parseFee = (java.util.Objects.equals(fee, null));
        Boolean parseFees = java.util.Objects.equals(this.safeValue(orderDict, "fees"), null);
        Boolean parseSymbol = java.util.Objects.equals(symbol, null);
        Boolean parseSide = java.util.Objects.equals(side, null);
        Boolean shouldParseFees = Boolean.TRUE.equals(parseFee) || Boolean.TRUE.equals(parseFees);
        List<Object> tradeFeeCopies = new ArrayList<Object>(Arrays.asList());
        List<Object> trades = new ArrayList<Object>(Arrays.asList());
        Boolean isTriggerOrSLTpOrder = ((!java.util.Objects.equals(this.safeString(orderDict, "triggerPrice"), null) || (!java.util.Objects.equals(this.safeString(orderDict, "stopLossPrice"), null))) || (!java.util.Objects.equals(this.safeString(orderDict, "takeProfitPrice"), null)));
        if (Boolean.TRUE.equals(parseFilled) || Boolean.TRUE.equals(parseCost) || Boolean.TRUE.equals(shouldParseFees))
        {
            // const oldNumber = this.number;
            // we parse trades as strings here!
            // i don't think this is needed anymore
            // (this as any).number = String;
            Map<String, Object> firstTrade = this.safeDict(this.safeValue(orderDict, "trades"), 0, null);
            // parse trades if they haven't already been parsed
            Boolean tradesAreParsed = ((!java.util.Objects.equals(firstTrade, null)) && (firstTrade.containsKey("info")) && (firstTrade.containsKey("id")));
            if (!Boolean.TRUE.equals(tradesAreParsed))
            {
                trades = this.parseTrades(this.safeList(orderDict, "trades", new ArrayList<Object>(Arrays.asList())), market, null, null, new HashMap<String, Object>() {{}});
            } else
            {
                trades = (List<Object>) this.safeList(orderDict, "trades", new ArrayList<Object>(Arrays.asList()));
            }
            // this.number = oldNumber; why parse trades as strings if you read the value using `safeString` ?
            Integer tradesLength = trades.size();
            if ((tradesLength != null && tradesLength > 0))
            {
                if (Boolean.TRUE.equals(parseFilled))
                {
                    filled = "0";
                }
                if (Boolean.TRUE.equals(parseCost))
                {
                    cost = "0";
                }
                for (var i = 0; i < trades.size(); i++)
                {
                    Map<String, Object> trade = (Map<String, Object>) (trades == null || i < 0 || i >= trades.size() ? null : trades.get(i));
                    if ((i == 0))
                    {
                        // move properties that are defined in trades up into the order
                        if (Boolean.TRUE.equals(parseSymbol))
                        {
                            orderDict.put("symbol", trade.get("symbol"));
                        }
                        if (Boolean.TRUE.equals(parseSide))
                        {
                            orderDict.put("side", trade.get("side"));
                        }
                        if (java.util.Objects.equals(this.safeString(orderDict, "type"), null))
                        {
                            orderDict.put("type", trade.get("type"));
                        }
                        if (java.util.Objects.equals(this.safeString(orderDict, "id"), null))
                        {
                            orderDict.put("id", trade.get("order"));
                        }
                    }
                    String tradeAmount = this.safeString(trade, "amount");
                    if (Boolean.TRUE.equals(parseFilled) && (!java.util.Objects.equals(tradeAmount, null)))
                    {
                        filled = Precise.stringAdd(filled, tradeAmount);
                    }
                    String tradeCost = this.safeString(trade, "cost");
                    if (Boolean.TRUE.equals(parseCost) && (!java.util.Objects.equals(tradeCost, null)))
                    {
                        cost = Precise.stringAdd(cost, tradeCost);
                    }
                    if (Boolean.TRUE.equals(parseSymbol))
                    {
                        symbol = this.safeString(trade, "symbol");
                    }
                    if (Boolean.TRUE.equals(parseSide))
                    {
                        side = this.safeString(trade, "side");
                    }
                    Long tradeTimestamp = this.safeInteger(trade, "timestamp");
                    if (Boolean.TRUE.equals(parseLastTradeTimeTimestamp) && (!java.util.Objects.equals(tradeTimestamp, null)))
                    {
                        if (java.util.Objects.equals(lastTradeTimeTimestamp, null) || (tradeTimestamp != null && (lastTradeTimeTimestamp == null || tradeTimestamp > lastTradeTimeTimestamp)))
                        {
                            lastTradeTimeTimestamp = tradeTimestamp;
                        }
                    }
                    if (Boolean.TRUE.equals(shouldParseFees))
                    {
                        List<Object> tradeFees = this.safeList(trade, "fees", null);
                        if (!java.util.Objects.equals(tradeFees, null))
                        {
                            for (var j = 0; j < tradeFees.size(); j++)
                            {
                                Object tradeFee = (tradeFees == null || j < 0 || j >= tradeFees.size() ? null : tradeFees.get(j));
                                tradeFeeCopies.add(this.extend(new HashMap<String, Object>() {{}}, tradeFee));
                            }
                        } else
                        {
                            Map<String, Object> tradeFee = this.safeDict(trade, "fee", null);
                            if (!java.util.Objects.equals(tradeFee, null))
                            {
                                tradeFeeCopies.add(this.extend(new HashMap<String, Object>() {{}}, tradeFee));
                            }
                        }
                    }
                }
            }
        }
        if (Boolean.TRUE.equals(shouldParseFees))
        {
            List<Object> fees = this.arrayConcat(this.safeList(orderDict, "fees", new ArrayList<Object>(Arrays.asList())), tradeFeeCopies);
            List<Object> reducedFees = fees;
            if (this.reduceFees)
            {
                reducedFees = this.reduceFeesByCurrency(fees);
            }
            Integer reducedLength = reducedFees.size();
            List<Object> numericFees = new ArrayList<Object>(Arrays.asList());
            for (var i = 0; i < reducedFees.size(); i++)
            {
                numericFees.add(this.parseFeeNumeric((reducedFees == null || i < 0 || i >= reducedFees.size() ? null : reducedFees.get(i))));
                if (Boolean.TRUE.equals(parseFee) && (java.util.Objects.equals(reducedLength, 1)))
                {
                    orderDict.put("fee", BaseExchange.this.parseFeeNumeric((reducedFees == null || i < 0 || i >= reducedFees.size() ? null : reducedFees.get(i))));
                }
            }
            if (!Boolean.TRUE.equals(parseFee) && (java.util.Objects.equals(reducedLength, 0)))
            {
                // copy fee to avoid modification by reference
                orderDict.put("fees", new ArrayList<Object>(Arrays.asList(this.parseFeeNumeric(fee))));
            } else
            {
                orderDict.put("fees", numericFees);
            }
        }
        if (java.util.Objects.equals(amount, null))
        {
            // ensure amount = filled + remaining
            if (!java.util.Objects.equals(filled, null) && !java.util.Objects.equals(remaining, null))
            {
                amount = Precise.stringAdd(filled, remaining);
            } else if (java.util.Objects.equals(status, "closed"))
            {
                amount = filled;
            }
        }
        if (java.util.Objects.equals(filled, null))
        {
            if (!java.util.Objects.equals(amount, null) && !java.util.Objects.equals(remaining, null))
            {
                filled = Precise.stringSub(amount, remaining);
            } else if (java.util.Objects.equals(status, "closed") && !java.util.Objects.equals(amount, null))
            {
                filled = amount;
            }
        }
        if (java.util.Objects.equals(remaining, null))
        {
            if (!java.util.Objects.equals(amount, null) && !java.util.Objects.equals(filled, null))
            {
                remaining = Precise.stringSub(amount, filled);
            } else if (java.util.Objects.equals(status, "closed"))
            {
                remaining = "0";
            }
        }
        // ensure that the average field is calculated correctly
        Boolean inverse = this.safeBool(market, "inverse", false);
        String contractSize = this.numberToString(this.safeValue(market, "contractSize", 1));
        // inverse
        // price = filled * contract size / cost
        //
        // linear
        // price = cost / (filled * contract size)
        if (java.util.Objects.equals(average, null))
        {
            if ((!java.util.Objects.equals(filled, null)) && (!java.util.Objects.equals(cost, null)) && Precise.stringGt(filled, "0"))
            {
                String filledTimesContractSize = Precise.stringMul(filled, contractSize);
                if (Boolean.TRUE.equals(inverse))
                {
                    average = Precise.stringDiv(filledTimesContractSize, cost);
                } else
                {
                    average = Precise.stringDiv(cost, filledTimesContractSize);
                }
            }
        }
        // similarly
        // inverse
        // cost = filled * contract size / price
        //
        // linear
        // cost = filled * contract size * price
        Boolean costPriceExists = (!java.util.Objects.equals(average, null)) || (!java.util.Objects.equals(price, null));
        if (Boolean.TRUE.equals(parseCost) && (!java.util.Objects.equals(filled, null)) && Boolean.TRUE.equals(costPriceExists))
        {
            String multiplyPrice = null;
            if (java.util.Objects.equals(average, null))
            {
                multiplyPrice = price;
            } else
            {
                multiplyPrice = average;
            }
            // contract trading
            String filledTimesContractSize = Precise.stringMul(filled, contractSize);
            if (Boolean.TRUE.equals(inverse))
            {
                cost = Precise.stringDiv(filledTimesContractSize, multiplyPrice);
            } else
            {
                cost = Precise.stringMul(filledTimesContractSize, multiplyPrice);
            }
        }
        // support for market orders
        String orderType = this.safeString(orderDict, "type");
        Boolean emptyPrice = (java.util.Objects.equals(price, null)) || Precise.stringEquals(price, "0");
        if (Boolean.TRUE.equals(emptyPrice) && (java.util.Objects.equals(orderType, "market")))
        {
            price = average;
        }
        // we have trades with string values at this point so we will mutate them
        List<Object> numericTrades = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < trades.size(); i++)
        {
            Map<String, Object> entry = this.extend(new HashMap<String, Object>() {{}}, this.safeDict(trades, i, new HashMap<String, Object>() {{}}));
            entry.put("amount", BaseExchange.this.safeNumber(entry, "amount", null));
            entry.put("price", BaseExchange.this.safeNumber(entry, "price", null));
            entry.put("cost", BaseExchange.this.safeNumber(entry, "cost", null));
            Map<String, Object> tradeFee = this.safeDict(entry, "fee", new HashMap<String, Object>() {{}});
            tradeFee.put("cost", BaseExchange.this.safeNumber(tradeFee, "cost", null));
            if (tradeFee.containsKey("rate"))
            {
                tradeFee.put("rate", BaseExchange.this.safeNumber(tradeFee, "rate", null));
            }
            List<Object> entryFees = this.safeList(entry, "fees", null);
            List<Object> numericEntryFees = new ArrayList<Object>(Arrays.asList());
            if (!java.util.Objects.equals(entryFees, null))
            {
                for (var j = 0; j < entryFees.size(); j++)
                {
                    Map<String, Object> entryFee = this.extend(new HashMap<String, Object>() {{}}, this.safeDict(entryFees, j, new HashMap<String, Object>() {{}}));
                    entryFee.put("cost", BaseExchange.this.safeNumber(entryFee, "cost", null));
                    numericEntryFees.add(entryFee);
                }
            }
            entry.put("fees", numericEntryFees);
            entry.put("fee", tradeFee);
            numericTrades.add(entry);
        }
        trades = numericTrades;
        String timeInForce = this.safeString(orderDict, "timeInForce");
        Boolean postOnly = this.safeBool(orderDict, "postOnly", null);
        // timeInForceHandling
        if (java.util.Objects.equals(timeInForce, null))
        {
            if (!Boolean.TRUE.equals(isTriggerOrSLTpOrder) && (java.util.Objects.equals(this.safeString(orderDict, "type"), "market")))
            {
                timeInForce = "IOC";
            }
            // allow postOnly override
            if (java.util.Objects.equals(postOnly, true))
            {
                timeInForce = "PO";
            }
        } else if (java.util.Objects.equals(postOnly, null))
        {
            // timeInForce is not undefined here
            postOnly = java.util.Objects.equals(timeInForce, "PO");
        }
        Long timestamp = this.safeInteger(orderDict, "timestamp");
        Long lastUpdateTimestamp = this.safeInteger(orderDict, "lastUpdateTimestamp");
        String datetime = this.safeString(orderDict, "datetime");
        if (java.util.Objects.equals(datetime, null))
        {
            datetime = this.iso8601(timestamp);
        }
        Double triggerPrice = this.parseNumber(this.safeString2(orderDict, "triggerPrice", "stopPrice"));
        Double takeProfitPrice = this.parseNumber(this.safeString(orderDict, "takeProfitPrice"));
        Double stopLossPrice = this.parseNumber(this.safeString(orderDict, "stopLossPrice"));
        HashMap<String, Object> mapLiteral1 = new HashMap<String, Object>();
        mapLiteral1.put("id", this.safeString(orderDict, "id"));
        mapLiteral1.put("clientOrderId", this.safeString(orderDict, "clientOrderId"));
        mapLiteral1.put("timestamp", timestamp);
        mapLiteral1.put("datetime", datetime);
        mapLiteral1.put("symbol", symbol);
        mapLiteral1.put("type", this.safeString(orderDict, "type"));
        mapLiteral1.put("side", side);
        mapLiteral1.put("lastTradeTimestamp", lastTradeTimeTimestamp);
        mapLiteral1.put("lastUpdateTimestamp", lastUpdateTimestamp);
        mapLiteral1.put("price", this.parseNumber(price));
        mapLiteral1.put("amount", this.parseNumber(amount));
        mapLiteral1.put("cost", this.parseNumber(cost));
        mapLiteral1.put("average", this.parseNumber(average));
        mapLiteral1.put("filled", this.parseNumber(filled));
        mapLiteral1.put("remaining", this.parseNumber(remaining));
        mapLiteral1.put("timeInForce", timeInForce);
        mapLiteral1.put("postOnly", postOnly);
        mapLiteral1.put("trades", trades);
        mapLiteral1.put("reduceOnly", this.safeValue(orderDict, "reduceOnly"));
        mapLiteral1.put("stopPrice", triggerPrice);
        mapLiteral1.put("triggerPrice", triggerPrice);
        mapLiteral1.put("takeProfitPrice", takeProfitPrice);
        mapLiteral1.put("stopLossPrice", stopLossPrice);
        mapLiteral1.put("status", status);
        mapLiteral1.put("fee", this.safeValue(orderDict, "fee"));
        return new Order(this.extend(orderDict, mapLiteral1));
    }

    public List<Object> parseOrders(Object orders, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters)
    {
        //
        // the value of orders is either a dict or a list
        //
        // dict
        //
        //     {
        //         'id1': { ... },
        //         'id2': { ... },
        //         'id3': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'id': 'id1', ... },
        //         { 'id': 'id2', ... },
        //         { 'id': 'id3', ... },
        //         ...
        //     ]
        //
        if (java.util.Objects.equals(orders, null))
        {
            return new ArrayList<Object>(Arrays.asList());
        }
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        if ((orders instanceof List))
        {
            for (var i = 0; i < ((List<?>)orders).size(); i++)
            {
                Map<String, Object> parsed = (Map<String, Object>) this.parseOrder(this.safeDict(orders, i, new HashMap<String, Object>() {{}}), market); // don't inline this call
                Map<String, Object> order = this.extend(parsed, parameters);
                results.add(order);
            }
        } else
        {
            Map<String, Object> noExtraKeys = new HashMap<String, Object>() {{}};
            return this.parseOrders(this.addKeyInArrayItems(this.extend(orders, noExtraKeys), "id"), market, since, limit, parameters);
        }
        results = this.sortBy(results, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(results, symbol, since, limit, false);
    }

    public Object calculateFeeWithRate(String symbol, Object type, Object side, Object amount, Object price, Object takerOrMaker, Object feeRate, Map<String, Object> parameters)
    {
        if (java.util.Objects.equals(type, "market") && java.util.Objects.equals(java.util.Objects.requireNonNullElse(takerOrMaker, "taker"), "maker"))
        {
            throw new ArgumentsRequired((this.id + " calculateFee() - you have provided incompatible arguments - \"market\" type order can not be \"maker\". Change either the \"type\" or the \"takerOrMaker\" argument to calculate the fee.")) ;
        }
        Map<String, Object> markets = this.markets;
        if (java.util.Objects.equals(markets, null))
        {
            throw new ExchangeError((this.id + " markets not loaded")) ;
        }
        Map<String, Object> market = this.safeDict(markets, symbol, new HashMap<String, Object>() {{}});
        String feeSide = this.safeString(market, "feeSide", "quote");
        Boolean useQuote = null;
        if (java.util.Objects.equals(feeSide, "get"))
        {
            // the fee is always in the currency you get
            useQuote = java.util.Objects.equals(side, "sell");
        } else if (java.util.Objects.equals(feeSide, "give"))
        {
            // the fee is always in the currency you give
            useQuote = java.util.Objects.equals(side, "buy");
        } else
        {
            // the fee is always in feeSide currency
            useQuote = java.util.Objects.equals(feeSide, "quote");
        }
        String cost = this.numberToString(amount);
        String key = null;
        if (Boolean.TRUE.equals(useQuote))
        {
            String priceString = this.numberToString(price);
            cost = Precise.stringMul(cost, priceString);
            key = "quote";
        } else
        {
            key = "base";
        }
        // for derivatives, the fee is in 'settle' currency
        if (!java.util.Objects.equals(market.get("spot"), true))
        {
            key = "settle";
        }
        // even if `takerOrMaker` argument was set to 'maker', for 'market' orders we should forcefully override it to 'taker'
        Object takerOrMakerResolved = (((java.util.Objects.equals(type, "market")))) ? "taker" : java.util.Objects.requireNonNullElse(takerOrMaker, "taker");
        String rate = (((!java.util.Objects.equals(feeRate, null)))) ? this.numberToString(feeRate) : this.safeString(market, takerOrMakerResolved);
        cost = Precise.stringMul(cost, rate);
        {
            HashMap<String, Object> h2kMap1 = new HashMap<String, Object>();
            h2kMap1.put("type", takerOrMakerResolved);
            h2kMap1.put("currency", (market == null || key == null ? null : market.get(key)));
            h2kMap1.put("rate", this.parseNumber(rate));
            h2kMap1.put("cost", this.parseNumber(cost));
            return h2kMap1;
        }
    }

    public Object calculateFee(String symbol, Object type, Object side, Object amount, Object price, Object takerOrMaker, Map<String, Object> parameters)
    {
        /**
         * @method
         * @description calculates the presumptive fee that would be charged for an order
         * @param {string} symbol unified market symbol
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade, in units of the base currency on most exchanges, or number of contracts
         * @param {float} price the price for the order to be filled at, in units of the quote currency
         * @param {string} takerOrMaker 'taker' or 'maker'
         * @param {object} params
         * @returns {object} contains the rate, the percentage multiplied to the order amount to obtain the fee amount, and cost, the total value of the fee in units of the quote currency, for the order
         */
        return this.calculateFeeWithRate(symbol, type, side, amount, price, java.util.Objects.requireNonNullElse(takerOrMaker, "taker"), null, parameters);
    }

    public Map<String, Object> safeLiquidation(Map<String, Object> liquidation, Map<String, Object> market)
    {
        String contracts = this.safeString(liquidation, "contracts");
        String contractSize = this.safeString(market, "contractSize");
        String price = this.safeString(liquidation, "price");
        String baseValue = this.safeString(liquidation, "baseValue");
        String quoteValue = this.safeString(liquidation, "quoteValue");
        if ((java.util.Objects.equals(baseValue, null)) && (!java.util.Objects.equals(contracts, null)) && (!java.util.Objects.equals(contractSize, null)) && (!java.util.Objects.equals(price, null)))
        {
            baseValue = Precise.stringMul(contracts, contractSize);
        }
        if ((java.util.Objects.equals(quoteValue, null)) && (!java.util.Objects.equals(baseValue, null)) && (!java.util.Objects.equals(price, null)))
        {
            quoteValue = Precise.stringMul(baseValue, price);
        }
        liquidation.put("contracts", BaseExchange.this.parseNumber(contracts));
        liquidation.put("contractSize", BaseExchange.this.parseNumber(contractSize));
        liquidation.put("price", BaseExchange.this.parseNumber(price));
        liquidation.put("baseValue", BaseExchange.this.parseNumber(baseValue));
        liquidation.put("quoteValue", BaseExchange.this.parseNumber(quoteValue));
        return liquidation;
    }

    public Trade safeTrade(Map<String, Object> trade, Map<String, Object> market)
    {
        String amount = this.safeString(trade, "amount");
        String price = this.safeString(trade, "price");
        String cost = this.safeString(trade, "cost");
        if (java.util.Objects.equals(cost, null))
        {
            // contract trading
            String contractSize = this.safeString(market, "contractSize");
            String multiplyPrice = price;
            if (!java.util.Objects.equals(contractSize, null))
            {
                Boolean inverse = this.safeBool(market, "inverse", false);
                if (Boolean.TRUE.equals(inverse))
                {
                    multiplyPrice = Precise.stringDiv("1", price);
                }
                multiplyPrice = Precise.stringMul(multiplyPrice, contractSize);
            }
            cost = Precise.stringMul(multiplyPrice, amount);
        }
        var resultFeeresultFeesVariable = this.parsedFeeAndFees(trade);
        var resultFee = ((List<Object>) resultFeeresultFeesVariable).get(0);
        var resultFees = ((List<Object>) resultFeeresultFeesVariable).get(1);
        trade.put("fee", resultFee);
        trade.put("fees", resultFees);
        trade.put("amount", BaseExchange.this.parseNumber(amount));
        trade.put("price", BaseExchange.this.parseNumber(price));
        trade.put("cost", BaseExchange.this.parseNumber(cost));
        return new Trade(trade);
    }

    public String createCcxtTradeId(Long timestamp, String side, String amount, String price, String takerOrMaker)
    {
        // this approach is being used by multiple exchanges (mexc, woo, coinsbit, dydx, ...)
        if (!java.util.Objects.equals(timestamp, null))
        {
            String id = this.numberToString(timestamp);
            if (!java.util.Objects.equals(side, null))
            {
                id = (id + ("-" + side));
            }
            if (!java.util.Objects.equals(amount, null))
            {
                id = (id + ("-" + amount));
            }
            if (!java.util.Objects.equals(price, null))
            {
                id = (id + ("-" + price));
            }
            if (!java.util.Objects.equals(takerOrMaker, null))
            {
                id = (id + ("-" + takerOrMaker));
            }
            return id;
        }
        return null;
    }

    public Object parsedFeeAndFees(Object container)
    {
        List<Object> parsedFees = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> fee = (Map<String, Object>) this.safeDict(container, "fee", null);
        Boolean feeDefined = !java.util.Objects.equals(fee, null);
        Boolean feesDefined = !java.util.Objects.equals(this.safeList(container, "fees", null), null);
        if (!Boolean.TRUE.equals(feeDefined) && !Boolean.TRUE.equals(feesDefined))
        {
            // the common case for public trades: the fee is empty and `fees` is an empty array
            Map<String, Object> emptyFee = new HashMap<String, Object>() {{
                put( "cost", null );
                put( "currency", null );
            }};
            return new ArrayList<Object>(Arrays.asList(emptyFee, parsedFees));
        }
        // parsing only if at least one of them is defined
        if (Boolean.TRUE.equals(feeDefined) || Boolean.TRUE.equals(feesDefined))
        {
            List<Object> feeList = new ArrayList<Object>(Arrays.asList());
            if (Boolean.TRUE.equals(feeDefined))
            {
                fee = this.parseFeeNumeric(fee);
                feeList.add(fee);
            }
            // when 'fees' are not set, the single fee is the list, otherwise reparse them
            List<Object> rawFees = this.arrayConcat(this.safeList(container, "fees", feeList), new ArrayList<Object>(Arrays.asList()));
            List<Object> reducedFees = rawFees;
            if (this.reduceFees)
            {
                reducedFees = this.reduceFeesByCurrency(rawFees);
            }
            Integer reducedLength = reducedFees.size();
            for (var i = 0; i < reducedFees.size(); i++)
            {
                parsedFees.add(this.parseFeeNumeric((reducedFees == null || i < 0 || i >= reducedFees.size() ? null : reducedFees.get(i))));
                if (java.util.Objects.equals(reducedLength, 1))
                {
                    fee = this.parseFeeNumeric((reducedFees == null || i < 0 || i >= reducedFees.size() ? null : reducedFees.get(i)));
                }
            }
            if (java.util.Objects.equals(reducedLength, 0))
            {
                fee = null;
            }
        }
        // in case `fee & fees` are undefined, the fee is empty and `fees` is an empty array
        if (java.util.Objects.equals(fee, null))
        {
            fee = new HashMap<String, Object>() {{
                put( "cost", null );
                put( "currency", null );
            }};
        }
        return new ArrayList<Object>(Arrays.asList(this.extend(new HashMap<String, Object>() {{}}, fee), parsedFees));
    }

    public Map<String, Object> parseFeeNumeric(Object fee)
    {
        Map<String, Object> result = this.extend(new HashMap<String, Object>() {{}}, fee);
        result.put("cost", BaseExchange.this.safeNumber(result, "cost", null)); // ensure numeric
        if (result.containsKey("rate"))
        {
            result.put("rate", BaseExchange.this.safeNumber(result, "rate", null));
        }
        return result;
    }


    public Object addKeyInArrayItems(Map<String, Object> obj, String keyName)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> objDict = this.extend(new HashMap<String, Object>() {{}}, obj);
        List<String> keys = new ArrayList<String>(objDict.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            Object item = (obj == null || key == null ? null : obj.get(key));
            if (java.util.Objects.equals(item, null))
            {
                continue;
            }
            Map<String, Object> itemWithKey = this.extend(new HashMap<String, Object>() {{}}, item);
            itemWithKey.put((String)keyName, key);
            result.add(itemWithKey);
        }
        return result;
    }

    public Map<String, Object> invertFlatStringDictionary(Map<String, Object> dict)
    {
        Map<String, Object> reversed = new HashMap<String, Object>() {{}};
        List<String> keys = new ArrayList<String>(dict.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            Object value = (dict == null || key == null ? null : dict.get(key));
            if ((value instanceof String))
            {
                reversed.put((String)value, key);
            }
        }
        return reversed;
    }

    public String stringToBase16(Object str)
    {
        return ("0x" + this.binaryToBase16(this.base64ToBinary(this.stringToBase64(str))));
    }

    public List<Object> reduceFeesByCurrency(List<Object> fees)
    {
        //
        // this function takes a list of fee structures having the following format
        //
        //     string = true
        //
        //     [
        //         { 'currency': 'BTC', 'cost': '0.1' },
        //         { 'currency': 'BTC', 'cost': '0.2'  },
        //         { 'currency': 'BTC', 'cost': '0.2', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.4', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        //         { 'currency': 'USDT', 'cost': '12.3456' },
        //     ]
        //
        //     string = false
        //
        //     [
        //         { 'currency': 'BTC', 'cost': 0.1 },
        //         { 'currency': 'BTC', 'cost': 0.2 },
        //         { 'currency': 'BTC', 'cost': 0.2, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.4, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        //         { 'currency': 'USDT', 'cost': 12.3456 },
        //     ]
        //
        // and returns a reduced fee list, where fees are summed per currency and rate (if any)
        //
        //     string = true
        //
        //     [
        //         { 'currency': 'BTC', 'cost': '0.4'  },
        //         { 'currency': 'BTC', 'cost': '0.6', 'rate': '0.00123' },
        //         { 'currency': 'BTC', 'cost': '0.5', 'rate': '0.00456' },
        //         { 'currency': 'USDT', 'cost': '12.3456' },
        //     ]
        //
        //     string  = false
        //
        //     [
        //         { 'currency': 'BTC', 'cost': 0.3  },
        //         { 'currency': 'BTC', 'cost': 0.6, 'rate': 0.00123 },
        //         { 'currency': 'BTC', 'cost': 0.5, 'rate': 0.00456 },
        //         { 'currency': 'USDT', 'cost': 12.3456 },
        //     ]
        //
        Map<String, Map<String, Object>> reduced = new HashMap<String, Map<String, Object>>();
        List<Map<String, Object>> feesList = this.toArray(fees);
        for (var i = 0; i < feesList.size(); i++)
        {
            Map<String, Object> fee = (feesList == null || i < 0 || i >= feesList.size() ? null : feesList.get(i));
            String code = this.safeString(fee, "currency");
            String feeCurrencyCode = (((!java.util.Objects.equals(code, null)))) ? code : String.valueOf(i);
            if (!java.util.Objects.equals(feeCurrencyCode, null))
            {
                String rate = this.safeString(fee, "rate");
                String cost = this.safeString(fee, "cost");
                if (java.util.Objects.equals(cost, null))
                {
                    continue;
                }
                if (!(reduced.containsKey(feeCurrencyCode)))
                {
                    reduced.put(feeCurrencyCode, new HashMap<String, Object>() {{}});
                }
                String rateKey = (((java.util.Objects.equals(rate, null)))) ? "" : rate;
                if ((reduced != null && feeCurrencyCode != null && reduced.get(feeCurrencyCode) != null && rateKey != null && reduced.get(feeCurrencyCode).containsKey(rateKey)))
                {
                    String previousCost = this.safeString((reduced.get(feeCurrencyCode) == null || rateKey == null ? null : reduced.get(feeCurrencyCode).get(rateKey)), "cost");
                    Map<String, Object> summedRateFee = new HashMap<String, Object>();
                    summedRateFee.put("currency", code);
                    summedRateFee.put("cost", Precise.stringAdd(previousCost, cost));
                    if (!java.util.Objects.equals(rate, null))
                    {
                        summedRateFee.put("rate", rate);
                    }
                    reduced.get(feeCurrencyCode).put(rateKey, summedRateFee);
                } else
                {
                    Map<String, Object> newRateFee = new HashMap<String, Object>();
                    newRateFee.put("currency", code);
                    newRateFee.put("cost", cost);
                    if (!java.util.Objects.equals(rate, null))
                    {
                        newRateFee.put("rate", rate);
                    }
                    reduced.get(feeCurrencyCode).put(rateKey, newRateFee);
                }
            }
        }
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        List<Object> feeValues = new ArrayList<Object>(reduced.values());
        for (var i = 0; i < feeValues.size(); i++)
        {
            Map<String, Object> feeValue = this.safeDict(feeValues, i, new HashMap<String, Object>() {{}});
            List<Object> reducedFeeValues = new ArrayList<Object>(feeValue.values());
            result = this.arrayConcat(result, reducedFeeValues);
        }
        return result;
    }

    public Ticker safeTicker(Object ticker, Map<String, Object> market)
    {
        String open = this.omitZero(this.safeString(ticker, "open"));
        String close = this.omitZero(this.safeString2(ticker, "close", "last"));
        String change = this.safeString(ticker, "change"); // change can be a legitimate zero on a flat day, do not omitZero it, see https://github.com/ccxt/ccxt/issues/25971
        String percentage = this.omitZero(this.safeString(ticker, "percentage"));
        String average = this.omitZero(this.safeString(ticker, "average"));
        String vwap = this.safeString(ticker, "vwap");
        String baseVolume = this.safeString(ticker, "baseVolume");
        String quoteVolume = this.safeString(ticker, "quoteVolume");
        if (java.util.Objects.equals(vwap, null))
        {
            vwap = Precise.stringDiv(this.omitZero(quoteVolume), baseVolume);
        }
        // calculate open
        if (!java.util.Objects.equals(change, null))
        {
            if (java.util.Objects.equals(close, null) && !java.util.Objects.equals(average, null))
            {
                close = Precise.stringAdd(average, Precise.stringDiv(change, "2"));
            }
            if (java.util.Objects.equals(open, null) && !java.util.Objects.equals(close, null))
            {
                open = Precise.stringSub(close, change);
            }
        } else if (!java.util.Objects.equals(percentage, null))
        {
            if (java.util.Objects.equals(close, null) && !java.util.Objects.equals(average, null))
            {
                String openAddClose = Precise.stringMul(average, "2");
                // openAddClose = open * (1 + (100 + percentage)/100)
                String denominator = Precise.stringAdd("2", Precise.stringDiv(percentage, "100"));
                String calcOpen = (((!java.util.Objects.equals(open, null)))) ? open : Precise.stringDiv(openAddClose, denominator);
                close = Precise.stringMul(calcOpen, Precise.stringAdd("1", Precise.stringDiv(percentage, "100")));
            }
            if (java.util.Objects.equals(open, null) && !java.util.Objects.equals(close, null))
            {
                open = Precise.stringDiv(close, Precise.stringAdd("1", Precise.stringDiv(percentage, "100")));
            }
        }
        // change
        if (java.util.Objects.equals(change, null))
        {
            if (!java.util.Objects.equals(close, null) && !java.util.Objects.equals(open, null))
            {
                change = Precise.stringSub(close, open);
            } else if (!java.util.Objects.equals(close, null) && !java.util.Objects.equals(percentage, null))
            {
                change = Precise.stringMul(Precise.stringDiv(percentage, "100"), Precise.stringDiv(close, "100"));
            } else if (!java.util.Objects.equals(open, null) && !java.util.Objects.equals(percentage, null))
            {
                change = Precise.stringMul(open, Precise.stringDiv(percentage, "100"));
            }
        }
        // calculate things according to "open" (similar can be done with "close")
        if (!java.util.Objects.equals(open, null))
        {
            // percentage (using change)
            if (java.util.Objects.equals(percentage, null) && !java.util.Objects.equals(change, null))
            {
                percentage = Precise.stringMul(Precise.stringDiv(change, open), "100");
            }
            // close (using change)
            if (java.util.Objects.equals(close, null) && !java.util.Objects.equals(change, null))
            {
                close = Precise.stringAdd(open, change);
            }
            // close (using average)
            if (java.util.Objects.equals(close, null) && !java.util.Objects.equals(average, null))
            {
                // average is the midpoint of open and close, so twice it is their sum
                close = Precise.stringSub(Precise.stringMul(average, "2"), open);
            }
            // average
            if (java.util.Objects.equals(average, null) && !java.util.Objects.equals(close, null))
            {
                Integer precision = 18;
                if (!java.util.Objects.equals(market, null) && this.isTickPrecision())
                {
                    Map<String, Object> marketPrecision = this.safeDict(market, "precision", null);
                    String precisionPrice = this.safeString(marketPrecision, "price");
                    if (!java.util.Objects.equals(precisionPrice, null))
                    {
                        precision = this.precisionFromString(precisionPrice);
                    }
                }
                average = Precise.stringDiv(Precise.stringAdd(open, close), "2", precision);
            }
        }
        // timestamp and symbol operations don't belong in safeTicker
        // they should be done in the derived classes
        Double closeParsed = this.parseNumber(this.omitZero(close));
        HashMap<String, Object> mapLiteral2 = new HashMap<String, Object>();
        mapLiteral2.put("bid", this.parseNumber(this.omitZero(this.safeString(ticker, "bid"))));
        mapLiteral2.put("bidVolume", this.safeNumber(ticker, "bidVolume", null));
        mapLiteral2.put("ask", this.parseNumber(this.omitZero(this.safeString(ticker, "ask"))));
        mapLiteral2.put("askVolume", this.safeNumber(ticker, "askVolume", null));
        mapLiteral2.put("high", this.parseNumber(this.omitZero(this.safeString(ticker, "high"))));
        mapLiteral2.put("low", this.parseNumber(this.omitZero(this.safeString(ticker, "low"))));
        mapLiteral2.put("open", this.parseNumber(this.omitZero(open)));
        mapLiteral2.put("close", closeParsed);
        mapLiteral2.put("last", closeParsed);
        mapLiteral2.put("change", this.parseNumber(change));
        mapLiteral2.put("percentage", this.parseNumber(percentage));
        mapLiteral2.put("average", this.parseNumber(average));
        mapLiteral2.put("vwap", this.parseNumber(vwap));
        mapLiteral2.put("baseVolume", this.parseNumber(baseVolume));
        mapLiteral2.put("quoteVolume", this.parseNumber(quoteVolume));
        mapLiteral2.put("previousClose", this.safeNumber(ticker, "previousClose", null));
        mapLiteral2.put("indexPrice", this.safeNumber(ticker, "indexPrice", null));
        mapLiteral2.put("markPrice", this.safeNumber(ticker, "markPrice", null));
        return new Ticker(this.extend(ticker, mapLiteral2));
    }

    public CompletableFuture<Object> fetchBorrowRate(String code, Object amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBorrowRate is deprecated, please use fetchCrossBorrowRate or fetchIsolatedBorrowRate instead")));

    }

    public CompletableFuture<MarginLoan> repayCrossMargin(String code, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayCrossMargin is not support yet"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<MarginLoan> repayIsolatedMargin(String symbol, String code, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayIsolatedMargin is not support yet"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<MarginLoan> borrowCrossMargin(String code, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowCrossMargin is not support yet"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<MarginLoan> borrowIsolatedMargin(String symbol, String code, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowIsolatedMargin is not support yet"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<MarginLoan> borrowMargin(String code, Double amount, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowMargin is deprecated, please use borrowCrossMargin or borrowIsolatedMargin instead"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<MarginLoan> repayMargin(String code, Double amount, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayMargin is deprecated, please use repayCrossMargin or repayIsolatedMargin instead"))).thenApply(MarginLoan::new);

    }

    public CompletableFuture<List<OHLCV>> fetchOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchOHLCVCore(symbol, timeframe, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));
    }

    private Object fetchOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        String message = "";
        if (!java.util.Objects.equals(this.has.get("fetchTrades"), null) && !java.util.Objects.equals(this.has.get("fetchTrades"), false))
        {
            message = ". If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see \"build-ohlcv-bars\" file";
        }
        throw new NotSupported(((this.id + " fetchOHLCV() is not supported yet") + message)) ;

    }

    public CompletableFuture<List<OHLCV>> fetchSpotOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchSpotOHLCV() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<OHLCV>> fetchContractOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractOHLCV() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<OHLCV>> fetchOHLCVWs(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchOHLCVWsCore(symbol, timeframe, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));
    }

    private Object fetchOHLCVWsCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        String message = "";
        if (!java.util.Objects.equals(this.has.get("fetchTradesWs"), null) && !java.util.Objects.equals(this.has.get("fetchTradesWs"), false))
        {
            message = ". If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see \"build-ohlcv-bars\" file";
        }
        throw new NotSupported(((this.id + " fetchOHLCVWs() is not supported yet. Try using fetchOHLCV instead.") + message)) ;

    }

    public CompletableFuture<List<OHLCV>> watchOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOHLCV() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));

    }

    public Object convertTradingViewToOHLCV(Object ohlcvs, Object timestamp, Object open, Object high, Object low, Object close, Object volume, Boolean ms)
    {
        List<List<Object>> result = new ArrayList<List<Object>>();
        List<Object> timestamps = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(timestamp, "t"), new ArrayList<Object>(Arrays.asList()));
        List<Object> opens = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(open, "o"), new ArrayList<Object>(Arrays.asList()));
        List<Object> highs = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(high, "h"), new ArrayList<Object>(Arrays.asList()));
        List<Object> lows = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(low, "l"), new ArrayList<Object>(Arrays.asList()));
        List<Object> closes = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(close, "c"), new ArrayList<Object>(Arrays.asList()));
        List<Object> volumes = this.safeList(ohlcvs, java.util.Objects.requireNonNullElse(volume, "v"), new ArrayList<Object>(Arrays.asList()));
        for (var i = 0; i < (timestamps == null ? 0 : ((List<?>)timestamps).size()); i++)
        {
            result.add(new ArrayList<Object>(Arrays.asList(((java.util.Objects.requireNonNullElse(ms, false))) ? this.safeInteger(timestamps, i) : this.safeTimestamp(timestamps, i), this.safeValue(opens, i), this.safeValue(highs, i), this.safeValue(lows, i), this.safeValue(closes, i), this.safeValue(volumes, i))));
        }
        return result;
    }

    public Object convertOHLCVToTradingView(Object ohlcvs, Object timestamp, Object open, Object high, Object low, Object close, Object volume, Boolean ms)
    {
        Map<String, Object> result = new HashMap<String, Object>() {{}};
        result.put((String)java.util.Objects.requireNonNullElse(timestamp, "t"), new ArrayList<Object>(Arrays.asList()));
        result.put((String)java.util.Objects.requireNonNullElse(open, "o"), new ArrayList<Object>(Arrays.asList()));
        result.put((String)java.util.Objects.requireNonNullElse(high, "h"), new ArrayList<Object>(Arrays.asList()));
        result.put((String)java.util.Objects.requireNonNullElse(low, "l"), new ArrayList<Object>(Arrays.asList()));
        result.put((String)java.util.Objects.requireNonNullElse(close, "c"), new ArrayList<Object>(Arrays.asList()));
        result.put((String)java.util.Objects.requireNonNullElse(volume, "v"), new ArrayList<Object>(Arrays.asList()));
        for (var i = 0; i < ((List<?>)ohlcvs).size(); i++)
        {
            List<Object> ohlcv = (List<Object>)((ohlcvs == null || i < 0 || i >= ((List<?>)ohlcvs).size() ? null : ((List<?>)ohlcvs).get(i)));
            Long rawTs = this.safeInteger((ohlcvs == null || i < 0 || i >= ((List<?>)ohlcvs).size() ? null : ((List<?>)ohlcvs).get(i)), 0);
            Long ts = rawTs;
            if (!java.util.Objects.requireNonNullElse(ms, false) && (!java.util.Objects.equals(rawTs, null)))
            {
                ts = this.parseToInt((((double) rawTs) / ((double) 1000)));
            }
            List<Object> resultTimestamp = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(timestamp, "t") == null ? null : result.get(java.util.Objects.requireNonNullElse(timestamp, "t"))));
            resultTimestamp.add(ts);
            List<Object> resultOpen = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(open, "o") == null ? null : result.get(java.util.Objects.requireNonNullElse(open, "o"))));
            resultOpen.add((ohlcv == null || 1 >= ((List<?>)ohlcv).size() ? null : ((List<?>)ohlcv).get(1)));
            List<Object> resultHigh = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(high, "h") == null ? null : result.get(java.util.Objects.requireNonNullElse(high, "h"))));
            resultHigh.add((ohlcv == null || 2 >= ((List<?>)ohlcv).size() ? null : ((List<?>)ohlcv).get(2)));
            List<Object> resultLow = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(low, "l") == null ? null : result.get(java.util.Objects.requireNonNullElse(low, "l"))));
            resultLow.add((ohlcv == null || 3 >= ((List<?>)ohlcv).size() ? null : ((List<?>)ohlcv).get(3)));
            List<Object> resultClose = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(close, "c") == null ? null : result.get(java.util.Objects.requireNonNullElse(close, "c"))));
            resultClose.add((ohlcv == null || 4 >= ((List<?>)ohlcv).size() ? null : ((List<?>)ohlcv).get(4)));
            List<Object> resultVolume = (List<Object>) ((result == null || java.util.Objects.requireNonNullElse(volume, "v") == null ? null : result.get(java.util.Objects.requireNonNullElse(volume, "v"))));
            resultVolume.add((ohlcv == null || 5 >= ((List<?>)ohlcv).size() ? null : ((List<?>)ohlcv).get(5)));
        }
        return result;
    }

    public CompletableFuture<Object> fetchWebEndpoint(Object method, ApiEndpoint endpointMethod, Object returnAsJson, String startRegex, String endRegex)
    {
        return BaseExchange.supplyAsync(() -> this.fetchWebEndpointCore(method, endpointMethod, returnAsJson, startRegex, endRegex));
    }

    private Object fetchWebEndpointCore(Object method, ApiEndpoint endpointMethod, Object returnAsJson, String startRegex, String endRegex)
    {

        Map<String, Object> options = this.safeDict(this.options, method, new HashMap<String, Object>() {{}});
        Boolean muteOnFailure = this.safeBool(options, "webApiMuteFailure", true);
        try
        {
            // if it was not explicitly disabled, then don't fetch
            if (!Boolean.TRUE.equals(this.safeBool(options, "webApiEnable", true)))
            {
                return null;
            }
            Long maxRetries = this.safeInteger(options, "webApiRetries", 10);
            Object response = null;
            Boolean shouldBreak = false;
            for (var retry = 0; (maxRetries != null && retry < maxRetries); retry++)
            {
                try
                {
                    response = (endpointMethod.call(new HashMap<String, Object>() {{}})).join();
                    shouldBreak = true;
                    break;
                } catch(Exception e)
                {
                    if (((maxRetries == null || (((long) retry) + 1L) >= maxRetries)))
                    {
                        throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                    }
                }
                if (Boolean.TRUE.equals(shouldBreak))
                {
                    break; // this is needed because of GO
                }
            }
            if (java.util.Objects.equals(response, null))
            {
                throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content")) ;
            }
            if (!(response instanceof String))
            {
                if ((!java.util.Objects.equals(startRegex, null)) || (!java.util.Objects.equals(endRegex, null)))
                {
                    throw new BadResponse((this.id + " fetchWebEndpoint() returned non-string content")) ;
                }
                return response;
            }
            Object content = response;
            if (!java.util.Objects.equals(startRegex, null))
            {
                List<Object> splitted_by_start = new ArrayList<Object>(Arrays.asList(((String)content).split(java.util.regex.Pattern.quote(startRegex))));
                Integer startLen = splitted_by_start.size();
                if (((startLen == null || startLen < 2)))
                {
                    throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content")) ;
                }
                content = (splitted_by_start == null || 1 >= splitted_by_start.size() ? null : splitted_by_start.get(1)); // we need second part after start
            }
            if (!java.util.Objects.equals(endRegex, null))
            {
                List<Object> splitted_by_end = new ArrayList<Object>(Arrays.asList(((String)content).split(java.util.regex.Pattern.quote(endRegex))));
                Integer endLen = splitted_by_end.size();
                if (((endLen == null || endLen < 1)))
                {
                    throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content")) ;
                }
                content = (splitted_by_end == null || 0 >= splitted_by_end.size() ? null : splitted_by_end.get(0)); // we need first part after start
            }
            if (java.util.Objects.equals(returnAsJson, true))
            {
                Object jsoned = this.parseJson(((String)content).trim()); // content should be trimmed before json parsing
                if ((!java.util.Objects.equals(jsoned, null)) && (!java.util.Objects.equals(jsoned, null)))
                {
                    return jsoned;  // if parsing was not successfull, exception should be thrown
                } else
                {
                    throw new BadResponse("could not parse the response into json") ;
                }
            } else
            {
                return content;
            }
        } catch(Exception e)
        {
            if (!Boolean.TRUE.equals(muteOnFailure))
            {
                throw new BadResponse((((this.id + " ") + method) + "() failed to fetch correct data from website. Probably webpage markup has been changed, breaking the page custom parser.")) ;
            }
        }
        return null;

    }

    public List<String> marketIds(Object symbols)
    {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @returns {string[]|undefined} list of exchange-specific market ids
         * Overloads: non-null `string[]` input yields `string[]`; optional input yields `Strings`.
         */
        if (java.util.Objects.equals(symbols, null))
        {
            return (List<String>) symbols;
        }
        List<String> result = new ArrayList<String>(Arrays.asList());
        for (var i = 0; i < ((List<?>)symbols).size(); i++)
        {
            String id = this.marketId((String) ((symbols == null || i < 0 || i >= ((List<?>)symbols).size() ? null : ((List<?>)symbols).get(i))));
            if (!java.util.Objects.equals(id, null))
            {
                result.add(id);
            }
        }
        return result;
    }

    public Object currencyIds(List<String> codes)
    {
        if (java.util.Objects.equals(codes, null))
        {
            return codes;
        }
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < codes.size(); i++)
        {
            Object id = this.currencyId((String) ((codes == null || i < 0 || i >= codes.size() ? null : codes.get(i))));
            if (!java.util.Objects.equals(id, null))
            {
                result.add(id);
            }
        }
        return result;
    }

    public Object marketsForSymbols(Object symbols)
    {
        if (java.util.Objects.equals(symbols, null))
        {
            return null;
        }
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)symbols).size(); i++)
        {
            result.add(this.market((symbols == null || i < 0 || i >= ((List<?>)symbols).size() ? null : ((List<?>)symbols).get(i))));
        }
        return result;
    }

    // allowEmpty: false always returns string[] (throws on empty/undefined at runtime)
    public List<String> marketSymbols(Object symbols, Object type, Boolean allowEmpty, Boolean sameTypeOnly, Boolean sameSubTypeOnly)
    {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @param {string|undefined} type filter by market type
         * @param {boolean} allowEmpty whether empty/undefined symbols is allowed
         * @param {boolean} sameTypeOnly require all markets to share type
         * @param {boolean} sameSubTypeOnly require all markets to share linear/inverse subType
         * @returns {string[]|undefined} validated unified symbols
         * Overloads: `allowEmpty: false` or non-null `string[]` input yields `string[]`; permissive form yields `Strings`.
         */
        if (java.util.Objects.equals(symbols, null))
        {
            if (!java.util.Objects.requireNonNullElse(allowEmpty, true))
            {
                throw new ArgumentsRequired((this.id + " empty list of symbols is not supported")) ;
            }
            return null;
        }
        Integer symbolsLength = ((List<?>)symbols).size();
        if ((java.util.Objects.equals(symbolsLength, 0)) && !java.util.Objects.requireNonNullElse(allowEmpty, true))
        {
            throw new ArgumentsRequired((this.id + " empty list of symbols is not supported")) ;
        }
        List<String> result = new ArrayList<String>(Arrays.asList());
        String marketType = null;
        Boolean isLinearSubType = null;
        for (var i = 0; i < ((List<?>)symbols).size(); i++)
        {
            Map<String, Object> market = this.market((symbols == null || i < 0 || i >= ((List<?>)symbols).size() ? null : ((List<?>)symbols).get(i)));
            if (java.util.Objects.requireNonNullElse(sameTypeOnly, false) && (!java.util.Objects.equals(marketType, null)))
            {
                if (!java.util.Objects.equals(this.safeString(market, "type"), marketType))
                {
                    throw new BadRequest((((((this.id + " symbols must be of the same type, either ") + marketType) + " or ") + market.get("type")) + ".")) ;
                }
            }
            if (java.util.Objects.requireNonNullElse(sameSubTypeOnly, false) && (!java.util.Objects.equals(isLinearSubType, null)))
            {
                if (!java.util.Objects.equals(this.safeBool(market, "linear", null), isLinearSubType))
                {
                    throw new BadRequest((this.id + " symbols must be of the same subType, either linear or inverse.")) ;
                }
            }
            if (!java.util.Objects.equals(type, null) && !java.util.Objects.equals(this.safeString(market, "type"), type))
            {
                throw new BadRequest((((this.id + " symbols must be of the same type ") + type) + ". If the type is incorrect you can change it in options or the params of the request")) ;
            }
            marketType = this.safeString(market, "type");
            if (!Boolean.TRUE.equals(this.safeBool(market, "spot", false)))
            {
                isLinearSubType = this.safeBool(market, "linear", null);
            }
            String symbol = this.safeString(market, "symbol", (symbols == null || i < 0 || i >= ((List<?>)symbols).size() ? null : ((List<?>)symbols).get(i)));
            result.add(symbol);
        }
        return result;
    }

    public List<Object> marketCodes(Object codes)
    {
        if (java.util.Objects.equals(codes, null))
        {
            return (List<Object>) codes;
        }
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)codes).size(); i++)
        {
            result.add(this.commonCurrencyCode((codes == null || i < 0 || i >= ((List<?>)codes).size() ? null : ((List<?>)codes).get(i))));
        }
        return result;
    }

    public Object parseOrderBookBidsAsks(Object bidasks, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        List<Object> bidasksValue = this.toArray(bidasks);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < (bidasksValue == null ? 0 : bidasksValue.size()); i++)
        {
            result.add(this.parseOrderBookBidAsk((bidasksValue == null || i < 0 || i >= bidasksValue.size() ? null : bidasksValue.get(i)), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2)));
        }
        return result;
    }

    public Object parseOrderBookBidsAsksL3(Object bidasks, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        List<Object> bidasksValue = this.toArray(bidasks);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < (bidasksValue == null ? 0 : bidasksValue.size()); i++)
        {
            result.add(this.parseOrderBookBidAskL3((bidasksValue == null || i < 0 || i >= bidasksValue.size() ? null : bidasksValue.get(i)), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2)));
        }
        return result;
    }

    public Object filterByKey(List<Object> objects, Object key, String value)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < objects.size(); i++)
        {
            String objectValue = this.safeString((objects == null || i < 0 || i >= objects.size() ? null : objects.get(i)), key);
            if ((java.util.Objects.equals(value, null)) || (java.util.Objects.equals(objectValue, value)))
            {
                result.add((objects == null || i < 0 || i >= objects.size() ? null : objects.get(i)));
            }
        }
        return result;
    }

    public Object filterBySymbol(List<Object> objects, String symbol)
    {
        return this.filterByKey(objects, "symbol", symbol);
    }

    public List<Object> parseOHLCV(Object ohlcv, Map<String, Object> market)
    {
        if ((ohlcv instanceof List))
        {
            return new ArrayList<Object>(Arrays.asList(this.safeInteger(ohlcv, 0), this.safeNumber(ohlcv, 1, null), this.safeNumber(ohlcv, 2, null), this.safeNumber(ohlcv, 3, null), this.safeNumber(ohlcv, 4, null), this.safeNumber(ohlcv, 5, null)));
        }
        return new ArrayList<Object>(Arrays.asList(this.safeInteger(ohlcv, "timestamp"), this.safeNumber(ohlcv, "open", null), this.safeNumber(ohlcv, "high", null), this.safeNumber(ohlcv, "low", null), this.safeNumber(ohlcv, "close", null), this.safeNumber(ohlcv, "volume", null)));
    }

    public Object safeNetwork(Map<String, Object> network)
    {
        Boolean withdrawEnabled = this.safeBool(network, "withdraw", null);
        Boolean depositEnabled = this.safeBool(network, "deposit", null);
        Map<String, Object> limits = this.safeDict(network, "limits", null);
        Map<String, Object> withdraw = this.safeDict(limits, "withdraw", null);
        Map<String, Object> deposit = this.safeDict(limits, "deposit", null);
        Boolean isEnabled = withdrawEnabled;
        if (java.util.Objects.equals(withdrawEnabled, true))
        {
            isEnabled = depositEnabled;
        }
        {
            HashMap<String, Object> h2kMap2 = new HashMap<String, Object>();
            h2kMap2.put("info", network.get("info"));
            h2kMap2.put("id", this.safeString(network, "id"));
            h2kMap2.put("name", this.safeString(network, "name"));
            h2kMap2.put("network", this.safeString(network, "network"));
            h2kMap2.put("active", this.safeBool(network, "active", isEnabled));
            h2kMap2.put("deposit", depositEnabled);
            h2kMap2.put("withdraw", withdrawEnabled);
            h2kMap2.put("fee", this.safeNumber(network, "fee", null));
            h2kMap2.put("precision", this.safeNumber(network, "precision", null));
            h2kMap2.put("limits", new HashMap<String, Object>() {{
                put( "withdraw", new HashMap<String, Object>() {{
                    put( "min", BaseExchange.this.safeNumber(withdraw, "min", null) );
                    put( "max", BaseExchange.this.safeNumber(withdraw, "max", null) );
                }} );
                put( "deposit", new HashMap<String, Object>() {{
                    put( "min", BaseExchange.this.safeNumber(deposit, "min", null) );
                    put( "max", BaseExchange.this.safeNumber(deposit, "max", null) );
                }} );
            }});
            return h2kMap2;
        }
    }

    public String networkCodeToId(String networkCode, String currencyCode)
    {
        /**
         * @ignore
         * @method
         * @name exchange#networkCodeToId
         * @description tries to convert the provided networkCode (a unified network code or one of its aliases) to a network id. In order to achieve this, derived class needs to have 'options->networks' defined.
         * @param {string} networkCode unified network code
         * @param {string} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} exchange-specific network id
         */
        if (java.util.Objects.equals(networkCode, null))
        {
            return null;
        }
        String unifiedCode = this.safeString(this.networkAliases, networkCode, networkCode);
        Map<String, Object> networkIdsByCodes = this.safeDict(this.options, "networks", new HashMap<String, Object>() {{}});
        String networkId = this.safeString(networkIdsByCodes, unifiedCode);
        if (!java.util.Objects.equals(networkId, null))
        {
            return networkId;
        }
        // options.networks may still be keyed by an alias of the unified code
        Map<String, Object> aliases = this.networkAliases;
        List<String> aliasKeys = new ArrayList<String>(aliases.keySet());
        for (var i = 0; i < aliasKeys.size(); i++)
        {
            String alias = (aliasKeys == null || i < 0 || i >= aliasKeys.size() ? null : aliasKeys.get(i));
            if ((java.util.Objects.equals(this.safeString(aliases, alias), unifiedCode)) && (networkIdsByCodes.containsKey(alias)))
            {
                return this.safeString(networkIdsByCodes, alias);
            }
        }
        // fall back to scanning loaded currencies
        if (!java.util.Objects.equals(currencyCode, null))
        {
            List<Object> currencies = new ArrayList<Object>(Arrays.asList(this.safeDict(this.currencies, currencyCode, null)));
            Map<String, Object> networks = this.safeDict((currencies == null || 0 >= ((List<?>)currencies).size() ? null : ((List<?>)currencies).get(0)), "networks", new HashMap<String, Object>() {{}});
            if (networks.containsKey(unifiedCode))
            {
                return this.safeString((networks == null || unifiedCode == null ? null : networks.get(unifiedCode)), "id");
            }
        }
        return networkCode;
    }

    public String networkIdToCode(String networkId, String currencyCode)
    {
        /**
         * @ignore
         * @method
         * @name exchange#networkIdToCode
         * @description tries to convert the provided exchange-specific networkId to an unified network Code. In order to achieve this, derived class needs to have "options['networksById']" defined.
         * @param {string} networkId exchange specific network id/title, like: TRON, Trc-20, usdt-erc20, etc
         * @param {string|undefined} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} unified network code
         */
        if (java.util.Objects.equals(networkId, null))
        {
            return null;
        }
        Map<String, Object> networkCodesByIds = this.safeDict(this.options, "networksById", new HashMap<String, Object>() {{}});
        String mappedCode = this.safeString(networkCodesByIds, networkId);
        String networkCode = (((java.util.Objects.equals(mappedCode, null)))) ? networkId : mappedCode;
        return (String) (this.safeString(this.networkAliases, networkCode, networkCode));
    }

    public Object handleNetworkCodeAndParams(Map<String, Object> parameters)
    {
        String networkCodeInParams = this.safeString2(parameters, "networkCode", "network");
        Map<String, Object> paramsOmitted = (((!java.util.Objects.equals(networkCodeInParams, null)))) ? this.omit(parameters, new ArrayList<Object>(Arrays.asList("networkCode", "network"))) : parameters;
        // if it was not defined by user, we should not set it from 'defaultNetworks', because handleNetworkCodeAndParams is for only request-side and thus we do not fill it with anything. We can only use 'defaultNetworks' after parsing response-side
        return new ArrayList<Object>(Arrays.asList(networkCodeInParams, paramsOmitted));
    }

    public Object selectNetworkKeyFromNetworks(Object currencyCode, String networkCode, Map<String, Object> indexedNetworkEntries, Boolean isIndexedByUnifiedNetworkCode)
    {
        // this method is used against raw & unparse network entries, which are just indexed by network id
        Object chosenNetworkId = null;
        List<String> availableNetworkIds = new ArrayList<String>(indexedNetworkEntries.keySet());
        Integer responseNetworksLength = availableNetworkIds.size();
        if (!java.util.Objects.equals(networkCode, null))
        {
            if (java.util.Objects.equals(responseNetworksLength, 0))
            {
                throw new NotSupported(((((this.id + " - ") + networkCode) + " network did not return any result for ") + currencyCode)) ;
            } else
            {
                // if networkCode was provided by user, we should check it after response, as the referenced exchange doesn't support network-code during request
                Object networkIdOrCode = ((java.util.Objects.requireNonNullElse(isIndexedByUnifiedNetworkCode, false))) ? networkCode : this.networkCodeToId(networkCode, java.util.Objects.toString(currencyCode, null));
                if (java.util.Objects.equals(networkIdOrCode, null))
                {
                    throw new NotSupported(((((this.id + " - ") + networkCode) + " network was not found for ") + currencyCode)) ;
                }
                if (indexedNetworkEntries.containsKey(networkIdOrCode))
                {
                    chosenNetworkId = networkIdOrCode;
                } else
                {
                    throw new NotSupported(((((((this.id + " - ") + networkIdOrCode) + " network was not found for ") + currencyCode) + ", use one of ") + String.join(", ", (List<String>)availableNetworkIds))) ;
                }
            }
        } else
        {
            if (java.util.Objects.equals(responseNetworksLength, 0))
            {
                throw new NotSupported(((this.id + " - no networks were returned for ") + currencyCode)) ;
            } else
            {
                // if networkCode was not provided by user, then we try to use the default network (if it was defined in "defaultNetworks"), otherwise, we just return the first network entry
                String defaultNetworkCode = this.safeString(this.safeDict(this.options, "defaultNetworks", new HashMap<String, Object>() {{}}), currencyCode, this.safeString(this.options, "defaultNetwork"));
                String defaultNetworkId = ((java.util.Objects.requireNonNullElse(isIndexedByUnifiedNetworkCode, false))) ? defaultNetworkCode : this.networkCodeToId(defaultNetworkCode, java.util.Objects.toString(currencyCode, null));
                if (java.util.Objects.equals(defaultNetworkId, null))
                {
                    throw new ExchangeError((this.id + " selectNetworkKeyFromNetworks() missing defaultNetworkId")) ;
                }
                if (indexedNetworkEntries.containsKey(defaultNetworkId))
                {
                    return defaultNetworkId;
                }
                throw new NotSupported(((this.id + " - can not determine the default network, please pass param[\"network\"] one from : ") + String.join(", ", (List<String>)availableNetworkIds))) ;
            }
        }
        return chosenNetworkId;
    }

    public Double safeNumber2(Object dictionary, Object key1, Object key2, Object d)
    {
        String value = this.safeString2(dictionary, key1, key2);
        return this.parseNumber(value, d);
    }

    public OrderBook parseOrderBook(Object orderbook, Object symbol, Long timestamp, Object bidsKey, Object asksKey, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        List<Object> bids = (List<Object>) this.parseOrderBookBidsAsks(this.safeList(orderbook, java.util.Objects.requireNonNullElse(bidsKey, "bids"), new ArrayList<Object>(Arrays.asList())), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        List<Object> asks = (List<Object>) this.parseOrderBookBidsAsks(this.safeList(orderbook, java.util.Objects.requireNonNullElse(asksKey, "asks"), new ArrayList<Object>(Arrays.asList())), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        return new OrderBook(new HashMap<String, Object>() {{
            put( "symbol", symbol );
            put( "bids", BaseExchange.this.sortBy(bids, 0, true) );
            put( "asks", BaseExchange.this.sortBy(asks, 0) );
            put( "timestamp", timestamp );
            put( "datetime", BaseExchange.this.iso8601(timestamp) );
            put( "nonce", null );
        }});
    }

    public Map<String, Object> parseOrderBookL3(Object orderbook, String symbol, Long timestamp, Object bidsKey, Object asksKey, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        List<Object> bids = (List<Object>) this.parseOrderBookBidsAsksL3(this.safeList(orderbook, java.util.Objects.requireNonNullElse(bidsKey, "bids"), new ArrayList<Object>(Arrays.asList())), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        List<Object> asks = (List<Object>) this.parseOrderBookBidsAsksL3(this.safeList(orderbook, java.util.Objects.requireNonNullElse(asksKey, "asks"), new ArrayList<Object>(Arrays.asList())), java.util.Objects.requireNonNullElse(priceKey, 0), java.util.Objects.requireNonNullElse(amountKey, 1), java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        return new HashMap<String, Object>() {{
            put( "symbol", symbol );
            put( "bids", BaseExchange.this.sortBy(bids, 0, true) );
            put( "asks", BaseExchange.this.sortBy(asks, 0) );
            put( "timestamp", timestamp );
            put( "datetime", BaseExchange.this.iso8601(timestamp) );
            put( "nonce", null );
        }};
    }

    public List<Object> parseOHLCVs(Object ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit, Object tail)
    {
        if (java.util.Objects.equals(ohlcvs, null))
        {
            return new ArrayList<Object>(Arrays.asList());
        }
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)ohlcvs).size(); i++)
        {
            results.add(this.parseOHLCV((ohlcvs == null || i < 0 || i >= ((List<?>)ohlcvs).size() ? null : ((List<?>)ohlcvs).get(i)), market));
        }
        List<Object> sorted = this.sortBy(results, 0);
        return this.filterBySinceLimit(sorted, since, limit, 0, java.util.Objects.requireNonNullElse(tail, false));
    }

    public Object parseLeverageTiers(Object response, List<String> symbols, String marketIdKey)
    {
        // marketIdKey should only be undefined when response is a dictionary.
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        Map<String, Object> tiers = new HashMap<String, Object>() {{}};
        Integer symbolsLength = 0;
        if (!java.util.Objects.equals(symbolsNormalized, null))
        {
            symbolsLength = symbolsNormalized.size();
        }
        Boolean noSymbols = (java.util.Objects.equals(symbolsNormalized, null)) || (java.util.Objects.equals(symbolsLength, 0));
        if ((response instanceof List))
        {
            for (var i = 0; i < ((List<?>)response).size(); i++)
            {
                Object item = this.safeValue(response, i);
                String id = (((java.util.Objects.equals(marketIdKey, null)))) ? null : this.safeString(item, marketIdKey);
                Map<String, Object> market = this.safeMarket(id, null, null, "swap");
                String symbol = this.safeString(market, "symbol", "");
                Boolean contract = this.safeBool(market, "contract", false);
                if ((Boolean.TRUE.equals(contract) && (Boolean.TRUE.equals(noSymbols) || ((!java.util.Objects.equals(symbolsNormalized, null)) && this.inArray(symbol, symbolsNormalized)))))
                {
                    tiers.put(symbol, this.parseMarketLeverageTiers(item, market));
                }
            }
        } else
        {
            Map<String, Object> tiersById = this.extend(new HashMap<String, Object>() {{}}, response);
            List<String> keys = new ArrayList<String>(tiersById.keySet());
            for (var i = 0; i < keys.size(); i++)
            {
                String marketId = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
                Object item = this.safeValue(tiersById, marketId);
                Map<String, Object> market = this.safeMarket(marketId, null, null, "swap");
                String symbol = this.safeString(market, "symbol", "");
                Boolean contract = this.safeBool(market, "contract", false);
                if ((Boolean.TRUE.equals(contract) && (Boolean.TRUE.equals(noSymbols) || ((!java.util.Objects.equals(symbolsNormalized, null)) && this.inArray(symbol, symbolsNormalized)))))
                {
                    tiers.put(symbol, this.parseMarketLeverageTiers(item, market));
                }
            }
        }
        return tiers;
    }

    public CompletableFuture<Object> loadTradingLimits(List<String> symbols, Boolean reload, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.loadTradingLimitsCore(symbols, reload, parameters));
    }

    private Object loadTradingLimitsCore(List<String> symbols, Boolean reload, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchTradingLimits"), null) && !java.util.Objects.equals(this.has.get("fetchTradingLimits"), false))
        {
            if (java.util.Objects.requireNonNullElse(reload, false) || !(((Map<?, ?>)this.options).containsKey("limitsLoaded")))
            {
                Map<String, Object> response = (Map<String, Object>) (this.fetchTradingLimits(symbols, new HashMap<String, Object>() {{}})).join();
                if (java.util.Objects.equals(symbols, null))
                {
                    throw new ArgumentsRequired((this.id + " loadTradingLimits() requires a symbols argument")) ;
                }
                Map<String, Object> markets = this.markets;
                if (java.util.Objects.equals(markets, null))
                {
                    throw new ExchangeError((this.id + " markets not loaded")) ;
                }
                for (var i = 0; i < symbols.size(); i++)
                {
                    String symbol = (symbols == null || i < 0 || i >= symbols.size() ? null : symbols.get(i));
                    markets.put(symbol, this.deepExtend((markets == null || symbol == null ? null : markets.get(symbol)), (response == null || symbol == null ? null : response.get(symbol)), new HashMap<String, Object>() {{}}));
                }
                this.options.put("limitsLoaded", BaseExchange.this.milliseconds());
            }
        }
        return this.markets;

    }

    public Map<String, Object> safePosition(Map<String, Object> position)
    {
        // simplified version of: /pull/12765/
        // if contractSize is undefined get from market
        Double contractSize = this.safeNumber(position, "contractSize", null);
        String symbol = this.safeString(position, "symbol");
        Object market = null;
        if (!java.util.Objects.equals(symbol, null))
        {
            market = this.safeValue(this.markets, symbol);
        }
        if (java.util.Objects.equals(contractSize, null) && !java.util.Objects.equals(market, null))
        {
            contractSize = this.safeNumber(market, "contractSize", null);
            position.put("contractSize", contractSize);
        }
        Boolean isInverse = (!java.util.Objects.equals(market, null)) && Boolean.TRUE.equals(this.safeBool(market, "inverse", false));
        String side = this.safeString(position, "side");
        String marginMode = this.safeString(position, "marginMode");
        String unrealizedPnlString = this.safeString(position, "unrealizedPnl");
        String initialMarginString = this.safeString(position, "initialMargin");
        String maintenanceMarginString = this.safeString(position, "maintenanceMargin");
        String collateralString = this.safeString(position, "collateral");
        String entryPriceString = this.safeString(position, "entryPrice");
        String liquidationPriceString = this.safeString(position, "liquidationPrice");
        String contractsString = this.safeString(position, "contracts");
        String contractSizeString = this.safeString(position, "contractSize");
        // margin is the amount held in the position (excludes unrealized pnl), collateral = margin + unrealizedPnl
        String marginString = this.safeString(position, "positionMargin");
        if ((java.util.Objects.equals(marginString, null)) && (java.util.Objects.equals(marginMode, "isolated")) && (!java.util.Objects.equals(collateralString, null)))
        {
            String derivedMargin = collateralString;
            if ((!java.util.Objects.equals(unrealizedPnlString, null)) && !Precise.stringEq(collateralString, initialMarginString))
            {
                derivedMargin = Precise.stringSub(collateralString, unrealizedPnlString);
            }
            if (Precise.stringGt(derivedMargin, "0"))
            {
                marginString = derivedMargin;
                position.put("positionMargin", BaseExchange.this.parseNumber(derivedMargin));
            }
        }
        if (java.util.Objects.equals(marginString, null))
        {
            position.put("positionMargin", null); // keep the unified key present across all exchanges
        }
        if ((java.util.Objects.equals(collateralString, null)) && (!java.util.Objects.equals(marginString, null)) && (!java.util.Objects.equals(unrealizedPnlString, null)))
        {
            collateralString = Precise.stringAdd(marginString, unrealizedPnlString);
            position.put("collateral", BaseExchange.this.parseNumber(collateralString));
        }
        if (java.util.Objects.equals(marginMode, "isolated"))
        {
            String entryMarginString = marginString;
            if ((java.util.Objects.equals(entryMarginString, null)) && (java.util.Objects.equals(collateralString, null)))
            {
                entryMarginString = initialMarginString;
            }
            Boolean hasEntryMargin = (!java.util.Objects.equals(entryMarginString, null)) && Precise.stringGt(entryMarginString, "0");
            Boolean hasEntryPrice = (!java.util.Objects.equals(entryPriceString, null)) && Precise.stringGt(entryPriceString, "0");
            Boolean hasLiqPrice = (!java.util.Objects.equals(liquidationPriceString, null)) && Precise.stringGt(liquidationPriceString, "0");
            Boolean hasContracts = (!java.util.Objects.equals(contractsString, null)) && Precise.stringGt(contractsString, "0");
            Boolean hasContractSize = (!java.util.Objects.equals(contractSizeString, null)) && Precise.stringGt(contractSizeString, "0");
            Boolean hasMm = (!java.util.Objects.equals(maintenanceMarginString, null)) && Precise.stringGt(maintenanceMarginString, "0");
            String priceDiff = null;
            if (Boolean.TRUE.equals(hasEntryPrice) && Boolean.TRUE.equals(hasLiqPrice))
            {
                if (Boolean.TRUE.equals(isInverse))
                {
                    String invEntry = Precise.stringDiv("1", entryPriceString);
                    String invLiq = Precise.stringDiv("1", liquidationPriceString);
                    if (java.util.Objects.equals(side, "long"))
                    {
                        priceDiff = Precise.stringSub(invLiq, invEntry);
                    } else if (java.util.Objects.equals(side, "short"))
                    {
                        priceDiff = Precise.stringSub(invEntry, invLiq);
                    } else
                    {
                        priceDiff = Precise.stringAbs(Precise.stringSub(invEntry, invLiq));
                    }
                } else
                {
                    if (java.util.Objects.equals(side, "long"))
                    {
                        priceDiff = Precise.stringSub(entryPriceString, liquidationPriceString);
                    } else if (java.util.Objects.equals(side, "short"))
                    {
                        priceDiff = Precise.stringSub(liquidationPriceString, entryPriceString);
                    } else
                    {
                        priceDiff = Precise.stringAbs(Precise.stringSub(entryPriceString, liquidationPriceString));
                    }
                }
            }
            Boolean hasPriceDiff = (!java.util.Objects.equals(priceDiff, null)) && Precise.stringGt(priceDiff, "0");
            if ((java.util.Objects.equals(maintenanceMarginString, null)) && Boolean.TRUE.equals(hasEntryMargin) && Boolean.TRUE.equals(hasPriceDiff) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize))
            {
                String lossFromEntry = Precise.stringMul(priceDiff, Precise.stringMul(contractsString, contractSizeString));
                String derivedMm = Precise.stringSub(entryMarginString, lossFromEntry);
                if (Precise.stringGt(derivedMm, "0"))
                {
                    maintenanceMarginString = derivedMm;
                    position.put("maintenanceMargin", BaseExchange.this.parseNumber(derivedMm));
                }
            } else if ((java.util.Objects.equals(collateralString, null)) && (java.util.Objects.equals(initialMarginString, null)) && Boolean.TRUE.equals(hasMm) && Boolean.TRUE.equals(hasPriceDiff) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize))
            {
                String lossFromEntry = Precise.stringMul(priceDiff, Precise.stringMul(contractsString, contractSizeString));
                String derivedEntryMargin = Precise.stringAdd(maintenanceMarginString, lossFromEntry);
                if (Precise.stringGt(derivedEntryMargin, "0"))
                {
                    initialMarginString = derivedEntryMargin;
                    position.put("initialMargin", BaseExchange.this.parseNumber(derivedEntryMargin));
                    marginString = derivedEntryMargin;
                    position.put("positionMargin", BaseExchange.this.parseNumber(derivedEntryMargin));
                    String derivedCollateral = derivedEntryMargin;
                    if (!java.util.Objects.equals(unrealizedPnlString, null))
                    {
                        derivedCollateral = Precise.stringAdd(derivedEntryMargin, unrealizedPnlString);
                    }
                    if (Precise.stringGt(derivedCollateral, "0"))
                    {
                        collateralString = derivedCollateral;
                        position.put("collateral", BaseExchange.this.parseNumber(derivedCollateral));
                    }
                }
            } else if ((java.util.Objects.equals(liquidationPriceString, null)) && Boolean.TRUE.equals(hasEntryMargin) && Boolean.TRUE.equals(hasMm) && Boolean.TRUE.equals(hasEntryPrice) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize) && ((java.util.Objects.equals(side, "long")) || (java.util.Objects.equals(side, "short"))))
            {
                String marginBuffer = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String totalSize = Precise.stringMul(contractsString, contractSizeString);
                if (Precise.stringGt(marginBuffer, "0") && Precise.stringGt(totalSize, "0"))
                {
                    String bufferPerUnit = Precise.stringDiv(marginBuffer, totalSize);
                    String derivedLp = Precise.stringAdd(entryPriceString, bufferPerUnit);
                    if (java.util.Objects.equals(side, "long"))
                    {
                        derivedLp = Precise.stringSub(entryPriceString, bufferPerUnit);
                    }
                    if (Boolean.TRUE.equals(isInverse))
                    {
                        String invEntry = Precise.stringDiv("1", entryPriceString);
                        String invDerivedLp = Precise.stringSub(invEntry, bufferPerUnit);
                        if (java.util.Objects.equals(side, "long"))
                        {
                            invDerivedLp = Precise.stringAdd(invEntry, bufferPerUnit);
                        }
                        // 1 / invDerivedLp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invDerivedLp > 0 check would
                        derivedLp = Precise.stringDiv("1", invDerivedLp);
                    }
                    if ((!java.util.Objects.equals(derivedLp, null)) && Precise.stringGt(derivedLp, "0"))
                    {
                        liquidationPriceString = derivedLp;
                        position.put("liquidationPrice", BaseExchange.this.parseNumber(derivedLp));
                    }
                }
            } else if ((java.util.Objects.equals(entryPriceString, null)) && Boolean.TRUE.equals(hasEntryMargin) && Boolean.TRUE.equals(hasMm) && Boolean.TRUE.equals(hasLiqPrice) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize) && ((java.util.Objects.equals(side, "long")) || (java.util.Objects.equals(side, "short"))))
            {
                String marginBuffer = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String totalSize = Precise.stringMul(contractsString, contractSizeString);
                if (Precise.stringGt(marginBuffer, "0") && Precise.stringGt(totalSize, "0"))
                {
                    String bufferPerUnit = Precise.stringDiv(marginBuffer, totalSize);
                    String derivedEp = Precise.stringSub(liquidationPriceString, bufferPerUnit);
                    if (java.util.Objects.equals(side, "long"))
                    {
                        derivedEp = Precise.stringAdd(liquidationPriceString, bufferPerUnit);
                    }
                    if (Boolean.TRUE.equals(isInverse))
                    {
                        String invLp = Precise.stringDiv("1", liquidationPriceString);
                        String invEp = Precise.stringAdd(invLp, bufferPerUnit);
                        if (java.util.Objects.equals(side, "long"))
                        {
                            invEp = Precise.stringSub(invLp, bufferPerUnit);
                        }
                        // 1 / invEp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invEp > 0 check would
                        derivedEp = Precise.stringDiv("1", invEp);
                    }
                    if ((!java.util.Objects.equals(derivedEp, null)) && Precise.stringGt(derivedEp, "0"))
                    {
                        entryPriceString = derivedEp;
                        position.put("entryPrice", BaseExchange.this.parseNumber(derivedEp));
                    }
                }
            } else if ((java.util.Objects.equals(contractsString, null)) && Boolean.TRUE.equals(hasEntryMargin) && Boolean.TRUE.equals(hasMm) && Boolean.TRUE.equals(hasPriceDiff) && Boolean.TRUE.equals(hasContractSize))
            {
                String marginBuffer = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String denom = Precise.stringMul(priceDiff, contractSizeString);
                if (Precise.stringGt(marginBuffer, "0") && Precise.stringGt(denom, "0"))
                {
                    String derivedContracts = Precise.stringDiv(marginBuffer, denom);
                    if (Precise.stringGt(derivedContracts, "0"))
                    {
                        contractsString = derivedContracts;
                        position.put("contracts", BaseExchange.this.parseNumber(derivedContracts));
                    }
                }
            } else if ((java.util.Objects.equals(contractSizeString, null)) && Boolean.TRUE.equals(hasEntryMargin) && Boolean.TRUE.equals(hasMm) && Boolean.TRUE.equals(hasPriceDiff) && Boolean.TRUE.equals(hasContracts))
            {
                String marginBuffer = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String denom = Precise.stringMul(priceDiff, contractsString);
                if (Precise.stringGt(marginBuffer, "0") && Precise.stringGt(denom, "0"))
                {
                    String derivedContractSize = Precise.stringDiv(marginBuffer, denom);
                    if (Precise.stringGt(derivedContractSize, "0"))
                    {
                        contractSizeString = derivedContractSize;
                        position.put("contractSize", BaseExchange.this.parseNumber(derivedContractSize));
                    }
                }
            }
        }
        //
        // POSITION-LOCAL DERIVATIONS (CROSS & ISOLATED)
        //
        Boolean isZeroPosition = (!java.util.Objects.equals(contractsString, null)) && Precise.stringEq(contractsString, "0");
        if (!Boolean.TRUE.equals(isZeroPosition))
        {
            String notionalString = this.safeString(position, "notional");
            String markPriceString = this.safeString(position, "markPrice");
            String lastPriceString = this.safeString(position, "lastPrice");
            Boolean hasContracts = (!java.util.Objects.equals(contractsString, null)) && Precise.stringGt(contractsString, "0");
            Boolean hasContractSize = (!java.util.Objects.equals(contractSizeString, null)) && Precise.stringGt(contractSizeString, "0");
            Boolean hasMarkPrice = (!java.util.Objects.equals(markPriceString, null)) && Precise.stringGt(markPriceString, "0");
            Boolean hasNotional = (!java.util.Objects.equals(notionalString, null)) && Precise.stringGt(notionalString, "0");
            // 1. notional <-> markPrice / contracts / contractSize
            if ((java.util.Objects.equals(notionalString, null)) && Boolean.TRUE.equals(hasMarkPrice) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize))
            {
                String totalSize = Precise.stringMul(contractsString, contractSizeString);
                String derivedNotional = Precise.stringMul(totalSize, markPriceString);
                if (Boolean.TRUE.equals(isInverse))
                {
                    derivedNotional = Precise.stringDiv(totalSize, markPriceString);
                }
                if (Precise.stringGt(derivedNotional, "0"))
                {
                    notionalString = derivedNotional;
                    position.put("notional", BaseExchange.this.parseNumber(derivedNotional));
                }
            } else if ((java.util.Objects.equals(markPriceString, null)) && (java.util.Objects.equals(entryPriceString, null)) && (java.util.Objects.equals(lastPriceString, null)) && Boolean.TRUE.equals(hasNotional) && Boolean.TRUE.equals(hasContracts) && Boolean.TRUE.equals(hasContractSize))
            {
                String totalSize = Precise.stringMul(contractsString, contractSizeString);
                String derivedMark = Precise.stringDiv(notionalString, totalSize);
                if (Boolean.TRUE.equals(isInverse))
                {
                    derivedMark = Precise.stringDiv(totalSize, notionalString);
                }
                if (Precise.stringGt(derivedMark, "0"))
                {
                    markPriceString = derivedMark;
                    position.put("markPrice", BaseExchange.this.parseNumber(derivedMark));
                }
            } else if ((java.util.Objects.equals(contractsString, null)) && Boolean.TRUE.equals(hasNotional) && Boolean.TRUE.equals(hasMarkPrice) && Boolean.TRUE.equals(hasContractSize))
            {
                String notionalContracts = Precise.stringDiv(notionalString, Precise.stringMul(markPriceString, contractSizeString));
                if (Boolean.TRUE.equals(isInverse))
                {
                    notionalContracts = Precise.stringDiv(Precise.stringMul(notionalString, markPriceString), contractSizeString);
                }
                if (Precise.stringGt(notionalContracts, "0"))
                {
                    contractsString = notionalContracts;
                    position.put("contracts", BaseExchange.this.parseNumber(notionalContracts));
                }
            } else if ((java.util.Objects.equals(contractSizeString, null)) && Boolean.TRUE.equals(hasNotional) && Boolean.TRUE.equals(hasMarkPrice) && Boolean.TRUE.equals(hasContracts))
            {
                String notionalContractSize = Precise.stringDiv(notionalString, Precise.stringMul(markPriceString, contractsString));
                if (Boolean.TRUE.equals(isInverse))
                {
                    notionalContractSize = Precise.stringDiv(Precise.stringMul(notionalString, markPriceString), contractsString);
                }
                if (Precise.stringGt(notionalContractSize, "0"))
                {
                    contractSizeString = notionalContractSize;
                    position.put("contractSize", BaseExchange.this.parseNumber(notionalContractSize));
                }
            }
            // 2. unrealizedPnl from entryPrice, markPrice, contracts, contractSize, side
            if ((java.util.Objects.equals(unrealizedPnlString, null)) && (!java.util.Objects.equals(entryPriceString, null)) && (!java.util.Objects.equals(markPriceString, null)) && (!java.util.Objects.equals(contractsString, null)) && (!java.util.Objects.equals(contractSizeString, null)))
            {
                if (Precise.stringGt(entryPriceString, "0") && Precise.stringGt(markPriceString, "0") && Precise.stringGt(contractsString, "0") && Precise.stringGt(contractSizeString, "0"))
                {
                    String totalSize = Precise.stringMul(contractsString, contractSizeString);
                    String pnlDiff = null;
                    if (Boolean.TRUE.equals(isInverse))
                    {
                        String invEntry = Precise.stringDiv("1", entryPriceString);
                        String invMark = Precise.stringDiv("1", markPriceString);
                        if (java.util.Objects.equals(side, "long"))
                        {
                            pnlDiff = Precise.stringSub(invEntry, invMark);
                        } else if (java.util.Objects.equals(side, "short"))
                        {
                            pnlDiff = Precise.stringSub(invMark, invEntry);
                        }
                    } else
                    {
                        if (java.util.Objects.equals(side, "long"))
                        {
                            pnlDiff = Precise.stringSub(markPriceString, entryPriceString);
                        } else if (java.util.Objects.equals(side, "short"))
                        {
                            pnlDiff = Precise.stringSub(entryPriceString, markPriceString);
                        }
                    }
                    if (!java.util.Objects.equals(pnlDiff, null))
                    {
                        String candidateUpnl = Precise.stringMul(pnlDiff, totalSize);
                        if (Precise.stringEq(candidateUpnl, "0") || Precise.stringGe(Precise.stringAbs(candidateUpnl), "0.000001"))
                        {
                            unrealizedPnlString = candidateUpnl;
                            position.put("unrealizedPnl", BaseExchange.this.parseNumber(unrealizedPnlString));
                        }
                    }
                }
            }
            // 3. initialMargin <-> initialMarginPercentage <-> leverage / notional
            Boolean hasValidNotional = (!java.util.Objects.equals(notionalString, null)) && Precise.stringGt(notionalString, "0");
            Boolean hasNegativeCollateral = (!java.util.Objects.equals(collateralString, null)) && Precise.stringLt(collateralString, "0");
            String initialMarginPercentageString = this.safeString(position, "initialMarginPercentage");
            String leverageString = this.safeString(position, "leverage");
            Boolean hasLeverage = (!java.util.Objects.equals(leverageString, null)) && Precise.stringGt(leverageString, "0");
            Boolean hasInitialMargin = (!java.util.Objects.equals(initialMarginString, null)) && Precise.stringGt(initialMarginString, "0");
            Boolean hadInitialMargin = (!java.util.Objects.equals(initialMarginString, null));
            if ((java.util.Objects.equals(initialMarginPercentageString, null)) && !Boolean.TRUE.equals(hasNegativeCollateral) && (Boolean.TRUE.equals(hasInitialMargin) || !Boolean.TRUE.equals(hadInitialMargin)))
            {
                if (Boolean.TRUE.equals(hasInitialMargin) && Boolean.TRUE.equals(hasValidNotional))
                {
                    initialMarginPercentageString = Precise.stringDiv(initialMarginString, notionalString);
                } else if (Boolean.TRUE.equals(hasLeverage))
                {
                    initialMarginPercentageString = Precise.stringDiv("1", leverageString);
                }
                if ((!java.util.Objects.equals(initialMarginPercentageString, null)) && Precise.stringGt(initialMarginPercentageString, "0"))
                {
                    position.put("initialMarginPercentage", BaseExchange.this.parseNumber(initialMarginPercentageString));
                }
            }
            Boolean hasImp = (!java.util.Objects.equals(initialMarginPercentageString, null)) && Precise.stringGt(initialMarginPercentageString, "0");
            if ((java.util.Objects.equals(initialMarginString, null)) && !Boolean.TRUE.equals(hasNegativeCollateral) && Boolean.TRUE.equals(hasValidNotional))
            {
                if (Boolean.TRUE.equals(hasLeverage))
                {
                    initialMarginString = Precise.stringDiv(notionalString, leverageString);
                } else if (Boolean.TRUE.equals(hasImp))
                {
                    initialMarginString = Precise.stringMul(notionalString, initialMarginPercentageString);
                }
                if ((!java.util.Objects.equals(initialMarginString, null)) && Precise.stringGt(initialMarginString, "0"))
                {
                    position.put("initialMargin", BaseExchange.this.parseNumber(initialMarginString));
                }
            }
            if ((java.util.Objects.equals(leverageString, null)) && !Boolean.TRUE.equals(hadInitialMargin) && Boolean.TRUE.equals(hasImp))
            {
                String derivedLeverage = Precise.stringDiv("1", initialMarginPercentageString);
                if (Precise.stringGt(derivedLeverage, "0") && Precise.stringLe(derivedLeverage, "200"))
                {
                    position.put("leverage", BaseExchange.this.parseNumber(derivedLeverage));
                }
            }
            // 4. maintenanceMargin <-> maintenanceMarginPercentage / notional
            String maintenanceMarginPercentageString = this.safeString(position, "maintenanceMarginPercentage");
            Boolean hasValidMm = (!java.util.Objects.equals(maintenanceMarginString, null)) && Precise.stringGt(maintenanceMarginString, "0");
            Boolean hasValidMmp = (!java.util.Objects.equals(maintenanceMarginPercentageString, null)) && Precise.stringGt(maintenanceMarginPercentageString, "0");
            if ((java.util.Objects.equals(maintenanceMarginString, null)) && Boolean.TRUE.equals(hasValidNotional) && Boolean.TRUE.equals(hasValidMmp))
            {
                String derivedMm = Precise.stringMul(notionalString, maintenanceMarginPercentageString);
                if (Precise.stringGt(derivedMm, "0"))
                {
                    maintenanceMarginString = derivedMm;
                    position.put("maintenanceMargin", BaseExchange.this.parseNumber(derivedMm));
                }
            } else if ((java.util.Objects.equals(maintenanceMarginPercentageString, null)) && Boolean.TRUE.equals(hasValidNotional) && Boolean.TRUE.equals(hasValidMm))
            {
                String derivedMmp = Precise.stringDiv(maintenanceMarginString, notionalString);
                if (Precise.stringGt(derivedMmp, "0"))
                {
                    maintenanceMarginPercentageString = derivedMmp;
                    position.put("maintenanceMarginPercentage", BaseExchange.this.parseNumber(derivedMmp));
                }
            }
            // 5. marginRatio = maintenanceMargin / collateral
            boolean marginRatio = (this.safeValue(position, "marginRatio")) != null;
            if ((!marginRatio) && (!java.util.Objects.equals(maintenanceMarginString, null)) && (!java.util.Objects.equals(collateralString, null)))
            {
                if (Precise.stringGt(maintenanceMarginString, "0") && Precise.stringGt(collateralString, "0"))
                {
                    String derivedMarginRatio = Precise.stringDiv(maintenanceMarginString, collateralString, 4);
                    if ((!java.util.Objects.equals(derivedMarginRatio, null)) && Precise.stringGt(derivedMarginRatio, "0"))
                    {
                        position.put("marginRatio", BaseExchange.this.parseNumber(derivedMarginRatio));
                    }
                }
            }
        }
        //
        // PERCENTAGE
        //
        boolean percentage = (this.safeValue(position, "percentage")) != null;
        if ((!percentage) && (!java.util.Objects.equals(unrealizedPnlString, null)) && (!java.util.Objects.equals(initialMarginString, null)))
        {
            // as it was done in all implementations ( aax, btcex, bybit, deribit, gate, kucoinfutures, phemex )
            String percentageString = Precise.stringMul(Precise.stringDiv(unrealizedPnlString, initialMarginString, 4), "100");
            position.put("percentage", BaseExchange.this.parseNumber(percentageString));
        }
        return position;
    }

    public List<Object> parsePositions(Object positions, List<String> symbols, Map<String, Object> parameters)
    {
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        List<Object> positionsArray = this.toArray(positions);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < positionsArray.size(); i++)
        {
            Map<String, Object> position = this.extend(this.parsePosition(this.safeDict(positionsArray, i, new HashMap<String, Object>() {{}}), null), parameters);
            result.add(position);
        }
        return this.filterByArrayPositions(result, "symbol", symbolsNormalized);
    }

    public Map<String, Object> parseADLRank(Map<String, Object> info, Map<String, Object> market)
    {
        if (java.util.Objects.equals(info, null))
        {
            throw new NotSupported((this.id + " parseADLRank() is not supported yet")) ;
        }
        throw new NotSupported((this.id + " parseADLRank() is not supported yet")) ;
    }

    public Object parseADLRanks(Object ranks, List<String> symbols, Map<String, Object> parameters)
    {
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        List<Object> ranksArray = this.toArray(ranks);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ranksArray.size(); i++)
        {
            Map<String, Object> rank = this.extend(this.parseADLRank(this.extend(new HashMap<String, Object>() {{}}, (ranksArray == null || i < 0 || i >= ranksArray.size() ? null : ranksArray.get(i))), null), parameters);
            result.add(rank);
        }
        return this.filterByArrayPositions(result, "symbol", symbolsNormalized);
    }

    public List<Object> parseAccounts(Object accounts, Map<String, Object> parameters)
    {
        List<Object> accountsArray = this.toArray(accounts);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < accountsArray.size(); i++)
        {
            Map<String, Object> account = this.extend(this.parseAccount(this.extend(new HashMap<String, Object>() {{}}, (accountsArray == null || i < 0 || i >= accountsArray.size() ? null : accountsArray.get(i)))), parameters);
            result.add(account);
        }
        return result;
    }

    public List<Object> parseTradesHelper(Object isWs, Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters)
    {
        List<Object> tradesArray = this.toArray(trades);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < tradesArray.size(); i++)
        {
            Map<String, Object> parsed = null;
            if (Boolean.TRUE.equals(isWs))
            {
                parsed = (Map<String, Object>) this.parseWsTrade((Map<String, Object>) ((tradesArray == null || i < 0 || i >= tradesArray.size() ? null : tradesArray.get(i))), market);
            } else
            {
                parsed = (Map<String, Object>) this.parseTrade((tradesArray == null || i < 0 || i >= tradesArray.size() ? null : tradesArray.get(i)), market);
            }
            Map<String, Object> trade = this.extend(parsed, parameters);
            result.add(trade);
        }
        result = this.sortBy2(result, "timestamp", "id");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(result, symbol, since, limit, false);
    }

    public List<Object> parseTrades(Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters)
    {
        return this.parseTradesHelper(false, trades, market, since, limit, parameters);
    }

    public List<Object> parseWsTrades(Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters)
    {
        return this.parseTradesHelper(true, trades, market, since, limit, parameters);
    }

    public List<Object> parseTransactions(Object transactions, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters)
    {
        List<Object> transactionsArray = this.toArray(transactions);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < transactionsArray.size(); i++)
        {
            Map<String, Object> transaction = this.extend(this.parseTransaction(this.safeDict(transactionsArray, i, new HashMap<String, Object>() {{}}), currency), parameters);
            result.add(transaction);
        }
        result = this.sortBy(result, "timestamp");
        String code = (((!java.util.Objects.equals(currency, null)))) ? this.safeString(currency, "code") : null;
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public List<Object> parseTransfers(Object transfers, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters)
    {
        List<Object> transfersArray = this.toArray(transfers);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < transfersArray.size(); i++)
        {
            Map<String, Object> transfer = this.extend(this.parseTransfer(this.safeDict(transfersArray, i, new HashMap<String, Object>() {{}}), currency), parameters);
            result.add(transfer);
        }
        result = this.sortBy(result, "timestamp");
        String code = (((!java.util.Objects.equals(currency, null)))) ? this.safeString(currency, "code") : null;
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public List<Object> parseLedger(Object data, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        List<Object> arrayData = this.toArray(data);
        for (var i = 0; i < arrayData.size(); i++)
        {
            Map<String,Object> entry = this.parseLedgerEntry(this.safeDict(arrayData, i, new HashMap<String, Object>() {{}}), currency);
            result.add(this.extend(entry, parameters));
        }
        result = this.sortBy(result, "timestamp");
        String code = (((!java.util.Objects.equals(currency, null)))) ? this.safeString(currency, "code") : null;
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public Long nonce()
    {
        return this.seconds();
    }

    /**
     * @method
     * @ignore
     * @name Exchange#incrementingNonce
     * @description returns a strictly-increasing nonce for venues that reject duplicate nonces per signer;
     * the unit is whatever nonce () returns — the base default is seconds, so a venue that does not override
     * nonce () gets a second-resolution counter that drifts ahead of wall clock under load, while venues
     * needing milliseconds override nonce () as hyperliquid does. The counter is per exchange instance,
     * so it narrows the duplicate-nonce race but does not remove it across instances or processes.
     * @returns {int} a strictly-increasing nonce in the unit returned by nonce ()
     */
    public Long incrementingNonce()
    {
        Long currentNonce = this.nonce();
        Long result = this.nextCounterAbove("lastNonce", 1L, currentNonce);
        return result;
    }

    public Object setHeaders(Object headers)
    {
        return headers;
    }

    public Object currencyId(String code)
    {
        if (java.util.Objects.equals(code, null))
        {
            return code;
        }
        Map<String, Object> currencyById = this.safeDict(this.currencies, code, null);
        if (!java.util.Objects.equals(currencyById, null))
        {
            return currencyById.get("id");
        }
        Map<String, Object> currency = this.safeCurrency(code, null);
        if (!java.util.Objects.equals(currency, null))
        {
            return currency.get("id");
        }
        return code;
    }

    public String marketId(String symbol)
    {
        Map<String, Object> market = this.market(symbol);
        if (!java.util.Objects.equals(market, null))
        {
            return this.safeString(market, "id");
        }
        return symbol;
    }

    public String symbol(Object symbol)
    {
        if (java.util.Objects.equals(symbol, null))
        {
            throw new ArgumentsRequired((this.id + " symbol() requires a symbol argument")) ;
        }
        Map<String, Object> market = this.market(symbol);
        return this.safeString(market, "symbol", symbol);
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleParamString(Object parameters, Object paramName, String defaultValue)
    {
        String value = this.safeString(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleParamString2(Object parameters, Object paramName1, Object paramName2, String defaultValue)
    {
        String value = this.safeString2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamInteger(Object parameters, Object paramName, Long defaultValue)
    {
        Long value = this.safeInteger(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamInteger2(Object parameters, Object paramName1, Object paramName2, Long defaultValue)
    {
        Long value = (Long) this.safeInteger2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamBool(Object parameters, Object paramName, Object defaultValue)
    {
        Object value = this.safeBool(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamBool2(Object parameters, Object paramName1, Object paramName2, Object defaultValue)
    {
        Object value = this.safeBool2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (!java.util.Objects.equals(value, null))
        {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object resolvePath(Object path, Object parameters)
    {
        return new ArrayList<Object>(Arrays.asList(this.implodeParams(path, parameters), this.omit(parameters, this.extractParams(path))));
    }

    public List<Object> getListFromObjectValues(Object objects, String key)
    {
        List<Map<String, Object>> newArray = this.toArray(objects);
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < newArray.size(); i++)
        {
            results.add((newArray == null || i < 0 || i >= newArray.size() || newArray.get(i) == null || key == null ? null : newArray.get(i).get(key)));
        }
        return results;
    }

    public List<Object> getListFromArrayIndex(Object rows, Long index)
    {
        List<Object> newArray = this.toArray(rows);
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < newArray.size(); i++)
        {
            results.add(this.safeString((newArray == null || i < 0 || i >= newArray.size() ? null : newArray.get(i)), index, ""));
        }
        return results;
    }

    public Object getSymbolsForMarketType(String marketType, String subType, Boolean symbolWithActiveStatus, Boolean symbolWithUnknownStatus)
    {
        List<Object> filteredMarkets = this.toArray(this.markets);
        if (!java.util.Objects.equals(marketType, null))
        {
            filteredMarkets = this.filterBy(filteredMarkets, "type", marketType);
        }
        if (!java.util.Objects.equals(subType, null))
        {
            this.checkRequiredArgument("getSymbolsForMarketType", subType, "subType", new ArrayList<Object>(Arrays.asList("linear", "inverse", "quanto")));
            filteredMarkets = this.filterBy(filteredMarkets, "subType", subType);
        }
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < filteredMarkets.size(); i++)
        {
            Map<String, Object> market = this.safeDict(filteredMarkets, i, new HashMap<String, Object>() {{}});
            Boolean active = this.safeBool(market, "active", null);
            if ((java.util.Objects.requireNonNullElse(symbolWithActiveStatus, true) && (java.util.Objects.equals(active, true))) || (java.util.Objects.requireNonNullElse(symbolWithUnknownStatus, true) && (java.util.Objects.equals(active, null))))
            {
                String symbol = this.safeString(market, "symbol");
                if (!java.util.Objects.equals(symbol, null))
                {
                    results.add(symbol);
                }
            }
        }
        return results;
    }

    public Object filterByArray(Object objects, String key, Object values, Boolean indexed)
    {
        List<Map<String, Object>> objectsValue = this.toArray(objects);
        // return all of them if no values were passed
        if ((java.util.Objects.equals(values, null)) || (java.util.Objects.equals(values, null)) || (java.util.Objects.equals(values, false)) || (java.util.Objects.equals(values, "")))
        {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (java.util.Objects.requireNonNullElse(indexed, true))
            {
                return this.indexBy(objectsValue, key);
            } else
            {
                return objectsValue;
            }
        }
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < objectsValue.size(); i++)
        {
            if (this.inArray((objectsValue == null || i < 0 || i >= objectsValue.size() || objectsValue.get(i) == null || key == null ? null : objectsValue.get(i).get(key)), values))
            {
                results.add((objectsValue == null || i < 0 || i >= objectsValue.size() ? null : objectsValue.get(i)));
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (java.util.Objects.requireNonNullElse(indexed, true))
        {
            return this.indexBy(results, key);
        }
        return results;
    }

    public Object filterOutByArray(Object objects, String key, Object values, Boolean indexed)
    {
        List<Map<String, Object>> objectsValue = this.toArray(objects);
        // return all of them if no values were passed
        if ((java.util.Objects.equals(values, null)) || (java.util.Objects.equals(values, null)) || (java.util.Objects.equals(values, false)) || (java.util.Objects.equals(values, "")))
        {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (java.util.Objects.requireNonNullElse(indexed, true))
            {
                return this.indexBy(objectsValue, key);
            } else
            {
                return objectsValue;
            }
        }
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < objectsValue.size(); i++)
        {
            if (!this.inArray((objectsValue == null || i < 0 || i >= objectsValue.size() || objectsValue.get(i) == null || key == null ? null : objectsValue.get(i).get(key)), values))
            {
                results.add((objectsValue == null || i < 0 || i >= objectsValue.size() ? null : objectsValue.get(i)));
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (java.util.Objects.requireNonNullElse(indexed, true))
        {
            return this.indexBy(results, key);
        }
        return results;
    }

    public CompletableFuture<Object> fetch2(String path, List<String> api, String method, Object parameters, Map<String, Object> config)
    {
        return BaseExchange.supplyAsync(() -> this.fetch2Core(path, api, method, parameters, config));
    }

    private Object fetch2Core(String path, List<String> api, String method, Object parameters, Map<String, Object> config)
    {

        if (this.enableRateLimit)
        {
            Object cost = this.calculateRateLimiterCost(api, java.util.Objects.requireNonNullElse(method, "GET"), path, parameters, config);
            (this.throttle(cost)).join();
        }
        Long retries = 0L;
        // implicit endpoints may pass a list body as params: keep it an untyped box
        Object requestParams = parameters;
        List<Object> retriesMaxRetriesOnFailureparamsMaxRetriesOnFailureVariable = (List<Object>) this.handleOptionIntegerAndParams(requestParams, path, "maxRetriesOnFailure", retries);
        Long retriesMaxRetriesOnFailure = (Long) ((List<Object>) retriesMaxRetriesOnFailureparamsMaxRetriesOnFailureVariable).get(0);
        var paramsMaxRetriesOnFailure = ((List<Object>) retriesMaxRetriesOnFailureparamsMaxRetriesOnFailureVariable).get(1);
        Long retryDelay = 0L;
        List<Object> retryDelayMaxRetriesOnFailureDelayparamsMaxRetriesOnFailureDelayVariable = (List<Object>) this.handleOptionIntegerAndParams(paramsMaxRetriesOnFailure, path, "maxRetriesOnFailureDelay", retryDelay);
        Long retryDelayMaxRetriesOnFailureDelay = (Long) ((List<Object>) retryDelayMaxRetriesOnFailureDelayparamsMaxRetriesOnFailureDelayVariable).get(0);
        var paramsMaxRetriesOnFailureDelay = ((List<Object>) retryDelayMaxRetriesOnFailureDelayparamsMaxRetriesOnFailureDelayVariable).get(1);
        Boolean fetchDataCacheEnabled = (this.fetchHistoryCacheSize > 0);
        for (var i = 0; ((retriesMaxRetriesOnFailure != null && i <= retriesMaxRetriesOnFailure)); i++)
        {
            Map<String, Object> fetchData = null;
            if (Boolean.TRUE.equals(fetchDataCacheEnabled))
            {
                fetchData = new HashMap<String, Object>() {{
                    put( "request", null );
                    put( "response", new HashMap<String, Object>() {{
                        put( "body", null );
                    }} );
                    put( "error", null );
                }};
            }
            try
            {
                this.setLastRestRequestTimestamp();
                Map<String, Object> request = this.sign(path, api, java.util.Objects.requireNonNullElse(method, "GET"), paramsMaxRetriesOnFailureDelay);
                if (!java.util.Objects.equals(fetchData, null))
                {
                    fetchData.put("request", request);
                }
                this.setLastRequest(request);
                Object response = (this.fetch(request.get("url"), request.get("method"), request.get("headers"), request.get("body"))).join();
                if (!java.util.Objects.equals(fetchData, null))
                {
                    Map<String, Object> responseData = new HashMap<String, Object>() {{
                        put( "body", response );
                    }};
                    fetchData.put("response", responseData);
                    this.addFetchCache(fetchData);
                }
                return response;
            } catch(Exception e)
            {
                Throwable eCause = (e instanceof java.util.concurrent.CompletionException && e.getCause() != null) ? e.getCause() : e;
                if (!java.util.Objects.equals(fetchData, null))
                {
                    fetchData.put("error", e);
                    this.addFetchCache(fetchData);
                }
                if ((eCause instanceof OperationFailed))
                {
                    if ((retriesMaxRetriesOnFailure != null && i < retriesMaxRetriesOnFailure))
                    {
                        if (this.verbose)
                        {
                            Long index = (((long) i) + 1L);
                            this.log((((((("Request failed with the error: " + String.valueOf(e)) + ", retrying ") + String.valueOf(index)) + " of ") + String.valueOf(retriesMaxRetriesOnFailure)) + "..."));
                        }
                        if ((!java.util.Objects.equals(retryDelayMaxRetriesOnFailureDelay, null)) && ((retryDelayMaxRetriesOnFailureDelay == null || retryDelayMaxRetriesOnFailureDelay != 0)))
                        {
                            (this.sleep(retryDelayMaxRetriesOnFailureDelay)).join();
                        }
                    } else
                    {
                        throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                    }
                } else
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
            }
        }
        return null;  // this line is never reached, but exists for c# value return requirement

    }

    public CompletableFuture<Object> request(String path, List<String> api, Object method, Object parameters, Map<String, Object> config)
    {
        return BaseExchange.supplyAsync(() -> this.requestCore(path, api, method, parameters, config));
    }

    private Object requestCore(String path, List<String> api, Object method, Object parameters, Map<String, Object> config)
    {

        return (this.fetch2(path, api, java.util.Objects.toString(java.util.Objects.requireNonNullElse(method, "GET"), null), parameters, config)).join();

    }

    public CompletableFuture<List<Account>> loadAccounts(Boolean reload, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.loadAccountsCore(reload, parameters)).thenApply(res -> ((List<?>) res).stream().map(Account::new).collect(Collectors.toList()));
    }

    private Object loadAccountsCore(Boolean reload, Map<String, Object> parameters)
    {

        if (java.util.Objects.requireNonNullElse(reload, false))
        {
            this.accounts = (this.fetchAccounts(parameters)).join();
        } else
        {
            if (!java.util.Objects.equals(this.accounts, null))
            {
                return this.accounts;
            } else
            {
                this.accounts = (this.fetchAccounts(parameters)).join();
            }
        }
        this.accountsById = this.indexBy(this.accounts, "id");
        return this.accounts;

    }

    public List<List<Object>> buildOHLCVC(Object trades, String timeframe, Long since, Long limit)
    {
        // given a sorted arrays of trades (recent last) and a timeframe builds an array of OHLCV candles
        // note, default limit value (2147483647) is max int32 value
        Long ms = (((long) this.parseTimeframe(java.util.Objects.requireNonNullElse(timeframe, "1m"))) * 1000L);
        List<List<Object>> ohlcvs = new ArrayList<List<Object>>();
        Integer i_timestamp = 0;
        // const open = 1;
        Integer i_high = 2;
        Integer i_low = 3;
        Integer i_close = 4;
        Integer i_volume = 5;
        Integer i_count = 6;
        Integer tradesLength = ((List<?>)trades).size();
        long oldest = Math.min(tradesLength, java.util.Objects.requireNonNullElse(limit, 2147483647L));
        Map<String, Object> options = this.safeDict(this.options, "buildOHLCVC", new HashMap<String, Object>() {{}});
        Boolean skipZeroPrices = this.safeBool(options, "skipZeroPrices", true);
        for (var i = 0; (i < oldest); i++)
        {
            Map<String, Object> trade = this.safeDict(trades, i, new HashMap<String, Object>() {{}});
            Long ts = this.safeInteger(trade, "timestamp");
            Double price = this.safeNumber(trade, "price", null);
            if ((java.util.Objects.equals(ts, null)) || (java.util.Objects.equals(price, null)))
            {
                continue;
            }
            if (((ts == null || ts < java.util.Objects.requireNonNullElse(since, 0L))))
            {
                continue;
            }
            if (java.util.Objects.equals(ts, null))
            {
                throw new ExchangeError((this.id + " buildOHLCVC() missing ts")) ;
            }
            Long openingTime = ((ms == null) ? null : (long) ((Math.floor(Double.parseDouble(String.valueOf((((double) ts) / ((double) ms)))))) * ms)); // shift to the edge of m/h/d (but not M)
            if ((openingTime == null || (!(openingTime >= (java.util.Objects.requireNonNullElse(since, 0L))))))
            {
                continue;
            }
            Integer ohlcv_length = ohlcvs.size();
            Long candle = (((long) ohlcv_length) - 1L);
            if (java.util.Objects.equals(price, null))
            {
                throw new ArgumentsRequired((this.id + " buildOHLCVC() requires a price argument")) ;
            }
            if (((Boolean.TRUE.equals(skipZeroPrices) && !((price != null && price > 0))) && !((price == null || !(price >= 0)))))
            {
                continue;
            }
            Boolean isNewCandle = (candle != null && candle == -1);
            if (!Boolean.TRUE.equals(isNewCandle))
            {
                List<Object> candleRow = this.safeList(ohlcvs, candle, null);
                Long candleTimestamp = this.safeInteger(candleRow, i_timestamp);
                if (java.util.Objects.equals(candleTimestamp, null))
                {
                    throw new ExchangeError((this.id + " buildOHLCVC() missing candle timestamp")) ;
                }
                isNewCandle = (openingTime != null && openingTime >= ((Number) this.sum(candleTimestamp, ms)).doubleValue());
            }
            if (Boolean.TRUE.equals(isNewCandle))
            {
                // moved to a new timeframe -> create a new candle from opening trade
                ohlcvs.add(new ArrayList<Object>(Arrays.asList(openingTime, price, price, price, price, trade.get("amount"), 1)));
            } else
            {
                // still processing the same timeframe -> update opening trade
                List<Object> prevCandle = this.safeList(ohlcvs, candle, null);
                Double prevHigh = this.safeNumber(prevCandle, 2, null);
                Double prevLow = this.safeNumber(prevCandle, 3, null);
                ohlcvs.get(candle.intValue()).set(i_high, Math.max((((java.util.Objects.equals(prevHigh, null)))) ? price : prevHigh, price));
                ohlcvs.get(candle.intValue()).set(i_low, Math.min((((java.util.Objects.equals(prevLow, null)))) ? price : prevLow, price));
                ohlcvs.get(candle.intValue()).set(i_close, price);
                ohlcvs.get(candle.intValue()).set(i_volume, this.sum(this.safeValue(prevCandle, i_volume), trade.get("amount")));
                ohlcvs.get(candle.intValue()).set(i_count, this.sum(this.safeValue(prevCandle, i_count), 1));
            }
        }
        return ohlcvs;
    }

    public Object parseTradingViewOHLCV(Object ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit)
    {
        List<Object> result = (List<Object>) this.convertTradingViewToOHLCV(ohlcvs, "t", "o", "h", "l", "c", "v", false);
        return this.parseOHLCVs(result, market, java.util.Objects.requireNonNullElse(timeframe, "1m"), since, limit, false);
    }

    public CompletableFuture<List<BorrowInterest>> fetchBorrowInterest(String code, String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBorrowInterest() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(BorrowInterest::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<LedgerEntry>> fetchLedger(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLedger() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(LedgerEntry::new).collect(Collectors.toList()));

    }

    public CompletableFuture<LedgerEntry> fetchLedgerEntry(String id, String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLedgerEntry() is not supported yet"))).thenApply(LedgerEntry::new);

    }

    public Object parseOrderBookBidAsk(Object bidask, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        Double price = this.safeFloat(bidask, java.util.Objects.requireNonNullElse(priceKey, 0));
        Double amount = this.safeFloat(bidask, java.util.Objects.requireNonNullElse(amountKey, 1));
        Long countOrId = this.safeInteger(bidask, java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        List<Object> bidAsk = new ArrayList<Object>(Arrays.asList(price, amount));
        if (!java.util.Objects.equals(countOrId, null))
        {
            bidAsk.add(countOrId);
        }
        return bidAsk;
    }

    public Object parseOrderBookBidAskL3(Object bidask, Object priceKey, Object amountKey, Object countOrIdKey)
    {
        Double price = this.safeFloat(bidask, java.util.Objects.requireNonNullElse(priceKey, 0));
        Double amount = this.safeFloat(bidask, java.util.Objects.requireNonNullElse(amountKey, 1));
        String countOrId = this.safeString(bidask, java.util.Objects.requireNonNullElse(countOrIdKey, 2));
        List<Object> bidAsk = new ArrayList<Object>(Arrays.asList(price, amount));
        if (!java.util.Objects.equals(countOrId, null))
        {
            bidAsk.add(countOrId);
        }
        return bidAsk;
    }

    public Map<String, Object> safeCurrency(String currencyId, Map<String, Object> currency)
    {
        if ((java.util.Objects.equals(currencyId, null)) && (!java.util.Objects.equals(currency, null)))
        {
            return (Map<String, Object>) (currency);
        }
        if ((!java.util.Objects.equals(currencyId, null)) && (!java.util.Objects.equals(this.currencies_by_id, null)) && (((Map<?, ?>)this.currencies_by_id).containsKey(currencyId)))
        {
            if (!java.util.Objects.equals((this.currencies_by_id == null || currencyId == null ? null : this.currencies_by_id.get(currencyId)), null))
            {
                return (Map<String, Object>) ((this.currencies_by_id == null || currencyId == null ? null : this.currencies_by_id.get(currencyId)));
            }
        }
        String code = currencyId;
        if (!java.util.Objects.equals(currencyId, null))
        {
            String upperId = currencyId.toUpperCase();
            code = this.commonCurrencyCode(upperId);
        }
        HashMap<String, Object> j39v3 = new HashMap<String, Object>();
        j39v3.put("id", currencyId);
        j39v3.put("code", code);
        j39v3.put("precision", null);
        return (Map<String, Object>) (this.safeCurrencyStructure(j39v3));
    }

    public Map<String, Object> safeMarket(String marketId, Map<String, Object> market, String delimiter, String marketType)
    {
        if (!java.util.Objects.equals(marketId, null))
        {
            if ((!java.util.Objects.equals(this.markets_by_id, null)) && (((Map<?, ?>)this.markets_by_id).containsKey(marketId)))
            {
                List<Map<String, Object>> markets = this.safeList(this.markets_by_id, marketId, new ArrayList<Object>(Arrays.asList()));
                Integer numMarkets = (markets == null ? 0 : ((List<?>)markets).size());
                if (java.util.Objects.equals(numMarkets, 1))
                {
                    return (Map<String, Object>) ((markets == null || 0 >= markets.size() ? null : markets.get(0)));
                } else
                {
                    if ((java.util.Objects.equals(marketType, null)) && (java.util.Objects.equals(market, null)))
                    {
                        throw new ArgumentsRequired((((this.id + " safeMarket() requires a fourth argument for ") + marketId) + " to disambiguate between different markets with the same market id")) ;
                    }
                    String marketTypeResolved = (((java.util.Objects.equals(marketType, null)))) ? this.safeString(market, "type", "") : marketType;
                    for (var i = 0; i < (markets == null ? 0 : ((List<?>)markets).size()); i++)
                    {
                        Map<String, Object> currentMarket = (markets == null || i < 0 || i >= markets.size() ? null : markets.get(i));
                        if (Boolean.TRUE.equals(this.safeBool(currentMarket, marketTypeResolved, false)))
                        {
                            return (Map<String, Object>) (currentMarket);
                        }
                    }
                }
            } else if (!java.util.Objects.equals(delimiter, null) && !java.util.Objects.equals(delimiter, ""))
            {
                List<Object> parts = new ArrayList<Object>(Arrays.asList(marketId.split(java.util.regex.Pattern.quote(delimiter))));
                Integer partsLength = parts.size();
                HashMap<String, Object> mapLiteral3 = new HashMap<String, Object>();
                mapLiteral3.put("symbol", marketId);
                mapLiteral3.put("marketId", marketId);
                Map<String, Object> result = (Map<String, Object>) this.safeMarketStructure(mapLiteral3);
                if (java.util.Objects.equals(result, null))
                {
                    throw new ExchangeError((this.id + " safeMarket() failed to build market structure")) ;
                }
                if (java.util.Objects.equals(partsLength, 2))
                {
                    String baseId = this.safeString(parts, 0);
                    String quoteId = this.safeString(parts, 1);
                    String base = this.safeCurrencyCode(baseId, null);
                    String quote = this.safeCurrencyCode(quoteId, null);
                    result.put("baseId", baseId);
                    result.put("quoteId", quoteId);
                    if (!java.util.Objects.equals(base, null))
                    {
                        result.put("base", base);
                    }
                    if (!java.util.Objects.equals(quote, null))
                    {
                        result.put("quote", quote);
                    }
                    if ((!java.util.Objects.equals(base, null)) && (!java.util.Objects.equals(quote, null)))
                    {
                        result.put("symbol", ((base + "/") + quote));
                    }
                }
                return (Map<String, Object>) (result);
            }
        }
        if (!java.util.Objects.equals(market, null))
        {
            return (Map<String, Object>) (market);
        }
        HashMap<String, Object> mapLiteral4 = new HashMap<String, Object>();
        mapLiteral4.put("symbol", marketId);
        mapLiteral4.put("marketId", marketId);
        Map<String, Object> emptyMarket = (Map<String, Object>) this.safeMarketStructure(mapLiteral4);
        if (java.util.Objects.equals(emptyMarket, null))
        {
            throw new ExchangeError((this.id + " safeMarket() failed to build market structure")) ;
        }
        return (Map<String, Object>) (emptyMarket);
    }

    public Object marketOrNull(String symbol)
    {
        if (java.util.Objects.equals(symbol, null))
        {
            return null;
        }
        return this.market(symbol);
    }


    public String oath()
    {
        if (!java.util.Objects.equals(this.twofa, null))
        {
            return totp(this.twofa);
        } else
        {
            throw new ExchangeError((this.id + " exchange.twofa has not been set for 2FA Two-Factor Authentication")) ;
        }
    }

    public CompletableFuture<Balances> fetchBalance(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBalance() is not supported yet"))).thenApply(Balances::new);

    }

    public CompletableFuture<Balances> fetchBalanceWs(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBalanceWs() is not supported yet"))).thenApply(Balances::new);

    }

    public Balances parseBalance(Map<String, Object> response)
    {
        throw new NotSupported((this.id + " parseBalance() is not supported yet")) ;
    }

    public CompletableFuture<Balances> watchBalance(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchBalance() is not supported yet"))).thenApply(Balances::new);

    }

    public CompletableFuture<Balance> fetchPartialBalance(Object part, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPartialBalanceCore(part, parameters)).thenApply(Balance::new);
    }

    private Object fetchPartialBalanceCore(Object part, Map<String, Object> parameters)
    {

        Balances balance = (this.fetchBalance(parameters)).join();
        return (balance == null || part == null ? null : balance.get(part));

    }

    public CompletableFuture<Balance> fetchFreeBalance(Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchFreeBalanceCore(parameters)).thenApply(Balance::new);
    }

    private Object fetchFreeBalanceCore(Map<String, Object> parameters)
    {

        return (this.fetchPartialBalance("free", parameters)).join();

    }

    public CompletableFuture<Balance> fetchUsedBalance(Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchUsedBalanceCore(parameters)).thenApply(Balance::new);
    }

    private Object fetchUsedBalanceCore(Map<String, Object> parameters)
    {

        return (this.fetchPartialBalance("used", parameters)).join();

    }

    public CompletableFuture<Balance> fetchTotalBalance(Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchTotalBalanceCore(parameters)).thenApply(Balance::new);
    }

    private Object fetchTotalBalanceCore(Map<String, Object> parameters)
    {

        return (this.fetchPartialBalance("total", parameters)).join();

    }

    public CompletableFuture<Status> fetchStatus(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchStatus() is not supported yet"))).thenApply(Status::new);

    }

    public CompletableFuture<Object> fetchTransactionFee(String code, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchTransactionFeeCore(code, parameters));
    }

    private Object fetchTransactionFeeCore(String code, Map<String, Object> parameters)
    {

        if (java.util.Objects.equals(this.has.get("fetchTransactionFees"), null) || java.util.Objects.equals(this.has.get("fetchTransactionFees"), false))
        {
            throw new NotSupported((this.id + " fetchTransactionFee() is not supported yet")) ;
        }
        return (this.fetchTransactionFees(new ArrayList<String>(Arrays.asList(code)), parameters)).join();

    }

    public CompletableFuture<Map<String, Object>> fetchTransactionFees(List<String> codes, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " fetchTransactionFees() is not supported yet")));

    }

    public CompletableFuture<DepositWithdrawFees> fetchDepositWithdrawFees(List<String> codes, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositWithdrawFees() is not supported yet"))).thenApply(DepositWithdrawFees::new);

    }

    public CompletableFuture<DepositWithdrawFee> fetchDepositWithdrawFee(String code, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchDepositWithdrawFeeCore(code, parameters)).thenApply(DepositWithdrawFee::new);
    }

    private Object fetchDepositWithdrawFeeCore(String code, Map<String, Object> parameters)
    {

        if (java.util.Objects.equals(this.has.get("fetchDepositWithdrawFees"), null) || java.util.Objects.equals(this.has.get("fetchDepositWithdrawFees"), false))
        {
            throw new NotSupported((this.id + " fetchDepositWithdrawFee() is not supported yet")) ;
        }
        DepositWithdrawFees fees = (this.fetchDepositWithdrawFees(new ArrayList<String>(Arrays.asList(code)), parameters)).join();
        return this.safeDict(fees, code, null);

    }

    public String getSupportedMapping(String key, Map<String, Object> mapping)
    {
        if (java.util.Objects.equals(key, null))
        {
            throw new ArgumentsRequired((this.id + " getSupportedMapping() requires a key argument")) ;
        }
        if (mapping.containsKey(key))
        {
            return this.safeString(mapping, key, key);
        } else
        {
            List<String> keys = new ArrayList<String>(mapping.keySet());
            throw new NotSupported((((((this.id + " ") + key) + " does not have a value in mapping") + ", must be one of ") + String.join(", ", (List<String>)keys))) ;
        }
    }

    public CompletableFuture<CrossBorrowRate> fetchCrossBorrowRate(String code, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchCrossBorrowRateCore(code, parameters)).thenApply(CrossBorrowRate::new);
    }

    private Object fetchCrossBorrowRateCore(String code, Map<String, Object> parameters)
    {

        (this.loadMarkets(false, new HashMap<String, Object>() {{}})).join();
        if (java.util.Objects.equals(this.has.get("fetchBorrowRates"), null) || java.util.Objects.equals(this.has.get("fetchBorrowRates"), false))
        {
            throw new NotSupported((this.id + " fetchCrossBorrowRate() is not supported yet")) ;
        }
        CrossBorrowRates borrowRates = (this.fetchCrossBorrowRates(parameters)).join();
        Map<String, Object> rate = this.safeDict(borrowRates, code, null);
        if (java.util.Objects.equals(rate, null))
        {
            throw new ExchangeError(((this.id + " fetchCrossBorrowRate() could not find the borrow rate for currency code ") + code)) ;
        }
        return rate;

    }

    public CompletableFuture<IsolatedBorrowRate> fetchIsolatedBorrowRate(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchIsolatedBorrowRateCore(symbol, parameters)).thenApply(IsolatedBorrowRate::new);
    }

    private Object fetchIsolatedBorrowRateCore(String symbol, Map<String, Object> parameters)
    {

        (this.loadMarkets(false, new HashMap<String, Object>() {{}})).join();
        if (java.util.Objects.equals(this.has.get("fetchBorrowRates"), null) || java.util.Objects.equals(this.has.get("fetchBorrowRates"), false))
        {
            throw new NotSupported((this.id + " fetchIsolatedBorrowRate() is not supported yet")) ;
        }
        IsolatedBorrowRates borrowRates = (this.fetchIsolatedBorrowRates(parameters)).join();
        Map<String, Object> rate = this.safeDict(borrowRates, symbol, null);
        if (java.util.Objects.equals(rate, null))
        {
            throw new ExchangeError(((this.id + " fetchIsolatedBorrowRate() could not find the borrow rate for market symbol ") + symbol)) ;
        }
        return rate;

    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object requireValue(Object value, String message)
    {
        if (java.util.Objects.equals(value, null))
        {
            String errorMessage = (((!java.util.Objects.equals(message, null)))) ? message : "value is required";
            throw new ArgumentsRequired(((this.id + " ") + errorMessage)) ;
        }
        return value;
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleOptionAndParams(Object parameters, Object methodName, Object optionName, Object defaultValue)
    {
        // This method can be used to obtain method specific properties, i.e: this.handleOptionAndParams (params, 'fetchPosition', 'marginMode', 'isolated')
        String defaultOptionName = ("default" + this.capitalize(optionName)); // we also need to check the 'defaultXyzWhatever'
        // check if params contain the key
        Object value = this.safeValue2(parameters, optionName, defaultOptionName);
        if (!java.util.Objects.equals(value, null))
        {
            Object paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(optionName, defaultOptionName)));
            return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
        } else
        {
            // handle routed methods like "watchTrades > watchTradesForSymbols" (or "watchTicker > watchTickers")
            List<Object> callerMethodNameparamsCallerMethodNameVariable = (List<Object>) this.handleParamString(parameters, "callerMethodName", java.util.Objects.toString(methodName, null));
            String callerMethodName = (String) ((List<Object>) callerMethodNameparamsCallerMethodNameVariable).get(0);
            var paramsCallerMethodName = ((List<Object>) callerMethodNameparamsCallerMethodNameVariable).get(1);
            // check if exchange has properties for this method
            Map<String, Object> exchangeWideMethodOptions = this.safeDict(this.options, callerMethodName, null);
            if (!java.util.Objects.equals(exchangeWideMethodOptions, null))
            {
                // check if the option is defined inside this method's props
                value = this.safeValue2(exchangeWideMethodOptions, optionName, defaultOptionName);
            }
            if (java.util.Objects.equals(value, null))
            {
                // if it's still undefined, check if global exchange-wide option exists
                value = this.safeValue2(this.options, optionName, defaultOptionName);
            }
            // if it's still undefined, use the default value
            if (java.util.Objects.equals(value, null))
            {
                value = defaultValue;
            }
            return new ArrayList<Object>(Arrays.asList(value, paramsCallerMethodName));
        }
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleOptionAndParams2(Object parameters, Object methodName1, Object optionName1, Object optionName2, Object defaultValue)
    {
        List<Object> valueparamsOption1Variable = (List<Object>) this.handleOptionAndParams(parameters, methodName1, optionName1, null);
        var value = ((List<Object>) valueparamsOption1Variable).get(0);
        var paramsOption1 = ((List<Object>) valueparamsOption1Variable).get(1);
        if (!java.util.Objects.equals(value, null))
        {
            // omit optionName2 too from params
            Object paramsOmitted = this.omit(paramsOption1, optionName2);
            return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
        }
        // if still undefined, try optionName2
        return this.handleOptionAndParams(paramsOption1, methodName1, optionName2, defaultValue);
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleOptionIntegerAndParams(Object parameters, String methodName, Object optionName, Long defaultValue)
    {
        // handleOptionAndParams read as an integer; the statically typed ports throw on another type
        List<Object> valuenewParamsVariable = (List<Object>) this.handleOptionAndParams(parameters, methodName, optionName, defaultValue);
        var value = ((List<Object>) valuenewParamsVariable).get(0);
        var newParams = ((List<Object>) valuenewParamsVariable).get(1);
        return new ArrayList<Object>(Arrays.asList(this.checkOptionInteger(methodName, optionName, value), newParams));
    }

    /* eslint-disable no-unused-vars */
    /* eslint-enable no-unused-vars */
    public Object handleOptionIntegerAndParams2(Object parameters, Object methodName, Object optionName1, Object optionName2, Long defaultValue)
    {
        List<Object> valuenewParamsVariable = (List<Object>) this.handleOptionAndParams2(parameters, methodName, optionName1, optionName2, defaultValue);
        var value = ((List<Object>) valuenewParamsVariable).get(0);
        var newParams = ((List<Object>) valuenewParamsVariable).get(1);
        return new ArrayList<Object>(Arrays.asList(this.checkOptionInteger((String) (methodName), optionName1, value), newParams));
    }

    public Object handleOption(Object methodName, Object optionName, Object defaultValue)
    {
        List<Object> res = (List<Object>) this.handleOptionAndParams(new HashMap<String, Object>() {{}}, methodName, optionName, defaultValue);
        return this.safeValue(res, 0);
    }






    public String findBroadlyMatchedKey(Map<String, Object> broad, String errorString)
    {
        // a helper for matching error strings exactly vs broadly
        Map<String, Object> broadDict = this.extend(new HashMap<String, Object>() {{}}, broad);
        List<String> keys = new ArrayList<String>(broadDict.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            if (!java.util.Objects.equals(errorString, null))
            {
                if (errorString.indexOf(key) >= 0)
                {
                    return key;
                }
            }
        }
        return null;
    }

    public Boolean handleErrors(Long code, String reason, String url, String method, Map<String, Object> headers, String body, Object response, Map<String, Object> requestHeaders, String requestBody)
    {
        // it is a stub method that must be overrided in the derived exchange classes
        // throw new NotSupported (this.id + ' handleErrors() not implemented yet');
        return null;
    }

    public Object calculateRateLimiterCost(List<String> api, String method, String path, Object parameters, Map<String, Object> config)
    {
        return this.safeValue(config, "cost", 1);
    }

    public CompletableFuture<Tickers> fetchSpotTickers(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchSpotTickers() is not supported yet"))).thenApply(Tickers::new);

    }

    public CompletableFuture<Tickers> fetchContractTickers(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractTickers() is not supported yet"))).thenApply(Tickers::new);

    }

    public CompletableFuture<OrderBooks> fetchOrderBooks(List<String> symbols, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderBooks() is not supported yet"))).thenApply(OrderBooks::new);

    }

    public CompletableFuture<Object> unWatchTickers(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTickers() is not supported yet")));

    }

    public CompletableFuture<Object> unWatchFundingRate(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchFundingRate() is not supported yet")));

    }

    public CompletableFuture<Order> createTwapOrder(String symbol, String side, Object amount, Object duration, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " createTwapOrder() is not supported yet"))).thenApply(Order::new);

    }

    public CompletableFuture<Conversion> createConvertTrade(String id, String fromCode, String toCode, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " createConvertTrade() is not supported yet"))).thenApply(Conversion::new);

    }

    public CompletableFuture<Conversion> fetchConvertTrade(String id, String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertTrade() is not supported yet"))).thenApply(Conversion::new);

    }

    public CompletableFuture<List<Conversion>> fetchConvertTradeHistory(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertTradeHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Conversion::new).collect(Collectors.toList()));

    }

    public CompletableFuture<PositionModeInfo> fetchPositionMode(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionMode() is not supported yet"))).thenApply(PositionModeInfo::new);

    }

    public CompletableFuture<ADL> fetchADLRank(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchADLRank() is not supported yet"))).thenApply(ADL::new);

    }

    public CompletableFuture<List<ADL>> fetchPositionsADLRank(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsADLRank() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(ADL::new).collect(Collectors.toList()));

    }

    public CompletableFuture<ADL> fetchPositionADLRank(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPositionADLRankCore(symbol, parameters)).thenApply(ADL::new);
    }

    private Object fetchPositionADLRankCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchPositionsADLRank"), null) && !java.util.Objects.equals(this.has.get("fetchPositionsADLRank"), false))
        {
            (this.loadMarkets(false, new HashMap<String, Object>() {{}})).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) market.get("symbol");
            List<ADL> ranks = (this.fetchPositionsADLRank(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join();
            Map<String, Object> rank = this.safeDict(ranks, 0, null);
            if (java.util.Objects.equals(rank, null))
            {
                throw new NullResponse(((this.id + " fetchPositionsADLRank() could not find a rank for ") + symbolResolved)) ;
            } else
            {
                return rank;
            }
        } else
        {
            throw new NotSupported((this.id + " fetchPositionsADLRank() is not supported yet")) ;
        }

    }

    public Map<String, Object> setTakeProfitAndStopLossParams(String symbol, String type, String side, Object amount, Object price, Object takeProfit, Object stopLoss, Map<String, Object> parameters)
    {
        if ((java.util.Objects.equals(takeProfit, null)) && (java.util.Objects.equals(stopLoss, null)))
        {
            throw new ArgumentsRequired((this.id + " createOrderWithTakeProfitAndStopLoss() requires either a takeProfit or stopLoss argument")) ;
        }
        String takeProfitType = this.safeString(parameters, "takeProfitType");
        String takeProfitPriceType = this.safeString(parameters, "takeProfitPriceType");
        String takeProfitLimitPrice = this.safeString(parameters, "takeProfitLimitPrice");
        String takeProfitAmount = this.safeString(parameters, "takeProfitAmount");
        String stopLossType = this.safeString(parameters, "stopLossType");
        String stopLossPriceType = this.safeString(parameters, "stopLossPriceType");
        String stopLossLimitPrice = this.safeString(parameters, "stopLossLimitPrice");
        String stopLossAmount = this.safeString(parameters, "stopLossAmount");
        if (!java.util.Objects.equals(takeProfit, null))
        {
            Map<String, Object> takeProfitRequest = new HashMap<String, Object>();
            takeProfitRequest.put("triggerPrice", takeProfit);
            if (!java.util.Objects.equals(takeProfitType, null))
            {
                takeProfitRequest.put("type", takeProfitType);
            }
            if (!java.util.Objects.equals(takeProfitPriceType, null))
            {
                takeProfitRequest.put("priceType", takeProfitPriceType);
            }
            if (!java.util.Objects.equals(takeProfitLimitPrice, null))
            {
                takeProfitRequest.put("price", BaseExchange.this.parseToNumeric(takeProfitLimitPrice));
            }
            if (!java.util.Objects.equals(takeProfitAmount, null))
            {
                takeProfitRequest.put("amount", BaseExchange.this.parseToNumeric(takeProfitAmount));
            }
            parameters.put("takeProfit", takeProfitRequest);
        }
        if (!java.util.Objects.equals(stopLoss, null))
        {
            Map<String, Object> stopLossRequest = new HashMap<String, Object>();
            stopLossRequest.put("triggerPrice", stopLoss);
            if (!java.util.Objects.equals(stopLossType, null))
            {
                stopLossRequest.put("type", stopLossType);
            }
            if (!java.util.Objects.equals(stopLossPriceType, null))
            {
                stopLossRequest.put("priceType", stopLossPriceType);
            }
            if (!java.util.Objects.equals(stopLossLimitPrice, null))
            {
                stopLossRequest.put("price", BaseExchange.this.parseToNumeric(stopLossLimitPrice));
            }
            if (!java.util.Objects.equals(stopLossAmount, null))
            {
                stopLossRequest.put("amount", BaseExchange.this.parseToNumeric(stopLossAmount));
            }
            parameters.put("stopLoss", stopLossRequest);
        }
        Map<String, Object> paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList("takeProfitType", "takeProfitPriceType", "takeProfitLimitPrice", "takeProfitAmount", "stopLossType", "stopLossPriceType", "stopLossLimitPrice", "stopLossAmount")));
        return paramsOmitted;
    }

    public CompletableFuture<List<Order>> createSpotOrders(List<?> orders, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " createSpotOrders() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Order>> createContractOrders(List<?> orders, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " createContractOrders() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Order> cancelSpotOrder(String id, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelSpotOrder() is not supported yet"))).thenApply(Order::new);

    }

    public CompletableFuture<Order> cancelContractOrder(String id, String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelContractOrder() is not supported yet"))).thenApply(Order::new);

    }

    public CompletableFuture<List<Order>> cancelAllSpotOrders(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllSpotOrders() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Order>> cancelAllContractOrders(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllContractOrders() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Map<String, Object>> cancelAllOrdersAfter(Long timeout, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " cancelAllOrdersAfter() is not supported yet")));

    }

    public CompletableFuture<List<Order>> cancelOrdersForSymbols(List<?> orders, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrdersForSymbols() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Liquidation>> fetchMyLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMyLiquidations() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Liquidation>> fetchLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLiquidations() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Liquidation::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Greeks> fetchGreeks(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchGreeks() is not supported yet"))).thenApply(Greeks::new);

    }

    public CompletableFuture<io.github.ccxt.types.AllGreeks> fetchAllGreeks(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchAllGreeks() is not supported yet"))).thenApply(io.github.ccxt.types.AllGreeks::new);

    }

    public CompletableFuture<OptionChain> fetchOptionChain(String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOptionChain() is not supported yet"))).thenApply(OptionChain::new);

    }

    public CompletableFuture<Option> fetchOption(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOption() is not supported yet"))).thenApply(Option::new);

    }

    public CompletableFuture<Conversion> fetchConvertQuote(String fromCode, String toCode, Double amount, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertQuote() is not supported yet"))).thenApply(Conversion::new);

    }

    public CompletableFuture<List<Transaction>> fetchDepositsWithdrawals(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositsWithdrawals() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Transaction>> fetchDeposits(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDeposits() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Transaction>> fetchWithdrawals(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchWithdrawals() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Transaction>> fetchDepositsWs(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositsWs() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<Transaction>> fetchWithdrawalsWs(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchWithdrawalsWs() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<FundingRateHistory>> fetchFundingRateHistory(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingRateHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(FundingRateHistory::new).collect(Collectors.toList()));

    }

    public CompletableFuture<List<FundingHistory>> fetchFundingHistory(String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingHistory() is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(FundingHistory::new).collect(Collectors.toList()));

    }

    public Map<String, Object> parseLastPrice(Map<String, Object> price, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseLastPrice() is not supported yet")) ;
    }

    public CompletableFuture<DepositAddress> fetchDepositAddress(String code, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchDepositAddressCore(code, parameters)).thenApply(DepositAddress::new);
    }

    private Object fetchDepositAddressCore(String code, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchDepositAddresses"), null) && !java.util.Objects.equals(this.has.get("fetchDepositAddresses"), false))
        {
            List<DepositAddress> depositAddressesList = (this.fetchDepositAddresses(new ArrayList<String>(Arrays.asList(code)), parameters)).join();
            Map<String,Object> depositAddresses = this.indexBy(depositAddressesList, "currency");
            if (java.util.Objects.equals(this.safeDict(depositAddresses, code, null), null))
            {
                throw new InvalidAddress((((this.id + " fetchDepositAddress() could not find a deposit address for ") + code) + ", make sure you have created a corresponding deposit address in your wallet on the exchange website")) ;
            }
            return this.safeDict(depositAddresses, code, null);
        } else if (!java.util.Objects.equals(this.has.get("fetchDepositAddressesByNetwork"), null) && !java.util.Objects.equals(this.has.get("fetchDepositAddressesByNetwork"), false))
        {
            String network = this.safeString(parameters, "network");
            Map<String, Object> paramsOmitted = this.omit(parameters, "network");
            Map<String, Object> addressStructures = (this.fetchDepositAddressesByNetwork(code, paramsOmitted)).join();
            if (!java.util.Objects.equals(network, null))
            {
                return this.safeDict(addressStructures, network, null);
            } else
            {
                List<String> keys = new ArrayList<String>(addressStructures.keySet());
                String key = (keys == null || 0 >= keys.size() ? null : keys.get(0));
                return this.safeDict(addressStructures, key, null);
            }
        } else
        {
            throw new NotSupported((this.id + " fetchDepositAddress() is not supported yet")) ;
        }

    }

    public CompletableFuture<DepositAddress> fetchContractDepositAddress(String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractDepositAddress() is not supported yet"))).thenApply(DepositAddress::new);

    }

    public Map<String, Object> account()
    {
        return new HashMap<String, Object>() {{
            put( "free", null );
            put( "used", null );
            put( "total", null );
        }};
    }

    /**
     * @ignore
     * @method
     * @description merges a per-market (isolated margin) account into a flat code-keyed balance dict, summing string fields when the code recurs across markets
     * @param {object} result the code-keyed balance dict being built
     * @param {string} code unified currency code
     * @param {object} account a balance account with string free/used/total/debt
     * @returns {object} result — callers MUST reassign the return value to their own result: PHP arrays are passed by value, so the mutation is not visible through the argument
     */
    public Object mergeBalanceAccount(Map<String, Object> result, String code, Map<String, Object> account)
    {
        if (!(result.containsKey(code)))
        {
            result.put((String)code, account);
            return result;
        }
        List<String> fields = new ArrayList<String>(Arrays.asList("free", "used", "total", "debt"));
        Map<String, Object> merged = new HashMap<String, Object>() {{}};
        for (var i = 0; i < fields.size(); i++)
        {
            String field = (String) (fields == null || i < 0 || i >= fields.size() ? null : fields.get(i));
            String current = this.safeString((result == null || code == null ? null : result.get(code)), field);
            String incoming = this.safeString(account, field);
            if (java.util.Objects.equals(current, null))
            {
                merged.put(field, incoming);
            } else if (!java.util.Objects.equals(incoming, null))
            {
                merged.put(field, Precise.stringAdd(current, incoming));
            }
        }
        Map<String, Object> mergedAccount = this.extend((result == null || code == null ? null : result.get(code)), merged);
        result.put((String)code, mergedAccount);
        return result;
    }

    public String commonCurrencyCode(Object code)
    {
        if (!this.substituteCommonCurrencyCodes)
        {
            return (String) code;
        }
        return this.safeString(this.commonCurrencies, code, code);
    }

    public Map<String, Object> currency(String code)
    {
        if (java.util.Objects.equals(code, null))
        {
            throw new ArgumentsRequired((this.id + " currency() requires a code argument")) ;
        }
        List<String> keys = (this.currencies == null ? new ArrayList<String>() : new ArrayList<String>(this.currencies.keySet()));
        Integer numCurrencies = keys.size();
        if (java.util.Objects.equals(numCurrencies, 0))
        {
            throw new ExchangeError((this.id + " currencies not loaded")) ;
        }
        Map<String, Object> currencies = this.currencies;
        Map<String, Object> currenciesById = this.currencies_by_id;
        if (currencies.containsKey(code))
        {
            return (Map<String, Object>) ((currencies == null || code == null ? null : currencies.get(code)));
        } else if ((!java.util.Objects.equals(currenciesById, null)) && (currenciesById.containsKey(code)))
        {
            return (Map<String, Object>) ((currenciesById == null || code == null ? null : currenciesById.get(code)));
        }
        throw new ExchangeError(((this.id + " does not have currency code ") + code)) ;
    }

    public Map<String, Object> market(Object symbol)
    {
        if (java.util.Objects.equals(symbol, null))
        {
            throw new ArgumentsRequired((this.id + " market() requires a symbol argument")) ;
        }
        Map<String, Object> markets = this.markets;
        if (java.util.Objects.equals(markets, null))
        {
            throw new ExchangeError((this.id + " markets not loaded")) ;
        }
        Map<String, Object> marketsById = this.markets_by_id;
        if (markets.containsKey(symbol))
        {
            return (Map<String, Object>) ((markets == null || symbol == null ? null : markets.get(symbol)));
        } else if ((!java.util.Objects.equals(marketsById, null)) && (marketsById.containsKey(symbol)))
        {
            Object marketsList = (marketsById == null || symbol == null ? null : marketsById.get(symbol));
            String defaultType = this.safeString2(this.options, "defaultType", "defaultSubType", "spot");
            for (var i = 0; i < ((List<?>)marketsList).size(); i++)
            {
                Object market = (marketsList == null || i < 0 || i >= ((List<?>)marketsList).size() ? null : ((List<?>)marketsList).get(i));
                if (Boolean.TRUE.equals(this.safeBool(market, defaultType, false)))
                {
                    return (Map<String, Object>) (market);
                }
            }
            return (Map<String, Object>) ((marketsList == null || 0 >= ((List<?>)marketsList).size() ? null : ((List<?>)marketsList).get(0)));
        } else if ((((String)symbol).endsWith("-C")) || (((String)symbol).endsWith("-P")) || (((String)symbol).startsWith("C-")) || (((String)symbol).startsWith("P-")))
        {
            return (Map<String, Object>) (this.createExpiredOptionMarket(symbol));
        }
        throw new BadSymbol(((this.id + " does not have market symbol ") + symbol)) ;
    }

    public MarketInterface createExpiredOptionMarket(Object symbol)
    {
        throw new NotSupported((this.id + " createExpiredOptionMarket () is not supported yet")) ;
    }

    public Boolean isLeveragedCurrency(String currencyCode, Boolean checkBaseCoin, Object existingCurrencies)
    {
        List<String> leverageSuffixes = new ArrayList<String>(Arrays.asList("2L", "2S", "3L", "3S", "4L", "4S", "5L", "5S", "UP", "DOWN", "BULL", "BEAR"));
        for (var i = 0; i < leverageSuffixes.size(); i++)
        {
            String leverageSuffix = (String) (leverageSuffixes == null || i < 0 || i >= leverageSuffixes.size() ? null : leverageSuffixes.get(i));
            Boolean endsWithSuffix = currencyCode.endsWith(leverageSuffix);
            if (Boolean.TRUE.equals(endsWithSuffix))
            {
                if (!java.util.Objects.requireNonNullElse(checkBaseCoin, false))
                {
                    return true;
                } else
                {
                    // check if base currency is inside dict
                    String baseCurrencyCode = (currencyCode == null ? null : currencyCode.replaceFirst(java.util.regex.Pattern.quote(java.util.Objects.toString(leverageSuffix, "")), ""));
                    if ((!java.util.Objects.equals(existingCurrencies, null)) && (((Map<?, ?>)existingCurrencies).containsKey(baseCurrencyCode)))
                    {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    public String costToPrecision(Object symbol, Object cost)
    {
        if (java.util.Objects.equals(cost, null))
        {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        return this.decimalToPrecision(cost, TRUNCATE, this.safeString2(market.get("precision"), "cost", "price"), this.precisionMode, this.paddingMode);
    }

    public String priceToPrecision(Object symbol, Object price)
    {
        if (java.util.Objects.equals(price, null))
        {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        String marketSymbol = this.safeString(market, "symbol", "");
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>() {{}});
        String result = this.decimalToPrecision(price, ROUND, precision.get("price"), this.precisionMode, this.paddingMode);
        if (java.util.Objects.equals(result, "0"))
        {
            String pricePrecision = this.numberToString(precision.get("price"));
            if (java.util.Objects.equals(pricePrecision, null))
            {
                throw new BadSymbol((((this.id + " priceToPrecision() market ") + marketSymbol) + " has no price precision")) ;
            }
            throw new InvalidOrder(((((this.id + " price of ") + marketSymbol) + " must be greater than minimum price precision of ") + pricePrecision)) ;
        }
        return result;
    }

    public String amountToPrecision(Object symbol, Object amount)
    {
        if (java.util.Objects.equals(amount, null))
        {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        String marketSymbol = this.safeString(market, "symbol", "");
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>() {{}});
        String result = this.decimalToPrecision(amount, TRUNCATE, precision.get("amount"), this.precisionMode, this.paddingMode);
        if (java.util.Objects.equals(result, "0"))
        {
            String amountPrecision = this.numberToString(precision.get("amount"));
            if (java.util.Objects.equals(amountPrecision, null))
            {
                throw new BadSymbol((((this.id + " amountToPrecision() market ") + marketSymbol) + " has no amount precision")) ;
            }
            throw new InvalidOrder(((((this.id + " amount of ") + marketSymbol) + " must be greater than minimum amount precision of ") + amountPrecision)) ;
        }
        return result;
    }

    public String feeToPrecision(String symbol, Object fee)
    {
        if (java.util.Objects.equals(fee, null))
        {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>() {{}});
        return this.decimalToPrecision(fee, ROUND, precision.get("price"), this.precisionMode, this.paddingMode);
    }

    public Object currencyToPrecision(String code, Object fee, String networkCode)
    {
        if (java.util.Objects.equals(code, null))
        {
            throw new ArgumentsRequired((this.id + " currencyToPrecision() requires a code argument")) ;
        }
        Object currency = (this.currencies == null || code == null ? null : this.currencies.get(code));
        Double precision = this.safeNumber(currency, "precision", null);
        if (!java.util.Objects.equals(networkCode, null))
        {
            Map<String, Object> networks = this.safeDict(currency, "networks", new HashMap<String, Object>() {{}});
            Map<String, Object> networkItem = this.safeDict(networks, networkCode, new HashMap<String, Object>() {{}});
            precision = this.safeNumber(networkItem, "precision", precision);
        }
        if (java.util.Objects.equals(precision, null))
        {
            return this.forceString(fee);
        } else
        {
            Long roundingMode = this.safeInteger(this.options, "currencyToPrecisionRoundingMode", ROUND);
            return this.decimalToPrecision(fee, roundingMode, precision, this.precisionMode, this.paddingMode);
        }
    }

    public Object forceString(Object value)
    {
        if (!(value instanceof String))
        {
            return this.numberToString(value);
        }
        return value;
    }

    public Boolean isTickPrecision()
    {
        return (this.precisionMode == TICK_SIZE);
    }

    public Boolean isSignificantPrecision()
    {
        return (this.precisionMode == SIGNIFICANT_DIGITS);
    }

    public Double safeNumber(Object obj, Object key, Object defaultNumber)
    {
        String value = this.safeString(obj, key);
        return this.parseNumber(value, defaultNumber);
    }

    public Double safeNumberN(Object obj, Object arr, Object defaultNumber)
    {
        String value = this.safeStringN(obj, arr);
        return this.parseNumber(value, defaultNumber);
    }

    public String parsePrecision(Object precision)
    {
        /**
         * @ignore
         * @method
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (java.util.Objects.equals(precision, null))
        {
            return null;
        }
        Long precisionNumber = Long.parseLong(((String)precision));
        if (java.util.Objects.equals(precisionNumber, null))
        {
            return null;
        }
        if ((precisionNumber != null && precisionNumber == 0))
        {
            return "1";
        }
        if ((precisionNumber != null && precisionNumber > 0))
        {
            String parsedPrecision = "0.";
            for (var i = 0; i < (precisionNumber - 1L); i++)
            {
                parsedPrecision = (parsedPrecision + "0");
            }
            return (parsedPrecision + "1");
        } else
        {
            String parsedPrecision = "1";
            for (var i = 0; i < (-1 - precisionNumber); i++)
            {
                parsedPrecision = (parsedPrecision + "0");
            }
            return (parsedPrecision + "0");
        }
    }

    public String integerPrecisionToAmount(String precision)
    {
        /**
         * @ignore
         * @method
         * @description handles positive & negative numbers too. parsePrecision() does not handle negative numbers, but this method handles
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (java.util.Objects.equals(precision, null))
        {
            return null;
        }
        if (Precise.stringGe(precision, "0"))
        {
            return this.parsePrecision(precision);
        } else
        {
            String positivePrecisionString = Precise.stringAbs(precision);
            if (java.util.Objects.equals(positivePrecisionString, null))
            {
                return null;
            }
            Long positivePrecision = Long.parseLong(positivePrecisionString);
            if (java.util.Objects.equals(positivePrecision, null))
            {
                return null;
            }
            String parsedPrecision = "1";
            for (var i = 0; i < (positivePrecision - 1L); i++)
            {
                parsedPrecision = (parsedPrecision + "0");
            }
            return (parsedPrecision + "0");
        }
    }

    public CompletableFuture<Object> loadTimeDifference(Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.loadTimeDifferenceCore(parameters));
    }

    private Object loadTimeDifferenceCore(Map<String, Object> parameters)
    {

        Long serverTime = (this.fetchTime(parameters)).join();
        Long after = this.milliseconds();
        if (java.util.Objects.equals(serverTime, null))
        {
            throw new ExchangeError((this.id + " loadTimeDifference() missing serverTime")) ;
        }
        this.options.put("timeDifference", (after - serverTime));
        return this.parseToInt(this.options.get("timeDifference"));

    }

    public String implodeHostname(Object url)
    {
        return this.implodeParams(url, new HashMap<String, Object>() {{
            put( "hostname", BaseExchange.this.hostname );
        }});
    }

    public CompletableFuture<List<LeverageTier>> fetchMarketLeverageTiers(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchMarketLeverageTiersCore(symbol, parameters)).thenApply(res -> ((List<?>) res).stream().map(LeverageTier::new).collect(Collectors.toList()));
    }

    private Object fetchMarketLeverageTiersCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchLeverageTiers"), null) && !java.util.Objects.equals(this.has.get("fetchLeverageTiers"), false))
        {
            Map<String, Object> market = this.market(symbol);
            if (!Boolean.TRUE.equals(this.safeBool(market, "contract", false)))
            {
                throw new BadSymbol((this.id + " fetchMarketLeverageTiers() supports contract markets only")) ;
            }
            LeverageTiers tiers = (this.fetchLeverageTiers(new ArrayList<String>(Arrays.asList(symbol)), new HashMap<String, Object>() {{}})).join();
            List<Object> marketTiers = this.safeList(tiers, symbol, null);
            return marketTiers;
        } else
        {
            throw new NotSupported((this.id + " fetchMarketLeverageTiers() is not supported yet")) ;
        }

    }

    public CompletableFuture<Map<String, Object>> createSubAccount(String name, Map<String, Object> parameters)
    {

        return CompletableFuture.<Map<String, Object>>failedFuture(new NotSupported((this.id + " createSubAccount() is not supported yet")));

    }

    public String safeCurrencyCode(String currencyId, Map<String, Object> currency)
    {
        Map<String, Object> currencyResolved = this.safeCurrency(currencyId, currency);
        return this.safeString(currencyResolved, "code");
    }

    public List<Object> filterBySymbolSinceLimit(Object array, String symbol, Long since, Long limit, Boolean tail)
    {
        return this.filterByValueSinceLimit(array, "symbol", symbol, since, limit, "timestamp", java.util.Objects.requireNonNullElse(tail, false));
    }

    public List<Object> filterByCurrencySinceLimit(Object array, String code, Long since, Long limit, Boolean tail)
    {
        return this.filterByValueSinceLimit(array, "currency", code, since, limit, "timestamp", java.util.Objects.requireNonNullElse(tail, false));
    }

    public List<Object> filterBySymbolsSinceLimit(Object array, List<String> symbols, Long since, Long limit, Boolean tail)
    {
        List<Object> result = (List<Object>) this.filterByArray(array, "symbol", symbols, false);
        return this.filterBySinceLimit(result, since, limit, "timestamp", java.util.Objects.requireNonNullElse(tail, false));
    }

    public Object parseLastPrices(Object pricesData, List<String> symbols, Map<String, Object> parameters)
    {
        //
        // the value of tickers is either a dict or a list
        //
        // dict
        //
        //     {
        //         'marketId1': { ... },
        //         'marketId2': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'market': 'marketId1', ... },
        //         { 'market': 'marketId2', ... },
        //         ...
        //     ]
        //
        if ((pricesData instanceof List))
        {
            return this.parseLastPricesList(pricesData, symbols, parameters);
        }
        return this.parseLastPricesDict((Map<String, Object>) (pricesData), symbols, parameters);
    }

    public Object parseLastPricesList(Object pricesData, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)pricesData).size(); i++)
        {
            results.add(this.extend(this.parseLastPrice(this.extend(new HashMap<String, Object>() {{}}, (pricesData == null || i < 0 || i >= ((List<?>)pricesData).size() ? null : ((List<?>)pricesData).get(i))), null), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Object parseLastPricesDict(Map<String, Object> pricesData, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> pricesDict = this.extend(new HashMap<String, Object>() {{}}, pricesData);
        List<String> marketIds = new ArrayList<String>(pricesDict.keySet());
        for (var i = 0; i < marketIds.size(); i++)
        {
            String marketId = (marketIds == null || i < 0 || i >= marketIds.size() ? null : marketIds.get(i));
            Map<String, Object> market = this.safeMarket(marketId, null, null, null);
            results.add(this.extend(this.parseLastPrice(this.extend(new HashMap<String, Object>() {{}}, (pricesDict == null || marketId == null ? null : pricesDict.get(marketId))), market), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Map<String, Object> parseTickers(Object tickers, List<String> symbols, Map<String, Object> parameters)
    {
        //
        // the value of tickers is either a dict or a list
        //
        //
        // dict
        //
        //     {
        //         'marketId1': { ... },
        //         'marketId2': { ... },
        //         'marketId3': { ... },
        //         ...
        //     }
        //
        // list
        //
        //     [
        //         { 'market': 'marketId1', ... },
        //         { 'market': 'marketId2', ... },
        //         { 'market': 'marketId3', ... },
        //         ...
        //     ]
        //
        if ((tickers instanceof List))
        {
            return (Map<String, Object>) (this.parseTickersList(tickers, symbols, parameters));
        }
        return (Map<String, Object>) (this.parseTickersDict((Map<String, Object>) (tickers), symbols, parameters));
    }

    public Object parseTickersList(Object tickers, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        List<Object> tickersArray = this.toArray(tickers);
        for (var i = 0; i < tickersArray.size(); i++)
        {
            Map<String, Object> ticker = this.extend(this.parseTicker(this.safeDict(tickersArray, i, new HashMap<String, Object>() {{}}), null), parameters);
            results.add(ticker);
        }
        return this.filterByArrayTickers(results, "symbol", this.marketSymbols(symbols, null, true, false, false));
    }

    public Object parseTickersDict(Map<String, Object> tickers, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> tickersDict = this.extend(new HashMap<String, Object>() {{}}, tickers);
        List<String> marketIds = new ArrayList<String>(tickersDict.keySet());
        for (var i = 0; i < marketIds.size(); i++)
        {
            String marketId = (marketIds == null || i < 0 || i >= marketIds.size() ? null : marketIds.get(i));
            Map<String, Object> market = this.safeMarket(marketId, null, null, null);
            Map<String, Object> rawTicker = this.safeDict(tickersDict, marketId, new HashMap<String, Object>() {{}});
            Map<String, Object> ticker = this.extend(this.parseTicker(rawTicker, market), parameters);
            results.add(ticker);
        }
        return this.filterByArrayTickers(results, "symbol", this.marketSymbols(symbols, null, true, false, false));
    }

    public List<Object> parseDepositAddresses(List<Object> addresses, List<String> codes, Boolean indexed, Map<String, Object> parameters)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < addresses.size(); i++)
        {
            Map<String, Object> address = this.extend(this.parseDepositAddress(this.safeDict(addresses, i, new HashMap<String, Object>() {{}}), null), parameters);
            if ((java.util.Objects.equals(codes, null)) || (this.inArray(this.safeString(address, "currency"), codes)))
            {
                result.add(address);
            }
        }
        if (java.util.Objects.requireNonNullElse(indexed, true))
        {
            result = this.toArray(this.filterByArray(result, "currency", null, java.util.Objects.requireNonNullElse(indexed, true)));
        }
        return result;
    }

    public List<Object> parseBorrowInterests(Object response, Map<String, Object> market)
    {
        List<Object> interests = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            Map<String, Object> row = this.safeDict(response, i, new HashMap<String, Object>() {{}});
            interests.add(this.parseBorrowInterest(row, market));
        }
        return interests;
    }

    public Map<String, Object> parseBorrowRate(Object info, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseBorrowRate() is not supported yet")) ;
    }

    public Object parseBorrowRateHistory(List<Object> response, String code, Long since, Long limit)
    {
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < response.size(); i++)
        {
            result.add(this.parseBorrowRate(this.safeDict(response, i, null), null));
        }
        List<Object> sorted = this.sortBy(result, "timestamp");
        return this.filterByCurrencySinceLimit(sorted, code, since, limit, false);
    }

    public Map<String, Object> parseIsolatedBorrowRates(Object info)
    {
        Map<String, Object> result = new HashMap<String, Object>() {{}};
        for (var i = 0; i < ((List<?>)info).size(); i++)
        {
            Map<String, Object> item = this.safeDict(info, i, new HashMap<String, Object>() {{}});
            Map<String, Object> borrowRate = (Map<String, Object>) this.parseIsolatedBorrowRate(item, null);
            String symbol = this.safeString(borrowRate, "symbol");
            result.put((String)symbol, borrowRate);
        }
        return result;
    }

    public List<Object> parseFundingRateHistories(Object response, Map<String, Object> market, Long since, Long limit)
    {
        List<Object> rates = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            rates.add(this.parseFundingRateHistory((Map<String, Object>) ((response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i))), market));
        }
        List<Object> sorted = this.sortBy(rates, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public String safeSymbol(Object marketId, Map<String, Object> market, String delimiter, String marketType)
    {
        Map<String, Object> marketResolved = this.safeMarket(java.util.Objects.toString(marketId, null), market, delimiter, marketType);
        return (String) marketResolved.get("symbol");
    }

    public Map<String, Object> parseFundingRate(Map<String, Object> contract, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseFundingRate() is not supported yet")) ;
    }

    public Object parseFundingRates(Object response, List<String> symbols)
    {
        Map<String, Object> fundingRates = new HashMap<String, Object>() {{}};
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            Map<String, Object> parsed = (Map<String, Object>) this.parseFundingRate(this.safeDict(response, i, new HashMap<String, Object>() {{}}), null);
            String symbol = this.safeString(parsed, "symbol");
            if (!java.util.Objects.equals(symbol, null))
            {
                fundingRates.put(symbol, parsed);
            }
        }
        return this.indexBy(this.filterByArray(fundingRates, "symbol", symbols, false), "symbol");
    }

    public Map<String, Object> parseLongShortRatio(Map<String, Object> info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseLongShortRatio() is not supported yet")) ;
    }

    public List<Object> parseLongShortRatioHistory(Object response, Map<String, Object> market, Long since, Long limit)
    {
        List<Object> rates = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            rates.add(this.parseLongShortRatio(this.extend(new HashMap<String, Object>() {{}}, (response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i))), market));
        }
        List<Object> sorted = this.sortBy(rates, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Object handleTriggerPricesAndParams(Object symbol, Map<String, Object> parameters, Boolean omitParams)
    {
        //
        Double triggerPrice = this.safeNumber2(parameters, "triggerPrice", "stopPrice", null);
        String triggerPriceStr = null;
        Double stopLossPrice = this.safeNumber(parameters, "stopLossPrice", null);
        String stopLossPriceStr = null;
        Double takeProfitPrice = this.safeNumber(parameters, "takeProfitPrice", null);
        String takeProfitPriceStr = null;
        //
        List<Object> keysToOmit = new ArrayList<Object>(Arrays.asList());
        if (!java.util.Objects.equals(triggerPrice, null))
        {
            if (java.util.Objects.requireNonNullElse(omitParams, true))
            {
                keysToOmit.add("triggerPrice");
                keysToOmit.add("stopPrice");
            }
            triggerPriceStr = this.priceToPrecision(symbol, triggerPrice);
        }
        if (!java.util.Objects.equals(stopLossPrice, null))
        {
            if (java.util.Objects.requireNonNullElse(omitParams, true))
            {
                keysToOmit.add("stopLossPrice");
            }
            stopLossPriceStr = this.priceToPrecision(symbol, stopLossPrice);
        }
        if (!java.util.Objects.equals(takeProfitPrice, null))
        {
            if (java.util.Objects.requireNonNullElse(omitParams, true))
            {
                keysToOmit.add("takeProfitPrice");
            }
            takeProfitPriceStr = this.priceToPrecision(symbol, takeProfitPrice);
        }
        Integer keysToOmitLength = keysToOmit.size();
        Map<String, Object> paramsOmitted = ((((keysToOmitLength != null && keysToOmitLength > 0)))) ? this.omit(parameters, keysToOmit) : parameters;
        return new ArrayList<Object>(Arrays.asList(triggerPriceStr, stopLossPriceStr, takeProfitPriceStr, paramsOmitted));
    }

    public Object handleTriggerDirectionAndParams(Map<String, Object> parameters, String exchangeSpecificKey, Boolean allowEmpty)
    {
        /**
         * @ignore
         * @method
         * @returns {[string, object]} the trigger-direction value and omited params
         */
        String triggerDirection = this.safeString(parameters, "triggerDirection");
        Boolean exchangeSpecificDefined = (!java.util.Objects.equals(exchangeSpecificKey, null)) && (parameters.containsKey(exchangeSpecificKey));
        Map<String, Object> paramsOmitted = (((!java.util.Objects.equals(triggerDirection, null)))) ? this.omit(parameters, "triggerDirection") : parameters;
        // throw exception if:
        // A) if provided value is not unified (support old "up/down" strings too)
        // B) if exchange specific "trigger direction key" (eg. "stopPriceSide") was not provided
        if (!this.inArray(triggerDirection, new ArrayList<Object>(Arrays.asList("ascending", "descending", "up", "down", "above", "below"))) && !Boolean.TRUE.equals(exchangeSpecificDefined) && !java.util.Objects.requireNonNullElse(allowEmpty, false))
        {
            throw new ArgumentsRequired((this.id + " createOrder() : trigger orders require params[\"triggerDirection\"] to be either \"ascending\" or \"descending\"")) ;
        }
        // if old format was provided, overwrite to new
        if (java.util.Objects.equals(triggerDirection, "up") || java.util.Objects.equals(triggerDirection, "above"))
        {
            triggerDirection = "ascending";
        } else if (java.util.Objects.equals(triggerDirection, "down") || java.util.Objects.equals(triggerDirection, "below"))
        {
            triggerDirection = "descending";
        }
        return new ArrayList<Object>(Arrays.asList(triggerDirection, paramsOmitted));
    }

    public Object handleTriggerAndParams(Map<String, Object> parameters)
    {
        Boolean isTrigger = this.safeBool2(parameters, "trigger", "stop", null);
        Map<String, Object> paramsOmitted = (((java.util.Objects.equals(isTrigger, true)))) ? this.omit(parameters, new ArrayList<Object>(Arrays.asList("trigger", "stop"))) : parameters;
        return new ArrayList<Object>(Arrays.asList(isTrigger, paramsOmitted));
    }

    public Object isTriggerOrder(Map<String, Object> parameters)
    {
        // for backwards compatibility
        return this.handleTriggerAndParams(parameters);
    }

    public Boolean isPostOnly(Object isMarketOrder, Object exchangeSpecificParam, Map<String, Object> parameters)
    {
        /**
         * @ignore
         * @method
         * @param {string} type Order type
         * @param {boolean} exchangeSpecificParam exchange specific postOnly
         * @param {object} [params] exchange specific params
         * @returns {boolean} true if a post only order, false otherwise
         */
        String timeInForce = this.safeStringUpper(parameters, "timeInForce");
        // we assume timeInForce is uppercase from safeStringUpper (params, 'timeInForce')
        Boolean ioc = java.util.Objects.equals(timeInForce, "IOC");
        Boolean fok = java.util.Objects.equals(timeInForce, "FOK");
        Boolean timeInForcePostOnly = java.util.Objects.equals(timeInForce, "PO");
        Boolean postOnly = Boolean.TRUE.equals(this.safeBool2(parameters, "postOnly", "post_only", false)) || Boolean.TRUE.equals(timeInForcePostOnly) || Boolean.TRUE.equals(exchangeSpecificParam);
        if (Boolean.TRUE.equals(postOnly))
        {
            if (Boolean.TRUE.equals(ioc) || Boolean.TRUE.equals(fok))
            {
                throw new InvalidOrder(((this.id + " postOnly orders cannot have timeInForce equal to ") + timeInForce)) ;
            } else if (Boolean.TRUE.equals(isMarketOrder))
            {
                throw new InvalidOrder((this.id + " market orders cannot be postOnly")) ;
            } else
            {
                return true;
            }
        } else
        {
            return false;
        }
    }


    public CompletableFuture<LastPrices> fetchLastPrices(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLastPrices() is not supported yet"))).thenApply(LastPrices::new);

    }

    public CompletableFuture<TradingFees> fetchTradingFees(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingFees() is not supported yet"))).thenApply(TradingFees::new);

    }

    public CompletableFuture<TradingFees> fetchTradingFeesWs(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingFeesWs() is not supported yet"))).thenApply(TradingFees::new);

    }

    public CompletableFuture<Currencies> fetchConvertCurrencies(Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertCurrencies() is not supported yet"))).thenApply(Currencies::new);

    }

    public Map<String, Object> parseOpenInterest(Object interest, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseOpenInterest () is not supported yet")) ;
    }

    public Object parseOpenInterests(List<Object> response, List<String> symbols)
    {
        Map<String, Object> result = new HashMap<String, Object>() {{}};
        for (var i = 0; i < response.size(); i++)
        {
            Map<String,Object> parsed = this.parseOpenInterest((response == null || i < 0 || i >= response.size() ? null : response.get(i)), null);
            String symbol = this.safeString(parsed, "symbol");
            if (!java.util.Objects.equals(symbol, null))
            {
                result.put(symbol, parsed);
            }
        }
        return this.indexBy(this.filterByArray(result, "symbol", symbols, false), "symbol");
    }

    public List<Object> parseOpenInterestsHistory(List<Object> response, Map<String, Object> market, Long since, Long limit)
    {
        List<Object> interests = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < response.size(); i++)
        {
            interests.add(this.parseOpenInterest((response == null || i < 0 || i >= response.size() ? null : response.get(i)), market));
        }
        List<Object> sorted = this.sortBy(interests, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public CompletableFuture<FundingRate> fetchFundingRate(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchFundingRateCore(symbol, parameters)).thenApply(FundingRate::new);
    }

    private Object fetchFundingRateCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchFundingRates"), null) && !java.util.Objects.equals(this.has.get("fetchFundingRates"), false))
        {
            (this.loadMarkets(false, new HashMap<String, Object>() {{}})).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) market.get("symbol");
            if (!Boolean.TRUE.equals(this.safeBool(market, "contract", false)))
            {
                throw new BadSymbol((this.id + " fetchFundingRate() supports contract markets only")) ;
            }
            FundingRates rates = (this.fetchFundingRates(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join();
            Map<String, Object> rate = this.safeDict(rates, symbolResolved, null);
            if (java.util.Objects.equals(rate, null))
            {
                throw new NullResponse(((this.id + " fetchFundingRate () returned no data for ") + symbolResolved)) ;
            } else
            {
                return rate;
            }
        } else
        {
            throw new NotSupported((this.id + " fetchFundingRate () is not supported yet")) ;
        }

    }

    public CompletableFuture<FundingRate> fetchFundingInterval(String symbol, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchFundingIntervalCore(symbol, parameters)).thenApply(FundingRate::new);
    }

    private Object fetchFundingIntervalCore(String symbol, Map<String, Object> parameters)
    {

        if (!java.util.Objects.equals(this.has.get("fetchFundingIntervals"), null) && !java.util.Objects.equals(this.has.get("fetchFundingIntervals"), false))
        {
            (this.loadMarkets(false, new HashMap<String, Object>() {{}})).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) market.get("symbol");
            if (!Boolean.TRUE.equals(this.safeBool(market, "contract", false)))
            {
                throw new BadSymbol((this.id + " fetchFundingInterval() supports contract markets only")) ;
            }
            FundingRates rates = (this.fetchFundingIntervals(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join();
            Map<String, Object> rate = this.safeDict(rates, symbolResolved, null);
            if (java.util.Objects.equals(rate, null))
            {
                throw new NullResponse(((this.id + " fetchFundingInterval() returned no data for ") + symbolResolved)) ;
            } else
            {
                return rate;
            }
        } else
        {
            throw new NotSupported((this.id + " fetchFundingInterval() is not supported yet")) ;
        }

    }

    public CompletableFuture<List<OHLCV>> fetchMarkOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchMarkOHLCVCore(symbol, timeframe, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));
    }

    private Object fetchMarkOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        /**
         * @method
         * @name exchange#fetchMarkOHLCV
         * @description fetches historical mark price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {float[][]} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if (!java.util.Objects.equals(this.has.get("fetchMarkOHLCV"), null) && !java.util.Objects.equals(this.has.get("fetchMarkOHLCV"), false))
        {
            Map<String, Object> request = new HashMap<String, Object>() {{
                put( "price", "mark" );
            }};
            return (this.fetchOHLCV(symbol, java.util.Objects.requireNonNullElse(timeframe, "1m"), since, limit, this.extend(request, parameters))).join();
        } else
        {
            throw new NotSupported((this.id + " fetchMarkOHLCV () is not supported yet")) ;
        }

    }

    public CompletableFuture<List<OHLCV>> fetchIndexOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchIndexOHLCVCore(symbol, timeframe, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));
    }

    private Object fetchIndexOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        /**
         * @method
         * @name exchange#fetchIndexOHLCV
         * @description fetches historical index price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if (!java.util.Objects.equals(this.has.get("fetchIndexOHLCV"), null) && !java.util.Objects.equals(this.has.get("fetchIndexOHLCV"), false))
        {
            Map<String, Object> request = new HashMap<String, Object>() {{
                put( "price", "index" );
            }};
            return (this.fetchOHLCV(symbol, java.util.Objects.requireNonNullElse(timeframe, "1m"), since, limit, this.extend(request, parameters))).join();
        } else
        {
            throw new NotSupported((this.id + " fetchIndexOHLCV () is not supported yet")) ;
        }

    }

    public CompletableFuture<List<OHLCV>> fetchPremiumIndexOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPremiumIndexOHLCVCore(symbol, timeframe, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(OHLCV::new).collect(Collectors.toList()));
    }

    private Object fetchPremiumIndexOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters)
    {

        /**
         * @method
         * @name exchange#fetchPremiumIndexOHLCV
         * @description fetches historical premium index price candlestick data containing the open, high, low, and close price of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {int} [since] timestamp in ms of the earliest candle to fetch
         * @param {int} [limit] the maximum amount of candles to fetch
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {float[][]} A list of candles ordered as timestamp, open, high, low, close, undefined
         */
        if (!java.util.Objects.equals(this.has.get("fetchPremiumIndexOHLCV"), null) && !java.util.Objects.equals(this.has.get("fetchPremiumIndexOHLCV"), false))
        {
            Map<String, Object> request = new HashMap<String, Object>() {{
                put( "price", "premiumIndex" );
            }};
            return (this.fetchOHLCV(symbol, java.util.Objects.requireNonNullElse(timeframe, "1m"), since, limit, this.extend(request, parameters))).join();
        } else
        {
            throw new NotSupported((this.id + " fetchPremiumIndexOHLCV () is not supported yet")) ;
        }

    }

    public String handleTimeInForce(Map<String, Object> parameters)
    {
        /**
         * @ignore
         * @method
         * Must add timeInForce to this.options to use this method
         * @returns {string} returns the exchange specific value for timeInForce
         */
        String timeInForce = this.safeStringUpper(parameters, "timeInForce"); // supported values GTC, IOC, PO
        if (!java.util.Objects.equals(timeInForce, null))
        {
            String exchangeValue = this.safeString(this.options.get("timeInForce"), timeInForce);
            if (java.util.Objects.equals(exchangeValue, null))
            {
                throw new ExchangeError((((this.id + " does not support timeInForce \"") + timeInForce) + "\"")) ;
            }
            return exchangeValue;
        }
        return null;
    }

    public String convertTypeToAccount(Object account)
    {
        /**
         * @ignore
         * @method
         * Must add accountsByType to this.options to use this method
         * @param {string} account key for account name in this.options['accountsByType']
         * @returns the exchange specific account name or the isolated margin id for transfers
         */
        Map<String, Object> accountsByType = this.safeDict(this.options, "accountsByType", new HashMap<String, Object>() {{}});
        String lowercaseAccount = ((String)account).toLowerCase();
        if (accountsByType.containsKey(lowercaseAccount))
        {
            return this.safeString(accountsByType, lowercaseAccount, account);
        }
        Map<String, Object> markets = this.markets;
        Map<String, Object> marketsById = this.markets_by_id;
        if (((!java.util.Objects.equals(markets, null)) && (markets.containsKey(account))) || ((!java.util.Objects.equals(marketsById, null)) && (marketsById.containsKey(account))))
        {
            Map<String, Object> market = this.market(account);
            return this.safeString(market, "id", account);
        } else
        {
            return (String) account;
        }
    }

    public void checkRequiredArgument(Object methodName, Object argument, Object argumentName, Object options)
    {
        /**
         * @ignore
         * @method
         * @param {string} methodName the name of the method that the argument is being checked for
         * @param {string} argument the argument's actual value provided
         * @param {string} argumentName the name of the argument being checked (for logging purposes)
         * @param {string[]} options a list of options that the argument can be
         * @returns {undefined}
         */
        Integer optionsLength = ((List<?>)options).size();
        if ((java.util.Objects.equals(argument, null)) || (((optionsLength != null && optionsLength > 0)) && (!(this.inArray(argument, options)))))
        {
            String messageOptions = String.join(", ", (List<String>)options);
            String message = (((((this.id + " ") + methodName) + "() requires a ") + argumentName) + " argument");
            if (!java.util.Objects.equals(messageOptions, ""))
            {
                message = (message + (((", one of " + "(") + messageOptions) + ")"));
            }
            throw new ArgumentsRequired(message) ;
        }
    }

    public void checkRequiredMarginArgument(Object methodName, String symbol, Object marginMode)
    {
        /**
         * @ignore
         * @method
         * @param {string} symbol unified symbol of the market
         * @param {string} methodName name of the method that requires a symbol
         * @param {string} marginMode is either 'isolated' or 'cross'
         */
        if ((java.util.Objects.equals(marginMode, "isolated")) && (java.util.Objects.equals(symbol, null)))
        {
            throw new ArgumentsRequired((((this.id + " ") + methodName) + "() requires a symbol argument for isolated margin")) ;
        } else if ((java.util.Objects.equals(marginMode, "cross")) && (!java.util.Objects.equals(symbol, null)))
        {
            throw new ArgumentsRequired((((this.id + " ") + methodName) + "() cannot have a symbol argument for cross margin")) ;
        }
    }

    public Map<String, Object> parseDepositWithdrawFees(Object response, List<String> codes, String currencyIdKey)
    {
        /**
         * @ignore
         * @method
         * @param {object[]|object} response unparsed response from the exchange
         * @param {string[]|undefined} codes the unified currency codes to fetch transactions fees for, returns all currencies when undefined
         * @param {str} currencyIdKey *should only be undefined when response is a dictionary* the object key that corresponds to the currency id
         * @returns {object} objects with withdraw and deposit fees, indexed by currency codes
         */
        Map<String, Object> depositWithdrawFees = new HashMap<String, Object>() {{}};
        if ((response instanceof List))
        {
            for (var i = 0; i < ((List<?>)response).size(); i++)
            {
                Object dictionary = (response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i));
                String currencyId = null;
                if (!java.util.Objects.equals(currencyIdKey, null))
                {
                    currencyId = this.safeString(dictionary, currencyIdKey);
                }
                Map<String, Object> currency = this.safeCurrency(currencyId, null);
                String code = this.safeString(currency, "code");
                if ((java.util.Objects.equals(codes, null)) || (this.inArray(code, codes)))
                {
                    depositWithdrawFees.put((String)code, this.parseDepositWithdrawFee(dictionary, currency));
                }
            }
            return depositWithdrawFees;
        }
        Map<String, Object> dictResponse = this.extend(new HashMap<String, Object>() {{}}, response);
        List<String> keys = new ArrayList<String>(dictResponse.keySet());
        for (var i = 0; i < keys.size(); i++)
        {
            String currencyId = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            Map<String, Object> currency = this.safeCurrency(currencyId, null);
            String code = this.safeString(currency, "code");
            if ((java.util.Objects.equals(codes, null)) || (this.inArray(code, codes)))
            {
                depositWithdrawFees.put((String)code, this.parseDepositWithdrawFee((dictResponse == null || currencyId == null ? null : dictResponse.get(currencyId)), currency));
            }
        }
        return depositWithdrawFees;
    }

    public Map<String, Object> parseDepositWithdrawFee(Object fee, Map<String, Object> currency)
    {
        throw new NotSupported((this.id + " parseDepositWithdrawFee() is not supported yet")) ;
    }

    public Object depositWithdrawFee(Object info)
    {
        return new HashMap<String, Object>() {{
            put( "info", info );
            put( "withdraw", new HashMap<String, Object>() {{
                put( "fee", null );
                put( "percentage", null );
            }} );
            put( "deposit", new HashMap<String, Object>() {{
                put( "fee", null );
                put( "percentage", null );
            }} );
            put( "networks", new HashMap<String, Object>() {{}} );
        }};
    }

    public Map<String, Object> assignDefaultDepositWithdrawFees(Map<String, Object> fee, Map<String, Object> currency)
    {
        /**
         * @ignore
         * @method
         * @description Takes a depositWithdrawFee structure and assigns the default values for withdraw and deposit
         * @param {object} fee A deposit withdraw fee structure
         * @param {object} currency A currency structure, the response from this.currency ()
         * @returns {object} A deposit withdraw fee structure
         */
        Map<String, Object> feeDict = this.extend(new HashMap<String, Object>() {{}}, fee);
        Map<String, Object> feeNetworks = this.extend(new HashMap<String, Object>() {{}}, feeDict.get("networks"));
        List<String> networkKeys = new ArrayList<String>(feeNetworks.keySet());
        Integer numNetworks = networkKeys.size();
        String currencyCode = this.safeString(currency, "code");
        for (var i = 0; (numNetworks != null && i < numNetworks); i++)
        {
            String network = (networkKeys == null || i < 0 || i >= networkKeys.size() ? null : networkKeys.get(i));
            if ((java.util.Objects.equals(numNetworks, 1)) || (java.util.Objects.equals(network, currencyCode)))
            {
                Map<String, Object> networkFee = this.safeDict(feeNetworks, network, new HashMap<String, Object>() {{}});
                fee.put("withdraw", networkFee.get("withdraw"));
                fee.put("deposit", networkFee.get("deposit"));
            }
        }
        return fee;
    }

    public Map<String, Object> parseIncome(Map<String, Object> info, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseIncome () is not supported yet")) ;
    }

    public List<Object> parseIncomes(Object incomes, Map<String, Object> market, Long since, Long limit)
    {
        /**
         * @ignore
         * @method
         * @description parses funding fee info from exchange response
         * @param {object[]} incomes each item describes once instance of currency being received or paid
         * @param {object} market ccxt market
         * @param {int} [since] when defined, the response items are filtered to only include items after this timestamp
         * @param {int} [limit] limits the number of items in the response
         * @returns {object[]} an array of [funding history structures]{@link https://docs.ccxt.com/?id=funding-history-structure}
         */
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)incomes).size(); i++)
        {
            result.add(this.parseIncome(this.extend(new HashMap<String, Object>() {{}}, (incomes == null || i < 0 || i >= ((List<?>)incomes).size() ? null : ((List<?>)incomes).get(i))), market));
        }
        List<Object> sorted = this.sortBy(result, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Map<String, Object> getMarketFromSymbols(Object symbols)
    {
        /**
         * @param {string[]|undefined} symbols list of unified symbols (first element selects the market)
         * @returns {MarketInterface|undefined} market structure for the first symbol, or undefined if symbols is undefined
         * Overloads: non-null `string[]` input yields `MarketInterface`; optional input yields `Market`.
         */
        if (java.util.Objects.equals(symbols, null))
        {
            return null;
        }
        String firstMarket = this.safeString(symbols, 0);
        if (java.util.Objects.equals(firstMarket, null))
        {
            // an empty symbols list must behave like an undefined one,
            // this.market (undefined) would throw an unreadable error
            return null;
        }
        Map<String, Object> market = this.market(firstMarket);
        return market;
    }

    public Object parseWsOHLCVs(Object ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)ohlcvs).size(); i++)
        {
            results.add(this.parseWsOHLCV(this.safeValue(ohlcvs, i), market));
        }
        return results;
    }

    public CompletableFuture<List<Transaction>> fetchTransactions(String code, Long since, Long limit, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.fetchTransactionsCore(code, since, limit, parameters)).thenApply(res -> ((List<?>) res).stream().map(Transaction::new).collect(Collectors.toList()));
    }

    private Object fetchTransactionsCore(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        /**
         * @method
         * @name exchange#fetchTransactions
         * @deprecated
         * @description *DEPRECATED* use fetchDepositsWithdrawals instead
         * @param {string} code unified currency code for the currency of the deposit/withdrawals, default is undefined
         * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
         * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        if (!java.util.Objects.equals(this.has.get("fetchDepositsWithdrawals"), null) && !java.util.Objects.equals(this.has.get("fetchDepositsWithdrawals"), false))
        {
            return (this.fetchDepositsWithdrawals(code, since, limit, parameters)).join();
        } else
        {
            throw new NotSupported((this.id + " fetchTransactions () is not supported yet")) ;
        }

    }

    public List<Object> filterByArrayPositions(Object objects, String key, Object values)
    {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of positions
         */
        return this.toArray(this.filterByArray(objects, key, values, false));
    }

    public Map<String, Object> filterByArrayTickers(Object objects, String key, Object values)
    {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a dictionary of tickers
         */
        return this.indexBy(this.filterByArray(objects, key, values, false), key);
    }

    public Object filterByArrayADLRanks(Object objects, String key, Object values)
    {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of ADL Ranks
         */
        return this.toArray(this.filterByArray(objects, key, values, false));
    }

    public Map<String, Object> createOHLCVObject(Object symbol, Object timeframe, Object data)
    {
        Map<String, Object> res = new HashMap<String, Object>() {{}};
        Map<String, Object> inner = new HashMap<String, Object>() {{}};
        inner.put((String)timeframe, data);
        res.put((String)symbol, inner);
        return res;
    }

    public Object handleMaxEntriesPerRequestAndParams(Object method, Long maxEntriesPerRequest, Map<String, Object> parameters)
    {
        // the option wins, then the argument, then 1000; the default goes through the integer reader so every port gets an integer
        Long maxEntriesPerRequestDefault = (((java.util.Objects.equals(maxEntriesPerRequest, null)))) ? 1000 : maxEntriesPerRequest;
        List<Object> maxEntriesPerRequestResolvedparamsMaxEntriesPerRequestVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "maxEntriesPerRequest", maxEntriesPerRequestDefault);
        Long maxEntriesPerRequestResolved = (Long) ((List<Object>) maxEntriesPerRequestResolvedparamsMaxEntriesPerRequestVariable).get(0);
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) ((List<Object>) maxEntriesPerRequestResolvedparamsMaxEntriesPerRequestVariable).get(1);
        return new ArrayList<Object>(Arrays.asList(maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest));
    }

    public CompletableFuture<Object> fetchPaginatedCallDynamic(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, Long maxEntriesPerRequest, Boolean removeRepeated)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallDynamicCore(method, methodEndpoint, symbol, since, limit, parameters, maxEntriesPerRequest, removeRepeated));
    }

    private Object fetchPaginatedCallDynamicCore(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, Long maxEntriesPerRequest, Boolean removeRepeated)
    {

        List<Object> maxCallsPaginationCallsparamsPaginationCallsVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", 10L);
        Long maxCallsPaginationCalls = (Long) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(0);
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(1);
        List<Object> maxRetriesOptionparamsMaxRetriesVariable = (List<Object>) this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", 3L);
        Long maxRetriesOption = (Long) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(0);
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(1);
        Pair<Boolean, Map<String, Object>> removeRepeatedOptionparamsRemoveRepeatedVariable = this.handleOptionBoolAndParams((Map<String, Object>) (paramsMaxRetries), (String) (method), "removeRepeated", java.util.Objects.requireNonNullElse(removeRepeated, true));
        Boolean removeRepeatedOption = removeRepeatedOptionparamsRemoveRepeatedVariable.first();
        Map<String, Object> paramsRemoveRepeated = removeRepeatedOptionparamsRemoveRepeatedVariable.second();
        Pair<String, Map<String, Object>> paginationDirectionparamsPaginationDirectionVariable = this.handleOptionStringAndParams(paramsRemoveRepeated, (String) (method), "paginationDirection", "backward");
        String paginationDirection = paginationDirectionparamsPaginationDirectionVariable.first();
        Map<String, Object> paramsPaginationDirection = paginationDirectionparamsPaginationDirectionVariable.second();
        Long paginationTimestamp = null;
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        long errors = 0;
        Long until = this.safeIntegerN(paramsPaginationDirection, new ArrayList<Object>(Arrays.asList("until", "untill", "till"))); // do not omit it from params here
        List<Object> maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable = (List<Object>) this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationDirection);
        Long maxEntriesPerRequestOption = (Long) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(0);
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(1);
        if ((java.util.Objects.equals(paginationDirection, "forward")))
        {
            if (java.util.Objects.equals(since, null))
            {
                throw new ArgumentsRequired((this.id + " pagination requires a since argument when paginationDirection set to forward")) ;
            }
            paginationTimestamp = since;
        }
        Boolean shouldBreak = false;
        for (var i = 0; (maxCallsPaginationCalls != null && i < maxCallsPaginationCalls); i++)
        {
            try
            {
                if (java.util.Objects.equals(paginationDirection, "backward"))
                {
                    // do it backwards, starting from the last
                    // UNTIL filtering is required in order to work
                    if (!java.util.Objects.equals(paginationTimestamp, null))
                    {
                        paramsMaxEntriesPerRequest.put("until", (paginationTimestamp - 1L));
                    }
                    Object response = (methodEndpoint.call(symbol, null, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join();
                    Integer responseLength = ((List<?>)response).size();
                    if (this.verbose)
                    {
                        String backwardMessage = ((((("Dynamic pagination call " + String.valueOf(((((long) i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength));
                        if (!java.util.Objects.equals(paginationTimestamp, null))
                        {
                            backwardMessage = (backwardMessage + (" timestamp " + this.numberToString(paginationTimestamp)));
                        }
                        this.log(backwardMessage);
                    }
                    if (java.util.Objects.equals(responseLength, 0))
                    {
                        shouldBreak = true;
                        break;
                    }
                    errors = 0;
                    result = this.arrayConcat(result, response);
                    Map<String, Object> firstElement = this.safeDict(response, 0, null);
                    paginationTimestamp = this.safeInteger2(firstElement, "timestamp", 0);
                    if (java.util.Objects.equals(paginationTimestamp, null))
                    {
                        shouldBreak = true;
                        break;
                    }
                    if ((!java.util.Objects.equals(since, null)) && ((paginationTimestamp == null || paginationTimestamp <= since)))
                    {
                        shouldBreak = true;
                        break;
                    }
                } else
                {
                    // do it forwards, starting from the since
                    Object forwardResponse = (methodEndpoint.call(symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join();
                    Integer responseLength = ((List<?>)forwardResponse).size();
                    if (this.verbose)
                    {
                        String forwardMessage = ((((("Dynamic pagination call " + String.valueOf(((((long) i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength));
                        if (!java.util.Objects.equals(paginationTimestamp, null))
                        {
                            forwardMessage = (forwardMessage + (" timestamp " + this.numberToString(paginationTimestamp)));
                        }
                        this.log(forwardMessage);
                    }
                    if (java.util.Objects.equals(responseLength, 0))
                    {
                        shouldBreak = true;
                        break;
                    }
                    errors = 0;
                    result = this.arrayConcat(result, forwardResponse);
                    Map<String, Object> last = this.safeDict(forwardResponse, (((long) responseLength) - 1L), null);
                    Long lastTimestamp = this.safeInteger(last, "timestamp", 0);
                    if (java.util.Objects.equals(lastTimestamp, null))
                    {
                        shouldBreak = true;
                        break;
                    }
                    Long nextPaginationTimestamp = (Long) (lastTimestamp + 1L);
                    paginationTimestamp = nextPaginationTimestamp;
                    if ((!java.util.Objects.equals(until, null)) && ((until == null || (nextPaginationTimestamp != null && nextPaginationTimestamp >= until))))
                    {
                        shouldBreak = true;
                        break;
                    }
                }
            } catch(Exception e)
            {
                errors = (errors + 1L);
                if (((maxRetriesOption == null || errors > maxRetriesOption)))
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak))
            {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        List<Object> uniqueResults = result;
        if (Boolean.TRUE.equals(removeRepeatedOption))
        {
            uniqueResults = this.removeRepeatedElementsFromArray(result, true);
        }
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV")))) ? 0 : "timestamp";
        List<Object> sortedRes = this.sortBy(uniqueResults, key);
        return this.filterBySinceLimit(sortedRes, since, limit, key, false);

    }

    public CompletableFuture<Object> safeDeterministicCall(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.safeDeterministicCallCore(method, methodEndpoint, methodTimeframeEndpoint, symbol, since, limit, timeframe, parameters));
    }

    private Object safeDeterministicCallCore(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters)
    {

        Long maxRetries = 3L;
        List<Object> maxRetriesOptionparamsMaxRetriesVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "maxRetries", maxRetries);
        Long maxRetriesOption = (Long) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(0);
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(1);
        long errors = 0;
        while (((maxRetriesOption != null && errors <= maxRetriesOption)))
        {
            try
            {
                if ((!java.util.Objects.equals(timeframe, null) && !java.util.Objects.equals(timeframe, "")) && !java.util.Objects.equals(method, "fetchFundingRateHistory"))
                {
                    return (methodTimeframeEndpoint.call(symbol, timeframe, since, limit, paramsMaxRetries)).join();
                } else
                {
                    return (methodEndpoint.call(symbol, since, limit, paramsMaxRetries)).join();
                }
            } catch(Exception e)
            {
                Throwable eCause = (e instanceof java.util.concurrent.CompletionException && e.getCause() != null) ? e.getCause() : e;
                if ((eCause instanceof RateLimitExceeded))
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
                errors = (errors + 1L);
                if (((maxRetriesOption == null || errors > maxRetriesOption)))
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
            }
        }
        return new ArrayList<Object>(Arrays.asList());

    }

    public CompletableFuture<Object> fetchPaginatedCallDeterministic(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters, Long maxEntriesPerRequest)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallDeterministicCore(method, methodEndpoint, methodTimeframeEndpoint, symbol, since, limit, timeframe, parameters, maxEntriesPerRequest));
    }

    private Object fetchPaginatedCallDeterministicCore(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters, Long maxEntriesPerRequest)
    {

        Long maxCalls = 10L;
        List<Object> maxCallsPaginationCallsparamsPaginationCallsVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls);
        Long maxCallsPaginationCalls = (Long) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(0);
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(1);
        Long maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        List<Object> maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable = (List<Object>) this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationCalls);
        Long maxEntriesPerRequestOption = (Long) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(0);
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(1);
        // paginationDirection is only relevant to fetchPaginatedCallDynamic/Cursor; deterministic
        // pagination always walks forward internally, so strip it here to avoid leaking an
        // unrecognized param into the underlying exchange request (e.g. binance -1104 errors)
        Map<String, Object> paramsOmitted = this.omit(paramsMaxEntriesPerRequest, "paginationDirection");
        Long current = this.milliseconds();
        List<CompletableFuture<?>> tasks = new ArrayList<CompletableFuture<?>>();
        Long time = (((long) this.parseTimeframe(timeframe)) * 1000L);
        Long maxEntriesPerRequestValue = (Long) this.requireValue(maxEntriesPerRequestOption, "fetchPaginatedCallDeterministic() maxEntriesPerRequest is required");
        Long step = (time * this.parseToInt(maxEntriesPerRequestValue));
        Long until = (Long) this.safeInteger2(paramsOmitted, "until", "till"); // do not omit it here
        Long currentSince = ((current - ((maxCallsLimit * step))) - 1L);
        if (!java.util.Objects.equals(since, null))
        {
            if (!java.util.Objects.equals(until, null))
            {
                // the recent-window floor below would jump past a fully-historical [ since, until ]
                // range and return an empty result - requiredCalls is validated against maxCalls
                // further down, so anchoring at since directly is safe here,
                // see https://github.com/ccxt/ccxt/issues/26252
                currentSince = since;
            } else
            {
                currentSince = (currentSince == null ? null : Math.max(currentSince, since));
            }
        } else
        {
            currentSince = (currentSince == null ? null : Math.max(currentSince, 1241440531000L)); // avoid timestamps older than 2009
        }
        if (!java.util.Objects.equals(until, null))
        {
            if (java.util.Objects.equals(since, null))
            {
                throw new ArgumentsRequired((this.id + " fetchPaginatedCallDeterministic() requires a since argument when until is set")) ;
            }
            Long requiredCalls = this.parseToInt(Math.ceil(Double.parseDouble(String.valueOf((((double) ((until - since))) / ((double) step))))));
            if ((requiredCalls != null && (maxCallsLimit == null || requiredCalls > maxCallsLimit)))
            {
                throw new BadRequest(((((this.id + " the number of required calls is greater than the max number of calls allowed, either increase the paginationCalls or decrease the since-until gap. Current paginationCalls limit is ") + String.valueOf(maxCallsLimit)) + " required calls is ") + String.valueOf(requiredCalls))) ;
            }
        }
        for (var i = 0; (maxCallsLimit != null && i < maxCallsLimit); i++)
        {
            if ((!java.util.Objects.equals(until, null)) && ((until == null || (currentSince != null && currentSince >= until))))
            {
                break;
            }
            if ((current == null || (currentSince != null && currentSince >= current)))
            {
                break;
            }
            tasks.add(this.safeDeterministicCall(method, methodEndpoint, methodTimeframeEndpoint, symbol, currentSince, maxEntriesPerRequestValue, timeframe, paramsOmitted));
            // this.sum keeps it numeric in PHP, where the regex transpiler turns `a + b` into string concatenation
            currentSince = ((this.sum(currentSince, step)) - 1L);
        }
        List<Object> results = (CompletableFuture.allOf(tasks.toArray(new CompletableFuture<?>[0])).thenApply((promiseAllDone) -> new ArrayList<Object>(tasks.stream().<Object>map(CompletableFuture::join).toList()))).join();
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < results.size(); i++)
        {
            result = this.arrayConcat(result, (results == null || i < 0 || i >= results.size() ? null : results.get(i)));
        }
        List<Object> uniqueResults = this.removeRepeatedElementsFromArray(result, true);
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV")))) ? 0 : "timestamp";
        return this.filterBySinceLimit(uniqueResults, since, limit, key, false);

    }

    // the 'symbol' slot is forwarded to `this[method]` untouched and is only compared against
    // undefined here, so fetchPositions/fetchPositionsHistory legitimately pass a symbol list
    public <S> CompletableFuture<Object> fetchPaginatedCallCursor(Object method, CursorEndpoint<S> methodEndpoint, CursorTimeframeEndpoint<S> methodTimeframeEndpoint, CursorSymbolEndpoint<S> methodSymbolEndpoint,
        S symbol, Long since, Long limit, Map<String, Object> parameters, String cursorReceived, String cursorSent, Long cursorIncrement, Long maxEntriesPerRequest)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallCursorCore(method, methodEndpoint, methodTimeframeEndpoint, methodSymbolEndpoint, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest));
    }

    private <S> Object fetchPaginatedCallCursorCore(Object method, CursorEndpoint<S> methodEndpoint, CursorTimeframeEndpoint<S> methodTimeframeEndpoint, CursorSymbolEndpoint<S> methodSymbolEndpoint, S symbol, Long since, Long limit, Map<String, Object> parameters, String cursorReceived, String cursorSent, Long cursorIncrement, Long maxEntriesPerRequest)
    {

        Long maxCalls = 10L;
        List<Object> maxCallsPaginationCallsparamsPaginationCallsVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls);
        Long maxCallsPaginationCalls = (Long) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(0);
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(1);
        Long maxRetries = 3L;
        List<Object> maxRetriesOptionparamsMaxRetriesVariable = (List<Object>) this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", maxRetries);
        Long maxRetriesOption = (Long) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(0);
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(1);
        List<Object> maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable = (List<Object>) this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries);
        Long maxEntriesPerRequestOption = (Long) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(0);
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(1);
        Object cursorValue = null;
        long errors = 0;
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        String timeframe = this.safeString(paramsMaxEntriesPerRequest, "timeframe");
        Map<String, Object> paramsOmitted = this.omit(paramsMaxEntriesPerRequest, "timeframe"); // reading the timeframe from the method arguments to avoid changing the signature
        Boolean shouldBreak = false;
        for (var i = 0; (maxCallsPaginationCalls != null && i < maxCallsPaginationCalls); i++)
        {
            try
            {
                if (!java.util.Objects.equals(cursorValue, null))
                {
                    if (!java.util.Objects.equals(cursorIncrement, null))
                    {
                        cursorValue = this.sum(this.parseToInt(cursorValue), cursorIncrement);
                    }
                    paramsOmitted.put((String)((String)cursorSent), cursorValue);
                }
                Object response = null;
                if (java.util.Objects.equals(method, "fetchAccounts"))
                {
                    response = (this.fetchAccounts(paramsOmitted)).join();
                } else if (java.util.Objects.equals(method, "getLeverageTiersPaginated") || java.util.Objects.equals(method, "fetchPositions"))
                {
                    response = (methodSymbolEndpoint.call(symbol, paramsOmitted)).join();
                } else if (java.util.Objects.equals(method, "fetchOpenInterestHistory"))
                {
                    if (!(symbol instanceof String))
                    {
                        throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a symbol argument")) ;
                    }
                    if (java.util.Objects.equals(timeframe, null))
                    {
                        throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a timeframe argument")) ;
                    }
                    response = (methodTimeframeEndpoint.call(symbol, timeframe, since, maxEntriesPerRequestOption, paramsOmitted)).join();
                } else
                {
                    response = (methodEndpoint.call(symbol, since, maxEntriesPerRequestOption, paramsOmitted)).join();
                }
                errors = 0;
                if (java.util.Objects.equals(response, null))
                {
                    throw new NullResponse((this.id + " fetchPaginatedCallCursor() returned empty response")) ;
                }
                Integer responseLength = ((List<?>)response).size();
                if (this.verbose)
                {
                    String cursorString = this.safeString(paramsOmitted, cursorSent, "");
                    String cursorMessage = ((((((("Cursor pagination call " + String.valueOf(((((long) i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength)) + " cursor ") + cursorString);
                    this.log(cursorMessage);
                }
                if (java.util.Objects.equals(responseLength, 0))
                {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
                Map<String, Object> last = this.safeDict(response, (((long) responseLength) - 1L), null);
                // cursorValue = this.safeValue (last['info'], cursorReceived);
                cursorValue = null; // search for the cursor
                // guard instead of break: inside a try block go turns break into a panic that ends the whole iteration
                for (var j = 0; (responseLength != null && j < responseLength); j++)
                {
                    if (java.util.Objects.equals(cursorValue, null))
                    {
                        Long index = ((((long) responseLength) - ((long) j)) - 1L);
                        Map<String, Object> entry = this.safeDict(response, index, null);
                        Map<String, Object> info = this.safeDict(entry, "info", null);
                        if (!java.util.Objects.equals(cursorReceived, null))
                        {
                            cursorValue = this.safeValue(info, cursorReceived);
                        }
                    }
                }
                if (java.util.Objects.equals(cursorValue, null))
                {
                    shouldBreak = true;
                    break;
                }
                Long lastTimestamp = this.safeInteger(last, "timestamp");
                if (java.util.Objects.equals(since, null))
                {
                    throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a since argument")) ;
                }
                if (!java.util.Objects.equals(lastTimestamp, null) && ((lastTimestamp == null || lastTimestamp < since)))
                {
                    shouldBreak = true;
                    break;
                }
            } catch(Exception e)
            {
                errors = (errors + 1L);
                if (((maxRetriesOption == null || errors > maxRetriesOption)))
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak))
            {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        Object sorted = this.sortCursorPaginatedResult(result);
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV")))) ? 0 : "timestamp";
        return this.filterBySinceLimit(sorted, since, limit, key, false);

    }

    public CompletableFuture<Object> fetchPaginatedCallIncremental(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, String pageKey, Long maxEntriesPerRequest)
    {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallIncrementalCore(method, methodEndpoint, symbol, since, limit, parameters, pageKey, maxEntriesPerRequest));
    }

    private Object fetchPaginatedCallIncrementalCore(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, String pageKey, Long maxEntriesPerRequest)
    {

        Long maxCalls = 10L;
        List<Object> maxCallsPaginationCallsparamsPaginationCallsVariable = (List<Object>) this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls);
        Long maxCallsPaginationCalls = (Long) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(0);
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) ((List<Object>) maxCallsPaginationCallsparamsPaginationCallsVariable).get(1);
        Long maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        Long maxRetries = 3L;
        List<Object> maxRetriesOptionparamsMaxRetriesVariable = (List<Object>) this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", maxRetries);
        Long maxRetriesOption = (Long) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(0);
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) ((List<Object>) maxRetriesOptionparamsMaxRetriesVariable).get(1);
        List<Object> maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable = (List<Object>) this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries);
        Long maxEntriesPerRequestOption = (Long) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(0);
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) ((List<Object>) maxEntriesPerRequestOptionparamsMaxEntriesPerRequestVariable).get(1);
        long errors = 0;
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        Boolean shouldBreak = false;
        for (var i = 0; (maxCallsLimit != null && i < maxCallsLimit); i++)
        {
            try
            {
                paramsMaxEntriesPerRequest.put(((String)pageKey), (((long) i) + 1L));
                Object response = (methodEndpoint.call(symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join();
                errors = 0;
                Integer responseLength = ((List<?>)response).size();
                if (this.verbose)
                {
                    String incrementalMessage = ((((("Incremental pagination call " + String.valueOf(((((long) i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength));
                    this.log(incrementalMessage);
                }
                if (java.util.Objects.equals(responseLength, 0))
                {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
            } catch(Exception e)
            {
                errors = (errors + 1L);
                if (((maxRetriesOption == null || errors > maxRetriesOption)))
                {
                    throw (e instanceof RuntimeException ? (RuntimeException)e : new RuntimeException(e));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak))
            {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        return this.filterBySinceLimit(this.sortCursorPaginatedResult(result), since, limit, (((java.util.Objects.equals(method, "fetchOHLCV")))) ? 0 : "timestamp", false);

    }

    public Object sortCursorPaginatedResult(List<Object> result)
    {
        Map<String, Object> first = this.safeDict(result, 0, null);
        if (!java.util.Objects.equals(first, null))
        {
            if (first.containsKey("timestamp"))
            {
                return this.sortBy(result, "timestamp", true);
            }
            if (first.containsKey("id"))
            {
                return this.sortBy(result, "id", true);
            }
        }
        return result;
    }

    public List<Object> removeRepeatedElementsFromArray(List<Object> input, Boolean fallbackToTimestamp)
    {
        Map<String, Object> uniqueDic = new HashMap<String, Object>() {{}};
        List<Object> uniqueResult = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < input.size(); i++)
        {
            Object entry = (input == null || i < 0 || i >= input.size() ? null : input.get(i));
            String uniqValue = this.safeString(entry, "id");
            if (java.util.Objects.requireNonNullElse(fallbackToTimestamp, true))
            {
                uniqValue = this.safeStringN(entry, new ArrayList<Object>(Arrays.asList("id", "timestamp", 0)));
            }
            if (!java.util.Objects.equals(uniqValue, null) && !(uniqueDic.containsKey(uniqValue)))
            {
                uniqueDic.put(uniqValue, 1);
                uniqueResult.add(entry);
            }
        }
        Integer valuesLength = uniqueResult.size();
        if ((valuesLength != null && valuesLength > 0))
        {
            return uniqueResult;
        }
        return input;
    }

    public Object removeRepeatedTradesFromArray(Object input)
    {
        Map<String, Object> uniqueResult = new HashMap<String, Object>() {{}};
        for (var i = 0; i < ((List<?>)input).size(); i++)
        {
            Object entry = (input == null || i < 0 || i >= ((List<?>)input).size() ? null : ((List<?>)input).get(i));
            // safeString treats an empty id as missing, so '' marks an absent id
            String id = this.safeString(entry, "id", "");
            if (java.util.Objects.equals(id, ""))
            {
                String price = this.safeString(entry, "price", "");
                String amount = this.safeString(entry, "amount", "");
                String timestamp = this.safeString(entry, "timestamp");
                String side = this.safeString(entry, "side", "");
                // unique trade identifier
                if (java.util.Objects.equals(timestamp, null))
                {
                    throw new ExchangeError((this.id + " removeRepeatedTradesFromArray() missing timestamp")) ;
                }
                // optional parts are empty when absent, separators keep positions distinct
                id = (((("t_" + String.valueOf(timestamp)) + "_") + side) + "_");
                id = (id + (((price + "_") + amount)));
            }
            if (!(uniqueResult.containsKey(id)))
            {
                uniqueResult.put(id, entry);
            }
        }
        List<Object> values = new ArrayList<Object>(uniqueResult.values());
        return values;
    }

    public Map<String, Object> removeKeysFromDict(Map<String, Object> dict, Object removeKeys)
    {
        List<String> keys = new ArrayList<String>(dict.keySet());
        Map<String, Object> newDict = new HashMap<String, Object>() {{}};
        for (var i = 0; i < keys.size(); i++)
        {
            String key = (keys == null || i < 0 || i >= keys.size() ? null : keys.get(i));
            if (!this.inArray(key, removeKeys))
            {
                newDict.put(key, (dict == null || key == null ? null : dict.get(key)));
            }
        }
        return newDict;
    }


    public Map<String, Object> safeOpenInterest(Object interest, Map<String, Object> market)
    {
        String symbol = this.safeString(interest, "symbol");
        if (java.util.Objects.equals(symbol, null))
        {
            symbol = this.safeString(market, "symbol");
        }
        HashMap<String, Object> j39v4 = new HashMap<String, Object>();
        j39v4.put("symbol", symbol);
        j39v4.put("baseVolume", this.safeNumber(interest, "baseVolume", null));
        j39v4.put("quoteVolume", this.safeNumber(interest, "quoteVolume", null));
        j39v4.put("openInterestAmount", this.safeNumber(interest, "openInterestAmount", null));
        j39v4.put("openInterestValue", this.safeNumber(interest, "openInterestValue", null));
        j39v4.put("timestamp", this.safeInteger(interest, "timestamp"));
        j39v4.put("datetime", this.safeString(interest, "datetime"));
        j39v4.put("info", this.safeValue(interest, "info"));
        return (Map<String, Object>) (this.extend(interest, j39v4));
    }

    public Map<String, Object> parseLiquidation(Object liquidation, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseLiquidation () is not supported yet")) ;
    }

    public List<Object> parseLiquidations(Object liquidations, Map<String, Object> market, Long since, Long limit)
    {
        /**
         * @ignore
         * @method
         * @description parses liquidation info from the exchange response
         * @param {object[]} liquidations each item describes an instance of a liquidation event
         * @param {object} market ccxt market
         * @param {int} [since] when defined, the response items are filtered to only include items after this timestamp
         * @param {int} [limit] limits the number of items in the response
         * @returns {object[]} an array of [liquidation structures]{@link https://docs.ccxt.com/?id=liquidation-structure}
         */
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        for (var i = 0; i < ((List<?>)liquidations).size(); i++)
        {
            Map<String,Object> parsed = this.parseLiquidation((liquidations == null || i < 0 || i >= ((List<?>)liquidations).size() ? null : ((List<?>)liquidations).get(i)), market);
            result.add(parsed);
        }
        List<Object> sorted = this.sortBy(result, "timestamp");
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Map<String, Object> parseGreeks(Map<String, Object> greeks, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseGreeks () is not supported yet")) ;
    }

    public Object parseAllGreeks(Object greeks, List<String> symbols, Map<String, Object> parameters)
    {
        //
        // the value of greeks is either a dict or a list
        //
        if ((greeks instanceof List))
        {
            return this.parseAllGreeksList(greeks, symbols, parameters);
        }
        return this.parseAllGreeksDict((Map<String, Object>) (greeks), symbols, parameters);
    }

    public Object parseAllGreeksList(Object greeks, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        List<Object> greeksArray = this.toArray(greeks);
        for (var i = 0; i < greeksArray.size(); i++)
        {
            results.add(this.extend(this.parseGreeks(this.safeDict(greeksArray, i, new HashMap<String, Object>() {{}}), null), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Object parseAllGreeksDict(Map<String, Object> greeks, List<String> symbols, Map<String, Object> parameters)
    {
        List<Object> results = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> greeksDict = this.extend(new HashMap<String, Object>() {{}}, greeks);
        List<String> marketIds = new ArrayList<String>(greeksDict.keySet());
        for (var i = 0; i < marketIds.size(); i++)
        {
            String marketId = (marketIds == null || i < 0 || i >= marketIds.size() ? null : marketIds.get(i));
            Map<String, Object> market = this.safeMarket(marketId, null, null, null);
            results.add(this.extend(this.parseGreeks(this.safeDict(greeksDict, marketId, new HashMap<String, Object>() {{}}), market), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Map<String, Object> parseOption(Map<String, Object> chain, Map<String, Object> currency, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseOption () is not supported yet")) ;
    }

    public Map<String, Object> parseOptionChain(Object response, String currencyKey, String symbolKey)
    {
        Map<String, Object> optionStructures = new HashMap<String, Object>() {{}};
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            String currencyId = (((java.util.Objects.equals(currencyKey, null)))) ? null : this.safeString((response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i)), currencyKey);
            Map<String, Object> currency = this.safeCurrency(currencyId, null);
            String marketId = (((java.util.Objects.equals(symbolKey, null)))) ? null : this.safeString((response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i)), symbolKey);
            Map<String, Object> market = this.safeMarket(marketId, null, null, "option");
            String optionSymbol = this.safeString(market, "symbol", "");
            optionStructures.put(optionSymbol, this.parseOption(this.safeDict(response, i, new HashMap<String, Object>() {{}}), currency, market));
        }
        return optionStructures;
    }

    public Map<String, Object> parseMarginModes(Object response, List<String> symbols, String symbolKey, String marketType)
    {
        Map<String, Object> marginModeStructures = new HashMap<String, Object>() {{}};
        String marketTypeResolved = (((java.util.Objects.equals(marketType, null)))) ? "swap" : marketType; // default to swap
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            Object info = (response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i));
            String marketId = (((java.util.Objects.equals(symbolKey, null)))) ? null : this.safeString(info, symbolKey);
            Map<String, Object> market = this.safeMarket(marketId, null, null, marketTypeResolved);
            if ((java.util.Objects.equals(symbols, null)) || this.inArray(market.get("symbol"), symbols))
            {
                String marginModeSymbol = this.safeString(market, "symbol", "");
                marginModeStructures.put(marginModeSymbol, this.parseMarginMode(this.safeDict(response, i, new HashMap<String, Object>() {{}}), market));
            }
        }
        return marginModeStructures;
    }

    public Map<String, Object> parseMarginMode(Map<String, Object> marginMode, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseMarginMode () is not supported yet")) ;
    }

    public Map<String, Object> parseLeverages(Object response, List<String> symbols, String symbolKey, String marketType)
    {
        Map<String, Object> leverageStructures = new HashMap<String, Object>() {{}};
        String marketTypeResolved = (((java.util.Objects.equals(marketType, null)))) ? "swap" : marketType; // default to swap
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            Object info = (response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i));
            String marketId = (((java.util.Objects.equals(symbolKey, null)))) ? null : this.safeString(info, symbolKey);
            Map<String, Object> market = this.safeMarket(marketId, null, null, marketTypeResolved);
            if ((java.util.Objects.equals(symbols, null)) || this.inArray(market.get("symbol"), symbols))
            {
                String leverageSymbol = this.safeString(market, "symbol", "");
                leverageStructures.put(leverageSymbol, this.parseLeverage(this.extend(new HashMap<String, Object>() {{}}, info), market));
            }
        }
        return leverageStructures;
    }

    public Map<String, Object> parseLeverage(Map<String, Object> leverage, Map<String, Object> market)
    {
        throw new NotSupported((this.id + " parseLeverage () is not supported yet")) ;
    }

    public List<Object> parseConversions(Object conversions, String code, String fromCurrencyKey, String toCurrencyKey, Long since, Long limit, Map<String, Object> parameters)
    {
        List<Object> conversionsArray = this.toArray(conversions);
        List<Object> result = new ArrayList<Object>(Arrays.asList());
        Map<String, Object> fromCurrency = null;
        Map<String, Object> toCurrency = null;
        for (var i = 0; i < conversionsArray.size(); i++)
        {
            Object entry = (conversionsArray == null || i < 0 || i >= conversionsArray.size() ? null : conversionsArray.get(i));
            String fromId = (((java.util.Objects.equals(fromCurrencyKey, null)))) ? null : this.safeString(entry, fromCurrencyKey);
            String toId = (((java.util.Objects.equals(toCurrencyKey, null)))) ? null : this.safeString(entry, toCurrencyKey);
            if (!java.util.Objects.equals(fromId, null))
            {
                fromCurrency = this.safeCurrency(fromId, null);
            }
            if (!java.util.Objects.equals(toId, null))
            {
                toCurrency = this.safeCurrency(toId, null);
            }
            Map<String, Object> conversion = this.extend(this.parseConversion((Map<String, Object>) (entry), fromCurrency, toCurrency), parameters);
            result.add(conversion);
        }
        List<Object> sorted = this.sortBy(result, "timestamp");
        if (java.util.Objects.equals(code, null))
        {
            return this.filterBySinceLimit(sorted, since, limit, "timestamp", false);
        }
        Map<String, Object> currency = this.safeCurrency(code, null);
        if (java.util.Objects.equals(currency, null))
        {
            throw new ExchangeError((this.id + " parseConversions() could not resolve currency")) ;
        }
        String currencyCode = this.safeString(currency, "code");
        List<Object> fromConversion = this.filterBy(sorted, "fromCurrency", currencyCode);
        List<Object> toConversion = this.filterBy(sorted, "toCurrency", currencyCode);
        List<Object> both = this.arrayConcat(fromConversion, toConversion);
        return this.filterBySinceLimit(both, since, limit, "timestamp", false);
    }

    public Map<String, Object> parseConversion(Map<String, Object> conversion, Map<String, Object> fromCurrency, Map<String, Object> toCurrency)
    {
        throw new NotSupported((this.id + " parseConversion () is not supported yet")) ;
    }

    public Object convertExpireDate(String date)
    {
        if (java.util.Objects.equals(date, null))
        {
            return null;
        }
        // parse YYMMDD to datetime string
        String year = (date == null ? null : ((String)date).substring(0, Math.min(2, ((String)date).length())));
        String month = (date == null ? null : ((String)date).substring(Math.min(2, ((String)date).length()), Math.min(4, ((String)date).length())));
        String day = (date == null ? null : ((String)date).substring(Math.min(4, ((String)date).length()), Math.min(6, ((String)date).length())));
        // the milliseconds are spelled out because every caller writes the result into
        // expiryDatetime, which types.ts documents in the ISO 8601 form with them
        String reconstructedDate = (((((("20" + year) + "-") + month) + "-") + day) + "T00:00:00.000Z");
        return reconstructedDate;
    }

    public String convertExpireDateToMarketIdDate(String date)
    {
        if (java.util.Objects.equals(date, null))
        {
            return null;
        }
        // parse 240119 to 19JAN24
        String year = (date == null ? null : ((String)date).substring(0, Math.min(2, ((String)date).length())));
        String monthRaw = (date == null ? null : ((String)date).substring(Math.min(2, ((String)date).length()), Math.min(4, ((String)date).length())));
        String month = null;
        String day = (date == null ? null : ((String)date).substring(Math.min(4, ((String)date).length()), Math.min(6, ((String)date).length())));
        if (java.util.Objects.equals(monthRaw, "01"))
        {
            month = "JAN";
        } else if (java.util.Objects.equals(monthRaw, "02"))
        {
            month = "FEB";
        } else if (java.util.Objects.equals(monthRaw, "03"))
        {
            month = "MAR";
        } else if (java.util.Objects.equals(monthRaw, "04"))
        {
            month = "APR";
        } else if (java.util.Objects.equals(monthRaw, "05"))
        {
            month = "MAY";
        } else if (java.util.Objects.equals(monthRaw, "06"))
        {
            month = "JUN";
        } else if (java.util.Objects.equals(monthRaw, "07"))
        {
            month = "JUL";
        } else if (java.util.Objects.equals(monthRaw, "08"))
        {
            month = "AUG";
        } else if (java.util.Objects.equals(monthRaw, "09"))
        {
            month = "SEP";
        } else if (java.util.Objects.equals(monthRaw, "10"))
        {
            month = "OCT";
        } else if (java.util.Objects.equals(monthRaw, "11"))
        {
            month = "NOV";
        } else if (java.util.Objects.equals(monthRaw, "12"))
        {
            month = "DEC";
        }
        if (java.util.Objects.equals(month, null))
        {
            throw new BadSymbol(((this.id + " invalid expiry date ") + date)) ;
        }
        String reconstructedDate = ((day + month) + year);
        return reconstructedDate;
    }

    public String convertMarketIdExpireDate(String date)
    {
        if (java.util.Objects.equals(date, null))
        {
            return null;
        }
        // parse 03JAN24 to 240103.
        Map<String, Object> monthMappping = new HashMap<String, Object>() {{
            put( "JAN", "01" );
            put( "FEB", "02" );
            put( "MAR", "03" );
            put( "APR", "04" );
            put( "MAY", "05" );
            put( "JUN", "06" );
            put( "JUL", "07" );
            put( "AUG", "08" );
            put( "SEP", "09" );
            put( "OCT", "10" );
            put( "NOV", "11" );
            put( "DEC", "12" );
        }};
        // if exchange omits first zero and provides i.e. '3JAN24' instead of '03JAN24'
        String datePadded = date;
        if ((date.length() == 6))
        {
            datePadded = ("0" + date);
        }
        String year = (datePadded == null ? null : ((String)datePadded).substring(0, Math.min(2, ((String)datePadded).length())));
        String monthName = (datePadded == null ? null : ((String)datePadded).substring(Math.min(2, ((String)datePadded).length()), Math.min(5, ((String)datePadded).length())));
        String month = this.safeString(monthMappping, monthName);
        String day = (datePadded == null ? null : ((String)datePadded).substring(Math.min(5, ((String)datePadded).length()), Math.min(7, ((String)datePadded).length())));
        if (java.util.Objects.equals(month, null))
        {
            throw new BadSymbol(((this.id + " invalid expiry date ") + date)) ;
        }
        String reconstructedDate = ((day + month) + year);
        return reconstructedDate;
    }

    public CompletableFuture<Object> loadMarketsAndSignIn()
    {
        return BaseExchange.supplyAsync(() -> this.loadMarketsAndSignInCore());
    }

    private Object loadMarketsAndSignInCore()
    {

        (CompletableFuture.allOf(((CompletableFuture<?>) this.loadMarkets(false, new HashMap<String, Object>() {{}})), ((CompletableFuture<?>) this.signIn(new HashMap<String, Object>() {{}})))).join();
        return null;

    }

    public Map<String, Object> parseMarginModification(Map<String, Object> data, Map<String, Object> market)
    {
        if (java.util.Objects.equals(data, null))
        {
            throw new NotSupported((this.id + " parseMarginModification() is not supported yet")) ;
        }
        throw new NotSupported((this.id + " parseMarginModification() is not supported yet")) ;
    }

    public List<Object> parseMarginModifications(Object response, List<String> symbols, String symbolKey, String marketType)
    {
        List<Object> marginModifications = new ArrayList<Object>(Arrays.asList());
        if (java.util.Objects.equals(response, null))
        {
            return marginModifications;
        }
        for (var i = 0; i < ((List<?>)response).size(); i++)
        {
            String marketId = (((java.util.Objects.equals(symbolKey, null)))) ? null : this.safeString((response == null || i < 0 || i >= ((List<?>)response).size() ? null : ((List<?>)response).get(i)), symbolKey);
            Map<String, Object> market = this.safeMarket(marketId, null, null, marketType);
            if ((java.util.Objects.equals(symbols, null)) || this.inArray(market.get("symbol"), symbols))
            {
                marginModifications.add(this.parseMarginModification(this.safeDict(response, i, new HashMap<String, Object>() {{}}), market));
            }
        }
        return marginModifications;
    }

    public CompletableFuture<TransferEntry> fetchTransfer(String id, String code, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTransfer () is not supported yet"))).thenApply(TransferEntry::new);

    }

    public CompletableFuture<List<TransferEntry>> fetchTransfers(String code, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTransfers () is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(TransferEntry::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Object> unWatchOHLCV(String symbol, String timeframe, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOHLCV () is not supported yet")));

    }

    public CompletableFuture<Transaction> withdrawWs(String code, Object amount, Object address, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " withdrawWs () is not supported yet"))).thenApply(Transaction::new);

    }

    public CompletableFuture<Object> unWatchMyTrades(String symbol, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMyTrades () is not supported yet")));

    }

    public CompletableFuture<List<Order>> fetchOrdersByStatusWs(Object status, String symbol, Long since, Long limit, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrdersByStatusWs () is not supported yet"))).thenApply(res -> ((List<?>) res).stream().map(Order::new).collect(Collectors.toList()));

    }

    public CompletableFuture<Object> unWatchBidsAsks(List<String> symbols, Map<String, Object> parameters)
    {

        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchBidsAsks () is not supported yet")));

    }

    public void cleanUnsubscription(Client client, String subHash, String unsubHash, Object subHashIsPrefix)
    {
        if ((!java.util.Objects.equals(unsubHash, null)) && ((unsubHash != null && client.subscriptions.containsKey(unsubHash))))
        {
            client.subscriptions.remove((String)unsubHash);
        }
        if (!java.util.Objects.equals(subHash, null))
        {
            if (!Boolean.TRUE.equals(java.util.Objects.requireNonNullElse(subHashIsPrefix, false)))
            {
                if ((subHash != null && client.subscriptions.containsKey(subHash)))
                {
                    client.subscriptions.remove((String)subHash);
                }
                if ((subHash != null && client.futures.containsKey(subHash)))
                {
                    var error = new UnsubscribeError(((this.id + " ") + subHash));
                    client.reject(error, subHash);
                }
            } else
            {
                List<String> clientSubscriptions = new ArrayList<String>(client.subscriptions.keySet());
                for (var i = 0; i < clientSubscriptions.size(); i++)
                {
                    String sub = (clientSubscriptions == null || i < 0 || i >= clientSubscriptions.size() ? null : clientSubscriptions.get(i));
                    if (sub.startsWith(((String)subHash)))
                    {
                        client.subscriptions.remove(sub);
                    }
                }
                List<String> clientFutures = new ArrayList<String>(client.futures.keySet());
                for (var i = 0; i < clientFutures.size(); i++)
                {
                    String future = (clientFutures == null || i < 0 || i >= clientFutures.size() ? null : clientFutures.get(i));
                    if (future.startsWith(((String)subHash)))
                    {
                        var error = new UnsubscribeError(((this.id + " ") + future));
                        client.reject(error, future);
                    }
                }
            }
        }
        client.resolve(true, unsubHash);
    }

    public void cleanCache(Object subscription)
    {
        String topic = this.safeString(subscription, "topic");
        List<Object> symbols = this.safeList(subscription, "symbols", new ArrayList<Object>(Arrays.asList()));
        Integer symbolsLength = (symbols == null ? 0 : ((List<?>)symbols).size());
        if (java.util.Objects.equals(topic, "ohlcv"))
        {
            List<List<Object>> symbolsAndTimeframes = this.safeList(subscription, "symbolsAndTimeframes", new ArrayList<Object>(Arrays.asList()));
            for (var i = 0; i < symbolsAndTimeframes.size(); i++)
            {
                List<Object> symbolAndTimeFrame = (symbolsAndTimeframes == null || i < 0 || i >= symbolsAndTimeframes.size() ? null : symbolsAndTimeframes.get(i));
                String symbol = this.safeString(symbolAndTimeFrame, 0);
                String timeframe = this.safeString(symbolAndTimeFrame, 1);
                if (java.util.Objects.equals(symbol, null))
                {
                    throw new ArgumentsRequired((this.id + " cleanCache() requires a symbol argument")) ;
                }
                if (java.util.Objects.equals(timeframe, null))
                {
                    throw new ArgumentsRequired((this.id + " cleanCache() requires a timeframe argument")) ;
                }
                if (((Map<?, ?>)this.ohlcvs).containsKey(symbol))
                {
                    if (((Map<?, ?>)((Map<?, ?>)this.ohlcvs).get(symbol)).containsKey(timeframe))
                    {
                        ((Map<String,Object>)((Map<?, ?>)this.ohlcvs).get(symbol)).remove(timeframe);
                    }
                }
            }
        } else if ((symbolsLength != null && symbolsLength > 0))
        {
            for (var i = 0; i < (symbols == null ? 0 : ((List<?>)symbols).size()); i++)
            {
                String symbol = this.safeString(symbols, i, "");
                if (java.util.Objects.equals(topic, "trades"))
                {
                    if (((Map<?, ?>)this.trades).containsKey(symbol))
                    {
                        ((Map<String,Object>)this.trades).remove(symbol);
                    }
                } else if (java.util.Objects.equals(topic, "orderbook"))
                {
                    if (this.orderbooks.containsKey(symbol))
                    {
                        this.orderbooks.remove(symbol);
                    }
                } else if (java.util.Objects.equals(topic, "ticker"))
                {
                    if (this.tickers.containsKey(symbol))
                    {
                        this.tickers.remove(symbol);
                    }
                } else if (java.util.Objects.equals(topic, "bidsasks"))
                {
                    if (this.bidsasks.containsKey(symbol))
                    {
                        this.bidsasks.remove(symbol);
                    }
                }
            }
        } else
        {
            if (java.util.Objects.equals(topic, "myTrades"))
            {
                this.myTrades = null;
            } else if (java.util.Objects.equals(topic, "orders"))
            {
                this.orders = null;
            } else if (java.util.Objects.equals(topic, "positions") && (!java.util.Objects.equals(this.positions, null)))
            {
                this.positions = null;
                List<Object> clients = (this.clients == null ? new ArrayList<Object>() : new ArrayList<Object>(this.clients.values()));
                for (var i = 0; i < clients.size(); i++)
                {
                    Client client = (Client)(clients == null || i < 0 || i >= clients.size() ? null : clients.get(i));
                    if (client.futures.containsKey("fetchPositionsSnapshot"))
                    {
                        client.futures.remove("fetchPositionsSnapshot");
                    }
                }
            } else if ((java.util.Objects.equals(topic, "ticker") || java.util.Objects.equals(topic, "markPrice")) && (!java.util.Objects.equals(this.tickers, null)))
            {
                List<String> tickerSymbols = (this.tickers == null ? new ArrayList<String>() : new ArrayList<String>(this.tickers.keySet()));
                for (var i = 0; i < tickerSymbols.size(); i++)
                {
                    String tickerSymbol = (tickerSymbols == null || i < 0 || i >= tickerSymbols.size() ? null : tickerSymbols.get(i));
                    if (this.tickers.containsKey(tickerSymbol))
                    {
                        this.tickers.remove(tickerSymbol);
                    }
                }
            } else if (java.util.Objects.equals(topic, "bidsasks") && (!java.util.Objects.equals(this.bidsasks, null)))
            {
                List<String> bidsaskSymbols = (this.bidsasks == null ? new ArrayList<String>() : new ArrayList<String>(this.bidsasks.keySet()));
                for (var i = 0; i < bidsaskSymbols.size(); i++)
                {
                    String bidsaskSymbol = (bidsaskSymbols == null || i < 0 || i >= bidsaskSymbols.size() ? null : bidsaskSymbols.get(i));
                    if (this.bidsasks.containsKey(bidsaskSymbol))
                    {
                        this.bidsasks.remove(bidsaskSymbol);
                    }
                }
            }
        }
    }

    public String timeframeFromMilliseconds(Object ms)
    {
        Long msInt = this.parseToInt(ms);
        if ((msInt == null || msInt <= 0))
        {
            return "";
        }
        Integer second = 1000;
        Long minute = (60L * ((long) second));
        Long hour = (60L * minute);
        Long day = (24L * hour);
        Long week = (7L * day);
        if (((((double) msInt) % ((double) week)) == 0))
        {
            return (String.valueOf(this.parseToInt((((double) msInt) / ((double) week)))) + "w");
        }
        if (((((double) msInt) % ((double) day)) == 0))
        {
            return (String.valueOf(this.parseToInt((((double) msInt) / ((double) day)))) + "d");
        }
        if (((((double) msInt) % ((double) hour)) == 0))
        {
            return (String.valueOf(this.parseToInt((((double) msInt) / ((double) hour)))) + "h");
        }
        if (((((double) msInt) % ((double) minute)) == 0))
        {
            return (String.valueOf(this.parseToInt((((double) msInt) / ((double) minute)))) + "m");
        }
        if (((((double) msInt) % ((double) 1000)) == 0))
        {
            return (String.valueOf(this.parseToInt((((double) msInt) / ((double) 1000)))) + "s");
        }
        return "";
    }

    public CompletableFuture<Boolean> isUTAEnabled(Map<String, Object> parameters)
    {
        return BaseExchange.supplyAsync(() -> this.isUTAEnabledCore(parameters));
    }

    private Boolean isUTAEnabledCore(Map<String, Object> parameters)
    {

        return false;  // stub

    }
}
