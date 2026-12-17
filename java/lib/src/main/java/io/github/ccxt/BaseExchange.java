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
import io.github.ccxt.types.AllGreeks;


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
        schemas.put("perpDeploy", new MsgpackSchema("type", "setFundingPremiumFormulas"));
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

    public Map<String, Object> describe() {
        return new HashMap<String, Object>() {{ put("id", BaseExchange.this.id); put("name", BaseExchange.this.name); put("countries", BaseExchange.this.countries); put("enableRateLimit", BaseExchange.this.enableRateLimit); put("rateLimit", BaseExchange.this.rateLimit); put("rateLimiterAlgorithm", BaseExchange.this.rateLimiterAlgorithm); put("timeout", BaseExchange.this.timeout); put("certified", BaseExchange.this.certified); put("pro", BaseExchange.this.pro); put("alias", BaseExchange.this.alias); put("dex", false); put("has", new HashMap<String, Object>() {{ put("publicAPI", true); put("privateAPI", true); put("CORS", null); put("sandbox", null); put("spot", null); put("margin", null); put("swap", null); put("future", null); put("option", null); put("index", null); put("addMargin", null); put("borrowCrossMargin", null); put("borrowIsolatedMargin", null); put("borrowMargin", null); put("cancelAllOrders", null); put("cancelAllOrdersWs", null); put("cancelOrder", null); put("cancelOrderWithClientOrderId", null); put("cancelOrderWs", null); put("cancelOrders", null); put("cancelOrdersWithClientOrderId", null); put("cancelOrdersWs", null); put("closeAllPositions", null); put("closePosition", null); put("createDepositAddress", null); put("createLimitBuyOrder", null); put("createLimitBuyOrderWs", null); put("createLimitOrder", null); put("createLimitOrderWs", null); put("createLimitSellOrder", null); put("createLimitSellOrderWs", null); put("createMarketBuyOrder", null); put("createMarketBuyOrderWs", null); put("createMarketBuyOrderWithCost", null); put("createMarketBuyOrderWithCostWs", null); put("createMarketOrder", null); put("createMarketOrderWs", null); put("createMarketOrderWithCost", null); put("createMarketOrderWithCostWs", null); put("createMarketSellOrder", null); put("createMarketSellOrderWs", null); put("createMarketSellOrderWithCost", null); put("createMarketSellOrderWithCostWs", null); put("createOrder", null); put("createOrderWs", null); put("createOrders", null); put("createOrderWithTakeProfitAndStopLoss", null); put("createOrderWithTakeProfitAndStopLossWs", null); put("createPostOnlyOrder", null); put("createPostOnlyOrderWs", null); put("createReduceOnlyOrder", null); put("createReduceOnlyOrderWs", null); put("createStopLimitOrder", null); put("createStopLimitOrderWs", null); put("createStopLossOrder", null); put("createStopLossOrderWs", null); put("createStopMarketOrder", null); put("createStopMarketOrderWs", null); put("createStopOrder", null); put("createStopOrderWs", null); put("createTakeProfitOrder", null); put("createTakeProfitOrderWs", null); put("createTrailingAmountOrder", null); put("createTrailingAmountOrderWs", null); put("createTrailingPercentOrder", null); put("createTrailingPercentOrderWs", null); put("createTriggerOrder", null); put("createTriggerOrderWs", null); put("deposit", null); put("editOrder", "emulated"); put("editOrderWithClientOrderId", null); put("editOrders", null); put("editOrderWs", null); put("fetchAccounts", null); put("fetchADLRank", null); put("fetchBalance", null); put("fetchBalanceWs", null); put("fetchBidsAsks", null); put("fetchBorrowInterest", null); put("fetchBorrowRate", null); put("fetchBorrowRateHistories", null); put("fetchBorrowRateHistory", null); put("fetchBorrowRates", null); put("fetchBorrowRatesPerSymbol", null); put("fetchCanceledAndClosedOrders", null); put("fetchCanceledOrders", null); put("fetchClosedOrder", null); put("fetchClosedOrders", null); put("fetchClosedOrdersWs", null); put("fetchConvertCurrencies", null); put("fetchConvertQuote", null); put("fetchConvertTrade", null); put("fetchConvertTradeHistory", null); put("fetchCrossBorrowRate", null); put("fetchCrossBorrowRates", null); put("fetchCurrencies", "emulated"); put("fetchCurrenciesWs", "emulated"); put("fetchDeposit", null); put("fetchDepositAddress", null); put("fetchDepositAddresses", null); put("fetchDepositAddressesByNetwork", null); put("fetchDeposits", null); put("fetchDepositsWithdrawals", null); put("fetchDepositsWs", null); put("fetchDepositWithdrawFee", null); put("fetchDepositWithdrawFees", null); put("fetchFundingHistory", null); put("fetchFundingRate", null); put("fetchFundingRateHistory", null); put("fetchFundingInterval", null); put("fetchFundingIntervals", null); put("fetchFundingRates", null); put("fetchGreeks", null); put("fetchIndexOHLCV", null); put("fetchIsolatedBorrowRate", null); put("fetchIsolatedBorrowRates", null); put("fetchMarginAdjustmentHistory", null); put("fetchIsolatedPositions", null); put("fetchL2OrderBook", null); put("fetchL3OrderBook", null); put("fetchLastPrices", null); put("fetchLedger", null); put("fetchLedgerEntry", null); put("fetchLeverage", null); put("fetchLeverages", null); put("fetchLeverageTiers", null); put("fetchLiquidations", null); put("fetchLongShortRatio", null); put("fetchLongShortRatioHistory", null); put("fetchMarginMode", null); put("fetchMarginModes", null); put("fetchMarketLeverageTiers", null); put("fetchMarkets", true); put("fetchMarketsWs", null); put("fetchMarkOHLCV", null); put("fetchMyLiquidations", null); put("fetchMySettlementHistory", null); put("fetchMyTrades", null); put("fetchMyTradesWs", null); put("fetchOHLCV", null); put("fetchOHLCVWs", null); put("fetchOpenInterest", null); put("fetchOpenInterests", null); put("fetchOpenInterestHistory", null); put("fetchOpenOrder", null); put("fetchOpenOrders", null); put("fetchOpenOrdersWs", null); put("fetchOption", null); put("fetchOptionChain", null); put("fetchOrder", null); put("fetchOrderWithClientOrderId", null); put("fetchOrderBook", null); put("fetchOrderBooks", null); put("fetchOrderBookWs", null); put("fetchOrders", null); put("fetchOrdersByStatus", null); put("fetchOrdersWs", null); put("fetchOrderTrades", null); put("fetchOrderWs", null); put("fetchPosition", null); put("fetchPositionADLRank", null); put("fetchPositionsADLRank", null); put("fetchPositionHistory", null); put("fetchPositionsHistory", null); put("fetchPositionWs", null); put("fetchPositionMode", null); put("fetchPositions", null); put("fetchPositionsWs", null); put("fetchPositionsForSymbol", null); put("fetchPositionsForSymbolWs", null); put("fetchPositionsRisk", null); put("fetchPremiumIndexOHLCV", null); put("fetchSettlementHistory", null); put("fetchStatus", null); put("fetchTicker", "emulated"); put("fetchTickerWs", null); put("fetchTickers", null); put("fetchMarkPrices", null); put("fetchTickersWs", null); put("fetchTime", null); put("fetchTrades", null); put("fetchTradesWs", null); put("fetchTradingFee", null); put("fetchTradingFees", null); put("fetchTradingFeesWs", null); put("fetchTradingLimits", null); put("fetchTransactionFee", null); put("fetchTransactionFees", null); put("fetchTransactions", null); put("fetchTransfer", null); put("fetchTransfers", null); put("fetchUnderlyingAssets", null); put("fetchVolatilityHistory", null); put("fetchWithdrawAddresses", null); put("fetchWithdrawal", null); put("fetchWithdrawals", null); put("fetchWithdrawalsWs", null); put("fetchWithdrawalWhitelist", null); put("reduceMargin", null); put("repayCrossMargin", null); put("repayIsolatedMargin", null); put("setLeverage", null); put("setMargin", null); put("setMarginMode", null); put("setPositionMode", null); put("signIn", null); put("transfer", null); put("watchBalance", null); put("watchMyTrades", null); put("watchOHLCV", null); put("watchOHLCVForSymbols", null); put("watchOrderBook", null); put("watchBidsAsks", null); put("watchOrderBookForSymbols", null); put("watchOrders", null); put("watchOrdersForSymbols", null); put("watchPosition", null); put("watchPositions", null); put("watchStatus", null); put("watchTicker", null); put("watchTickers", null); put("watchTrades", null); put("watchTradesForSymbols", null); put("watchLiquidations", null); put("watchLiquidationsForSymbols", null); put("watchMyLiquidations", null); put("unWatchOrders", null); put("unWatchTrades", null); put("unWatchTradesForSymbols", null); put("unWatchOHLCVForSymbols", null); put("unWatchOrderBookForSymbols", null); put("unWatchPositions", null); put("unWatchOrderBook", null); put("unWatchTickers", null); put("unWatchMyTrades", null); put("unWatchTicker", null); put("unWatchOHLCV", null); put("watchMyLiquidationsForSymbols", null); put("withdraw", null); put("ws", null); }}); put("urls", new HashMap<String, Object>() {{ put("logo", null); put("api", null); put("test", null); put("www", null); put("doc", null); put("api_management", null); put("fees", null); put("referral", null); }}); put("api", null); put("requiredCredentials", new HashMap<String, Object>() {{ put("apiKey", true); put("secret", true); put("uid", false); put("accountId", false); put("login", false); put("password", false); put("twofa", false); put("privateKey", false); put("walletAddress", false); put("token", false); }}); put("markets", null); put("currencies", new HashMap<String, Object>()); put("timeframes", null); put("fees", new HashMap<String, Object>() {{ put("trading", new HashMap<String, Object>() {{ put("tierBased", null); put("percentage", null); put("taker", null); put("maker", null); }}); put("funding", new HashMap<String, Object>() {{ put("tierBased", null); put("percentage", null); put("withdraw", new HashMap<String, Object>()); put("deposit", new HashMap<String, Object>()); }}); }}); put("status", new HashMap<String, Object>() {{ put("status", "ok"); put("updated", null); put("eta", null); put("url", null); put("info", null); }}); put("exceptions", null); put("httpExceptions", new HashMap<String, Object>() {{ put("422", ExchangeError.class); put("418", DDoSProtection.class); put("429", RateLimitExceeded.class); put("404", ExchangeNotAvailable.class); put("409", ExchangeNotAvailable.class); put("410", ExchangeNotAvailable.class); put("451", ExchangeNotAvailable.class); put("500", ExchangeNotAvailable.class); put("501", ExchangeNotAvailable.class); put("502", ExchangeNotAvailable.class); put("520", ExchangeNotAvailable.class); put("521", ExchangeNotAvailable.class); put("522", ExchangeNotAvailable.class); put("525", ExchangeNotAvailable.class); put("526", ExchangeNotAvailable.class); put("400", ExchangeNotAvailable.class); put("403", ExchangeNotAvailable.class); put("405", ExchangeNotAvailable.class); put("503", ExchangeNotAvailable.class); put("530", ExchangeNotAvailable.class); put("408", RequestTimeout.class); put("504", RequestTimeout.class); put("401", AuthenticationError.class); put("407", AuthenticationError.class); put("511", AuthenticationError.class); }}); put("commonCurrencies", new HashMap<String, Object>() {{ put("XBT", "BTC"); put("BCHSV", "BSV"); }}); put("precisionMode", TICK_SIZE); put("paddingMode", NO_PADDING); put("limits", new HashMap<String, Object>() {{ put("leverage", new HashMap<String, Object>() {{ put("min", null); put("max", null); }}); put("amount", new HashMap<String, Object>() {{ put("min", null); put("max", null); }}); put("price", new HashMap<String, Object>() {{ put("min", null); put("max", null); }}); put("cost", new HashMap<String, Object>() {{ put("min", null); put("max", null); }}); }}); put("rollingWindowSize", 60000L); }};
    }

    public void cleanRestData() {
        this.ids = null;
        this.markets = (Map<String, Object>) null;
        this.markets_by_id = (Map<String, Object>) null;
        this.symbols = (List<String>) (Object) (new ArrayList<Object>());
        this.codes = (List<Object>) null;
        this.currencies = this.createSafeDictionary();
        this.currencies_by_id = (Map<String, Object>) null;
        this.baseCurrencies = (Map<String, Object>) null;
        this.quoteCurrencies = (Map<String, Object>) null;
        this.last_http_response = null;
        // this.last_json_response = undefined; // not unified prop
        this.last_response_headers = null;
        this.last_request_headers = null;
    }

    public void cleanWsData() {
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
        this.positionsByType = this.createSafeDictionary(true);
    }

    public Object beforeClose() {
        // called first by close (), a derived exchange overrides it to stop its own background loops
        // (e.g. scheduled keep-alive requests that would otherwise keep the event loop alive)
        return null;
    }

    public Object safeDictN(Object dictionaryOrList, Object keys, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (this.isDictionary(value)) {
            return value;
        }
        return defaultValue;
    }

    public Object safeDict(Object dictionaryOrList, Object key, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (this.isDictionary(value)) {
            return value;
        }
        return defaultValue;
    }

    public Object safeDict2(Object dictionaryOrList, Object key1, Object key2, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key1);
        if (this.isDictionary(value)) {
            return value;
        }
        Object value2 = this.safeValue(dictionaryOrList, key2);
        if (this.isDictionary(value2)) {
            return value2;
        }
        return defaultValue;
    }

    public Object safeListN(Object dictionaryOrList, Object keys, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (((value) == null)) {
            return defaultValue;
        }
        if (((value) instanceof List)) {
            return value;
        }
        return defaultValue;
    }

    public Object safeList2(Object dictionaryOrList, Object key1, Object key2, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key1);
        if ((((((value) != null))) && (((value) instanceof List)))) {
            return value;
        }
        Object value2 = this.safeValue(dictionaryOrList, key2);
        if ((((((value2) != null))) && (((value2) instanceof List)))) {
            return value2;
        }
        return defaultValue;
    }

    public List<Object> safeStringList(Object dictionaryOrList, Object keys) {
        /**
         * @ignore
         * @method
         * @description a value that is a string or a list of strings by API contract, read as a list (a string becomes a one-element list)
         * @returns {string[]|undefined}
         */
        String str = this.safeStringN(dictionaryOrList, keys);
        if (((str) != null)) {
            return new ArrayList<Object>(Arrays.asList(str));
        }
        return (List<Object>) (Object) (this.safeListN(dictionaryOrList, keys, null));
    }

    public Object safeList(Object dictionaryOrList, Object key, Object defaultValue) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        Object value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (((value) == null)) {
            return defaultValue;
        }
        if (((value) instanceof List)) {
            return value;
        }
        return defaultValue;
    }

    public void handleDeltas(io.github.ccxt.ws.OrderBookSide bookside, List<Object> deltas) {
        for (int i = 0; i < (int) ((long) (deltas).size()); i++) {
            this.handleDelta(bookside, ((deltas) == null || (i) < 0 || (i) >= (deltas).size() ? null : (deltas).get(i)));
        }
    }

    public void handleDelta(io.github.ccxt.ws.OrderBookSide bookside, Object delta) {
        throw new NotSupported((this.id + " handleDelta not supported yet"));
    }

    public void handleBookDeltas(io.github.ccxt.ws.WsOrderBook orderbook, List<Object> deltas) {
        for (int i = 0; i < (int) ((long) (deltas).size()); i++) {
            this.handleBookDelta(orderbook, ((deltas) == null || (i) < 0 || (i) >= (deltas).size() ? null : (deltas).get(i)));
        }
    }

    public void handleBookDelta(io.github.ccxt.ws.WsOrderBook orderbook, Object delta) {
        throw new NotSupported((this.id + " handleBookDelta not supported yet"));
    }

    public void handleDeltasWithKeys(Object bookSide, Object deltas, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        for (int i = 0; i < (int) ((long) ((List<?>) (deltas)).size()); i++) {
            List<Object> bidAsk = (List<Object>) (Object) (this.parseOrderBookBidAsk(((deltas) == null || (i) < 0 || (i) >= ((List<?>) (deltas)).size() ? null : ((List<?>) (deltas)).get(i)), priceKey, amountKey, countOrIdKey));
            ((IOrderBookSide) bookSide).storeArray(bidAsk);
        }
    }

    public Long getCacheIndex(Object orderbook, Object deltas) {
        // return the first index of the cache that can be applied to the orderbook or -1 if not possible.
        return Long.valueOf((-(1L)));
    }

    public List<Object> arraysConcat(Object arraysOfArrays) {
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (arraysOfArrays)).size()); i++) {
            result = this.arrayConcat(result, ((arraysOfArrays) == null || (i) < 0 || (i) >= ((List<?>) (arraysOfArrays)).size() ? null : ((List<?>) (arraysOfArrays)).get(i)));
        }
        return result;
    }

    public String findTimeframe(String timeframe, Object timeframes) {
        Map<String, Object> timeframesResolved = (Map<String, Object>) (Object) ((((((timeframes) == null))) ? (this.timeframes) : (timeframes)));
        List<String> keys = new ArrayList<String>((timeframesResolved).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            if (java.util.Objects.equals(this.safeString(timeframesResolved, key), timeframe)) {
                return key;
            }
        }
        return null;
    }

    public Object checkProxyUrlSettings(String url, String method, Map<String, Object> headers, Object body) {
        List<String> usedProxies = (List<String>) (Object) (new ArrayList<Object>());
        String proxyUrl = null;
        if (((this.proxyUrl) != null)) {
            (usedProxies).add("proxyUrl");
            proxyUrl = (String) (this.proxyUrl);
        }
        if (((this.proxy_url) != null)) {
            (usedProxies).add("proxy_url");
            proxyUrl = (String) (this.proxy_url);
        }
        if (((this.proxyUrlCallback) != null)) {
            (usedProxies).add("proxyUrlCallback");
            proxyUrl = (String) (this.proxyUrlCallback.call(url, method, headers, body));
        }
        if (((this.proxy_url_callback) != null)) {
            (usedProxies).add("proxy_url_callback");
            proxyUrl = (String) (this.proxy_url_callback.call(url, method, headers, body));
        }
        // backwards-compatibility
        if (((this.proxy) != null)) {
            (usedProxies).add("proxy");
            proxyUrl = (String) (this.proxy);
        }
        Long length = Long.valueOf((long) (usedProxies).size());
        if (((length) != null && ((length).longValue() > (1L)))) {
            String joinedProxyNames = String.join(",", usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from : proxyUrl, proxy_url, proxyUrlCallback, proxy_url_callback"));
        }
        return proxyUrl;
    }

    public Object urlEncoderForProxyUrl(Object targetUrl) {
        // to be overriden
        if ((((long) (((String) (targetUrl)) == null ? -1 : ((String) (targetUrl)).indexOf("?"))) >= (0L))) {
            return this.encodeURIComponent(targetUrl);
        }
        return targetUrl;
    }

    public Object checkProxySettings(String url, String method, Map<String, Object> headers, Object body) {
        List<String> usedProxies = (List<String>) (Object) (new ArrayList<Object>());
        String httpProxy = null;
        String httpsProxy = null;
        String socksProxy = null;
        // httpProxy
        Boolean isHttpProxyDefined = (Boolean) (this.valueIsDefined(this.httpProxy));
        Boolean isHttp_proxy_defined = (Boolean) (this.valueIsDefined(this.http_proxy));
        if (((Boolean.TRUE.equals(isHttpProxyDefined)) || (Boolean.TRUE.equals(isHttp_proxy_defined)))) {
            (usedProxies).add("httpProxy");
            httpProxy = (String) (((Boolean.TRUE.equals(isHttpProxyDefined)) ? (this.httpProxy) : (this.http_proxy)));
        }
        Boolean ishttpProxyCallbackDefined = (Boolean) (this.valueIsDefined(this.httpProxyCallback));
        Boolean ishttp_proxy_callback_defined = (Boolean) (this.valueIsDefined(this.http_proxy_callback));
        if (((Boolean.TRUE.equals(ishttpProxyCallbackDefined)) || (Boolean.TRUE.equals(ishttp_proxy_callback_defined)))) {
            (usedProxies).add("httpProxyCallback");
            httpProxy = (String) (((Boolean.TRUE.equals(ishttpProxyCallbackDefined)) ? (this.httpProxyCallback.call(url, method, headers, body)) : (this.http_proxy_callback.call(url, method, headers, body))));
        }
        // httpsProxy
        Boolean isHttpsProxyDefined = (Boolean) (this.valueIsDefined(this.httpsProxy));
        Boolean isHttps_proxy_defined = (Boolean) (this.valueIsDefined(this.https_proxy));
        if (((Boolean.TRUE.equals(isHttpsProxyDefined)) || (Boolean.TRUE.equals(isHttps_proxy_defined)))) {
            (usedProxies).add("httpsProxy");
            httpsProxy = (String) (((Boolean.TRUE.equals(isHttpsProxyDefined)) ? (this.httpsProxy) : (this.https_proxy)));
        }
        Boolean ishttpsProxyCallbackDefined = (Boolean) (this.valueIsDefined(this.httpsProxyCallback));
        Boolean ishttps_proxy_callback_defined = (Boolean) (this.valueIsDefined(this.https_proxy_callback));
        if (((Boolean.TRUE.equals(ishttpsProxyCallbackDefined)) || (Boolean.TRUE.equals(ishttps_proxy_callback_defined)))) {
            (usedProxies).add("httpsProxyCallback");
            httpsProxy = (String) (((Boolean.TRUE.equals(ishttpsProxyCallbackDefined)) ? (this.httpsProxyCallback.call(url, method, headers, body)) : (this.https_proxy_callback.call(url, method, headers, body))));
        }
        // socksProxy
        Boolean isSocksProxyDefined = (Boolean) (this.valueIsDefined(this.socksProxy));
        Boolean isSocks_proxy_defined = (Boolean) (this.valueIsDefined(this.socks_proxy));
        if (((Boolean.TRUE.equals(isSocksProxyDefined)) || (Boolean.TRUE.equals(isSocks_proxy_defined)))) {
            (usedProxies).add("socksProxy");
            socksProxy = (String) (((Boolean.TRUE.equals(isSocksProxyDefined)) ? (this.socksProxy) : (this.socks_proxy)));
        }
        Boolean issocksProxyCallbackDefined = (Boolean) (this.valueIsDefined(this.socksProxyCallback));
        Boolean issocks_proxy_callback_defined = (Boolean) (this.valueIsDefined(this.socks_proxy_callback));
        if (((Boolean.TRUE.equals(issocksProxyCallbackDefined)) || (Boolean.TRUE.equals(issocks_proxy_callback_defined)))) {
            (usedProxies).add("socksProxyCallback");
            socksProxy = (String) (((Boolean.TRUE.equals(issocksProxyCallbackDefined)) ? (this.socksProxyCallback.call(url, method, headers, body)) : (this.socks_proxy_callback.call(url, method, headers, body))));
        }
        // check
        Long length = Long.valueOf((long) (usedProxies).size());
        if (((length) != null && ((length).longValue() > (1L)))) {
            String joinedProxyNames = String.join(",", usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from: httpProxy, httpsProxy, httpProxyCallback, httpsProxyCallback, socksProxy, socksProxyCallback"));
        }
        return new ArrayList<String>(Arrays.asList(httpProxy, httpsProxy, socksProxy));
    }

    public Object checkWsProxySettings() {
        List<String> usedProxies = (List<String>) (Object) (new ArrayList<Object>());
        String wsProxy = null;
        String wssProxy = null;
        String wsSocksProxy = null;
        // ws proxy
        Boolean isWsProxyDefined = (Boolean) (this.valueIsDefined(this.wsProxy));
        Boolean is_ws_proxy_defined = (Boolean) (this.valueIsDefined(this.ws_proxy));
        if (((Boolean.TRUE.equals(isWsProxyDefined)) || (Boolean.TRUE.equals(is_ws_proxy_defined)))) {
            (usedProxies).add("wsProxy");
            wsProxy = (String) ((((Boolean.TRUE.equals(isWsProxyDefined))) ? (this.wsProxy) : (this.ws_proxy)));
        }
        // wss proxy
        Boolean isWssProxyDefined = (Boolean) (this.valueIsDefined(this.wssProxy));
        Boolean is_wss_proxy_defined = (Boolean) (this.valueIsDefined(this.wss_proxy));
        if (((Boolean.TRUE.equals(isWssProxyDefined)) || (Boolean.TRUE.equals(is_wss_proxy_defined)))) {
            (usedProxies).add("wssProxy");
            wssProxy = (String) ((((Boolean.TRUE.equals(isWssProxyDefined))) ? (this.wssProxy) : (this.wss_proxy)));
        }
        // ws socks proxy
        Boolean isWsSocksProxyDefined = (Boolean) (this.valueIsDefined(this.wsSocksProxy));
        Boolean is_ws_socks_proxy_defined = (Boolean) (this.valueIsDefined(this.ws_socks_proxy));
        if (((Boolean.TRUE.equals(isWsSocksProxyDefined)) || (Boolean.TRUE.equals(is_ws_socks_proxy_defined)))) {
            (usedProxies).add("wsSocksProxy");
            wsSocksProxy = (String) ((((Boolean.TRUE.equals(isWsSocksProxyDefined))) ? (this.wsSocksProxy) : (this.ws_socks_proxy)));
        }
        // check
        Long length = Long.valueOf((long) (usedProxies).size());
        if (((length) != null && ((length).longValue() > (1L)))) {
            String joinedProxyNames = String.join(",", usedProxies);
            throw new InvalidProxySettings((((this.id + " you have multiple conflicting proxy settings (") + joinedProxyNames) + "), please use only one from: wsProxy, wssProxy, wsSocksProxy"));
        }
        return new ArrayList<String>(Arrays.asList(wsProxy, wssProxy, wsSocksProxy));
    }

    public void checkConflictingProxies(String proxyAgentSet, String proxyUrlSet) {
        Boolean proxyAgentIsSet = (((((((proxyAgentSet) != null))) && ((((proxyAgentSet) != null))))) && ((!java.util.Objects.equals(proxyAgentSet, ""))));
        Boolean proxyUrlIsSet = (((((((proxyUrlSet) != null))) && ((((proxyUrlSet) != null))))) && ((!java.util.Objects.equals(proxyUrlSet, ""))));
        if (((Boolean.TRUE.equals(proxyAgentIsSet)) && (Boolean.TRUE.equals(proxyUrlIsSet)))) {
            throw new InvalidProxySettings((this.id + " you have multiple conflicting proxy settings, please use only one from : proxyUrl, httpProxy, httpsProxy, socksProxy"));
        }
    }

    public Object checkAddress(String address, String code, String tag) {
        if (((address) == null)) {
            throw new InvalidAddress((this.id + " address is undefined"));
        }
        // check the address is not the same letter like 'aaaaa' nor too short nor has a space
        List<Object> uniqChars = (List<Object>) (Object) ((this.unique(this.stringToCharsArray(address))));
        Long length = Long.valueOf((long) (uniqChars).size());
        if (((((java.util.Objects.equals(length, 1L)) || ((((long) (address).length()) < (this.minFundingAddressLength))))) || ((((long) ((address) == null ? -1 : (address).indexOf(" "))) > ((-(1L))))))) {
            throw new InvalidAddress((((((this.id + " address is invalid or has less than ") + String.valueOf(this.minFundingAddressLength)) + " characters: \"") + String.valueOf(address)) + "\""));
        }
        if (((code) != null)) {
            List<Object> tagRequiredCurrencies = this.safeList(this.options, "withdrawTagRequiredCurrencies", new ArrayList<Object>());
            if (this.inArray(code, tagRequiredCurrencies)) {
                if (((tag) == null)) {
                    throw new ArgumentsRequired(((this.id + " withdraw() requires params[\"tag\"] for ") + code));
                }
            }
        }
        return address;
    }

    public List<Object> findMessageHashes(Client client, Object element) {
        List<String> result = (List<String>) (Object) (new ArrayList<Object>());
        List<String> messageHashes = new ArrayList<String>((client.futures).keySet());
        for (int i = 0; i < (int) ((long) (messageHashes).size()); i++) {
            String messageHash = ((messageHashes) == null || (i) < 0 || (i) >= (messageHashes).size() ? null : (messageHashes).get(i));
            if ((((long) ((messageHash) == null ? -1 : (messageHash).indexOf((String) (element)))) >= (0L))) {
                (result).add(messageHash);
            }
        }
        return (List<Object>) (Object) (result);
    }

    public List<Object> filterByLimit(List<Object> array, Long limit, Object key, Object fromStart) {
        if (key == null) { key = "timestamp"; }
        if (fromStart == null) { fromStart = false; }
        if (((((limit) != null)) && (((limit) != null)))) {
            Long arrayLength = Long.valueOf((long) (array).size());
            if (((arrayLength) != null && ((arrayLength).longValue() > (0L)))) {
                Boolean ascending = true;
                // a missing key reads as undefined, so no presence test is needed
                Double first = this.safeFloat(((array) == null || (0) < 0 || (0) >= (array).size() ? null : (array).get(0)), key);
                int _ix0 = (int) ((java.util.Objects.requireNonNullElse(arrayLength, 0L).longValue() - 1L));
                Double last = this.safeFloat(((array) == null || (_ix0) < 0 || (_ix0) >= (array).size() ? null : (array).get(_ix0)), key);
                if (((((first) != null)) && (((last) != null)))) {
                    ascending = ((last) != null && (first) != null && ((last).doubleValue() >= (first).doubleValue()));
                }
                if (((fromStart) != null && !Boolean.FALSE.equals(fromStart) && !"".equals(fromStart))) {
                    if (Boolean.TRUE.equals(ascending)) {
                        Long limitResolved = (((((limit) != null && (arrayLength) != null && ((limit).longValue() > (arrayLength).longValue())))) ? (arrayLength) : (limit));
                        return this.arraySlice(array, 0L, limitResolved);
                    }
                } else if (!(Boolean.TRUE.equals(ascending))) {
                    return this.arraySlice(array, 0L, limit);
                }
                return this.arraySlice(array, (-(java.util.Objects.requireNonNullElse(limit, 0L).longValue())));
            }
        }
        return array;
    }

    public List<Object> filterBySinceLimit(Object array, Long since, Long limit, Object key, Object tail) {
        if (key == null) { key = "timestamp"; }
        if (tail == null) { tail = false; }
        if (((array) == null)) {
            return new ArrayList<Object>();
        }
        Boolean sinceIsDefined = ((((since) != null)) && (((since) != null)));
        List<Object> parsedArray = (List<Object>) (Object) (this.toArray(array));
        List<Object> result = parsedArray;
        if (Boolean.TRUE.equals(sinceIsDefined)) {
            result = new ArrayList<Object>();
            for (int i = 0; i < (int) ((long) (parsedArray).size()); i++) {
                Object entry = ((parsedArray) == null || (i) < 0 || (i) >= (parsedArray).size() ? null : (parsedArray).get(i));
                Long value = this.safeInteger(entry, key);
                if ((((((((value) != null))) && ((!java.util.Objects.equals(value, 0L))))) && ((((value) != null && (since) != null && ((value).longValue() >= (since).longValue())))))) {
                    (result).add(entry);
                }
            }
        }
        if (((((tail) != null && !Boolean.FALSE.equals(tail) && !"".equals(tail))) && (((limit) != null)))) {
            return this.arraySlice(result, (-(java.util.Objects.requireNonNullElse(limit, 0L).longValue())));
        }
        // if the user provided a 'since' argument
        // we want to limit the result starting from the 'since'
        Boolean shouldFilterFromStart = ((!(((tail) != null && !Boolean.FALSE.equals(tail) && !"".equals(tail)))) && (Boolean.TRUE.equals(sinceIsDefined)));
        return this.filterByLimit(result, limit, key, shouldFilterFromStart);
    }

    public List<Object> filterByValueSinceLimit(Object array, Object field, String value, Long since, Long limit, Object key, Boolean tail) {
        if (key == null) { key = "timestamp"; }
        if (tail == null) { tail = false; }
        Boolean valueIsDefined = (Boolean) (this.valueIsDefined(value));
        Boolean sinceIsDefined = ((((since) != null)) && (((since) != null)));
        List<Object> parsedArray = (List<Object>) (Object) (this.toArray(array));
        List<Object> result = parsedArray;
        // single-pass filter for both symbol and since
        if (((Boolean.TRUE.equals(valueIsDefined)) || (Boolean.TRUE.equals(sinceIsDefined)))) {
            result = new ArrayList<Object>();
            for (int i = 0; i < (int) ((long) (parsedArray).size()); i++) {
                Object entry = ((parsedArray) == null || (i) < 0 || (i) >= (parsedArray).size() ? null : (parsedArray).get(i));
                // safeString (not entry[field]) so a missing field is a non-match, not a
                // KeyError in python/php — prediction structures key on outcome, not symbol
                Boolean entryFiledEqualValue = java.util.Objects.equals(this.safeString(entry, field), value);
                Boolean firstCondition = ((!(Boolean.TRUE.equals(valueIsDefined))) || (Boolean.TRUE.equals(entryFiledEqualValue)));
                Long entryKeyValue = this.safeInteger(entry, key);
                Boolean entryKeyGESince = (((((((((entryKeyValue) != null))) && ((!java.util.Objects.equals(entryKeyValue, 0L))))) && ((((since) != null))))) && ((((entryKeyValue) != null && (since) != null && ((entryKeyValue).longValue() >= (since).longValue())))));
                Boolean secondCondition = ((!(Boolean.TRUE.equals(sinceIsDefined))) || (Boolean.TRUE.equals(entryKeyGESince)));
                if (((Boolean.TRUE.equals(firstCondition)) && (Boolean.TRUE.equals(secondCondition)))) {
                    (result).add(entry);
                }
            }
        }
        if (((Boolean.TRUE.equals(tail)) && (((limit) != null)))) {
            return this.arraySlice(result, (-(java.util.Objects.requireNonNullElse(limit, 0L).longValue())));
        }
        return this.filterByLimit(result, limit, key, sinceIsDefined);
    }

    /**
     * @method
     * @name Exchange#setSandboxMode
     * @description set the sandbox mode for the exchange
     * @param {boolean} enabled true to enable sandbox mode, false to disable it
     */
    public void setSandboxMode(Boolean enabled) {
        if (Boolean.TRUE.equals(enabled)) {
            if (((this.urls) != null && (this.urls).containsKey("test"))) {
                if (((((this.urls) == null ? null : (this.urls).get("api"))) instanceof String)) {
                    (this.urls).put("apiBackup", ((this.urls) == null ? null : (this.urls).get("api")));
                    (this.urls).put("api", ((this.urls) == null ? null : (this.urls).get("test")));
                } else {
                    (this.urls).put("apiBackup", this.clone(((this.urls) == null ? null : (this.urls).get("api"))));
                    (this.urls).put("api", this.clone(((this.urls) == null ? null : (this.urls).get("test"))));
                }
            } else {
                throw new NotSupported((this.id + " does not have a sandbox URL"));
            }
            // set flag
            this.isSandboxModeEnabled = true;
        } else if (((this.urls) != null && (this.urls).containsKey("apiBackup"))) {
            if (((((this.urls) == null ? null : (this.urls).get("api"))) instanceof String)) {
                (this.urls).put("api", ((this.urls) == null ? null : (this.urls).get("apiBackup")));
            } else {
                (this.urls).put("api", this.clone(((this.urls) == null ? null : (this.urls).get("apiBackup"))));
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
    public void enableDemoTrading(Boolean enable) {
        if (this.isSandboxModeEnabled) {
            throw new NotSupported((this.id + " demo trading does not support in sandbox environment. Please check https://www.binance.com/en/support/faq/detail/9be58f73e5e14338809e3b705b9687dd to see the differences"));
        }
        if (Boolean.TRUE.equals(enable)) {
            (this.urls).put("apiBackupDemoTrading", ((this.urls) == null ? null : (this.urls).get("api")));
            (this.urls).put("api", ((this.urls) == null ? null : (this.urls).get("demo")));
        } else if (((this.urls) != null && (this.urls).containsKey("apiBackupDemoTrading"))) {
            (this.urls).put("api", ((this.urls) == null ? null : (this.urls).get("apiBackupDemoTrading")));
            Map<String, Object> newUrls = this.omit(this.urls, "apiBackupDemoTrading");
            this.urls = newUrls;
        }
        (this.options).put("enableDemoTrading", enable);
    }

    public CompletableFuture<List<Account>> fetchAccounts(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchAccounts() is not supported yet")));
    }

    public CompletableFuture<List<Liquidation>> watchLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.watchLiquidationsCore(symbol, since, limit, parameters));
    }

    private List<Liquidation> watchLiquidationsCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("watchLiquidationsForSymbols"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("watchLiquidationsForSymbols")), false)))) {
            return (this.watchLiquidationsForSymbols(new ArrayList<String>(Arrays.asList(symbol)), since, limit, parameters)).join();
        }
        throw new NotSupported((this.id + " watchLiquidations() is not supported yet"));
    }

    public CompletableFuture<List<Liquidation>> watchLiquidationsForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchLiquidationsForSymbols() is not supported yet")));
    }

    public CompletableFuture<List<Liquidation>> watchMyLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.watchMyLiquidationsCore(symbol, since, limit, parameters));
    }

    private List<Liquidation> watchMyLiquidationsCore(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("watchMyLiquidationsForSymbols"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("watchMyLiquidationsForSymbols")), false)))) {
            return (this.watchMyLiquidationsForSymbols(new ArrayList<String>(Arrays.asList(symbol)), since, limit, parameters)).join();
        }
        throw new NotSupported((this.id + " watchMyLiquidations() is not supported yet"));
    }

    public CompletableFuture<List<Liquidation>> watchMyLiquidationsForSymbols(List<String> symbols, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchMyLiquidationsForSymbols() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchOrders(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrders() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchTrades(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTrades() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchTradesForSymbols(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTradesForSymbols() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> watchOHLCVForSymbols(List<?> symbolsAndTimeframes, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOHLCVForSymbols() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchOHLCVForSymbols(List<?> symbolsAndTimeframes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOHLCVForSymbols() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchOrderBookForSymbols(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrderBookForSymbols() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchPositions(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchPositions() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchTicker(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTicker() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchMarkPrice(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMarkPrice() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchMarkPrices(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMarkPrices() is not supported yet")));
    }

    public CompletableFuture<List<DepositAddress>> fetchDepositAddresses(List<String> codes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositAddresses() is not supported yet")));
    }

    public CompletableFuture<MarginMode> fetchMarginMode(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchMarginModeCore(symbol, parameters));
    }

    private MarginMode fetchMarginModeCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchMarginModes"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchMarginModes")), false)))) {
            Map<String, Object> marginModes = (Map<String, Object>) (Object) ((this.fetchMarginModes(new ArrayList<String>(Arrays.asList(symbol)), parameters)).join());
            Map<String, Object> marginMode = this.safeDict(marginModes, symbol, (Map<String, Object>) null);
            return new MarginMode(marginMode);
        } else {
            throw new NotSupported((this.id + " fetchMarginMode() is not supported yet"));
        }
    }

    public CompletableFuture<MarginModes> fetchMarginModes(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMarginModes () is not supported yet")));
    }

    public CompletableFuture<Object> unWatchOrderBook(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOrderBook() is not supported yet")));
    }

    public CompletableFuture<Long> fetchTime(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTime() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> fetchTradingLimits(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingLimits() is not supported yet")));
    }

    public io.github.ccxt.types.CurrencyInterface parseCurrency(Object rawCurrency) {
        throw new NotSupported((this.id + " parseCurrency() is not supported yet"));
    }

    public Map<String, Object> parseCurrencies(Object rawCurrencies) {
        Map<String, Object> result = new HashMap<String, Object>();
        List<Object> arr = (List<Object>) (Object) (this.toArray(rawCurrencies));
        for (int i = 0; i < (int) ((long) (arr).size()); i++) {
            Map<String, Object> parsed = this.parseCurrency(((arr) == null || (i) < 0 || (i) >= (arr).size() ? null : (arr).get(i)));
            if (((parsed) == null)) {
                continue;
            }
            String code = this.safeString(parsed, "code");
            if (((code) != null)) {
                (result).put(code, parsed);
            }
        }
        return result;
    }

    public MarketInterface parseMarket(Object market) {
        throw new NotSupported((this.id + " parseMarket() is not supported yet"));
    }

    public List<Object> parseMarkets(List<Object> markets) {
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (markets).size()); i++) {
            Map<String, Object> market = this.parseMarket(((markets) == null || (i) < 0 || (i) >= (markets).size() ? null : (markets).get(i)));
            // parseMarket returns undefined for a market it cannot build (e.g. unknown base or quote)
            if (((((market) != null)) && (((this.safeString(market, "id")) != null)))) {
                (result).add(market);
            }
        }
        return result;
    }

    public Ticker parseTicker(Map<String, Object> ticker, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseTicker() is not supported yet"));
    }

    public Map<String, Object> parseDepositAddress(Map<String, Object> depositAddress, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseDepositAddress() is not supported yet"));
    }

    public Trade parseTrade(Object trade, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseTrade() is not supported yet"));
    }

    public Map<String, Object> parseTransaction(Map<String, Object> transaction, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseTransaction() is not supported yet"));
    }

    public Map<String, Object> parseTransfer(Map<String, Object> transfer, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseTransfer() is not supported yet"));
    }

    public Map<String, Object> parseAccount(Map<String, Object> account) {
        throw new NotSupported((this.id + " parseAccount() is not supported yet"));
    }

    public Map<String, Object> parseLedgerEntry(Map<String, Object> item, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseLedgerEntry() is not supported yet"));
    }

    public Order parseOrder(Map<String, Object> order, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseOrder() is not supported yet"));
    }

    public CompletableFuture<CrossBorrowRates> fetchCrossBorrowRates(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchCrossBorrowRates() is not supported yet")));
    }

    public CompletableFuture<IsolatedBorrowRates> fetchIsolatedBorrowRates(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchIsolatedBorrowRates() is not supported yet")));
    }

    public List<Object> parseMarketLeverageTiers(Object info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseMarketLeverageTiers() is not supported yet"));
    }

    public CompletableFuture<LeverageTiers> fetchLeverageTiers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLeverageTiers() is not supported yet")));
    }

    public Map<String, Object> parsePosition(Map<String, Object> position, Map<String, Object> market) {
        throw new NotSupported((this.id + " parsePosition() is not supported yet"));
    }

    public Map<String, Object> parseFundingRateHistory(Map<String, Object> info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseFundingRateHistory() is not supported yet"));
    }

    public Map<String, Object> parseBorrowInterest(Map<String, Object> info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseBorrowInterest() is not supported yet"));
    }

    public Object parseIsolatedBorrowRate(Map<String, Object> info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseIsolatedBorrowRate() is not supported yet"));
    }

    public Trade parseWsTrade(Map<String, Object> trade, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseWsTrade() is not supported yet"));
    }

    public Order parseWsOrder(Map<String, Object> order, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseWsOrder() is not supported yet"));
    }

    public Trade parseWsOrderTrade(Map<String, Object> trade, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseWsOrderTrade() is not supported yet"));
    }

    public List<Object> parseWsOHLCV(Object ohlcv, Map<String, Object> market) {
        return this.parseOHLCV(ohlcv, market);
    }

    public CompletableFuture<FundingRates> fetchFundingRates(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingRates() is not supported yet")));
    }

    public CompletableFuture<FundingRates> fetchFundingIntervals(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingIntervals() is not supported yet")));
    }

    public CompletableFuture<FundingRate> watchFundingRate(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchFundingRate() is not supported yet")));
    }

    public CompletableFuture<FundingRates> watchFundingRates(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchFundingRates() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchFundingRates(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchFundingRates() is not supported yet")));
    }

    public CompletableFuture<FundingRates> watchFundingRatesForSymbols(List<String> symbols, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.watchFundingRatesForSymbolsCore(symbols, parameters));
    }

    private FundingRates watchFundingRatesForSymbolsCore(List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.watchFundingRates(symbols, parameters)).join();
    }

    public CompletableFuture<TransferEntry> transfer(String code, Double amount, String fromAccount, String toAccount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " transfer() is not supported yet")));
    }

    public CompletableFuture<Transaction> withdraw(String code, Double amount, String address, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " withdraw() is not supported yet")));
    }

    public CompletableFuture<DepositAddress> createDepositAddress(String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createDepositAddress() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> setLeverage(Long leverage, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " setLeverage() is not supported yet")));
    }

    public CompletableFuture<Leverage> fetchLeverage(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchLeverageCore(symbol, parameters));
    }

    private Leverage fetchLeverageCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchLeverages"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchLeverages")), false)))) {
            Map<String, Object> leverages = (Map<String, Object>) (Object) ((this.fetchLeverages(new ArrayList<String>(Arrays.asList(symbol)), parameters)).join());
            Map<String, Object> leverage = this.safeDict(leverages, symbol, (Map<String, Object>) null);
            return new Leverage(leverage);
        } else {
            throw new NotSupported((this.id + " fetchLeverage() is not supported yet"));
        }
    }

    public CompletableFuture<Leverages> fetchLeverages(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLeverages() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> setPositionMode(Boolean hedged, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " setPositionMode() is not supported yet")));
    }

    public CompletableFuture<MarginModification> addMargin(String symbol, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " addMargin() is not supported yet")));
    }

    public CompletableFuture<MarginModification> reduceMargin(String symbol, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " reduceMargin() is not supported yet")));
    }

    public CompletableFuture<MarginModification> setMargin(String symbol, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " setMargin() is not supported yet")));
    }

    public CompletableFuture<LongShortRatio> fetchLongShortRatio(String symbol, String timeframe, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLongShortRatio() is not supported yet")));
    }

    public CompletableFuture<List<LongShortRatio>> fetchLongShortRatioHistory(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLongShortRatioHistory() is not supported yet")));
    }

    public CompletableFuture<List<MarginModification>> fetchMarginAdjustmentHistory(String symbol, String type, Long since, Long limit, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchMarginAdjustmentHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {string} [type] "add" or "reduce"
         * @param {int} [since] timestamp in ms of the earliest change to fetch
         * @param {int} [limit] the maximum amount of changes to fetch
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [margin structures]{@link https://docs.ccxt.com/?id=margin-loan-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMarginAdjustmentHistory() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> setMarginMode(String marginMode, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " setMarginMode() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> fetchDepositAddressesByNetwork(String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositAddressesByNetwork() is not supported yet")));
    }

    public CompletableFuture<List<OpenInterest>> fetchOpenInterestHistory(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenInterestHistory() is not supported yet")));
    }

    public CompletableFuture<OpenInterests> fetchOpenInterests(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOpenInterests() is not supported yet")));
    }

    public CompletableFuture<Object> signIn(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " signIn() is not supported yet")));
    }

    public CompletableFuture<Object> fetchPaymentMethods(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPaymentMethods() is not supported yet")));
    }

    public Long parseToInt(Object number) {
        // Solve Common parseInt misuse ex: parseInt ((since / 1000).toString ())
        // using a number as parameter which is not valid in ts
        // numberToString is typed as nullable under strictNullChecks; cast to string
        // the cast is erased at transpile-time, so output matches every target language, rather than
        // branching to a bare `NaN` literal, which has no symbol in Go/Java/C#
        String stringifiedNumber = this.numberToString(number);
        Double convertedNumber = Double.valueOf(stringifiedNumber);
        return Long.valueOf(convertedNumber.longValue());
    }

    public Number parseToNumeric(Object number) {
        String stringVersion = this.numberToString(number);
        // keep this in mind:
        // in JS:     1 === 1.0 is true
        // in Python: 1 == 1.0 is true
        // in PHP:    1 == 1.0 is true, but 1 === 1.0 is false.
        if ((((long) ((stringVersion) == null ? -1 : (stringVersion).indexOf("."))) >= (0L))) {
            return Double.valueOf(stringVersion);
        }
        return Long.valueOf(stringVersion);
    }

    public Boolean isEmptyString(Object value) {
        Object _b0 = this.valueIsDefined(value);
        return ((!(((_b0) != null && !Boolean.FALSE.equals(_b0) && !"".equals(_b0)))) || (java.util.Objects.equals(value, "")));
    }

    public Object safeNumberOmitZero(Object obj, Object key, Object defaultValue) {
        String value = this.safeString(obj, key);
        Double final_ = this.parseNumber(this.omitZero(value));
        return (((((final_) == null))) ? (defaultValue) : (final_));
    }

    public Object safeIntegerOmitZero(Object obj, Object key, Long defaultValue) {
        Long timestamp = this.safeInteger(obj, key, defaultValue);
        if (((((timestamp) == null)) || (java.util.Objects.equals(timestamp, 0L)))) {
            return null;
        }
        return timestamp;
    }

    public void afterConstruct(Map<String, Object> userConfig) {
        if (userConfig == null) { userConfig = new HashMap<String, Object>(); }
        // networksById: inverse of options.networks, explicit options.networksById entries win
        Map<String, Object> networkIdsToCodesGenerated = this.invertFlatStringDictionary(this.safeDict(this.options, "networks", new HashMap<String, Object>()));
        (this.options).put("networksById", this.extend(networkIdsToCodesGenerated, this.safeDict(this.options, "networksById", new HashMap<String, Object>())));
        this.featuresGenerator();
        this.hasAutocorrect();
        // init predefined markets if any
        if (((this.markets) != null)) {
            this.setMarkets(this.markets, null);
        }
        // init the request rate limiter
        this.initRestRateLimiter();
        // sanbox mode
        Boolean isSandbox = this.safeBool2(this.options, "sandbox", "testnet", false);
        if (Boolean.TRUE.equals(isSandbox)) {
            this.setSandboxMode(true);
        }
        // compatibility for sandbox/testnet options in userConfig
        if ((((Boolean.TRUE.equals(this.safeBool(userConfig, "sandbox", false)))) || ((Boolean.TRUE.equals(this.safeBool(userConfig, "testnet", false)))))) {
            this.setSandboxMode(true);
        }
    }

    public void hasAutocorrect() {
        Map<String, Object> fallbacks = new HashMap<String, Object>();
        fallbacks.put("fetchL2OrderBook", "fetchOrderBook");
        fallbacks.put("createLimitOrder", "createOrder");
        fallbacks.put("createMarketOrder", "createOrder");
        fallbacks.put("createLimitOrderWs", "createOrderWs");
        fallbacks.put("createMarketOrderWs", "createOrderWs");
        List<String> targets = new ArrayList<String>((fallbacks).keySet());
        for (int i = 0; i < (int) ((long) (targets).size()); i++) {
            String target = ((targets) == null || (i) < 0 || (i) >= (targets).size() ? null : (targets).get(i));
            String source = this.safeString(fallbacks, target, "");
            Boolean sourceDefined = (((((this.has) != null && (this.has).containsKey(source)))) && ((((((this.has) == null ? null : (this.has).get(source))) != null))));
            Boolean targetDefined = (((((this.has) != null && (this.has).containsKey(target)))) && ((((((this.has) == null ? null : (this.has).get(target))) != null))));
            if (((Boolean.TRUE.equals(sourceDefined)) && (!(Boolean.TRUE.equals(targetDefined))))) {
                (this.has).put(target, ((this.has) == null ? null : (this.has).get(source)));
            }
        }
    }

    public void initRestRateLimiter() {
        if (((false) || ((((((this.id) != null)) && (((this.rateLimit) == ((-(1L)))))))))) {
            throw new ExchangeError((this.id + ".rateLimit property is not configured"));
        }
        Object refillRate = this.MAX_VALUE;
        if (((this.rateLimit) > (0L))) {
            refillRate = (1.0 / this.rateLimit);
        }
        Boolean useLeaky = (((java.util.Objects.equals(this.rollingWindowSize, 0L))) || ((java.util.Objects.equals(this.rateLimiterAlgorithm, "leakyBucket"))));
        String algorithm = ((Boolean.TRUE.equals(useLeaky)) ? ("leakyBucket") : ("rollingWindow"));
        Map<String, Object> defaultBucket = new HashMap<String, Object>();
        defaultBucket.put("delay", 0.001);
        defaultBucket.put("capacity", 1L);
        defaultBucket.put("cost", 1L);
        defaultBucket.put("refillRate", refillRate);
        defaultBucket.put("algorithm", algorithm);
        defaultBucket.put("windowSize", this.rollingWindowSize);
        defaultBucket.put("rateLimit", this.rateLimit);
        Map<String, Object> existingBucket = (((((this.tokenBucket) == null))) ? (new HashMap<String, Object>()) : (this.tokenBucket));
        this.tokenBucket = this.extend(defaultBucket, existingBucket);
        this.initThrottler();
    }

    public void featuresGenerator() {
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
        if (((this.features) == null)) {
            return;
        }
        // reconstruct
        Map<String, Object> initialFeatures = this.features;
        this.features = new HashMap<String, Object>();
        List<String> unifiedMarketTypes = new ArrayList<String>(Arrays.asList("spot", "swap", "future", "option"));
        List<String> subTypes = new ArrayList<String>(Arrays.asList("linear", "inverse"));
        // atm only support basic methods, eg: 'createOrder', 'fetchOrder', 'fetchOrders', 'fetchMyTrades'
        for (int i = 0; i < (int) ((long) (unifiedMarketTypes).size()); i++) {
            String marketType = ((unifiedMarketTypes) == null || (i) < 0 || (i) >= (unifiedMarketTypes).size() ? null : (unifiedMarketTypes).get(i));
            // if marketType is not filled for this exchange, don't add that in `features`
            if (!((((initialFeatures) != null && (initialFeatures).containsKey(marketType))))) {
                (this.features).put(marketType, null);
            } else if (java.util.Objects.equals(marketType, "spot")) {
                (this.features).put(marketType, this.featuresMapper(initialFeatures, marketType, null));
            } else {
                Map<String, Object> subTypeFeatures = new HashMap<String, Object>();
                for (int j = 0; j < (int) ((long) (subTypes).size()); j++) {
                    String subType = ((subTypes) == null || (j) < 0 || (j) >= (subTypes).size() ? null : (subTypes).get(j));
                    (subTypeFeatures).put(subType, this.featuresMapper(initialFeatures, marketType, subType));
                }
                (this.features).put(marketType, subTypeFeatures);
            }
        }
    }

    public Map<String, Object> featuresMapper(Map<String, Object> initialFeatures, String marketType, String subType) {
        Map<String, Object> featuresObj = this.safeDict(initialFeatures, marketType, (Map<String, Object>) null);
        if (((subType) != null)) {
            featuresObj = this.safeDict(featuresObj, subType, (Map<String, Object>) null);
        }
        String extendsStr = this.safeString(featuresObj, "extends");
        if (((extendsStr) != null)) {
            featuresObj = this.omit(featuresObj, "extends");
            Map<String, Object> extendObj = this.featuresMapper(initialFeatures, extendsStr, null);
            featuresObj = this.deepExtend(extendObj, featuresObj);
        }
        // if exchange does not have that market-type (eg. future>inverse)
        if (((featuresObj) == null)) {
            return (Map<String, Object>) null;
        }
        //
        // ### corrections ###
        //
        // createOrder
        if (((featuresObj) != null && (featuresObj).containsKey("createOrder"))) {
            Map<String, Object> createOrder = this.extend(new HashMap<String, Object>(), ((featuresObj) == null ? null : (featuresObj).get("createOrder")));
            Map<String, Object> value = this.safeDict(createOrder, "attachedStopLossTakeProfit", (Map<String, Object>) null);
            (createOrder).put("stopLoss", value);
            (createOrder).put("takeProfit", value);
            if (java.util.Objects.equals(marketType, "spot")) {
                // default 'hedged': false
                (createOrder).put("hedged", false);
                // default 'leverage': false
                if (!((((createOrder) != null && (createOrder).containsKey("leverage"))))) {
                    (createOrder).put("leverage", false);
                }
            }
            // default 'GTC' to true
            if (((this.safeBool(((createOrder) == null ? null : (createOrder).get("timeInForce")), "GTC", null)) == null)) {
                Map<String, Object> _m0 = new HashMap<String, Object>();
                _m0.put("GTC", true);
                (createOrder).put("timeInForce", this.extend(this.safeDict(createOrder, "timeInForce", new HashMap<String, Object>()), _m0));
            }
            (featuresObj).put("createOrder", createOrder);
        }
        // other methods
        List<String> keys = new ArrayList<String>((featuresObj).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            Object featureBlock = this.safeDict(featuresObj, key, (Map<String, Object>) null);
            if (((!(this.inArray(key, new ArrayList<String>(Arrays.asList("sandbox"))))) && (((featureBlock) != null)))) {
                // default "symbolRequired" to false to all methods (except `createOrder`)
                if (!((((Object) (featureBlock) instanceof Map<?, ?> _map1 && _map1.containsKey("symbolRequired"))))) {
                    ((Map<String, Object>) (featureBlock)).put("symbolRequired", this.inArray(key, new ArrayList<String>(Arrays.asList("createOrder", "createOrders", "fetchOHLCV"))));
                    (featuresObj).put(key, featureBlock);
                }
            }
        }
        return featuresObj;
    }

    public Object featureValue(Object symbol, String methodName, String paramName, Object defaultValue) {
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
        return this.featureValueByType(((market) == null ? null : (market).get("type")), this.safeString(market, "subType"), methodName, paramName, defaultValue);
    }

    public Object featureValueByType(Object marketType, String subType, String methodName, String paramName, Object defaultValue) {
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
        if (((this.features) == null)) {
            return defaultValue;
        }
        if (((marketType) == null)) {
            return defaultValue;
        }
        // if marketType (e.g. 'option') does not exist in features
        if (!((((this.features) != null && (this.features).containsKey(marketType))))) {
            return defaultValue;
        }
        Map<String, Object> methodsContainer = this.safeDict(this.features, marketType, (Map<String, Object>) null);
        // if marketType dict undefined
        if (((methodsContainer) == null)) {
            return defaultValue;
        }
        if (((subType) == null)) {
            if (!java.util.Objects.equals(marketType, "spot")) {
                return defaultValue;
            }
        } else {
            if (!((((methodsContainer) != null && (methodsContainer).containsKey(subType))))) {
                return defaultValue;
            }
            methodsContainer = this.safeDict(methodsContainer, subType, (Map<String, Object>) null);
            // if subType dict undefined
            if (((methodsContainer) == null)) {
                return defaultValue;
            }
        }
        // if user wanted only marketType and didn't provide methodName, eg: featureIsSupported('spot')
        if (((methodName) == null)) {
            if (((defaultValue) != null)) {
                return defaultValue;
            }
            return methodsContainer;
        }
        if (!((((methodsContainer) != null && (methodsContainer).containsKey(methodName))))) {
            return defaultValue;
        }
        // if user wanted only method and didn't provide `paramName`, eg: featureIsSupported('swap', 'linear', 'createOrder')
        if (((paramName) == null)) {
            if (((defaultValue) != null)) {
                return defaultValue;
            }
            return ((methodsContainer) == null ? null : (methodsContainer).get(methodName));
        }
        Map<String, Object> methodDict = this.safeDict(methodsContainer, methodName, (Map<String, Object>) null);
        if (((methodDict) == null)) {
            return defaultValue;
        }
        List<String> splited = new ArrayList<String>(Arrays.asList((paramName).split(java.util.regex.Pattern.quote("."), -1)));
        String parentKey = ((splited) == null || (0) < 0 || (0) >= (splited).size() ? null : (splited).get(0));
        String subKey = this.safeString(splited, 1L);
        if (!((((methodDict) != null && (methodDict).containsKey(parentKey))))) {
            return defaultValue;
        }
        Map<String, Object> dictionary = this.safeDict(methodDict, parentKey, (Map<String, Object>) null);
        if (((dictionary) == null)) {
            // if the value is not dictionary but a scalar value (or undefined), return as is
            return ((methodDict) == null ? null : (methodDict).get(parentKey));
        }
        // return as is, when calling without subKey eg: featureValueByType('spot', undefined, 'createOrder', 'stopLoss')
        if (((subKey) == null)) {
            return ((methodDict) == null ? null : (methodDict).get(parentKey));
        }
        // throw an exception for unsupported subKey
        if (!((((dictionary) != null && (dictionary).containsKey(subKey))))) {
            return defaultValue;
        }
        Object subValue = ((dictionary) == null ? null : (dictionary).get(subKey));
        return ((Boolean.TRUE.equals(this.isEmptyString(subValue))) ? (null) : (subValue));
    }

    public String orderbookChecksumMessage(String symbol) {
        if (((symbol) == null)) {
            throw new ArgumentsRequired((this.id + " orderbookChecksumMessage() requires a symbol argument"));
        }
        return (symbol + " : orderbook data checksum validation failed. You can reconnect by calling watchOrderBook again or you can mute the error by setting exchange.options[\"watchOrderBook\"][\"checksum\"] = false");
    }

    public Object getDefaultOptions() {
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("withdrawTagRequiredCurrencies", new ArrayList<String>(Arrays.asList("XRP", "XLM", "EOS", "ATOM", "HBAR", "TON", "KAVA", "STX", "XEM", "IOST", "OSMO", "WAXP")));
        return _m0;
    }

    public Map<String, Object> safeLedgerEntry(Object entry, Map<String, Object> currency) {
        Map<String, Object> currencyResolved = this.safeCurrency(null, currency);
        String direction = this.safeString(entry, "direction");
        String before = this.safeString(entry, "before");
        String after = this.safeString(entry, "after");
        String amount = this.safeString(entry, "amount");
        if (((amount) != null)) {
            if (((((before) == null)) && (((after) != null)))) {
                before = Precise.stringSub(after, amount);
            } else if (((((before) != null)) && (((after) == null)))) {
                after = Precise.stringAdd(before, amount);
            }
        }
        if (((((before) != null)) && (((after) != null)))) {
            if (((direction) == null)) {
                if (Precise.stringGt(before, after)) {
                    direction = "out";
                }
                if (Precise.stringGt(after, before)) {
                    direction = "in";
                }
            }
        }
        Map<String, Object> rawFee = this.safeDict(entry, "fee", (Map<String, Object>) null);
        Map<String, Object> fee = (((((rawFee) == null))) ? (null) : (this.parseFeeNumeric(rawFee)));
        Long timestamp = this.safeInteger(entry, "timestamp");
        Map<String, Object> info = this.safeDict(entry, "info", new HashMap<String, Object>());
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("id", this.safeString(entry, "id"));
        _m0.put("timestamp", timestamp);
        _m0.put("datetime", this.iso8601(timestamp));
        _m0.put("direction", direction);
        _m0.put("account", this.safeString(entry, "account"));
        _m0.put("referenceId", this.safeString(entry, "referenceId"));
        _m0.put("referenceAccount", this.safeString(entry, "referenceAccount"));
        _m0.put("type", this.safeString(entry, "type"));
        _m0.put("currency", ((currencyResolved) == null ? null : (currencyResolved).get("code")));
        _m0.put("amount", this.parseNumber(amount));
        _m0.put("before", this.parseNumber(before));
        _m0.put("after", this.parseNumber(after));
        _m0.put("status", this.safeString(entry, "status"));
        _m0.put("fee", fee);
        _m0.put("info", info);
        return _m0;
    }

    public io.github.ccxt.types.CurrencyInterface safeCurrencyStructure(Map<String, Object> currency) {
        // derive data from networks: deposit, withdraw, active, fee, limits, precision
        // Skip dictionary checks and key enumeration when no networks were supplied.
        if (((currency) != null && (currency).containsKey("networks"))) {
            Map<String, Object> networks = this.safeDict(currency, "networks", new HashMap<String, Object>());
            List<String> keys = new ArrayList<String>((networks).keySet());
            Long length = Long.valueOf((long) (keys).size());
            for (int i = 0; i < java.util.Objects.requireNonNullElse(length, 0L).intValue(); i++) {
                String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
                Map<String, Object> network = this.safeDict(networks, key, new HashMap<String, Object>());
                Boolean deposit = this.safeBool(network, "deposit", null);
                Boolean currencyDeposit = this.safeBool(currency, "deposit", null);
                if (((((currencyDeposit) == null)) || ((java.util.Objects.equals(deposit, true))))) {
                    (currency).put("deposit", deposit);
                }
                Boolean withdraw = this.safeBool(network, "withdraw", null);
                Boolean currencyWithdraw = this.safeBool(currency, "withdraw", null);
                if (((((currencyWithdraw) == null)) || ((java.util.Objects.equals(withdraw, true))))) {
                    (currency).put("withdraw", withdraw);
                }
                // find lowest fee (which is more desired)
                String fee = this.safeString(network, "fee");
                String feeMain = this.safeString(currency, "fee");
                if (((((feeMain) == null)) || (Precise.stringLt(fee, feeMain)))) {
                    (currency).put("fee", this.parseNumber(fee));
                }
                // find lowest precision (which is more desired)
                String precision = this.safeString(network, "precision");
                String precisionMain = this.safeString(currency, "precision");
                if (((((precisionMain) == null)) || (Precise.stringGt(precision, precisionMain)))) {
                    (currency).put("precision", this.parseNumber(precision));
                }
                // limits
                Map<String, Object> limits = this.safeDict(network, "limits", (Map<String, Object>) null);
                Map<String, Object> limitsMain = this.safeDict(currency, "limits", new HashMap<String, Object>());
                // deposits
                Map<String, Object> limitsDeposit = this.safeDict(limits, "deposit", (Map<String, Object>) null);
                Map<String, Object> limitsDepositMain = this.safeDict(limitsMain, "deposit", new HashMap<String, Object>());
                Map<String, Object> limitsDepositNew = new HashMap<String, Object>();
                String limitsDepositMin = this.safeString(limitsDeposit, "min");
                String limitsDepositMax = this.safeString(limitsDeposit, "max");
                String limitsDepositMinMain = this.safeString(limitsDepositMain, "min");
                String limitsDepositMaxMain = this.safeString(limitsDepositMain, "max");
                // find min
                if (((((limitsDepositMinMain) == null)) || (Precise.stringLt(limitsDepositMin, limitsDepositMinMain)))) {
                    (limitsDepositNew).put("min", this.parseNumber(limitsDepositMin));
                }
                // find max
                if (((((limitsDepositMaxMain) == null)) || (Precise.stringGt(limitsDepositMax, limitsDepositMaxMain)))) {
                    (limitsDepositNew).put("max", this.parseNumber(limitsDepositMax));
                }
                // withdrawals
                Map<String, Object> limitsWithdraw = this.safeDict(limits, "withdraw", (Map<String, Object>) null);
                Map<String, Object> limitsWithdrawMain = this.safeDict(limitsMain, "withdraw", new HashMap<String, Object>());
                Map<String, Object> limitsWithdrawNew = new HashMap<String, Object>();
                String limitsWithdrawMin = this.safeString(limitsWithdraw, "min");
                String limitsWithdrawMax = this.safeString(limitsWithdraw, "max");
                String limitsWithdrawMinMain = this.safeString(limitsWithdrawMain, "min");
                String limitsWithdrawMaxMain = this.safeString(limitsWithdrawMain, "max");
                // find min
                if (((((limitsWithdrawMinMain) == null)) || (Precise.stringLt(limitsWithdrawMin, limitsWithdrawMinMain)))) {
                    (limitsWithdrawNew).put("min", this.parseNumber(limitsWithdrawMin));
                }
                // find max
                if (((((limitsWithdrawMaxMain) == null)) || (Precise.stringGt(limitsWithdrawMax, limitsWithdrawMaxMain)))) {
                    (limitsWithdrawNew).put("max", this.parseNumber(limitsWithdrawMax));
                }
                Map<String, Object> _m0 = new HashMap<String, Object>();
                _m0.put("deposit", this.extend(limitsDepositMain, limitsDepositNew));
                _m0.put("withdraw", this.extend(limitsWithdrawMain, limitsWithdrawNew));
                (currency).put("limits", this.extend(limitsMain, _m0));
            }
        }
        // Avoid building nested limits when the exchange already supplied them.
        Map<String, Object> defaultLimits = (Map<String, Object>) null;
        if (!((((currency) != null && (currency).containsKey("limits"))))) {
            Map<String, Object> _m1 = new HashMap<String, Object>();
            Map<String, Object> _m2 = new HashMap<String, Object>();
            _m2.put("min", null);
            _m2.put("max", null);
            _m1.put("deposit", _m2);
            Map<String, Object> _m3 = new HashMap<String, Object>();
            _m3.put("min", null);
            _m3.put("max", null);
            _m1.put("withdraw", _m3);
            defaultLimits = _m1;
        }
        Map<String, Object> _m4 = new HashMap<String, Object>();
        _m4.put("info", null);
        _m4.put("id", null);
        _m4.put("numericId", null);
        _m4.put("code", null);
        _m4.put("precision", null);
        _m4.put("type", null);
        _m4.put("name", null);
        _m4.put("active", null);
        _m4.put("deposit", null);
        _m4.put("withdraw", null);
        _m4.put("fee", null);
        _m4.put("fees", new HashMap<String, Object>());
        _m4.put("networks", new HashMap<String, Object>());
        _m4.put("limits", defaultLimits);
        Map<String, Object> _raw5 = this.extend(_m4, currency);
        return ((_raw5) == null ? null : new io.github.ccxt.types.CurrencyInterface(_raw5));
    }

    public MarketInterface safeMarketStructure(Object market) {
        Map<String, Object> cleanStructure = new HashMap<String, Object>();
        cleanStructure.put("id", null);
        cleanStructure.put("lowercaseId", null);
        cleanStructure.put("symbol", null);
        cleanStructure.put("base", null);
        cleanStructure.put("quote", null);
        cleanStructure.put("settle", null);
        cleanStructure.put("baseId", null);
        cleanStructure.put("quoteId", null);
        cleanStructure.put("settleId", null);
        cleanStructure.put("type", null);
        cleanStructure.put("spot", false);
        cleanStructure.put("margin", null);
        cleanStructure.put("swap", false);
        cleanStructure.put("future", false);
        cleanStructure.put("option", false);
        cleanStructure.put("index", null);
        cleanStructure.put("active", null);
        cleanStructure.put("contract", false);
        cleanStructure.put("linear", null);
        cleanStructure.put("inverse", null);
        cleanStructure.put("subType", null);
        cleanStructure.put("taker", null);
        cleanStructure.put("maker", null);
        cleanStructure.put("contractSize", null);
        cleanStructure.put("expiry", null);
        cleanStructure.put("expiryDatetime", null);
        cleanStructure.put("strike", null);
        cleanStructure.put("optionType", null);
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("amount", null);
        _m0.put("price", null);
        _m0.put("cost", null);
        _m0.put("base", null);
        _m0.put("quote", null);
        cleanStructure.put("precision", _m0);
        Map<String, Object> _m1 = new HashMap<String, Object>();
        Map<String, Object> _m2 = new HashMap<String, Object>();
        _m2.put("min", null);
        _m2.put("max", null);
        _m1.put("leverage", _m2);
        Map<String, Object> _m3 = new HashMap<String, Object>();
        _m3.put("min", null);
        _m3.put("max", null);
        _m1.put("amount", _m3);
        Map<String, Object> _m4 = new HashMap<String, Object>();
        _m4.put("min", null);
        _m4.put("max", null);
        _m1.put("price", _m4);
        Map<String, Object> _m5 = new HashMap<String, Object>();
        _m5.put("min", null);
        _m5.put("max", null);
        _m1.put("cost", _m5);
        cleanStructure.put("limits", _m1);
        Map<String, Object> _m6 = new HashMap<String, Object>();
        _m6.put("cross", null);
        _m6.put("isolated", null);
        cleanStructure.put("marginModes", _m6);
        cleanStructure.put("created", null);
        cleanStructure.put("info", null);
        if (((market) != null)) {
            Map<String, Object> result = this.extend(cleanStructure, market);
            // set undefined swap/future/etc
            if (Boolean.TRUE.equals(this.safeBool(result, "spot", false))) {
                if (((this.safeBool(result, "contract", null)) == null)) {
                    (result).put("contract", false);
                }
                if (((this.safeBool(result, "swap", null)) == null)) {
                    (result).put("swap", false);
                }
                if (((this.safeBool(result, "future", null)) == null)) {
                    (result).put("future", false);
                }
                if (((this.safeBool(result, "option", null)) == null)) {
                    (result).put("option", false);
                }
                if (((this.safeBool(result, "index", null)) == null)) {
                    (result).put("index", false);
                }
            }
            return ((result) == null ? null : new MarketInterface(result));
        }
        Map<String, Object> _raw7 = this.extend(cleanStructure);
        return ((_raw7) == null ? null : new MarketInterface(_raw7));
    }

    public Map<String, Object> setMarkets(Object markets, Object currencies) {
        List<Object> values = new ArrayList<Object>();
        // build the id index locally and publish it in one swap, so ws handlers never see a half-built table
        Map<String, Object> marketsById = new HashMap<String, Object>();
        // handle marketId conflicts
        // we insert spot markets first
        List<Object> marketValues = (List<Object>) (Object) (this.sortBy(this.toArray(markets), "spot", true, true));
        for (int i = 0; i < (int) ((long) (marketValues).size()); i++) {
            Map<String, Object> value = this.safeDict(marketValues, i, new HashMap<String, Object>());
            // strip undefined-valued keys from the parsed market before deepExtend,
            // otherwise an explicit `taker: undefined` (from safeMarketStructure)
            // would clobber the fee defaults from this.fees['trading'] in the merge
            Map<String, Object> valueDefined = new HashMap<String, Object>();
            List<String> valueKeys = new ArrayList<String>((value).keySet());
            for (int j = 0; j < (int) ((long) (valueKeys).size()); j++) {
                String valueKey = ((valueKeys) == null || (j) < 0 || (j) >= (valueKeys).size() ? null : (valueKeys).get(j));
                if (((((value) == null ? null : (value).get(valueKey))) != null)) {
                    (valueDefined).put(valueKey, ((value) == null ? null : (value).get(valueKey)));
                }
            }
            Map<String, Object> _m0 = new HashMap<String, Object>();
            _m0.put("precision", this.precision);
            _m0.put("limits", this.limits);
            Map<String, Object> market = this.deepExtend(this.safeMarketStructure(null), _m0, ((this.fees) == null ? null : (this.fees).get("trading")), valueDefined);
            if (Boolean.TRUE.equals(this.safeBool(market, "linear", false))) {
                (market).put("subType", "linear");
            } else if (Boolean.TRUE.equals(this.safeBool(market, "inverse", false))) {
                (market).put("subType", "inverse");
            } else {
                (market).put("subType", null);
            }
            String id = this.safeString(market, "id", "");
            if (!((((marketsById) != null && (marketsById).containsKey(id))))) {
                (marketsById).put(id, new ArrayList<Object>());
            }
            ((List<Object>) (((marketsById) == null ? null : (marketsById).get(id)))).add(market);
            (values).add(market);
        }
        this.markets = this.mapToSafeMap(this.indexBy(values, "symbol"));
        this.markets_by_id = this.mapToSafeMap(marketsById);
        Map<String, Object> marketsSortedBySymbol = this.keysort(this.markets);
        Map<String, Object> marketsSortedById = this.keysort(this.markets_by_id);
        this.symbols = new ArrayList<String>((marketsSortedBySymbol).keySet());
        this.ids = new ArrayList<String>((marketsSortedById).keySet());
        Long numCurrencies = 0L;
        if (((currencies) != null)) {
            Map<String, Object> currenciesDict = this.extend(new HashMap<String, Object>(), currencies);
            List<String> keys = new ArrayList<String>((currenciesDict).keySet());
            numCurrencies = Long.valueOf((long) (keys).size());
        }
        if (((numCurrencies) != null && ((numCurrencies).longValue() > (0L)))) {
            // currencies is always undefined when called in constructor but not when called from loadMarkets
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, currencies));
        } else {
            List<Object> baseCurrencies = new ArrayList<Object>();
            List<Object> quoteCurrencies = new ArrayList<Object>();
            for (int i2 = 0; i2 < (int) ((long) (values).size()); i2++) {
                Object market2 = ((values) == null || (i2) < 0 || (i2) >= (values).size() ? null : (values).get(i2));
                Double defaultCurrencyPrecision = (((((this.precisionMode) == (DECIMAL_PLACES)))) ? (Double.valueOf(8L)) : (this.parseNumber("1e-8")));
                Map<String, Object> marketPrecision = this.safeDict(market2, "precision", new HashMap<String, Object>());
                if (((Object) (market2) instanceof Map<?, ?> _map1 && _map1.containsKey("base"))) {
                    Map<String, Object> _m2 = new HashMap<String, Object>();
                    _m2.put("id", this.safeString2(market2, "baseId", "base"));
                    _m2.put("numericId", this.safeInteger(market2, "baseNumericId"));
                    _m2.put("code", this.safeString(market2, "base"));
                    _m2.put("precision", this.safeNumber2(marketPrecision, "base", "amount", defaultCurrencyPrecision));
                    Map<String, Object> currency = this.safeCurrencyStructure(_m2);
                    (baseCurrencies).add(currency);
                }
                if (((Object) (market2) instanceof Map<?, ?> _map3 && _map3.containsKey("quote"))) {
                    Map<String, Object> _m4 = new HashMap<String, Object>();
                    _m4.put("id", this.safeString2(market2, "quoteId", "quote"));
                    _m4.put("numericId", this.safeInteger(market2, "quoteNumericId"));
                    _m4.put("code", this.safeString(market2, "quote"));
                    _m4.put("precision", this.safeNumber2(marketPrecision, "quote", "price", defaultCurrencyPrecision));
                    Map<String, Object> currency2 = this.safeCurrencyStructure(_m4);
                    (quoteCurrencies).add(currency2);
                }
            }
            baseCurrencies = (List<Object>) (Object) (this.sortBy(baseCurrencies, "code", false, ""));
            quoteCurrencies = (List<Object>) (Object) (this.sortBy(quoteCurrencies, "code", false, ""));
            this.baseCurrencies = this.mapToSafeMap(this.indexBy(baseCurrencies, "code"));
            this.quoteCurrencies = this.mapToSafeMap(this.indexBy(quoteCurrencies, "code"));
            Map<String, Object> groupedCurrencies = this.groupBy(this.arrayConcat(baseCurrencies, quoteCurrencies), "code");
            List<String> codes = new ArrayList<String>((groupedCurrencies).keySet());
            List<Object> resultingCurrencies = new ArrayList<Object>();
            for (int i3 = 0; i3 < (int) ((long) (codes).size()); i3++) {
                String code = ((codes) == null || (i3) < 0 || (i3) >= (codes).size() ? null : (codes).get(i3));
                List<Object> groupedCurrenciesCode = this.safeList(groupedCurrencies, code, new ArrayList<Object>());
                Object highestPrecisionCurrency = ((groupedCurrenciesCode) == null || (0) < 0 || (0) >= (groupedCurrenciesCode).size() ? null : (groupedCurrenciesCode).get(0));
                for (int j2 = 1; j2 < (int) ((long) (groupedCurrenciesCode).size()); j2++) {
                    Map<String, Object> currentCurrency = (Map<String, Object>) (((groupedCurrenciesCode) == null || (j2) < 0 || (j2) >= (groupedCurrenciesCode).size() ? null : (groupedCurrenciesCode).get(j2)));
                    Double currentPrecision = this.safeNumber(currentCurrency, "precision", null);
                    Double highestPrecision = this.safeNumber(highestPrecisionCurrency, "precision", null);
                    if ((((((currentPrecision) == null))) || ((((highestPrecision) == null))))) {
                        continue;
                    }
                    if (((this.precisionMode) == (TICK_SIZE))) {
                        if (((highestPrecision) != null && (currentPrecision) != null && ((highestPrecision).doubleValue() > (currentPrecision).doubleValue()))) {
                            highestPrecisionCurrency = currentCurrency;
                        }
                    } else if (((currentPrecision) != null && (highestPrecision) != null && ((currentPrecision).doubleValue() > (highestPrecision).doubleValue()))) {
                        highestPrecisionCurrency = currentCurrency;
                    }
                }
                (resultingCurrencies).add(highestPrecisionCurrency);
            }
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, this.indexBy(this.sortBy(resultingCurrencies, "code"), "code")));
        }
        this.currencies_by_id = this.indexBy(this.currencies, "id");
        Map<String, Object> currenciesSortedByCode = this.keysort(this.currencies);
        this.codes = (List<Object>) (Object) (new ArrayList<String>((currenciesSortedByCode).keySet()));
        if (((this.markets) == null)) {
            throw new ExchangeError((this.id + " setMarkets() markets not set"));
        }
        return this.markets;
    }

    public Object setMarketsFromExchange(BaseExchange sourceExchange) {
        // Validate that both exchanges are of the same type
        if (!java.util.Objects.equals(this.id, sourceExchange.id)) {
            throw new ArgumentsRequired((((this.id + " shareMarkets() can only share markets with exchanges of the same type (got ") + sourceExchange.id) + ")"));
        }
        // Validate that source exchange has loaded markets
        if ((((((sourceExchange.markets) == null))) || ((((sourceExchange.markets) == null))))) {
            throw new ExchangeError("setMarketsFromExchange() source exchange must have loaded markets first. Can call by using loadMarkets function");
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
        Map<String, Object> sourceOptions = sourceExchange.options;
        List<Object> sourceExchangeHelpers = this.safeList(sourceOptions, "marketHelperProps", new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) (sourceExchangeHelpers).size()); i++) {
            String helper = this.safeString(sourceExchangeHelpers, i, "");
            if (((((sourceOptions) == null ? null : (sourceOptions).get(helper))) != null)) {
                (this.options).put(helper, ((sourceOptions) == null ? null : (sourceOptions).get(helper)));
            }
        }
        return this;
    }

    public Object getDescribeForExtendedWsExchange(Object currentRestInstance, Object parentRestInstance, Object wsBaseDescribe) {
        Map<String, Object> extendedRestDescribe = this.deepExtend(((BaseExchange) parentRestInstance).describe(), ((BaseExchange) currentRestInstance).describe());
        Map<String, Object> superWithRestDescribe = this.deepExtend(extendedRestDescribe, wsBaseDescribe);
        return superWithRestDescribe;
    }

    public Balances safeBalance(Object balance) {
        Map<String, Object> balances = (Map<String, Object>) (this.omit(balance, new ArrayList<String>(Arrays.asList("info", "timestamp", "datetime", "free", "used", "total"))));
        List<String> codes = new ArrayList<String>((balances).keySet());
        Map<String, Object> freeBalance = new HashMap<String, Object>();
        Map<String, Object> usedBalance = new HashMap<String, Object>();
        Map<String, Object> totalBalance = new HashMap<String, Object>();
        Map<String, Object> debtBalance = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) (codes).size()); i++) {
            String code = ((codes) == null || (i) < 0 || (i) >= (codes).size() ? null : (codes).get(i));
            String total = this.safeString(((balances) == null ? null : (balances).get(code)), "total");
            String free = this.safeString(((balances) == null ? null : (balances).get(code)), "free");
            String used = this.safeString(((balances) == null ? null : (balances).get(code)), "used");
            String debt = this.safeString(((balances) == null ? null : (balances).get(code)), "debt");
            if ((((((((total) == null))) && ((((free) != null))))) && ((((used) != null))))) {
                total = Precise.stringAdd(free, used);
            }
            if ((((((((free) == null))) && ((((total) != null))))) && ((((used) != null))))) {
                free = Precise.stringSub(total, used);
            }
            if ((((((((used) == null))) && ((((total) != null))))) && ((((free) != null))))) {
                used = Precise.stringSub(total, free);
            }
            (freeBalance).put(code, this.parseNumber(free));
            (usedBalance).put(code, this.parseNumber(used));
            (totalBalance).put(code, this.parseNumber(total));
            Map<String, Object> entry = new HashMap<String, Object>();
            entry.put("free", ((freeBalance) == null ? null : (freeBalance).get(code)));
            entry.put("used", ((usedBalance) == null ? null : (usedBalance).get(code)));
            entry.put("total", ((totalBalance) == null ? null : (totalBalance).get(code)));
            if (((debt) != null)) {
                (debtBalance).put(code, this.parseNumber(debt));
                (entry).put("debt", ((debtBalance) == null ? null : (debtBalance).get(code)));
            }
            ((Map<String, Object>) (balance)).put(code, this.extend(((balances) == null ? null : (balances).get(code)), entry));
        }
        ((Map<String, Object>) (balance)).put("free", freeBalance);
        ((Map<String, Object>) (balance)).put("used", usedBalance);
        ((Map<String, Object>) (balance)).put("total", totalBalance);
        List<String> debtBalanceArray = new ArrayList<String>((debtBalance).keySet());
        Long length = Long.valueOf((long) (debtBalanceArray).size());
        if (!java.util.Objects.equals(length, 0L)) {
            ((Map<String, Object>) (balance)).put("debt", debtBalance);
        }
        Object _raw0 = balance;
        return ((_raw0) == null ? null : new Balances(_raw0));
    }

    public Order safeOrder(Map<String, Object> order, Map<String, Object> market) {
        // parses numbers as strings
        // * it is important pass the trades as unparsed rawTrades
        Map<String, Object> orderDict = order;
        if (((order) == null)) {
            orderDict = new HashMap<String, Object>();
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
        Boolean parseFilled = (((filled) == null));
        Boolean parseCost = (((cost) == null));
        Boolean parseLastTradeTimeTimestamp = (((lastTradeTimeTimestamp) == null));
        Map<String, Object> fee = this.safeDict(orderDict, "fee", (Map<String, Object>) null);
        Boolean parseFee = (((fee) == null));
        Boolean parseFees = ((this.safeList(orderDict, "fees", (List<Object>) null)) == null);
        Boolean parseSymbol = ((symbol) == null);
        Boolean parseSide = ((side) == null);
        Boolean shouldParseFees = ((Boolean.TRUE.equals(parseFee)) || (Boolean.TRUE.equals(parseFees)));
        List<Object> tradeFeeCopies = new ArrayList<Object>();
        List<Object> trades = new ArrayList<Object>();
        if (((((Boolean.TRUE.equals(parseFilled)) || (Boolean.TRUE.equals(parseCost)))) || (Boolean.TRUE.equals(shouldParseFees)))) {
            trades = this.safeList(orderDict, "trades", new ArrayList<Object>());
            // Skip trade parsing for orders with no fills.
            Long rawTradesLength = Long.valueOf((long) (trades).size());
            if (((rawTradesLength) != null && ((rawTradesLength).longValue() > (0L)))) {
                Map<String, Object> firstTrade = this.safeDict(trades, 0L, (Map<String, Object>) null);
                Boolean tradesAreParsed = ((((((((firstTrade) != null))) && ((((firstTrade) != null && (firstTrade).containsKey("info")))))) && ((((firstTrade) != null && (firstTrade).containsKey("id"))))));
                if (!(Boolean.TRUE.equals(tradesAreParsed))) {
                    trades = this.parseTrades(trades, market, null, null, new HashMap<String, Object>());
                }
            }
            Long tradesLength = Long.valueOf((long) (trades).size());
            if (((tradesLength) != null && ((tradesLength).longValue() > (0L)))) {
                if (Boolean.TRUE.equals(parseFilled)) {
                    filled = "0";
                }
                if (Boolean.TRUE.equals(parseCost)) {
                    cost = "0";
                }
                for (int i = 0; i < (int) ((long) (trades).size()); i++) {
                    Map<String, Object> trade = (Map<String, Object>) (((trades) == null || (i) < 0 || (i) >= (trades).size() ? null : (trades).get(i)));
                    if (((i) == (0L))) {
                        // move properties that are defined in trades up into the order
                        if (Boolean.TRUE.equals(parseSymbol)) {
                            (orderDict).put("symbol", ((trade) == null ? null : (trade).get("symbol")));
                        }
                        if (Boolean.TRUE.equals(parseSide)) {
                            (orderDict).put("side", ((trade) == null ? null : (trade).get("side")));
                        }
                        if (((this.safeString(orderDict, "type")) == null)) {
                            (orderDict).put("type", ((trade) == null ? null : (trade).get("type")));
                        }
                        if (((this.safeString(orderDict, "id")) == null)) {
                            (orderDict).put("id", ((trade) == null ? null : (trade).get("order")));
                        }
                    }
                    String tradeAmount = this.safeString(trade, "amount");
                    if (((Boolean.TRUE.equals(parseFilled)) && ((((tradeAmount) != null))))) {
                        filled = Precise.stringAdd(filled, tradeAmount);
                    }
                    String tradeCost = this.safeString(trade, "cost");
                    if (((Boolean.TRUE.equals(parseCost)) && ((((tradeCost) != null))))) {
                        cost = Precise.stringAdd(cost, tradeCost);
                    }
                    if (Boolean.TRUE.equals(parseSymbol)) {
                        symbol = this.safeString(trade, "symbol");
                    }
                    if (Boolean.TRUE.equals(parseSide)) {
                        side = this.safeString(trade, "side");
                    }
                    Long tradeTimestamp = this.safeInteger(trade, "timestamp");
                    if (((Boolean.TRUE.equals(parseLastTradeTimeTimestamp)) && ((((tradeTimestamp) != null))))) {
                        if (((((lastTradeTimeTimestamp) == null)) || (((tradeTimestamp) != null && (lastTradeTimeTimestamp) != null && ((tradeTimestamp).longValue() > (lastTradeTimeTimestamp).longValue()))))) {
                            lastTradeTimeTimestamp = tradeTimestamp;
                        }
                    }
                    if (Boolean.TRUE.equals(shouldParseFees)) {
                        List<Object> tradeFees = this.safeList(trade, "fees", (List<Object>) null);
                        if (((tradeFees) != null)) {
                            for (int j = 0; j < (int) ((long) (tradeFees).size()); j++) {
                                Object tradeFee = ((tradeFees) == null || (j) < 0 || (j) >= (tradeFees).size() ? null : (tradeFees).get(j));
                                (tradeFeeCopies).add(this.extend(new HashMap<String, Object>(), tradeFee));
                            }
                        } else {
                            Map<String, Object> tradeFee2 = this.safeDict(trade, "fee", (Map<String, Object>) null);
                            if (((tradeFee2) != null)) {
                                (tradeFeeCopies).add(this.extend(new HashMap<String, Object>(), tradeFee2));
                            }
                        }
                    }
                }
            }
        }
        // Skip fee aggregation when neither the order nor its trades report fees.
        Long tradeFeeCount = Long.valueOf((long) (tradeFeeCopies).size());
        if (((((Boolean.TRUE.equals(parseFee)) && (Boolean.TRUE.equals(parseFees)))) && ((java.util.Objects.equals(tradeFeeCount, 0L))))) {
            (orderDict).put("fees", new ArrayList<Object>());
        } else if (Boolean.TRUE.equals(shouldParseFees)) {
            List<Object> fees = this.arrayConcat(this.safeList(orderDict, "fees", new ArrayList<Object>()), tradeFeeCopies);
            List<Object> reducedFees = fees;
            if (this.reduceFees) {
                reducedFees = this.reduceFeesByCurrency(fees);
            }
            Long reducedLength = Long.valueOf((long) (reducedFees).size());
            List<Object> numericFees = new ArrayList<Object>();
            for (int i2 = 0; i2 < (int) ((long) (reducedFees).size()); i2++) {
                (numericFees).add(this.parseFeeNumeric((Map<String, Object>) (((reducedFees) == null || (i2) < 0 || (i2) >= (reducedFees).size() ? null : (reducedFees).get(i2)))));
                if (((Boolean.TRUE.equals(parseFee)) && ((java.util.Objects.equals(reducedLength, 1L))))) {
                    (orderDict).put("fee", this.parseFeeNumeric((Map<String, Object>) (((reducedFees) == null || (i2) < 0 || (i2) >= (reducedFees).size() ? null : (reducedFees).get(i2)))));
                }
            }
            if (((!(Boolean.TRUE.equals(parseFee))) && ((java.util.Objects.equals(reducedLength, 0L))))) {
                // copy fee to avoid modification by reference
                (orderDict).put("fees", new ArrayList<Object>(Arrays.asList(this.parseFeeNumeric(fee))));
            } else {
                (orderDict).put("fees", numericFees);
            }
        }
        if (((amount) == null)) {
            // ensure amount = filled + remaining
            if (((((filled) != null)) && (((remaining) != null)))) {
                amount = Precise.stringAdd(filled, remaining);
            } else if (java.util.Objects.equals(status, "closed")) {
                amount = filled;
            }
        }
        if (((filled) == null)) {
            if (((((amount) != null)) && (((remaining) != null)))) {
                filled = Precise.stringSub(amount, remaining);
            } else if (((java.util.Objects.equals(status, "closed")) && (((amount) != null)))) {
                filled = amount;
            }
        }
        if (((remaining) == null)) {
            if (((((amount) != null)) && (((filled) != null)))) {
                remaining = Precise.stringSub(amount, filled);
            } else if (java.util.Objects.equals(status, "closed")) {
                remaining = "0";
            }
        }
        // Defer market lookups and decimal math until we need to derive average or cost.
        Boolean calculateAverage = (((((((((average) == null))) && ((((filled) != null))))) && ((((cost) != null))))) && (Precise.stringGt(filled, "0")));
        Boolean calculateCost = ((((Boolean.TRUE.equals(parseCost)) && ((((filled) != null))))) && (((((((((average) != null))) || ((((price) != null))))) || (Boolean.TRUE.equals(calculateAverage))))));
        if (((Boolean.TRUE.equals(calculateAverage)) || (Boolean.TRUE.equals(calculateCost)))) {
            Boolean inverse = this.safeBool(market, "inverse", false);
            String contractSize = this.numberToString(this.safeValue(market, "contractSize", 1L));
            String filledTimesContractSize = Precise.stringMul(filled, contractSize);
            if (Boolean.TRUE.equals(calculateAverage)) {
                average = (((Boolean.TRUE.equals(inverse))) ? (Precise.stringDiv(filledTimesContractSize, cost)) : (Precise.stringDiv(cost, filledTimesContractSize)));
            }
            if (((Boolean.TRUE.equals(parseCost)) && (((((((average) != null))) || ((((price) != null)))))))) {
                String multiplyPrice = (((((average) == null))) ? (price) : (average));
                cost = (((Boolean.TRUE.equals(inverse))) ? (Precise.stringDiv(filledTimesContractSize, multiplyPrice)) : (Precise.stringMul(filledTimesContractSize, multiplyPrice)));
            }
        }
        // support for market orders
        String orderType = this.safeString(orderDict, "type");
        if ((((java.util.Objects.equals(orderType, "market"))) && (((((((price) == null))) || (Precise.stringEquals(price, "0"))))))) {
            price = average;
        }
        // we have trades with string values at this point so we will mutate them
        List<Object> numericTrades = new ArrayList<Object>();
        for (int i3 = 0; i3 < (int) ((long) (trades).size()); i3++) {
            Map<String, Object> entry = this.extend(new HashMap<String, Object>(), this.safeDict(trades, i3, new HashMap<String, Object>()));
            (entry).put("amount", this.safeNumber(entry, "amount", null));
            (entry).put("price", this.safeNumber(entry, "price", null));
            (entry).put("cost", this.safeNumber(entry, "cost", null));
            Map<String, Object> tradeFee3 = this.safeDict(entry, "fee", new HashMap<String, Object>());
            (tradeFee3).put("cost", this.safeNumber(tradeFee3, "cost", null));
            if (((tradeFee3) != null && (tradeFee3).containsKey("rate"))) {
                (tradeFee3).put("rate", this.safeNumber(tradeFee3, "rate", null));
            }
            List<Object> entryFees = this.safeList(entry, "fees", (List<Object>) null);
            List<Object> numericEntryFees = new ArrayList<Object>();
            if (((entryFees) != null)) {
                for (int j2 = 0; j2 < (int) ((long) (entryFees).size()); j2++) {
                    Map<String, Object> entryFee = this.extend(new HashMap<String, Object>(), this.safeDict(entryFees, j2, new HashMap<String, Object>()));
                    (entryFee).put("cost", this.safeNumber(entryFee, "cost", null));
                    (numericEntryFees).add(entryFee);
                }
            }
            (entry).put("fees", numericEntryFees);
            (entry).put("fee", tradeFee3);
            (numericTrades).add(entry);
        }
        trades = numericTrades;
        String timeInForce = this.safeString(orderDict, "timeInForce");
        Boolean requestedPostOnly = this.safeBool(orderDict, "postOnly", null);
        Boolean postOnly = requestedPostOnly;
        // Only look up trigger prices for market orders missing timeInForce.
        if (((timeInForce) == null)) {
            if ((((((((java.util.Objects.equals(orderType, "market"))) && ((((this.safeString(orderDict, "triggerPrice")) == null))))) && ((((this.safeString(orderDict, "stopLossPrice")) == null))))) && ((((this.safeString(orderDict, "takeProfitPrice")) == null))))) {
                timeInForce = "IOC";
            }
            // allow postOnly override
            if (java.util.Objects.equals(requestedPostOnly, true)) {
                timeInForce = "PO";
            }
        } else if (((requestedPostOnly) == null)) {
            postOnly = java.util.Objects.equals(timeInForce, "PO");
        }
        Long timestamp = this.safeInteger(orderDict, "timestamp");
        Long lastUpdateTimestamp = this.safeInteger(orderDict, "lastUpdateTimestamp");
        String datetime = this.safeString(orderDict, "datetime");
        if (((datetime) == null)) {
            datetime = this.iso8601(timestamp);
        }
        Double triggerPrice = this.parseNumber(this.safeString2(orderDict, "triggerPrice", "stopPrice"));
        Double takeProfitPrice = this.parseNumber(this.safeString(orderDict, "takeProfitPrice"));
        Double stopLossPrice = this.parseNumber(this.safeString(orderDict, "stopLossPrice"));
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("id", this.safeString(orderDict, "id"));
        _m0.put("clientOrderId", this.safeString(orderDict, "clientOrderId"));
        _m0.put("timestamp", timestamp);
        _m0.put("datetime", datetime);
        _m0.put("symbol", symbol);
        _m0.put("type", orderType);
        _m0.put("side", side);
        _m0.put("lastTradeTimestamp", lastTradeTimeTimestamp);
        _m0.put("lastUpdateTimestamp", lastUpdateTimestamp);
        _m0.put("price", this.parseNumber(price));
        _m0.put("amount", this.parseNumber(amount));
        _m0.put("cost", this.parseNumber(cost));
        _m0.put("average", this.parseNumber(average));
        _m0.put("filled", this.parseNumber(filled));
        _m0.put("remaining", this.parseNumber(remaining));
        _m0.put("timeInForce", timeInForce);
        _m0.put("postOnly", postOnly);
        _m0.put("trades", trades);
        _m0.put("reduceOnly", this.safeBool(orderDict, "reduceOnly", null));
        _m0.put("stopPrice", triggerPrice);
        _m0.put("triggerPrice", triggerPrice);
        _m0.put("takeProfitPrice", takeProfitPrice);
        _m0.put("stopLossPrice", stopLossPrice);
        _m0.put("status", status);
        _m0.put("fee", this.safeDict(orderDict, "fee", (Map<String, Object>) null));
        Map<String, Object> _raw1 = this.extend(orderDict, _m0);
        return ((_raw1) == null ? null : new Order(_raw1));
    }

    public List<Object> parseOrders(Object orders, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((orders) == null)) {
            return new ArrayList<Object>();
        }
        List<Object> results = new ArrayList<Object>();
        if (((orders) instanceof List)) {
            for (int i = 0; i < (int) ((long) ((List<?>) (orders)).size()); i++) {
                Map<String, Object> parsed = this.parseOrder(this.safeDict(orders, i, new HashMap<String, Object>()), market);
                Map<String, Object> order = this.extend(parsed, parameters);
                (results).add(order);
            }
        } else {
            Map<String, Object> noExtraKeys = new HashMap<String, Object>();
            return this.parseOrders(this.addKeyInArrayItems(this.extend(orders, noExtraKeys), "id"), market, since, limit, parameters);
        }
        results = (List<Object>) (Object) (this.sortBy(results, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(results, symbol, since, limit, false);
    }

    public Object calculateFeeWithRate(String symbol, Object type, Object side, Object amount, Object price, Object takerOrMaker, Object feeRate, Map<String, Object> parameters) {
        if (takerOrMaker == null) { takerOrMaker = "taker"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((java.util.Objects.equals(type, "market")) && (java.util.Objects.equals(takerOrMaker, "maker")))) {
            throw new ArgumentsRequired((this.id + " calculateFee() - you have provided incompatible arguments - \"market\" type order can not be \"maker\". Change either the \"type\" or the \"takerOrMaker\" argument to calculate the fee."));
        }
        Map<String, Object> markets = this.markets;
        if (((markets) == null)) {
            throw new ExchangeError((this.id + " markets not loaded"));
        }
        Map<String, Object> market = this.safeDict(markets, symbol, new HashMap<String, Object>());
        String feeSide = this.safeString(market, "feeSide", "quote");
        Boolean useQuote = null;
        if (java.util.Objects.equals(feeSide, "get")) {
            // the fee is always in the currency you get
            useQuote = java.util.Objects.equals(side, "sell");
        } else if (java.util.Objects.equals(feeSide, "give")) {
            // the fee is always in the currency you give
            useQuote = java.util.Objects.equals(side, "buy");
        } else {
            // the fee is always in feeSide currency
            useQuote = java.util.Objects.equals(feeSide, "quote");
        }
        String cost = this.numberToString(amount);
        String key = null;
        if (Boolean.TRUE.equals(useQuote)) {
            String priceString = this.numberToString(price);
            cost = Precise.stringMul(cost, priceString);
            key = "quote";
        } else {
            key = "base";
        }
        // for derivatives, the fee is in 'settle' currency
        if (!(Boolean.TRUE.equals(this.safeBool(market, "spot", false)))) {
            key = "settle";
        }
        // even if `takerOrMaker` argument was set to 'maker', for 'market' orders we should forcefully override it to 'taker'
        String takerOrMakerResolved = (String) ((((java.util.Objects.equals(type, "market"))) ? ("taker") : (takerOrMaker)));
        String rate = (((((feeRate) != null))) ? (this.numberToString(feeRate)) : (this.safeString(market, takerOrMakerResolved)));
        cost = Precise.stringMul(cost, rate);
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("type", takerOrMakerResolved);
        _m0.put("currency", ((market) == null ? null : (market).get(key)));
        _m0.put("rate", this.parseNumber(rate));
        _m0.put("cost", this.parseNumber(cost));
        return _m0;
    }

    public Object calculateFee(String symbol, Object type, Object side, Object amount, Object price, Object takerOrMaker, Map<String, Object> parameters) {
        if (takerOrMaker == null) { takerOrMaker = "taker"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        return this.calculateFeeWithRate(symbol, type, side, amount, price, takerOrMaker, null, parameters);
    }

    public Map<String, Object> safeLiquidation(Map<String, Object> liquidation, Map<String, Object> market) {
        String contracts = this.safeString(liquidation, "contracts");
        String contractSize = this.safeString(market, "contractSize");
        String price = this.safeString(liquidation, "price");
        String baseValue = this.safeString(liquidation, "baseValue");
        String quoteValue = this.safeString(liquidation, "quoteValue");
        if ((((((((((baseValue) == null))) && ((((contracts) != null))))) && ((((contractSize) != null))))) && ((((price) != null))))) {
            baseValue = Precise.stringMul(contracts, contractSize);
        }
        if ((((((((quoteValue) == null))) && ((((baseValue) != null))))) && ((((price) != null))))) {
            quoteValue = Precise.stringMul(baseValue, price);
        }
        (liquidation).put("contracts", this.parseNumber(contracts));
        (liquidation).put("contractSize", this.parseNumber(contractSize));
        (liquidation).put("price", this.parseNumber(price));
        (liquidation).put("baseValue", this.parseNumber(baseValue));
        (liquidation).put("quoteValue", this.parseNumber(quoteValue));
        return liquidation;
    }

    public Trade safeTrade(Map<String, Object> trade, Map<String, Object> market) {
        String amount = this.safeString(trade, "amount");
        String price = this.safeString(trade, "price");
        String cost = this.safeString(trade, "cost");
        // Avoid contract lookups and decimal math unless we can derive cost.
        if ((((((((cost) == null))) && ((((price) != null))))) && ((((amount) != null))))) {
            String contractSize = this.safeString(market, "contractSize");
            if (((contractSize) == null)) {
                cost = Precise.stringMul(price, amount);
            } else {
                Boolean inverse = this.safeBool(market, "inverse", false);
                String multiplyPrice = (((Boolean.TRUE.equals(inverse))) ? (Precise.stringDiv("1", price)) : (price));
                cost = Precise.stringMul(Precise.stringMul(multiplyPrice, contractSize), amount);
            }
        }
        // Bypass fee parsing for public trades without fee data.
        if ((((((this.safeDict(trade, "fee", (Map<String, Object>) null)) == null))) && ((((this.safeList(trade, "fees", (List<Object>) null)) == null))))) {
            Map<String, Object> emptyFee = new HashMap<String, Object>();
            emptyFee.put("cost", null);
            emptyFee.put("currency", null);
            (trade).put("fee", emptyFee);
            (trade).put("fees", new ArrayList<Object>());
        } else {
            List<?> _arr0 = (List<?>) (this.parsedFeeAndFees(trade));
            Map<String, Object> resultFee = (Map<String, Object>) (Object) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)));
            List<Object> resultFees = (List<Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
            (trade).put("fee", resultFee);
            (trade).put("fees", resultFees);
        }
        (trade).put("amount", this.parseNumber(amount));
        (trade).put("price", this.parseNumber(price));
        (trade).put("cost", this.parseNumber(cost));
        Map<String, Object> _raw1 = trade;
        return ((_raw1) == null ? null : new Trade(_raw1));
    }

    public String createCcxtTradeId(Long timestamp, String side, String amount, String price, String takerOrMaker) {
        // this approach is being used by multiple exchanges (mexc, woo, coinsbit, dydx, ...)
        if (((timestamp) != null)) {
            String id = this.numberToString(timestamp);
            if (((side) != null)) {
                id = (id + ("-" + side));
            }
            if (((amount) != null)) {
                id = (id + ("-" + amount));
            }
            if (((price) != null)) {
                id = (id + ("-" + price));
            }
            if (((takerOrMaker) != null)) {
                id = (id + ("-" + takerOrMaker));
            }
            return id;
        }
        return null;
    }

    public Object parsedFeeAndFees(Map<String, Object> container) {
        List<Object> parsedFees = new ArrayList<Object>();
        Map<String, Object> fee = this.safeDict(container, "fee", (Map<String, Object>) null);
        Boolean feeDefined = ((fee) != null);
        Boolean feesDefined = ((this.safeList(container, "fees", (List<Object>) null)) != null);
        if (((!(Boolean.TRUE.equals(feeDefined))) && (!(Boolean.TRUE.equals(feesDefined))))) {
            // the common case for public trades: the fee is empty and `fees` is an empty array
            Map<String, Object> emptyFee = new HashMap<String, Object>();
            emptyFee.put("cost", null);
            emptyFee.put("currency", null);
            return new ArrayList<Object>(Arrays.asList(emptyFee, parsedFees));
        }
        // parsing only if at least one of them is defined
        if (((Boolean.TRUE.equals(feeDefined)) || (Boolean.TRUE.equals(feesDefined)))) {
            List<Object> feeList = new ArrayList<Object>();
            if (((fee) != null)) {
                fee = this.parseFeeNumeric(fee);
                (feeList).add(fee);
            }
            // when 'fees' are not set, the single fee is the list, otherwise reparse them
            List<Object> rawFees = this.arrayConcat(this.safeList(container, "fees", feeList), new ArrayList<Object>());
            List<Object> reducedFees = rawFees;
            if (this.reduceFees) {
                reducedFees = this.reduceFeesByCurrency(rawFees);
            }
            Long reducedLength = Long.valueOf((long) (reducedFees).size());
            for (int i = 0; i < (int) ((long) (reducedFees).size()); i++) {
                (parsedFees).add(this.parseFeeNumeric((Map<String, Object>) (((reducedFees) == null || (i) < 0 || (i) >= (reducedFees).size() ? null : (reducedFees).get(i)))));
                if (java.util.Objects.equals(reducedLength, 1L)) {
                    fee = this.parseFeeNumeric((Map<String, Object>) (((reducedFees) == null || (i) < 0 || (i) >= (reducedFees).size() ? null : (reducedFees).get(i))));
                }
            }
            if (java.util.Objects.equals(reducedLength, 0L)) {
                fee = (Map<String, Object>) null;
            }
        }
        // in case `fee & fees` are undefined, the fee is empty and `fees` is an empty array
        if (((fee) == null)) {
            Map<String, Object> _m0 = new HashMap<String, Object>();
            _m0.put("cost", null);
            _m0.put("currency", null);
            fee = _m0;
        }
        return new ArrayList<Object>(Arrays.asList(this.extend(new HashMap<String, Object>(), fee), parsedFees));
    }

    public Map<String, Object> parseFeeNumeric(Map<String, Object> fee) {
        Map<String, Object> result = this.extend(new HashMap<String, Object>(), fee);
        (result).put("cost", this.safeNumber(result, "cost", null));
        if (((result) != null && (result).containsKey("rate"))) {
            (result).put("rate", this.safeNumber(result, "rate", null));
        }
        return result;
    }

    public Object addKeyInArrayItems(Map<String, Object> obj, String keyName) {
        List<Object> result = new ArrayList<Object>();
        Map<String, Object> objDict = this.extend(new HashMap<String, Object>(), obj);
        List<String> keys = new ArrayList<String>((objDict).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            Map<String, Object> item = (Map<String, Object>) (((obj) == null ? null : (obj).get(key)));
            if (((item) == null)) {
                continue;
            }
            Map<String, Object> itemWithKey = this.extend(new HashMap<String, Object>(), item);
            (itemWithKey).put(keyName, key);
            (result).add(itemWithKey);
        }
        return result;
    }

    public Map<String, Object> invertFlatStringDictionary(Map<String, Object> dict) {
        Map<String, Object> reversed = new HashMap<String, Object>();
        List<String> keys = new ArrayList<String>((dict).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            Object value = ((dict) == null ? null : (dict).get(key));
            if (((value) instanceof String)) {
                (reversed).put(String.valueOf(value), key);
            }
        }
        return reversed;
    }

    public String stringToBase16(Object str) {
        return ("0x" + this.binaryToBase16(this.base64ToBinary(this.stringToBase64(str))));
    }

    public List<Object> reduceFeesByCurrency(List<Object> fees) {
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
        Map<String, Object> reduced = new HashMap<String, Object>();
        List<Object> feesList = (List<Object>) (Object) (this.toArray(fees));
        for (int i = 0; i < (int) ((long) (feesList).size()); i++) {
            Object fee = ((feesList) == null || (i) < 0 || (i) >= (feesList).size() ? null : (feesList).get(i));
            String code = this.safeString(fee, "currency");
            String feeCurrencyCode = (((((code) != null))) ? (code) : (String.valueOf(i)));
            if (((feeCurrencyCode) != null)) {
                String rate = this.safeString(fee, "rate");
                String cost = this.safeString(fee, "cost");
                if (((cost) == null)) {
                    // omit undefined cost, as it does not make sense, however, don't omit '0' costs, as they still make sense
                    continue;
                }
                Map<String, Object> rates = this.safeDict(reduced, feeCurrencyCode, new HashMap<String, Object>());
                String rateKey = (((((rate) == null))) ? ("") : (rate));
                if (((rates) != null && (rates).containsKey(rateKey))) {
                    String previousCost = this.safeString(((rates) == null ? null : (rates).get(rateKey)), "cost");
                    Map<String, Object> summedRateFee = new HashMap<String, Object>();
                    summedRateFee.put("currency", code);
                    summedRateFee.put("cost", Precise.stringAdd(previousCost, cost));
                    if (((rate) != null)) {
                        (summedRateFee).put("rate", rate);
                    }
                    (rates).put(rateKey, summedRateFee);
                } else {
                    Map<String, Object> newRateFee = new HashMap<String, Object>();
                    newRateFee.put("currency", code);
                    newRateFee.put("cost", cost);
                    if (((rate) != null)) {
                        (newRateFee).put("rate", rate);
                    }
                    (rates).put(rateKey, newRateFee);
                }
                (reduced).put(feeCurrencyCode, rates);
            }
        }
        List<Object> result = new ArrayList<Object>();
        List<Object> feeValues = new ArrayList<Object>((reduced).values());
        for (int i2 = 0; i2 < (int) ((long) (feeValues).size()); i2++) {
            Map<String, Object> feeValue = this.safeDict(feeValues, i2, new HashMap<String, Object>());
            List<Object> reducedFeeValues = new ArrayList<Object>((feeValue).values());
            result = this.arrayConcat(result, reducedFeeValues);
        }
        return result;
    }

    public Ticker safeTicker(Object ticker, Map<String, Object> market) {
        String open = this.omitZero(this.safeString(ticker, "open"));
        String close = this.omitZero(this.safeString2(ticker, "close", "last"));
        String change = this.safeString(ticker, "change");
        String percentage = this.omitZero(this.safeString(ticker, "percentage"));
        String average = this.omitZero(this.safeString(ticker, "average"));
        String vwap = this.safeString(ticker, "vwap");
        String baseVolume = this.safeString(ticker, "baseVolume");
        String quoteVolume = this.safeString(ticker, "quoteVolume");
        // Skip decimal division when either volume is missing.
        if ((((((((vwap) == null))) && ((((baseVolume) != null))))) && ((((quoteVolume) != null))))) {
            vwap = Precise.stringDiv(this.omitZero(quoteVolume), baseVolume);
        }
        // calculate open
        if (((change) != null)) {
            if (((((close) == null)) && (((average) != null)))) {
                close = Precise.stringAdd(average, Precise.stringDiv(change, "2"));
            }
            if (((((open) == null)) && (((close) != null)))) {
                open = Precise.stringSub(close, change);
            }
        } else if (((percentage) != null)) {
            if (((((close) == null)) && (((average) != null)))) {
                String openAddClose = Precise.stringMul(average, "2");
                // openAddClose = open * (1 + (100 + percentage)/100)
                String denominator = Precise.stringAdd("2", Precise.stringDiv(percentage, "100"));
                String calcOpen = (((((open) != null))) ? (open) : (Precise.stringDiv(openAddClose, denominator)));
                close = Precise.stringMul(calcOpen, Precise.stringAdd("1", Precise.stringDiv(percentage, "100")));
            }
            if (((((open) == null)) && (((close) != null)))) {
                open = Precise.stringDiv(close, Precise.stringAdd("1", Precise.stringDiv(percentage, "100")));
            }
        }
        // change
        if (((change) == null)) {
            if (((((close) != null)) && (((open) != null)))) {
                change = Precise.stringSub(close, open);
            } else if (((((close) != null)) && (((percentage) != null)))) {
                change = Precise.stringMul(Precise.stringDiv(percentage, "100"), Precise.stringDiv(close, "100"));
            } else if (((((open) != null)) && (((percentage) != null)))) {
                change = Precise.stringMul(open, Precise.stringDiv(percentage, "100"));
            }
        }
        // calculate things according to "open" (similar can be done with "close")
        if (((open) != null)) {
            // percentage (using change)
            if (((((percentage) == null)) && (((change) != null)))) {
                percentage = Precise.stringMul(Precise.stringDiv(change, open), "100");
            }
            // close (using change)
            if (((((close) == null)) && (((change) != null)))) {
                close = Precise.stringAdd(open, change);
            }
            // close (using average)
            if (((((close) == null)) && (((average) != null)))) {
                // average is the midpoint of open and close, so twice it is their sum
                close = Precise.stringSub(Precise.stringMul(average, "2"), open);
            }
            // average
            if (((((average) == null)) && (((close) != null)))) {
                Long precision = 18L;
                if (((((market) != null)) && (Boolean.TRUE.equals(this.isTickPrecision())))) {
                    Map<String, Object> marketPrecision = this.safeDict(market, "precision", (Map<String, Object>) null);
                    String precisionPrice = this.safeString(marketPrecision, "price");
                    if (((precisionPrice) != null)) {
                        precision = Long.valueOf(this.precisionFromString(precisionPrice));
                    }
                }
                average = Precise.stringDiv(Precise.stringAdd(open, close), "2", precision);
            }
        }
        // timestamp and symbol operations don't belong in safeTicker
        // they should be done in the derived classes
        Double closeParsed = this.parseNumber(this.omitZero(close));
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("bid", this.parseNumber(this.omitZero(this.safeString(ticker, "bid"))));
        _m0.put("bidVolume", this.safeNumber(ticker, "bidVolume", null));
        _m0.put("ask", this.parseNumber(this.omitZero(this.safeString(ticker, "ask"))));
        _m0.put("askVolume", this.safeNumber(ticker, "askVolume", null));
        _m0.put("high", this.parseNumber(this.omitZero(this.safeString(ticker, "high"))));
        _m0.put("low", this.parseNumber(this.omitZero(this.safeString(ticker, "low"))));
        _m0.put("open", this.parseNumber(this.omitZero(open)));
        _m0.put("close", closeParsed);
        _m0.put("last", closeParsed);
        _m0.put("change", this.parseNumber(change));
        _m0.put("percentage", this.parseNumber(percentage));
        _m0.put("average", this.parseNumber(average));
        _m0.put("vwap", this.parseNumber(vwap));
        _m0.put("baseVolume", this.parseNumber(baseVolume));
        _m0.put("quoteVolume", this.parseNumber(quoteVolume));
        _m0.put("previousClose", this.safeNumber(ticker, "previousClose", null));
        _m0.put("indexPrice", this.safeNumber(ticker, "indexPrice", null));
        _m0.put("markPrice", this.safeNumber(ticker, "markPrice", null));
        Map<String, Object> _raw1 = this.extend(ticker, _m0);
        return ((_raw1) == null ? null : new Ticker(_raw1));
    }

    public CompletableFuture<Object> fetchBorrowRate(String code, Object amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBorrowRate is deprecated, please use fetchCrossBorrowRate or fetchIsolatedBorrowRate instead")));
    }

    public CompletableFuture<MarginLoan> repayCrossMargin(String code, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayCrossMargin is not support yet")));
    }

    public CompletableFuture<MarginLoan> repayIsolatedMargin(String symbol, String code, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayIsolatedMargin is not support yet")));
    }

    public CompletableFuture<MarginLoan> borrowCrossMargin(String code, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowCrossMargin is not support yet")));
    }

    public CompletableFuture<MarginLoan> borrowIsolatedMargin(String symbol, String code, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowIsolatedMargin is not support yet")));
    }

    public CompletableFuture<MarginLoan> borrowMargin(String code, Double amount, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " borrowMargin is deprecated, please use borrowCrossMargin or borrowIsolatedMargin instead")));
    }

    public CompletableFuture<MarginLoan> repayMargin(String code, Double amount, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " repayMargin is deprecated, please use repayCrossMargin or repayIsolatedMargin instead")));
    }

    public CompletableFuture<List<OHLCV>> fetchOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOHLCVCore(symbol, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        String message = "";
        if (((((((this.has) == null ? null : (this.has).get("fetchTrades"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTrades")), false)))) {
            message = ". If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see \"build-ohlcv-bars\" file";
        }
        throw new NotSupported(((this.id + " fetchOHLCV() is not supported yet") + message));
    }

    public CompletableFuture<List<OHLCV>> fetchSpotOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchSpotOHLCV() is not supported yet")));
    }

    public CompletableFuture<List<OHLCV>> fetchContractOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractOHLCV() is not supported yet")));
    }

    public CompletableFuture<List<OHLCV>> fetchOHLCVWs(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchOHLCVWsCore(symbol, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchOHLCVWsCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        String message = "";
        if (((((((this.has) == null ? null : (this.has).get("fetchTradesWs"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTradesWs")), false)))) {
            message = ". If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see \"build-ohlcv-bars\" file";
        }
        throw new NotSupported(((this.id + " fetchOHLCVWs() is not supported yet. Try using fetchOHLCV instead.") + message));
    }

    public CompletableFuture<List<OHLCV>> watchOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchOHLCV() is not supported yet")));
    }

    public Object convertTradingViewToOHLCV(Object ohlcvs, Object timestamp, Object open, Object high, Object low, Object close, Object volume, Boolean ms) {
        if (timestamp == null) { timestamp = "t"; }
        if (open == null) { open = "o"; }
        if (high == null) { high = "h"; }
        if (low == null) { low = "l"; }
        if (close == null) { close = "c"; }
        if (volume == null) { volume = "v"; }
        if (ms == null) { ms = false; }
        List<Object> result = new ArrayList<Object>();
        List<Object> timestamps = this.safeList(ohlcvs, timestamp, new ArrayList<Object>());
        List<Object> opens = this.safeList(ohlcvs, open, new ArrayList<Object>());
        List<Object> highs = this.safeList(ohlcvs, high, new ArrayList<Object>());
        List<Object> lows = this.safeList(ohlcvs, low, new ArrayList<Object>());
        List<Object> closes = this.safeList(ohlcvs, close, new ArrayList<Object>());
        List<Object> volumes = this.safeList(ohlcvs, volume, new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) (timestamps).size()); i++) {
            Long timestampValue = ((Boolean.TRUE.equals(ms)) ? (this.safeInteger(timestamps, i)) : (this.safeTimestamp(timestamps, i)));
            (result).add(new ArrayList<Object>(Arrays.asList(timestampValue, this.safeNumber(opens, i, null), this.safeNumber(highs, i, null), this.safeNumber(lows, i, null), this.safeNumber(closes, i, null), this.safeNumber(volumes, i, null))));
        }
        return result;
    }

    public Object convertOHLCVToTradingView(Object ohlcvs, Object timestamp, Object open, Object high, Object low, Object close, Object volume, Boolean ms) {
        if (timestamp == null) { timestamp = "t"; }
        if (open == null) { open = "o"; }
        if (high == null) { high = "h"; }
        if (low == null) { low = "l"; }
        if (close == null) { close = "c"; }
        if (volume == null) { volume = "v"; }
        if (ms == null) { ms = false; }
        Map<String, Object> result = new HashMap<String, Object>();
        (result).put(String.valueOf(timestamp), new ArrayList<Object>());
        (result).put(String.valueOf(open), new ArrayList<Object>());
        (result).put(String.valueOf(high), new ArrayList<Object>());
        (result).put(String.valueOf(low), new ArrayList<Object>());
        (result).put(String.valueOf(close), new ArrayList<Object>());
        (result).put(String.valueOf(volume), new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) ((List<?>) (ohlcvs)).size()); i++) {
            List<Object> ohlcv = (List<Object>) (((ohlcvs) == null || (i) < 0 || (i) >= ((List<?>) (ohlcvs)).size() ? null : ((List<?>) (ohlcvs)).get(i)));
            Long rawTs = this.safeInteger(ohlcv, 0L);
            Long ts = rawTs;
            if (((!(Boolean.TRUE.equals(ms))) && ((((rawTs) != null))))) {
                ts = this.parseToInt((java.util.Objects.requireNonNullElse(rawTs, 0L).doubleValue() / 1000.0));
            }
            List<Object> resultTimestamp = (List<Object>) (((result) == null ? null : (result).get(timestamp)));
            (resultTimestamp).add(ts);
            List<Object> resultOpen = (List<Object>) (((result) == null ? null : (result).get(open)));
            (resultOpen).add(((ohlcv) == null || (1) < 0 || (1) >= (ohlcv).size() ? null : (ohlcv).get(1)));
            List<Object> resultHigh = (List<Object>) (((result) == null ? null : (result).get(high)));
            (resultHigh).add(((ohlcv) == null || (2) < 0 || (2) >= (ohlcv).size() ? null : (ohlcv).get(2)));
            List<Object> resultLow = (List<Object>) (((result) == null ? null : (result).get(low)));
            (resultLow).add(((ohlcv) == null || (3) < 0 || (3) >= (ohlcv).size() ? null : (ohlcv).get(3)));
            List<Object> resultClose = (List<Object>) (((result) == null ? null : (result).get(close)));
            (resultClose).add(((ohlcv) == null || (4) < 0 || (4) >= (ohlcv).size() ? null : (ohlcv).get(4)));
            List<Object> resultVolume = (List<Object>) (((result) == null ? null : (result).get(volume)));
            (resultVolume).add(((ohlcv) == null || (5) < 0 || (5) >= (ohlcv).size() ? null : (ohlcv).get(5)));
        }
        return result;
    }

    public CompletableFuture<Object> fetchWebEndpoint(Object method, ApiEndpoint endpointMethod, Object returnAsJson, String startRegex, String endRegex) {
        return BaseExchange.supplyAsync(() -> this.fetchWebEndpointCore(method, endpointMethod, returnAsJson, startRegex, endRegex));
    }

    private Object fetchWebEndpointCore(Object method, ApiEndpoint endpointMethod, Object returnAsJson, String startRegex, String endRegex) {
        Map<String, Object> options = this.safeDict(this.options, method, new HashMap<String, Object>());
        Boolean muteOnFailure = this.safeBool(options, "webApiMuteFailure", true);
        try {
            // if it was not explicitly disabled, then don't fetch
            if (!(Boolean.TRUE.equals(this.safeBool(options, "webApiEnable", true)))) {
                return null;
            }
            Long maxRetries = this.safeInteger(options, "webApiRetries", 10L);
            Object response = null;
            Boolean shouldBreak = false;
            for (int retry = 0; retry < java.util.Objects.requireNonNullElse(maxRetries, 0L).intValue(); retry++) {
                try {
                    response = (endpointMethod.call(new HashMap<String, Object>())).join();
                    shouldBreak = true;
                    break;
                } catch (Throwable _ex0) {
                    Throwable e = (_ex0 instanceof java.util.concurrent.CompletionException && _ex0.getCause() != null) ? _ex0.getCause() : _ex0;
                    long _cl1 = ((long) (retry) + 1L);
                    if (((maxRetries) != null && ((_cl1) >= (maxRetries).longValue()))) {
                        throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                    }
                }
                if (Boolean.TRUE.equals(shouldBreak)) {
                    break;
                }
            }
            if (((response) == null)) {
                throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content"));
            }
            if (!((response) instanceof String)) {
                if ((((((startRegex) != null))) || ((((endRegex) != null))))) {
                    throw new BadResponse((this.id + " fetchWebEndpoint() returned non-string content"));
                }
                return response;
            }
            String content = (String) (response);
            if (((startRegex) != null)) {
                List<String> splitted_by_start = new ArrayList<String>(Arrays.asList((content).split(java.util.regex.Pattern.quote(startRegex), -1)));
                Long startLen = Long.valueOf((long) (splitted_by_start).size());
                if (((startLen) != null && ((startLen).longValue() < (2L)))) {
                    throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content"));
                }
                content = ((splitted_by_start) == null || (1) < 0 || (1) >= (splitted_by_start).size() ? null : (splitted_by_start).get(1));
            }
            if (((endRegex) != null)) {
                List<String> splitted_by_end = new ArrayList<String>(Arrays.asList((content).split(java.util.regex.Pattern.quote(endRegex), -1)));
                Long endLen = Long.valueOf((long) (splitted_by_end).size());
                if (((endLen) != null && ((endLen).longValue() < (1L)))) {
                    throw new NullResponse((this.id + " fetchWebEndpoint() returned empty content"));
                }
                content = ((splitted_by_end) == null || (0) < 0 || (0) >= (splitted_by_end).size() ? null : (splitted_by_end).get(0));
            }
            if (java.util.Objects.equals(returnAsJson, true)) {
                Object jsoned = this.parseJson((content).trim());
                if ((((((jsoned) != null))) && ((((jsoned) != null))))) {
                    return jsoned;
                } else {
                    throw new BadResponse("could not parse the response into json");
                }
            } else {
                return content;
            }
        } catch (Throwable _ex2) {
            Throwable e2 = (_ex2 instanceof java.util.concurrent.CompletionException && _ex2.getCause() != null) ? _ex2.getCause() : _ex2;
            if (!(Boolean.TRUE.equals(muteOnFailure))) {
                throw new BadResponse((((this.id + " ") + method) + "() failed to fetch correct data from website. Probably webpage markup has been changed, breaking the page custom parser."));
            }
        }
        return null;
    }

    public List<String> marketIds(Object symbols) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @returns {string[]|undefined} list of exchange-specific market ids
         * Overloads: non-null `string[]` input yields `string[]`; optional input yields `Strings`.
         */
        if (((symbols) == null)) {
            return (List<String>) (Object) (symbols);
        }
        List<String> result = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) ((List<?>) (symbols)).size()); i++) {
            String id = this.marketId((String) (((symbols) == null || (i) < 0 || (i) >= ((List<?>) (symbols)).size() ? null : ((List<?>) (symbols)).get(i))));
            if (((id) != null)) {
                (result).add(id);
            }
        }
        return result;
    }

    public Object currencyIds(List<String> codes) {
        if (((codes) == null)) {
            return codes;
        }
        List<String> result = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) (codes).size()); i++) {
            String id = (String) (this.currencyId(((codes) == null || (i) < 0 || (i) >= (codes).size() ? null : (codes).get(i))));
            if (((id) != null)) {
                (result).add(id);
            }
        }
        return result;
    }

    public Object marketsForSymbols(Object symbols) {
        if (((symbols) == null)) {
            return null;
        }
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (symbols)).size()); i++) {
            (result).add(this.market(((symbols) == null || (i) < 0 || (i) >= ((List<?>) (symbols)).size() ? null : ((List<?>) (symbols)).get(i))));
        }
        return result;
    }

    public List<String> marketSymbols(Object symbols, Object type, Boolean allowEmpty, Boolean sameTypeOnly, Boolean sameSubTypeOnly) {
        if (allowEmpty == null) { allowEmpty = true; }
        if (sameTypeOnly == null) { sameTypeOnly = false; }
        if (sameSubTypeOnly == null) { sameSubTypeOnly = false; }
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @param {string|undefined} type filter by market type
         * @param {boolean} allowEmpty whether empty/undefined symbols is allowed
         * @param {boolean} sameTypeOnly require all markets to share type
         * @param {boolean} sameSubTypeOnly require all markets to share linear/inverse subType
         * @returns {string[]|undefined} validated unified symbols
         * Overloads: `allowEmpty: false` or non-null `string[]` input yields `string[]`; permissive form yields `Strings`.
         */
        if (((symbols) == null)) {
            if (!(Boolean.TRUE.equals(allowEmpty))) {
                throw new ArgumentsRequired((this.id + " empty list of symbols is not supported"));
            }
            return (List<String>) null;
        }
        Long symbolsLength = Long.valueOf((long) ((List<?>) (symbols)).size());
        if ((((java.util.Objects.equals(symbolsLength, 0L))) && (!(Boolean.TRUE.equals(allowEmpty))))) {
            throw new ArgumentsRequired((this.id + " empty list of symbols is not supported"));
        }
        List<String> result = (List<String>) (Object) (new ArrayList<Object>());
        String marketType = null;
        Boolean isLinearSubType = null;
        for (int i = 0; i < (int) ((long) ((List<?>) (symbols)).size()); i++) {
            Map<String, Object> market = this.market(((symbols) == null || (i) < 0 || (i) >= ((List<?>) (symbols)).size() ? null : ((List<?>) (symbols)).get(i)));
            if (((Boolean.TRUE.equals(sameTypeOnly)) && ((((marketType) != null))))) {
                if (!java.util.Objects.equals(((market) == null ? null : (market).get("type")), marketType)) {
                    throw new BadRequest((((((this.id + " symbols must be of the same type, either ") + marketType) + " or ") + ((market) == null ? null : (market).get("type"))) + "."));
                }
            }
            if (((Boolean.TRUE.equals(sameSubTypeOnly)) && ((((isLinearSubType) != null))))) {
                if (!java.util.Objects.equals(((market) == null ? null : (market).get("linear")), isLinearSubType)) {
                    throw new BadRequest((this.id + " symbols must be of the same subType, either linear or inverse."));
                }
            }
            if (((((type) != null)) && (!java.util.Objects.equals(((market) == null ? null : (market).get("type")), type)))) {
                throw new BadRequest((((this.id + " symbols must be of the same type ") + type) + ". If the type is incorrect you can change it in options or the params of the request"));
            }
            marketType = (String) (((market) == null ? null : (market).get("type")));
            if (!(Boolean.TRUE.equals(((market) == null ? null : (market).get("spot"))))) {
                isLinearSubType = (Boolean) (((market) == null ? null : (market).get("linear")));
            }
            String symbol = this.safeString(market, "symbol", ((symbols) == null || (i) < 0 || (i) >= ((List<?>) (symbols)).size() ? null : ((List<?>) (symbols)).get(i)));
            (result).add(symbol);
        }
        return result;
    }

    public List<Object> marketCodes(Object codes) {
        if (((codes) == null)) {
            return (List<Object>) (Object) (codes);
        }
        List<String> result = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) ((List<?>) (codes)).size()); i++) {
            (result).add(this.commonCurrencyCode(((codes) == null || (i) < 0 || (i) >= ((List<?>) (codes)).size() ? null : ((List<?>) (codes)).get(i))));
        }
        return (List<Object>) (Object) (result);
    }

    public Object parseOrderBookBidsAsks(Object bidasks, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        List<Object> bidasksValue = (List<Object>) (Object) (this.toArray(bidasks));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (bidasksValue).size()); i++) {
            (result).add(this.parseOrderBookBidAsk(((bidasksValue) == null || (i) < 0 || (i) >= (bidasksValue).size() ? null : (bidasksValue).get(i)), priceKey, amountKey, countOrIdKey));
        }
        return result;
    }

    public Object parseOrderBookBidsAsksL3(List<Object> bidasks, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        List<Object> bidasksValue = (List<Object>) (Object) (this.toArray(bidasks));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (bidasksValue).size()); i++) {
            (result).add(this.parseOrderBookBidAskL3(((bidasksValue) == null || (i) < 0 || (i) >= (bidasksValue).size() ? null : (bidasksValue).get(i)), priceKey, amountKey, countOrIdKey));
        }
        return result;
    }

    public Object filterByKey(List<Object> objects, Object key, String value) {
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (objects).size()); i++) {
            String objectValue = this.safeString(((objects) == null || (i) < 0 || (i) >= (objects).size() ? null : (objects).get(i)), key);
            if ((((((value) == null))) || ((java.util.Objects.equals(objectValue, value))))) {
                (result).add(((objects) == null || (i) < 0 || (i) >= (objects).size() ? null : (objects).get(i)));
            }
        }
        return result;
    }

    public Object filterBySymbol(List<Object> objects, String symbol) {
        return this.filterByKey(objects, "symbol", symbol);
    }

    public List<Object> parseOHLCV(Object ohlcv, Map<String, Object> market) {
        if (((ohlcv) instanceof List)) {
            return new ArrayList<Object>(Arrays.asList(this.safeInteger(ohlcv, 0L), this.safeNumber(ohlcv, 1L, null), this.safeNumber(ohlcv, 2L, null), this.safeNumber(ohlcv, 3L, null), this.safeNumber(ohlcv, 4L, null), this.safeNumber(ohlcv, 5L, null)));
        }
        return new ArrayList<Object>(Arrays.asList(this.safeInteger(ohlcv, "timestamp"), this.safeNumber(ohlcv, "open", null), this.safeNumber(ohlcv, "high", null), this.safeNumber(ohlcv, "low", null), this.safeNumber(ohlcv, "close", null), this.safeNumber(ohlcv, "volume", null)));
    }

    public Object safeNetwork(Map<String, Object> network) {
        Boolean withdrawEnabled = this.safeBool(network, "withdraw", null);
        Boolean depositEnabled = this.safeBool(network, "deposit", null);
        Map<String, Object> limits = this.safeDict(network, "limits", (Map<String, Object>) null);
        Map<String, Object> withdraw = this.safeDict(limits, "withdraw", (Map<String, Object>) null);
        Map<String, Object> deposit = this.safeDict(limits, "deposit", (Map<String, Object>) null);
        Boolean isEnabled = withdrawEnabled;
        if (java.util.Objects.equals(withdrawEnabled, true)) {
            isEnabled = depositEnabled;
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("info", ((network) == null ? null : (network).get("info")));
        _m0.put("id", this.safeString(network, "id"));
        _m0.put("name", this.safeString(network, "name"));
        _m0.put("network", this.safeString(network, "network"));
        _m0.put("active", this.safeBool(network, "active", isEnabled));
        _m0.put("deposit", depositEnabled);
        _m0.put("withdraw", withdrawEnabled);
        _m0.put("fee", this.safeNumber(network, "fee", null));
        _m0.put("precision", this.safeNumber(network, "precision", null));
        Map<String, Object> _m1 = new HashMap<String, Object>();
        Map<String, Object> _m2 = new HashMap<String, Object>();
        _m2.put("min", this.safeNumber(withdraw, "min", null));
        _m2.put("max", this.safeNumber(withdraw, "max", null));
        _m1.put("withdraw", _m2);
        Map<String, Object> _m3 = new HashMap<String, Object>();
        _m3.put("min", this.safeNumber(deposit, "min", null));
        _m3.put("max", this.safeNumber(deposit, "max", null));
        _m1.put("deposit", _m3);
        _m0.put("limits", _m1);
        return _m0;
    }

    public String networkCodeToId(String networkCode, String currencyCode) {
        /**
         * @ignore
         * @method
         * @name exchange#networkCodeToId
         * @description tries to convert the provided networkCode (a unified network code or one of its aliases) to a network id. In order to achieve this, derived class needs to have 'options->networks' defined.
         * @param {string} networkCode unified network code
         * @param {string} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} exchange-specific network id
         */
        if (((networkCode) == null)) {
            return null;
        }
        String unifiedCode = this.safeString(this.networkAliases, networkCode, networkCode);
        Map<String, Object> networkIdsByCodes = this.safeDict(this.options, "networks", new HashMap<String, Object>());
        String networkId = this.safeString(networkIdsByCodes, unifiedCode);
        if (((networkId) != null)) {
            return networkId;
        }
        // options.networks may still be keyed by an alias of the unified code
        Map<String, Object> aliases = this.networkAliases;
        List<String> aliasKeys = new ArrayList<String>((aliases).keySet());
        for (int i = 0; i < (int) ((long) (aliasKeys).size()); i++) {
            String alias = ((aliasKeys) == null || (i) < 0 || (i) >= (aliasKeys).size() ? null : (aliasKeys).get(i));
            if ((((java.util.Objects.equals(this.safeString(aliases, alias), unifiedCode))) && ((((networkIdsByCodes) != null && (networkIdsByCodes).containsKey(alias)))))) {
                return this.safeString(networkIdsByCodes, alias);
            }
        }
        // fall back to scanning loaded currencies
        if (((currencyCode) != null)) {
            List<Object> currencies = new ArrayList<Object>(Arrays.asList(this.safeDict(this.currencies, currencyCode, (Map<String, Object>) null)));
            Map<String, Object> networks = this.safeDict(((currencies) == null || (0) < 0 || (0) >= (currencies).size() ? null : (currencies).get(0)), "networks", new HashMap<String, Object>());
            if (((networks) != null && (networks).containsKey(unifiedCode))) {
                return this.safeString(((networks) == null ? null : (networks).get(unifiedCode)), "id");
            }
        }
        return networkCode;
    }

    public String networkIdToCode(String networkId, String currencyCode) {
        /**
         * @ignore
         * @method
         * @name exchange#networkIdToCode
         * @description tries to convert the provided exchange-specific networkId to an unified network Code. In order to achieve this, derived class needs to have "options['networksById']" defined.
         * @param {string} networkId exchange specific network id/title, like: TRON, Trc-20, usdt-erc20, etc
         * @param {string|undefined} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} unified network code
         */
        if (((networkId) == null)) {
            return null;
        }
        Map<String, Object> networkCodesByIds = this.safeDict(this.options, "networksById", new HashMap<String, Object>());
        String mappedCode = this.safeString(networkCodesByIds, networkId);
        String networkCode = (((((mappedCode) == null))) ? (networkId) : (mappedCode));
        return this.safeString(this.networkAliases, networkCode, networkCode);
    }

    public Object handleNetworkCodeAndParams(Map<String, Object> parameters) {
        String networkCodeInParams = this.safeString2(parameters, "networkCode", "network");
        Map<String, Object> paramsOmitted = (((((networkCodeInParams) != null))) ? (this.omit(parameters, new ArrayList<String>(Arrays.asList("networkCode", "network")))) : (parameters));
        // if it was not defined by user, we should not set it from 'defaultNetworks', because handleNetworkCodeAndParams is for only request-side and thus we do not fill it with anything. We can only use 'defaultNetworks' after parsing response-side
        return new ArrayList<Object>(Arrays.asList(networkCodeInParams, paramsOmitted));
    }

    public Object selectNetworkKeyFromNetworks(Object currencyCode, String networkCode, Map<String, Object> indexedNetworkEntries, Boolean isIndexedByUnifiedNetworkCode) {
        if (isIndexedByUnifiedNetworkCode == null) { isIndexedByUnifiedNetworkCode = false; }
        // this method is used against raw & unparse network entries, which are just indexed by network id
        String chosenNetworkId = null;
        List<String> availableNetworkIds = new ArrayList<String>((indexedNetworkEntries).keySet());
        Long responseNetworksLength = Long.valueOf((long) (availableNetworkIds).size());
        if (((networkCode) != null)) {
            if (java.util.Objects.equals(responseNetworksLength, 0L)) {
                throw new NotSupported(((((this.id + " - ") + networkCode) + " network did not return any result for ") + currencyCode));
            } else {
                // if networkCode was provided by user, we should check it after response, as the referenced exchange doesn't support network-code during request
                String networkIdOrCode = ((Boolean.TRUE.equals(isIndexedByUnifiedNetworkCode)) ? (networkCode) : (this.networkCodeToId(networkCode, (String) (currencyCode))));
                if (((networkIdOrCode) == null)) {
                    throw new NotSupported(((((this.id + " - ") + networkCode) + " network was not found for ") + currencyCode));
                }
                if (((indexedNetworkEntries) != null && (indexedNetworkEntries).containsKey(networkIdOrCode))) {
                    chosenNetworkId = networkIdOrCode;
                } else {
                    throw new NotSupported(((((((this.id + " - ") + networkIdOrCode) + " network was not found for ") + currencyCode) + ", use one of ") + String.join(", ", availableNetworkIds)));
                }
            }
        } else if (java.util.Objects.equals(responseNetworksLength, 0L)) {
            throw new NotSupported(((this.id + " - no networks were returned for ") + currencyCode));
        } else {
            // if networkCode was not provided by user, then we try to use the default network (if it was defined in "defaultNetworks"), otherwise, we just return the first network entry
            String defaultNetworkCode = this.safeString(this.safeDict(this.options, "defaultNetworks", new HashMap<String, Object>()), currencyCode, this.safeString(this.options, "defaultNetwork"));
            String defaultNetworkId = ((Boolean.TRUE.equals(isIndexedByUnifiedNetworkCode)) ? (defaultNetworkCode) : (this.networkCodeToId(defaultNetworkCode, (String) (currencyCode))));
            if (((defaultNetworkId) == null)) {
                throw new ExchangeError((this.id + " selectNetworkKeyFromNetworks() missing defaultNetworkId"));
            }
            if (((indexedNetworkEntries) != null && (indexedNetworkEntries).containsKey(defaultNetworkId))) {
                return defaultNetworkId;
            }
            throw new NotSupported(((this.id + " - can not determine the default network, please pass param[\"network\"] one from : ") + String.join(", ", availableNetworkIds)));
        }
        return chosenNetworkId;
    }

    public Double safeNumber2(Object dictionary, Object key1, Object key2, Object d) {
        String value = this.safeString2(dictionary, key1, key2);
        return this.parseNumber(value, d);
    }

    public OrderBook parseOrderBook(Object orderbook, Object symbol, Long timestamp, Object bidsKey, Object asksKey, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (bidsKey == null) { bidsKey = "bids"; }
        if (asksKey == null) { asksKey = "asks"; }
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        List<Object> bids = (List<Object>) (Object) (this.parseOrderBookBidsAsks(this.safeList(orderbook, bidsKey, new ArrayList<Object>()), priceKey, amountKey, countOrIdKey));
        List<Object> asks = (List<Object>) (Object) (this.parseOrderBookBidsAsks(this.safeList(orderbook, asksKey, new ArrayList<Object>()), priceKey, amountKey, countOrIdKey));
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("symbol", symbol);
        _m0.put("bids", this.sortBy(bids, 0L, true));
        _m0.put("asks", this.sortBy(asks, 0L));
        _m0.put("timestamp", timestamp);
        _m0.put("datetime", this.iso8601(timestamp));
        _m0.put("nonce", null);
        Object _raw1 = _m0;
        return ((_raw1) == null ? null : new OrderBook(_raw1));
    }

    public Map<String, Object> parseOrderBookL3(Object orderbook, String symbol, Long timestamp, Object bidsKey, Object asksKey, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (bidsKey == null) { bidsKey = "bids"; }
        if (asksKey == null) { asksKey = "asks"; }
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        List<Object> bids = (List<Object>) (Object) (this.parseOrderBookBidsAsksL3(this.safeList(orderbook, bidsKey, new ArrayList<Object>()), priceKey, amountKey, countOrIdKey));
        List<Object> asks = (List<Object>) (Object) (this.parseOrderBookBidsAsksL3(this.safeList(orderbook, asksKey, new ArrayList<Object>()), priceKey, amountKey, countOrIdKey));
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("symbol", symbol);
        _m0.put("bids", this.sortBy(bids, 0L, true));
        _m0.put("asks", this.sortBy(asks, 0L));
        _m0.put("timestamp", timestamp);
        _m0.put("datetime", this.iso8601(timestamp));
        _m0.put("nonce", null);
        return (Map<String, Object>) (Object) (_m0);
    }

    public List<Object> parseOHLCVs(Object ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit, Object tail) {
        if (timeframe == null) { timeframe = "1m"; }
        if (tail == null) { tail = false; }
        if (((ohlcvs) == null)) {
            return new ArrayList<Object>();
        }
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (ohlcvs)).size()); i++) {
            (results).add(this.parseOHLCV(((ohlcvs) == null || (i) < 0 || (i) >= ((List<?>) (ohlcvs)).size() ? null : ((List<?>) (ohlcvs)).get(i)), market));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(results, 0L));
        return this.filterBySinceLimit(sorted, since, limit, 0L, tail);
    }

    public Object parseLeverageTiers(Object response, List<String> symbols, String marketIdKey) {
        // marketIdKey should only be undefined when response is a dictionary.
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        Map<String, Object> tiers = new HashMap<String, Object>();
        Long symbolsLength = 0L;
        if (((symbolsNormalized) != null)) {
            symbolsLength = Long.valueOf((long) (symbolsNormalized).size());
        }
        Boolean noSymbols = (((((symbolsNormalized) == null))) || ((java.util.Objects.equals(symbolsLength, 0L))));
        if (((response) instanceof List)) {
            List<Object> tierRows = (List<Object>) (Object) (response);
            for (int i = 0; i < (int) ((long) (tierRows).size()); i++) {
                Object item = ((tierRows) == null || (i) < 0 || (i) >= (tierRows).size() ? null : (tierRows).get(i));
                String id = (((((marketIdKey) == null))) ? (null) : (this.safeString(item, marketIdKey)));
                Map<String, Object> market = this.safeMarket(id, (Map<String, Object>) null, null, "swap");
                String symbol = this.safeString(market, "symbol", "");
                Boolean contract = (Boolean) (((market) == null ? null : (market).get("contract")));
                if ((((Boolean.TRUE.equals(contract))) && ((((Boolean.TRUE.equals(noSymbols)) || (((((((symbolsNormalized) != null))) && (this.inArray(symbol, symbolsNormalized)))))))))) {
                    (tiers).put(symbol, this.parseMarketLeverageTiers(item, market));
                }
            }
        } else {
            Map<String, Object> tiersById = this.extend(new HashMap<String, Object>(), response);
            List<String> keys = new ArrayList<String>((tiersById).keySet());
            for (int i2 = 0; i2 < (int) ((long) (keys).size()); i2++) {
                String marketId = ((keys) == null || (i2) < 0 || (i2) >= (keys).size() ? null : (keys).get(i2));
                Object item2 = ((tiersById) == null ? null : (tiersById).get(marketId));
                Map<String, Object> market2 = this.safeMarket(marketId, (Map<String, Object>) null, null, "swap");
                String symbol2 = this.safeString(market2, "symbol", "");
                Boolean contract2 = (Boolean) (((market2) == null ? null : (market2).get("contract")));
                if ((((Boolean.TRUE.equals(contract2))) && ((((Boolean.TRUE.equals(noSymbols)) || (((((((symbolsNormalized) != null))) && (this.inArray(symbol2, symbolsNormalized)))))))))) {
                    (tiers).put(symbol2, this.parseMarketLeverageTiers(item2, market2));
                }
            }
        }
        return tiers;
    }

    public CompletableFuture<Object> loadTradingLimits(List<String> symbols, Boolean reload, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadTradingLimitsCore(symbols, reload, parameters));
    }

    private Object loadTradingLimitsCore(List<String> symbols, Boolean reload, Map<String, Object> parameters) {
        if (reload == null) { reload = false; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchTradingLimits"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTradingLimits")), false)))) {
            if (((Boolean.TRUE.equals(reload)) || (!((((this.options) != null && (this.options).containsKey("limitsLoaded"))))))) {
                Map<String, Object> response = (this.fetchTradingLimits(symbols, new HashMap<String, Object>())).join();
                if (((symbols) == null)) {
                    throw new ArgumentsRequired((this.id + " loadTradingLimits() requires a symbols argument"));
                }
                Map<String, Object> markets = this.markets;
                if (((markets) == null)) {
                    throw new ExchangeError((this.id + " markets not loaded"));
                }
                for (int i = 0; i < (int) ((long) (symbols).size()); i++) {
                    String symbol = ((symbols) == null || (i) < 0 || (i) >= (symbols).size() ? null : (symbols).get(i));
                    (markets).put(symbol, this.deepExtend(((markets) == null ? null : (markets).get(symbol)), ((response) == null ? null : (response).get(symbol)), new HashMap<String, Object>()));
                }
                (this.options).put("limitsLoaded", this.milliseconds());
            }
        }
        return this.markets;
    }

    public Map<String, Object> safePosition(Map<String, Object> position) {
        // simplified version of: /pull/12765/
        // if contractSize is undefined get from market
        Double contractSize = this.safeNumber(position, "contractSize", null);
        String symbol = this.safeString(position, "symbol");
        Map<String, Object> market = (((((symbol) == null))) ? (null) : (this.safeDict(this.markets, symbol, (Map<String, Object>) null)));
        if (((((contractSize) == null)) && (((market) != null)))) {
            contractSize = this.safeNumber(market, "contractSize", null);
            (position).put("contractSize", contractSize);
        }
        Boolean isInverse = (((((market) != null))) && (Boolean.TRUE.equals(this.safeBool(market, "inverse", false))));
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
        if ((((((((marginString) == null))) && ((java.util.Objects.equals(marginMode, "isolated"))))) && ((((collateralString) != null))))) {
            String derivedMargin = collateralString;
            if ((((((unrealizedPnlString) != null))) && (!(Precise.stringEq(collateralString, initialMarginString))))) {
                derivedMargin = Precise.stringSub(collateralString, unrealizedPnlString);
            }
            if (Precise.stringGt(derivedMargin, "0")) {
                marginString = derivedMargin;
                (position).put("positionMargin", this.parseNumber(derivedMargin));
            }
        }
        if (((marginString) == null)) {
            (position).put("positionMargin", null);
        }
        if ((((((((collateralString) == null))) && ((((marginString) != null))))) && ((((unrealizedPnlString) != null))))) {
            collateralString = Precise.stringAdd(marginString, unrealizedPnlString);
            (position).put("collateral", this.parseNumber(collateralString));
        }
        if (java.util.Objects.equals(marginMode, "isolated")) {
            String entryMarginString = marginString;
            if ((((((entryMarginString) == null))) && ((((collateralString) == null))))) {
                entryMarginString = initialMarginString;
            }
            Boolean hasEntryMargin = (((((entryMarginString) != null))) && (Precise.stringGt(entryMarginString, "0")));
            Boolean hasEntryPrice = (((((entryPriceString) != null))) && (Precise.stringGt(entryPriceString, "0")));
            Boolean hasLiqPrice = (((((liquidationPriceString) != null))) && (Precise.stringGt(liquidationPriceString, "0")));
            Boolean hasContracts = (((((contractsString) != null))) && (Precise.stringGt(contractsString, "0")));
            Boolean hasContractSize = (((((contractSizeString) != null))) && (Precise.stringGt(contractSizeString, "0")));
            Boolean hasMm = (((((maintenanceMarginString) != null))) && (Precise.stringGt(maintenanceMarginString, "0")));
            String priceDiff = null;
            if (((Boolean.TRUE.equals(hasEntryPrice)) && (Boolean.TRUE.equals(hasLiqPrice)))) {
                if (Boolean.TRUE.equals(isInverse)) {
                    String invEntry = Precise.stringDiv("1", entryPriceString);
                    String invLiq = Precise.stringDiv("1", liquidationPriceString);
                    if (java.util.Objects.equals(side, "long")) {
                        priceDiff = Precise.stringSub(invLiq, invEntry);
                    } else if (java.util.Objects.equals(side, "short")) {
                        priceDiff = Precise.stringSub(invEntry, invLiq);
                    } else {
                        priceDiff = Precise.stringAbs(Precise.stringSub(invEntry, invLiq));
                    }
                } else if (java.util.Objects.equals(side, "long")) {
                    priceDiff = Precise.stringSub(entryPriceString, liquidationPriceString);
                } else if (java.util.Objects.equals(side, "short")) {
                    priceDiff = Precise.stringSub(liquidationPriceString, entryPriceString);
                } else {
                    priceDiff = Precise.stringAbs(Precise.stringSub(entryPriceString, liquidationPriceString));
                }
            }
            Boolean hasPriceDiff = (((((priceDiff) != null))) && (Precise.stringGt(priceDiff, "0")));
            if ((((((((((((maintenanceMarginString) == null))) && (Boolean.TRUE.equals(hasEntryMargin)))) && (Boolean.TRUE.equals(hasPriceDiff)))) && (Boolean.TRUE.equals(hasContracts)))) && (Boolean.TRUE.equals(hasContractSize)))) {
                String lossFromEntry = Precise.stringMul(priceDiff, Precise.stringMul(contractsString, contractSizeString));
                String derivedMm = Precise.stringSub(entryMarginString, lossFromEntry);
                if (Precise.stringGt(derivedMm, "0")) {
                    maintenanceMarginString = derivedMm;
                    (position).put("maintenanceMargin", this.parseNumber(derivedMm));
                }
            } else if ((((((((((((((collateralString) == null))) && ((((initialMarginString) == null))))) && (Boolean.TRUE.equals(hasMm)))) && (Boolean.TRUE.equals(hasPriceDiff)))) && (Boolean.TRUE.equals(hasContracts)))) && (Boolean.TRUE.equals(hasContractSize)))) {
                String lossFromEntry2 = Precise.stringMul(priceDiff, Precise.stringMul(contractsString, contractSizeString));
                String derivedEntryMargin = Precise.stringAdd(maintenanceMarginString, lossFromEntry2);
                if (Precise.stringGt(derivedEntryMargin, "0")) {
                    initialMarginString = derivedEntryMargin;
                    (position).put("initialMargin", this.parseNumber(derivedEntryMargin));
                    marginString = derivedEntryMargin;
                    (position).put("positionMargin", this.parseNumber(derivedEntryMargin));
                    String derivedCollateral = derivedEntryMargin;
                    if (((unrealizedPnlString) != null)) {
                        derivedCollateral = Precise.stringAdd(derivedEntryMargin, unrealizedPnlString);
                    }
                    if (Precise.stringGt(derivedCollateral, "0")) {
                        collateralString = derivedCollateral;
                        (position).put("collateral", this.parseNumber(derivedCollateral));
                    }
                }
            } else if ((((((((((((((((liquidationPriceString) == null))) && (Boolean.TRUE.equals(hasEntryMargin)))) && (Boolean.TRUE.equals(hasMm)))) && (Boolean.TRUE.equals(hasEntryPrice)))) && (Boolean.TRUE.equals(hasContracts)))) && (Boolean.TRUE.equals(hasContractSize)))) && (((((java.util.Objects.equals(side, "long"))) || ((java.util.Objects.equals(side, "short")))))))) {
                String marginBuffer = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String totalSize = Precise.stringMul(contractsString, contractSizeString);
                if (((Precise.stringGt(marginBuffer, "0")) && (Precise.stringGt(totalSize, "0")))) {
                    String bufferPerUnit = Precise.stringDiv(marginBuffer, totalSize);
                    String derivedLp = Precise.stringAdd(entryPriceString, bufferPerUnit);
                    if (java.util.Objects.equals(side, "long")) {
                        derivedLp = Precise.stringSub(entryPriceString, bufferPerUnit);
                    }
                    if (Boolean.TRUE.equals(isInverse)) {
                        String invEntry2 = Precise.stringDiv("1", entryPriceString);
                        String invDerivedLp = Precise.stringSub(invEntry2, bufferPerUnit);
                        if (java.util.Objects.equals(side, "long")) {
                            invDerivedLp = Precise.stringAdd(invEntry2, bufferPerUnit);
                        }
                        // 1 / invDerivedLp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invDerivedLp > 0 check would
                        derivedLp = Precise.stringDiv("1", invDerivedLp);
                    }
                    if ((((((derivedLp) != null))) && (Precise.stringGt(derivedLp, "0")))) {
                        liquidationPriceString = derivedLp;
                        (position).put("liquidationPrice", this.parseNumber(derivedLp));
                    }
                }
            } else if ((((((((((((((((entryPriceString) == null))) && (Boolean.TRUE.equals(hasEntryMargin)))) && (Boolean.TRUE.equals(hasMm)))) && (Boolean.TRUE.equals(hasLiqPrice)))) && (Boolean.TRUE.equals(hasContracts)))) && (Boolean.TRUE.equals(hasContractSize)))) && (((((java.util.Objects.equals(side, "long"))) || ((java.util.Objects.equals(side, "short")))))))) {
                String marginBuffer2 = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String totalSize2 = Precise.stringMul(contractsString, contractSizeString);
                if (((Precise.stringGt(marginBuffer2, "0")) && (Precise.stringGt(totalSize2, "0")))) {
                    String bufferPerUnit2 = Precise.stringDiv(marginBuffer2, totalSize2);
                    String derivedEp = Precise.stringSub(liquidationPriceString, bufferPerUnit2);
                    if (java.util.Objects.equals(side, "long")) {
                        derivedEp = Precise.stringAdd(liquidationPriceString, bufferPerUnit2);
                    }
                    if (Boolean.TRUE.equals(isInverse)) {
                        String invLp = Precise.stringDiv("1", liquidationPriceString);
                        String invEp = Precise.stringAdd(invLp, bufferPerUnit2);
                        if (java.util.Objects.equals(side, "long")) {
                            invEp = Precise.stringSub(invLp, bufferPerUnit2);
                        }
                        // 1 / invEp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invEp > 0 check would
                        derivedEp = Precise.stringDiv("1", invEp);
                    }
                    if ((((((derivedEp) != null))) && (Precise.stringGt(derivedEp, "0")))) {
                        entryPriceString = derivedEp;
                        (position).put("entryPrice", this.parseNumber(derivedEp));
                    }
                }
            } else if ((((((((((((contractsString) == null))) && (Boolean.TRUE.equals(hasEntryMargin)))) && (Boolean.TRUE.equals(hasMm)))) && (Boolean.TRUE.equals(hasPriceDiff)))) && (Boolean.TRUE.equals(hasContractSize)))) {
                String marginBuffer3 = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String denom = Precise.stringMul(priceDiff, contractSizeString);
                if (((Precise.stringGt(marginBuffer3, "0")) && (Precise.stringGt(denom, "0")))) {
                    String derivedContracts = Precise.stringDiv(marginBuffer3, denom);
                    if (Precise.stringGt(derivedContracts, "0")) {
                        contractsString = derivedContracts;
                        (position).put("contracts", this.parseNumber(derivedContracts));
                    }
                }
            } else if ((((((((((((contractSizeString) == null))) && (Boolean.TRUE.equals(hasEntryMargin)))) && (Boolean.TRUE.equals(hasMm)))) && (Boolean.TRUE.equals(hasPriceDiff)))) && (Boolean.TRUE.equals(hasContracts)))) {
                String marginBuffer4 = Precise.stringSub(entryMarginString, maintenanceMarginString);
                String denom2 = Precise.stringMul(priceDiff, contractsString);
                if (((Precise.stringGt(marginBuffer4, "0")) && (Precise.stringGt(denom2, "0")))) {
                    String derivedContractSize = Precise.stringDiv(marginBuffer4, denom2);
                    if (Precise.stringGt(derivedContractSize, "0")) {
                        contractSizeString = derivedContractSize;
                        (position).put("contractSize", this.parseNumber(derivedContractSize));
                    }
                }
            }
        }
        //
        // POSITION-LOCAL DERIVATIONS (CROSS & ISOLATED)
        //
        Boolean isZeroPosition = (((((contractsString) != null))) && (Precise.stringEq(contractsString, "0")));
        if (!(Boolean.TRUE.equals(isZeroPosition))) {
            String notionalString = this.safeString(position, "notional");
            String markPriceString = this.safeString(position, "markPrice");
            String lastPriceString = this.safeString(position, "lastPrice");
            Boolean hasContracts2 = (((((contractsString) != null))) && (Precise.stringGt(contractsString, "0")));
            Boolean hasContractSize2 = (((((contractSizeString) != null))) && (Precise.stringGt(contractSizeString, "0")));
            Boolean hasMarkPrice = (((((markPriceString) != null))) && (Precise.stringGt(markPriceString, "0")));
            Boolean hasNotional = (((((notionalString) != null))) && (Precise.stringGt(notionalString, "0")));
            // 1. notional <-> markPrice / contracts / contractSize
            if ((((((((((notionalString) == null))) && (Boolean.TRUE.equals(hasMarkPrice)))) && (Boolean.TRUE.equals(hasContracts2)))) && (Boolean.TRUE.equals(hasContractSize2)))) {
                String totalSize3 = Precise.stringMul(contractsString, contractSizeString);
                String derivedNotional = Precise.stringMul(totalSize3, markPriceString);
                if (Boolean.TRUE.equals(isInverse)) {
                    derivedNotional = Precise.stringDiv(totalSize3, markPriceString);
                }
                if (Precise.stringGt(derivedNotional, "0")) {
                    notionalString = derivedNotional;
                    (position).put("notional", this.parseNumber(derivedNotional));
                }
            } else if ((((((((((((((markPriceString) == null))) && ((((entryPriceString) == null))))) && ((((lastPriceString) == null))))) && (Boolean.TRUE.equals(hasNotional)))) && (Boolean.TRUE.equals(hasContracts2)))) && (Boolean.TRUE.equals(hasContractSize2)))) {
                String totalSize4 = Precise.stringMul(contractsString, contractSizeString);
                String derivedMark = Precise.stringDiv(notionalString, totalSize4);
                if (Boolean.TRUE.equals(isInverse)) {
                    derivedMark = Precise.stringDiv(totalSize4, notionalString);
                }
                if (Precise.stringGt(derivedMark, "0")) {
                    markPriceString = derivedMark;
                    (position).put("markPrice", this.parseNumber(derivedMark));
                }
            } else if ((((((((((contractsString) == null))) && (Boolean.TRUE.equals(hasNotional)))) && (Boolean.TRUE.equals(hasMarkPrice)))) && (Boolean.TRUE.equals(hasContractSize2)))) {
                String notionalContracts = Precise.stringDiv(notionalString, Precise.stringMul(markPriceString, contractSizeString));
                if (Boolean.TRUE.equals(isInverse)) {
                    notionalContracts = Precise.stringDiv(Precise.stringMul(notionalString, markPriceString), contractSizeString);
                }
                if (Precise.stringGt(notionalContracts, "0")) {
                    contractsString = notionalContracts;
                    (position).put("contracts", this.parseNumber(notionalContracts));
                }
            } else if ((((((((((contractSizeString) == null))) && (Boolean.TRUE.equals(hasNotional)))) && (Boolean.TRUE.equals(hasMarkPrice)))) && (Boolean.TRUE.equals(hasContracts2)))) {
                String notionalContractSize = Precise.stringDiv(notionalString, Precise.stringMul(markPriceString, contractsString));
                if (Boolean.TRUE.equals(isInverse)) {
                    notionalContractSize = Precise.stringDiv(Precise.stringMul(notionalString, markPriceString), contractsString);
                }
                if (Precise.stringGt(notionalContractSize, "0")) {
                    contractSizeString = notionalContractSize;
                    (position).put("contractSize", this.parseNumber(notionalContractSize));
                }
            }
            // 2. unrealizedPnl from entryPrice, markPrice, contracts, contractSize, side
            if ((((((((((((unrealizedPnlString) == null))) && ((((entryPriceString) != null))))) && ((((markPriceString) != null))))) && ((((contractsString) != null))))) && ((((contractSizeString) != null))))) {
                if (((((((Precise.stringGt(entryPriceString, "0")) && (Precise.stringGt(markPriceString, "0")))) && (Precise.stringGt(contractsString, "0")))) && (Precise.stringGt(contractSizeString, "0")))) {
                    String totalSize5 = Precise.stringMul(contractsString, contractSizeString);
                    String pnlDiff = null;
                    if (Boolean.TRUE.equals(isInverse)) {
                        String invEntry3 = Precise.stringDiv("1", entryPriceString);
                        String invMark = Precise.stringDiv("1", markPriceString);
                        if (java.util.Objects.equals(side, "long")) {
                            pnlDiff = Precise.stringSub(invEntry3, invMark);
                        } else if (java.util.Objects.equals(side, "short")) {
                            pnlDiff = Precise.stringSub(invMark, invEntry3);
                        }
                    } else if (java.util.Objects.equals(side, "long")) {
                        pnlDiff = Precise.stringSub(markPriceString, entryPriceString);
                    } else if (java.util.Objects.equals(side, "short")) {
                        pnlDiff = Precise.stringSub(entryPriceString, markPriceString);
                    }
                    if (((pnlDiff) != null)) {
                        String candidateUpnl = Precise.stringMul(pnlDiff, totalSize5);
                        if (((Precise.stringEq(candidateUpnl, "0")) || (Precise.stringGe(Precise.stringAbs(candidateUpnl), "0.000001")))) {
                            unrealizedPnlString = candidateUpnl;
                            (position).put("unrealizedPnl", this.parseNumber(unrealizedPnlString));
                        }
                    }
                }
            }
            // 3. initialMargin <-> initialMarginPercentage <-> leverage / notional
            Boolean hasValidNotional = (((((notionalString) != null))) && (Precise.stringGt(notionalString, "0")));
            Boolean hasNegativeCollateral = (((((collateralString) != null))) && (Precise.stringLt(collateralString, "0")));
            String initialMarginPercentageString = this.safeString(position, "initialMarginPercentage");
            String leverageString = this.safeString(position, "leverage");
            Boolean hasLeverage = (((((leverageString) != null))) && (Precise.stringGt(leverageString, "0")));
            Boolean hasInitialMargin = (((((initialMarginString) != null))) && (Precise.stringGt(initialMarginString, "0")));
            Boolean hadInitialMargin = (((initialMarginString) != null));
            if ((((((((initialMarginPercentageString) == null))) && (!(Boolean.TRUE.equals(hasNegativeCollateral))))) && ((((Boolean.TRUE.equals(hasInitialMargin)) || (!(Boolean.TRUE.equals(hadInitialMargin)))))))) {
                if (((Boolean.TRUE.equals(hasInitialMargin)) && (Boolean.TRUE.equals(hasValidNotional)))) {
                    initialMarginPercentageString = Precise.stringDiv(initialMarginString, notionalString);
                } else if (Boolean.TRUE.equals(hasLeverage)) {
                    initialMarginPercentageString = Precise.stringDiv("1", leverageString);
                }
                if ((((((initialMarginPercentageString) != null))) && (Precise.stringGt(initialMarginPercentageString, "0")))) {
                    (position).put("initialMarginPercentage", this.parseNumber(initialMarginPercentageString));
                }
            }
            Boolean hasImp = (((((initialMarginPercentageString) != null))) && (Precise.stringGt(initialMarginPercentageString, "0")));
            if ((((((((initialMarginString) == null))) && (!(Boolean.TRUE.equals(hasNegativeCollateral))))) && (Boolean.TRUE.equals(hasValidNotional)))) {
                if (Boolean.TRUE.equals(hasLeverage)) {
                    initialMarginString = Precise.stringDiv(notionalString, leverageString);
                } else if (Boolean.TRUE.equals(hasImp)) {
                    initialMarginString = Precise.stringMul(notionalString, initialMarginPercentageString);
                }
                if ((((((initialMarginString) != null))) && (Precise.stringGt(initialMarginString, "0")))) {
                    (position).put("initialMargin", this.parseNumber(initialMarginString));
                }
            }
            if ((((((((leverageString) == null))) && (!(Boolean.TRUE.equals(hadInitialMargin))))) && (Boolean.TRUE.equals(hasImp)))) {
                String derivedLeverage = Precise.stringDiv("1", initialMarginPercentageString);
                if (((Precise.stringGt(derivedLeverage, "0")) && (Precise.stringLe(derivedLeverage, "200")))) {
                    (position).put("leverage", this.parseNumber(derivedLeverage));
                }
            }
            // 4. maintenanceMargin <-> maintenanceMarginPercentage / notional
            String maintenanceMarginPercentageString = this.safeString(position, "maintenanceMarginPercentage");
            Boolean hasValidMm = (((((maintenanceMarginString) != null))) && (Precise.stringGt(maintenanceMarginString, "0")));
            Boolean hasValidMmp = (((((maintenanceMarginPercentageString) != null))) && (Precise.stringGt(maintenanceMarginPercentageString, "0")));
            if ((((((((maintenanceMarginString) == null))) && (Boolean.TRUE.equals(hasValidNotional)))) && (Boolean.TRUE.equals(hasValidMmp)))) {
                String derivedMm2 = Precise.stringMul(notionalString, maintenanceMarginPercentageString);
                if (Precise.stringGt(derivedMm2, "0")) {
                    maintenanceMarginString = derivedMm2;
                    (position).put("maintenanceMargin", this.parseNumber(derivedMm2));
                }
            } else if ((((((((maintenanceMarginPercentageString) == null))) && (Boolean.TRUE.equals(hasValidNotional)))) && (Boolean.TRUE.equals(hasValidMm)))) {
                String derivedMmp = Precise.stringDiv(maintenanceMarginString, notionalString);
                if (Precise.stringGt(derivedMmp, "0")) {
                    maintenanceMarginPercentageString = derivedMmp;
                    (position).put("maintenanceMarginPercentage", this.parseNumber(derivedMmp));
                }
            }
            // 5. marginRatio = maintenanceMargin / collateral
            String marginRatio = this.safeString(position, "marginRatio");
            if ((((((((marginRatio) == null))) && ((((maintenanceMarginString) != null))))) && ((((collateralString) != null))))) {
                if (((Precise.stringGt(maintenanceMarginString, "0")) && (Precise.stringGt(collateralString, "0")))) {
                    String derivedMarginRatio = Precise.stringDiv(maintenanceMarginString, collateralString, 4L);
                    if ((((((derivedMarginRatio) != null))) && (Precise.stringGt(derivedMarginRatio, "0")))) {
                        (position).put("marginRatio", this.parseNumber(derivedMarginRatio));
                    }
                }
            }
        }
        //
        // PERCENTAGE
        //
        String percentage = this.safeString(position, "percentage");
        if ((((((((percentage) == null))) && ((((unrealizedPnlString) != null))))) && ((((initialMarginString) != null))))) {
            // as it was done in all implementations ( aax, btcex, bybit, deribit, gate, kucoinfutures, phemex )
            String percentageString = Precise.stringMul(Precise.stringDiv(unrealizedPnlString, initialMarginString, 4L), "100");
            (position).put("percentage", this.parseNumber(percentageString));
        }
        return position;
    }

    public List<Object> parsePositions(Object positions, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        List<Object> positionsArray = (List<Object>) (Object) (this.toArray(positions));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (positionsArray).size()); i++) {
            Map<String, Object> position = this.extend(this.parsePosition(this.safeDict(positionsArray, i, new HashMap<String, Object>()), (Map<String, Object>) null), parameters);
            (result).add(position);
        }
        return this.filterByArrayPositions(result, "symbol", symbolsNormalized);
    }

    public Map<String, Object> parseADLRank(Map<String, Object> info, Map<String, Object> market) {
        if (((info) == null)) {
            throw new NotSupported((this.id + " parseADLRank() is not supported yet"));
        }
        throw new NotSupported((this.id + " parseADLRank() is not supported yet"));
    }

    public Object parseADLRanks(Object ranks, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<String> symbolsNormalized = this.marketSymbols(symbols, null, true, false, false);
        List<Object> ranksArray = (List<Object>) (Object) (this.toArray(ranks));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (ranksArray).size()); i++) {
            Map<String, Object> rank = this.extend(this.parseADLRank(this.extend(new HashMap<String, Object>(), ((ranksArray) == null || (i) < 0 || (i) >= (ranksArray).size() ? null : (ranksArray).get(i))), (Map<String, Object>) null), parameters);
            (result).add(rank);
        }
        return this.filterByArrayPositions(result, "symbol", symbolsNormalized);
    }

    public List<Object> parseAccounts(Object accounts, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> accountsArray = (List<Object>) (Object) (this.toArray(accounts));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (accountsArray).size()); i++) {
            Map<String, Object> account = this.extend(this.parseAccount(this.extend(new HashMap<String, Object>(), ((accountsArray) == null || (i) < 0 || (i) >= (accountsArray).size() ? null : (accountsArray).get(i)))), parameters);
            (result).add(account);
        }
        return result;
    }

    public List<Object> parseTradesHelper(Object isWs, Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> tradesArray = (List<Object>) (Object) (this.toArray(trades));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (tradesArray).size()); i++) {
            Trade parsed = null;
            if (((isWs) != null && !Boolean.FALSE.equals(isWs) && !"".equals(isWs))) {
                parsed = this.parseWsTrade((Map<String, Object>) (((tradesArray) == null || (i) < 0 || (i) >= (tradesArray).size() ? null : (tradesArray).get(i))), market);
            } else {
                parsed = this.parseTrade(((tradesArray) == null || (i) < 0 || (i) >= (tradesArray).size() ? null : (tradesArray).get(i)), market);
            }
            Map<String, Object> trade = this.extend(parsed, parameters);
            (result).add(trade);
        }
        result = (List<Object>) (Object) (this.sortBy2(result, "timestamp", "id"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(result, symbol, since, limit, false);
    }

    public List<Object> parseTrades(Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return this.parseTradesHelper(false, trades, market, since, limit, parameters);
    }

    public List<Object> parseWsTrades(Object trades, Map<String, Object> market, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return this.parseTradesHelper(true, trades, market, since, limit, parameters);
    }

    public List<Object> parseTransactions(Object transactions, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> transactionsArray = (List<Object>) (Object) (this.toArray(transactions));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (transactionsArray).size()); i++) {
            Map<String, Object> transaction = this.extend(this.parseTransaction(this.safeDict(transactionsArray, i, new HashMap<String, Object>()), currency), parameters);
            (result).add(transaction);
        }
        result = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        String code = (((((currency) != null))) ? (this.safeString(currency, "code")) : (null));
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public List<Object> parseTransfers(Object transfers, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> transfersArray = (List<Object>) (Object) (this.toArray(transfers));
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (transfersArray).size()); i++) {
            Map<String, Object> transfer = this.extend(this.parseTransfer(this.safeDict(transfersArray, i, new HashMap<String, Object>()), currency), parameters);
            (result).add(transfer);
        }
        result = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        String code = (((((currency) != null))) ? (this.safeString(currency, "code")) : (null));
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public List<Object> parseLedger(Object data, Map<String, Object> currency, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> result = new ArrayList<Object>();
        List<Object> arrayData = (List<Object>) (Object) (this.toArray(data));
        for (int i = 0; i < (int) ((long) (arrayData).size()); i++) {
            Map<String, Object> entry = this.parseLedgerEntry(this.safeDict(arrayData, i, new HashMap<String, Object>()), currency);
            (result).add(this.extend(entry, parameters));
        }
        result = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        String code = (((((currency) != null))) ? (this.safeString(currency, "code")) : (null));
        return this.filterByCurrencySinceLimit(result, code, since, limit, false);
    }

    public Long nonce() {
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
    public Long incrementingNonce() {
        Long currentNonce = this.nonce();
        return this.nextCounterAbove("lastNonce", 1L, currentNonce);
    }

    public Object setHeaders(Map<String, Object> headers) {
        return headers;
    }

    public Object currencyId(String code) {
        if (((code) == null)) {
            return code;
        }
        Map<String, Object> currencyById = this.safeDict(this.currencies, code, (Map<String, Object>) null);
        if (((currencyById) != null)) {
            return ((currencyById) == null ? null : (currencyById).get("id"));
        }
        Map<String, Object> currency = this.safeCurrency(code, (Map<String, Object>) null);
        if (((currency) != null)) {
            return ((currency) == null ? null : (currency).get("id"));
        }
        return code;
    }

    public String marketId(String symbol) {
        Map<String, Object> market = this.market(symbol);
        if (((market) != null)) {
            return (String) (((market) == null ? null : (market).get("id")));
        }
        return symbol;
    }

    public String symbol(Object symbol) {
        if (((symbol) == null)) {
            throw new ArgumentsRequired((this.id + " symbol() requires a symbol argument"));
        }
        Map<String, Object> market = this.market(symbol);
        return this.safeString(market, "symbol", symbol);
    }

    /* eslint-enable no-unused-vars */
    public Object handleParamString(Object parameters, Object paramName, String defaultValue) {
        String value = this.safeString(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    /* eslint-enable no-unused-vars */
    public Object handleParamString2(Object parameters, Object paramName1, Object paramName2, String defaultValue) {
        String value = this.safeString2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamInteger(Object parameters, Object paramName, Long defaultValue) {
        Long value = this.safeInteger(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamInteger2(Object parameters, Object paramName1, Object paramName2, Long defaultValue) {
        Long value = this.safeInteger2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamBool(Object parameters, Object paramName, Object defaultValue) {
        Boolean value = this.safeBool(parameters, paramName, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, paramName);
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object handleParamBool2(Object parameters, Object paramName1, Object paramName2, Object defaultValue) {
        Boolean value = this.safeBool2(parameters, paramName1, paramName2, defaultValue);
        Object paramsOmitted = parameters;
        if (((value) != null)) {
            paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(paramName1, paramName2)));
        }
        return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
    }

    public Object resolvePath(String path, Map<String, Object> parameters) {
        return new ArrayList<Object>(Arrays.asList(this.implodeParams(path, parameters), this.omit(parameters, this.extractParams(path))));
    }

    public List<Object> getListFromObjectValues(Object objects, String key) {
        List<Object> newArray = (List<Object>) (Object) (this.toArray(objects));
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (newArray).size()); i++) {
            Map<String, Object> item = (Map<String, Object>) (((newArray) == null || (i) < 0 || (i) >= (newArray).size() ? null : (newArray).get(i)));
            (results).add(((item) == null ? null : (item).get(key)));
        }
        return results;
    }

    public List<Object> getListFromArrayIndex(Object rows, Long index) {
        List<Object> newArray = (List<Object>) (Object) (this.toArray(rows));
        List<String> results = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) (newArray).size()); i++) {
            (results).add(this.safeString(((newArray) == null || (i) < 0 || (i) >= (newArray).size() ? null : (newArray).get(i)), index, ""));
        }
        return (List<Object>) (Object) (results);
    }

    public Object getSymbolsForMarketType(String marketType, String subType, Boolean symbolWithActiveStatus, Boolean symbolWithUnknownStatus) {
        if (symbolWithActiveStatus == null) { symbolWithActiveStatus = true; }
        if (symbolWithUnknownStatus == null) { symbolWithUnknownStatus = true; }
        List<Object> filteredMarkets = (List<Object>) (Object) (this.toArray(this.markets));
        if (((marketType) != null)) {
            filteredMarkets = (List<Object>) (Object) (this.filterBy(filteredMarkets, "type", marketType));
        }
        if (((subType) != null)) {
            this.checkRequiredArgument("getSymbolsForMarketType", subType, "subType", new ArrayList<String>(Arrays.asList("linear", "inverse", "quanto")));
            filteredMarkets = (List<Object>) (Object) (this.filterBy(filteredMarkets, "subType", subType));
        }
        List<String> results = (List<String>) (Object) (new ArrayList<Object>());
        for (int i = 0; i < (int) ((long) (filteredMarkets).size()); i++) {
            Map<String, Object> market = this.safeDict(filteredMarkets, i, new HashMap<String, Object>());
            Boolean active = this.safeBool(market, "active", null);
            if ((((((Boolean.TRUE.equals(symbolWithActiveStatus)) && ((java.util.Objects.equals(active, true)))))) || ((((Boolean.TRUE.equals(symbolWithUnknownStatus)) && ((((active) == null)))))))) {
                String symbol = this.safeString(market, "symbol");
                if (((symbol) != null)) {
                    (results).add(symbol);
                }
            }
        }
        return results;
    }

    public Object filterByArray(Object objects, String key, Object values, Boolean indexed) {
        if (indexed == null) { indexed = true; }
        List<Object> objectsValue = (List<Object>) (Object) (this.toArray(objects));
        // return all of them if no values were passed
        if (((Boolean.TRUE.equals(this.isEmptyString(values))) || (((((((values) instanceof Boolean))) && ((java.util.Objects.equals(values, false)))))))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (Boolean.TRUE.equals(indexed)) {
                return this.indexBy(objectsValue, key);
            } else {
                return objectsValue;
            }
        }
        // Index large string filters once instead of scanning the values for every row.
        Long rowsLength = Long.valueOf((long) (objectsValue).size());
        Boolean useLookup = false;
        Map<String, Object> lookup = new HashMap<String, Object>();
        if ((((((rowsLength) != null && ((rowsLength).longValue() >= (64L))))) && (((values) instanceof List)))) {
            Long valuesLength = Long.valueOf((long) ((List<?>) (values)).size());
            if (((valuesLength) != null && ((valuesLength).longValue() >= (16L)))) {
                useLookup = true;
                List<Object> filters = (List<Object>) (Object) (this.toArray(values));
                for (int j = 0; j < (int) ((long) (filters).size()); j++) {
                    Object candidate = ((filters) == null || (j) < 0 || (j) >= (filters).size() ? null : (filters).get(j));
                    if (!((candidate) instanceof String)) {
                        useLookup = false;
                        break;
                    }
                    // Prefix keys to avoid special object properties and numeric key coercion.
                    (lookup).put((":" + candidate), true);
                }
            }
        }
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (objectsValue).size()); i++) {
            Map<String, Object> item = (Map<String, Object>) (((objectsValue) == null || (i) < 0 || (i) >= (objectsValue).size() ? null : (objectsValue).get(i)));
            Object fieldValue = ((item) == null ? null : (item).get(key));
            if (((Boolean.TRUE.equals(useLookup)) && ((((fieldValue) instanceof String))))) {
                String lookupKey = (":" + fieldValue);
                if (((lookup) != null && (lookup).containsKey(lookupKey))) {
                    (results).add(item);
                }
            } else if (this.inArray(fieldValue, values)) {
                (results).add(item);
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (Boolean.TRUE.equals(indexed)) {
            return this.indexBy(results, key);
        }
        return results;
    }

    public Object filterOutByArray(Object objects, String key, Object values, Boolean indexed) {
        if (indexed == null) { indexed = true; }
        List<Object> objectsValue = (List<Object>) (Object) (this.toArray(objects));
        // return all of them if no values were passed
        if (((Boolean.TRUE.equals(this.isEmptyString(values))) || (((((((values) instanceof Boolean))) && ((java.util.Objects.equals(values, false)))))))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (Boolean.TRUE.equals(indexed)) {
                return this.indexBy(objectsValue, key);
            } else {
                return objectsValue;
            }
        }
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (objectsValue).size()); i++) {
            Map<String, Object> item = (Map<String, Object>) (((objectsValue) == null || (i) < 0 || (i) >= (objectsValue).size() ? null : (objectsValue).get(i)));
            if (!(this.inArray(((item) == null ? null : (item).get(key)), values))) {
                (results).add(item);
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (Boolean.TRUE.equals(indexed)) {
            return this.indexBy(results, key);
        }
        return results;
    }

    public CompletableFuture<Object> fetch2(String path, List<String> api, String method, Object parameters, Map<String, Object> config) {
        return BaseExchange.supplyAsync(() -> this.fetch2Core(path, api, method, parameters, config));
    }

    private Object fetch2Core(String path, List<String> api, String method, Object parameters, Map<String, Object> config) {
        if (api == null) { api = new ArrayList<String>(Arrays.asList("public")); }
        if (method == null) { method = "GET"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (config == null) { config = new HashMap<String, Object>(); }
        if (this.enableRateLimit) {
            Object cost = this.calculateRateLimiterCost(api, method, path, parameters, config);
            (this.throttle(cost)).join();
        }
        Long retries = 0L;
        // implicit endpoints may pass a list body as params: keep it an untyped box
        Object requestParams = parameters;
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(requestParams, path, "maxRetriesOnFailure", retries));
        Long retriesMaxRetriesOnFailure = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Object paramsMaxRetriesOnFailure = (_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1));
        Long retryDelay = 0L;
        List<?> _arr1 = (List<?>) (this.handleOptionIntegerAndParams(paramsMaxRetriesOnFailure, path, "maxRetriesOnFailureDelay", retryDelay));
        Long retryDelayMaxRetriesOnFailureDelay = (((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0))) == null ? null : Long.valueOf(((Number) ((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0)))).longValue()));
        Object paramsMaxRetriesOnFailureDelay = (_arr1 == null || 1 >= _arr1.size() ? null : _arr1.get(1));
        Boolean fetchDataCacheEnabled = ((this.fetchHistoryCacheSize) > (0L));
        for (int i = 0; i <= java.util.Objects.requireNonNullElse(retriesMaxRetriesOnFailure, 0L).intValue(); i++) {
            Map<String, Object> fetchData = (Map<String, Object>) null;
            if (Boolean.TRUE.equals(fetchDataCacheEnabled)) {
                Map<String, Object> _m2 = new HashMap<String, Object>();
                _m2.put("request", null);
                Map<String, Object> _m3 = new HashMap<String, Object>();
                _m3.put("body", null);
                _m2.put("response", _m3);
                _m2.put("error", null);
                fetchData = _m2;
            }
            try {
                this.setLastRestRequestTimestamp();
                Map<String, Object> request = (Map<String, Object>) (Object) (this.sign(path, api, method, paramsMaxRetriesOnFailureDelay));
                if (((fetchData) != null)) {
                    (fetchData).put("request", request);
                }
                this.setLastRequest(request);
                Object response = (this.fetch(((request) == null ? null : (request).get("url")), ((request) == null ? null : (request).get("method")), ((request) == null ? null : (request).get("headers")), ((request) == null ? null : (request).get("body")))).join();
                if (((fetchData) != null)) {
                    Map<String, Object> responseData = new HashMap<String, Object>();
                    responseData.put("body", response);
                    (fetchData).put("response", responseData);
                    this.addFetchCache(fetchData);
                }
                return response;
            } catch (Throwable _ex4) {
                Throwable e = (_ex4 instanceof java.util.concurrent.CompletionException && _ex4.getCause() != null) ? _ex4.getCause() : _ex4;
                if (((fetchData) != null)) {
                    (fetchData).put("error", e);
                    this.addFetchCache(fetchData);
                }
                if ((((Object) (e)) instanceof OperationFailed)) {
                    if (((retriesMaxRetriesOnFailure) != null && ((i) < (retriesMaxRetriesOnFailure).longValue()))) {
                        if (this.verbose) {
                            Long index = Long.valueOf(((long) (i) + 1L));
                            this.log((((((("Request failed with the error: " + String.valueOf(e)) + ", retrying ") + String.valueOf(index)) + " of ") + String.valueOf(retriesMaxRetriesOnFailure)) + "..."));
                        }
                        if ((((((retryDelayMaxRetriesOnFailureDelay) != null))) && ((!java.util.Objects.equals(retryDelayMaxRetriesOnFailureDelay, 0L))))) {
                            (this.sleep(retryDelayMaxRetriesOnFailureDelay)).join();
                        }
                    } else {
                        throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                    }
                } else {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
        }
        return null;
    }

    public CompletableFuture<Object> request(String path, List<String> api, Object method, Object parameters, Map<String, Object> config) {
        return BaseExchange.supplyAsync(() -> this.requestCore(path, api, method, parameters, config));
    }

    private Object requestCore(String path, List<String> api, Object method, Object parameters, Map<String, Object> config) {
        if (api == null) { api = new ArrayList<String>(Arrays.asList("public")); }
        if (method == null) { method = "GET"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (config == null) { config = new HashMap<String, Object>(); }
        return (this.fetch2(path, api, (String) (method), parameters, config)).join();
    }

    public CompletableFuture<List<Account>> loadAccounts(Boolean reload, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadAccountsCore(reload, parameters));
    }

    private List<Account> loadAccountsCore(Boolean reload, Map<String, Object> parameters) {
        if (reload == null) { reload = false; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (Boolean.TRUE.equals(reload)) {
            this.accounts = (this.fetchAccounts(parameters)).join();
        } else if (((this.accounts) != null)) {
            return ((List<?>) (this.accounts)).stream().map(Account::new).collect(Collectors.toList());
        } else {
            this.accounts = (this.fetchAccounts(parameters)).join();
        }
        this.accountsById = this.indexBy(this.accounts, "id");
        return ((List<?>) (this.accounts)).stream().map(Account::new).collect(Collectors.toList());
    }

    public List<List<Object>> buildOHLCVC(Object trades, String timeframe, Long since, Long limit) {
        if (timeframe == null) { timeframe = "1m"; }
        if (since == null) { since = 0L; }
        if (limit == null) { limit = 2147483647L; }
        // given a sorted arrays of trades (recent last) and a timeframe builds an array of OHLCV candles
        // note, default limit value (2147483647) is max int32 value
        Long ms = Long.valueOf(((long) (this.parseTimeframe(timeframe)) * 1000L));
        List<Object> ohlcvs = new ArrayList<Object>();
        Long i_timestamp = 0L;
        // const open = 1;
        Long i_high = 2L;
        Long i_low = 3L;
        Long i_close = 4L;
        Long i_volume = 5L;
        Long i_count = 6L;
        Long tradesLength = Long.valueOf((long) ((List<?>) (trades)).size());
        Long oldest = Long.valueOf(Math.min(java.util.Objects.requireNonNullElse(tradesLength, 0L).longValue(), java.util.Objects.requireNonNullElse(limit, 0L).longValue()));
        Map<String, Object> options = this.safeDict(this.options, "buildOHLCVC", new HashMap<String, Object>());
        Boolean skipZeroPrices = this.safeBool(options, "skipZeroPrices", true);
        for (int i = 0; i < java.util.Objects.requireNonNullElse(oldest, 0L).intValue(); i++) {
            Map<String, Object> trade = this.safeDict(trades, i, new HashMap<String, Object>());
            Long ts = this.safeInteger(trade, "timestamp");
            Double price = this.safeNumber(trade, "price", null);
            if ((((((ts) == null))) || ((((price) == null))))) {
                continue;
            }
            if (((ts) != null && (since) != null && ((ts).longValue() < (since).longValue()))) {
                continue;
            }
            if (((ts) == null)) {
                throw new ExchangeError((this.id + " buildOHLCVC() missing ts"));
            }
            Long openingTime = Long.valueOf(((long) Math.floor((java.util.Objects.requireNonNullElse(ts, 0L).doubleValue() / java.util.Objects.requireNonNullElse(ms, 0L).doubleValue())) * java.util.Objects.requireNonNullElse(ms, 0L).longValue()));
            if (((openingTime) != null && (since) != null && ((openingTime).longValue() < (since).longValue()))) {
                continue;
            }
            Long ohlcv_length = Long.valueOf((long) (ohlcvs).size());
            Long candle = Long.valueOf((java.util.Objects.requireNonNullElse(ohlcv_length, 0L).longValue() - 1L));
            if (((price) == null)) {
                throw new ArgumentsRequired((this.id + " buildOHLCVC() requires a price argument"));
            }
            if ((((((Boolean.TRUE.equals(skipZeroPrices))) && (!((((price) != null && ((price).doubleValue() > (double) (0L)))))))) && (!((((price) != null && ((price).doubleValue() < (double) (0L)))))))) {
                continue;
            }
            Boolean isNewCandle = java.util.Objects.equals(candle, (-(1L)));
            if (!(Boolean.TRUE.equals(isNewCandle))) {
                List<Object> candleRow = this.safeList(ohlcvs, candle, (List<Object>) null);
                Long candleTimestamp = this.safeInteger(candleRow, i_timestamp);
                if (((candleTimestamp) == null)) {
                    throw new ExchangeError((this.id + " buildOHLCVC() missing candle timestamp"));
                }
                long _cr0 = (java.util.Objects.requireNonNullElse(candleTimestamp, 0L).longValue() + java.util.Objects.requireNonNullElse(ms, 0L).longValue());
                isNewCandle = ((openingTime) != null && ((openingTime).longValue() >= (_cr0)));
            }
            if (Boolean.TRUE.equals(isNewCandle)) {
                // moved to a new timeframe -> create a new candle from opening trade
                (ohlcvs).add(new ArrayList<Object>(Arrays.asList(openingTime, price, price, price, price, ((trade) == null ? null : (trade).get("amount")), 1L)));
            } else {
                // still processing the same timeframe -> update opening trade
                List<Object> prevCandle = this.safeList(ohlcvs, candle, new ArrayList<Object>());
                Double prevHigh = this.safeNumber(prevCandle, i_high, null);
                Double prevLow = this.safeNumber(prevCandle, i_low, null);
                Double highCandidate = (((((prevHigh) == null))) ? (price) : (prevHigh));
                Double lowCandidate = (((((prevLow) == null))) ? (price) : (prevLow));
                Double high = (((((price) != null && (highCandidate) != null && ((price).doubleValue() > (highCandidate).doubleValue())))) ? (price) : (highCandidate));
                Double low = (((((price) != null && (lowCandidate) != null && ((price).doubleValue() > (lowCandidate).doubleValue())))) ? (lowCandidate) : (price));
                (prevCandle).set(java.util.Objects.requireNonNullElse(i_high, 0L).intValue(), high);
                (prevCandle).set(java.util.Objects.requireNonNullElse(i_low, 0L).intValue(), low);
                (prevCandle).set(java.util.Objects.requireNonNullElse(i_close, 0L).intValue(), price);
                (prevCandle).set(java.util.Objects.requireNonNullElse(i_volume, 0L).intValue(), this.sum(this.safeFloat(prevCandle, i_volume), ((trade) == null ? null : (trade).get("amount"))));
                (prevCandle).set(java.util.Objects.requireNonNullElse(i_count, 0L).intValue(), this.sum(this.safeInteger(prevCandle, i_count), 1L));
                (ohlcvs).set(java.util.Objects.requireNonNullElse(candle, 0L).intValue(), prevCandle);
            }
        }
        return (List<List<Object>>) (Object) (ohlcvs);
    }

    public Object parseTradingViewOHLCV(Map<String, Object> ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit) {
        if (timeframe == null) { timeframe = "1m"; }
        List<Object> result = (List<Object>) (Object) (this.convertTradingViewToOHLCV(ohlcvs, "t", "o", "h", "l", "c", "v", false));
        return this.parseOHLCVs(result, market, timeframe, since, limit, false);
    }

    public CompletableFuture<List<BorrowInterest>> fetchBorrowInterest(String code, String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBorrowInterest() is not supported yet")));
    }

    public CompletableFuture<List<LedgerEntry>> fetchLedger(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLedger() is not supported yet")));
    }

    public CompletableFuture<LedgerEntry> fetchLedgerEntry(String id, String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLedgerEntry() is not supported yet")));
    }

    public Object parseOrderBookBidAsk(Object bidask, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        Double price = this.safeFloat(bidask, priceKey);
        Double amount = this.safeFloat(bidask, amountKey);
        Long countOrId = this.safeInteger(bidask, countOrIdKey);
        List<Object> bidAsk = new ArrayList<Object>(Arrays.asList(price, amount));
        if (((countOrId) != null)) {
            (bidAsk).add(countOrId);
        }
        return bidAsk;
    }

    public Object parseOrderBookBidAskL3(Object bidask, Object priceKey, Object amountKey, Object countOrIdKey) {
        if (priceKey == null) { priceKey = 0L; }
        if (amountKey == null) { amountKey = 1L; }
        if (countOrIdKey == null) { countOrIdKey = 2L; }
        Double price = this.safeFloat(bidask, priceKey);
        Double amount = this.safeFloat(bidask, amountKey);
        String countOrId = this.safeString(bidask, countOrIdKey);
        List<Object> bidAsk = new ArrayList<Object>(Arrays.asList(price, amount));
        if (((countOrId) != null)) {
            (bidAsk).add(countOrId);
        }
        return bidAsk;
    }

    public Map<String, Object> safeCurrency(String currencyId, Map<String, Object> currency) {
        if ((((((currencyId) == null))) && ((((currency) != null))))) {
            return currency;
        }
        // Read a cached currency once instead of checking membership and indexing twice.
        if ((((((currencyId) != null))) && ((((this.currencies_by_id) != null))))) {
            Map<String, Object> cached = this.safeDict(this.currencies_by_id, currencyId, (Map<String, Object>) null);
            if (((cached) != null)) {
                return cached;
            }
        }
        String code = currencyId;
        if (((currencyId) != null)) {
            String upperId = (currencyId).toUpperCase();
            code = this.commonCurrencyCode(upperId);
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("id", currencyId);
        _m0.put("code", code);
        _m0.put("precision", null);
        return this.safeCurrencyStructure(_m0);
    }

    public Map<String, Object> safeMarket(String marketId, Map<String, Object> market, String delimiter, String marketType) {
        if (((marketId) != null)) {
            if ((((((this.markets_by_id) != null))) && ((((this.markets_by_id) != null && (this.markets_by_id).containsKey(marketId)))))) {
                List<Object> markets = this.safeList(this.markets_by_id, marketId, new ArrayList<Object>());
                Long numMarkets = Long.valueOf((long) (markets).size());
                if (java.util.Objects.equals(numMarkets, 1L)) {
                    return (Map<String, Object>) (((markets) == null || (0) < 0 || (0) >= (markets).size() ? null : (markets).get(0)));
                } else {
                    if ((((((marketType) == null))) && ((((market) == null))))) {
                        throw new ArgumentsRequired((((this.id + " safeMarket() requires a fourth argument for ") + marketId) + " to disambiguate between different markets with the same market id"));
                    }
                    String marketTypeResolved = (((((marketType) == null))) ? (this.safeString(market, "type", "")) : (marketType));
                    for (int i = 0; i < (int) ((long) (markets).size()); i++) {
                        Map<String, Object> currentMarket = (Map<String, Object>) (((markets) == null || (i) < 0 || (i) >= (markets).size() ? null : (markets).get(i)));
                        if (Boolean.TRUE.equals(this.safeBool(currentMarket, marketTypeResolved, false))) {
                            return currentMarket;
                        }
                    }
                }
            } else if (((((delimiter) != null)) && (!java.util.Objects.equals(delimiter, "")))) {
                List<String> parts = new ArrayList<String>(Arrays.asList((marketId).split(java.util.regex.Pattern.quote(delimiter), -1)));
                Long partsLength = Long.valueOf((long) (parts).size());
                Map<String, Object> _m0 = new HashMap<String, Object>();
                _m0.put("symbol", marketId);
                _m0.put("marketId", marketId);
                Map<String, Object> result = this.safeMarketStructure(_m0);
                if (((result) == null)) {
                    throw new ExchangeError((this.id + " safeMarket() failed to build market structure"));
                }
                if (java.util.Objects.equals(partsLength, 2L)) {
                    String baseId = this.safeString(parts, 0L);
                    String quoteId = this.safeString(parts, 1L);
                    String base = this.safeCurrencyCode(baseId, (Map<String, Object>) null);
                    String quote = this.safeCurrencyCode(quoteId, (Map<String, Object>) null);
                    (result).put("baseId", baseId);
                    (result).put("quoteId", quoteId);
                    if (((base) != null)) {
                        (result).put("base", base);
                    }
                    if (((quote) != null)) {
                        (result).put("quote", quote);
                    }
                    if ((((((base) != null))) && ((((quote) != null))))) {
                        (result).put("symbol", ((base + "/") + quote));
                    }
                }
                return result;
            }
        }
        if (((market) != null)) {
            return market;
        }
        Map<String, Object> _m1 = new HashMap<String, Object>();
        _m1.put("symbol", marketId);
        _m1.put("marketId", marketId);
        Map<String, Object> emptyMarket = this.safeMarketStructure(_m1);
        if (((emptyMarket) == null)) {
            throw new ExchangeError((this.id + " safeMarket() failed to build market structure"));
        }
        return emptyMarket;
    }

    public Object marketOrNull(String symbol) {
        if (((symbol) == null)) {
            return null;
        }
        return this.market(symbol);
    }

    public String oath() {
        if (((this.twofa) != null)) {
            return this.totp(this.twofa);
        } else {
            throw new ExchangeError((this.id + " exchange.twofa has not been set for 2FA Two-Factor Authentication"));
        }
    }

    public CompletableFuture<Balances> fetchBalance(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBalance() is not supported yet")));
    }

    public CompletableFuture<Balances> fetchBalanceWs(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchBalanceWs() is not supported yet")));
    }

    public Balances parseBalance(Map<String, Object> response) {
        throw new NotSupported((this.id + " parseBalance() is not supported yet"));
    }

    public CompletableFuture<Balances> watchBalance(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " watchBalance() is not supported yet")));
    }

    public CompletableFuture<Balance> fetchPartialBalance(Object part, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchPartialBalanceCore(part, parameters));
    }

    private Balance fetchPartialBalanceCore(Object part, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Map<String, Object> balance = (this.fetchBalance(parameters)).join();
        return new Balance(((balance) == null ? null : (balance).get(part)));
    }

    public CompletableFuture<Balance> fetchFreeBalance(Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchFreeBalanceCore(parameters));
    }

    private Balance fetchFreeBalanceCore(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.fetchPartialBalance("free", parameters)).join();
    }

    public CompletableFuture<Balance> fetchUsedBalance(Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchUsedBalanceCore(parameters));
    }

    private Balance fetchUsedBalanceCore(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.fetchPartialBalance("used", parameters)).join();
    }

    public CompletableFuture<Balance> fetchTotalBalance(Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTotalBalanceCore(parameters));
    }

    private Balance fetchTotalBalanceCore(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return (this.fetchPartialBalance("total", parameters)).join();
    }

    public CompletableFuture<Status> fetchStatus(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchStatus() is not supported yet")));
    }

    public CompletableFuture<Object> fetchTransactionFee(String code, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTransactionFeeCore(code, parameters));
    }

    private Object fetchTransactionFeeCore(String code, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchTransactionFees"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchTransactionFees")), false)))) {
            throw new NotSupported((this.id + " fetchTransactionFee() is not supported yet"));
        }
        return (this.fetchTransactionFees(new ArrayList<String>(Arrays.asList(code)), parameters)).join();
    }

    public CompletableFuture<Map<String, Object>> fetchTransactionFees(List<String> codes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTransactionFees() is not supported yet")));
    }

    public CompletableFuture<DepositWithdrawFees> fetchDepositWithdrawFees(List<String> codes, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositWithdrawFees() is not supported yet")));
    }

    public CompletableFuture<DepositWithdrawFee> fetchDepositWithdrawFee(String code, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchDepositWithdrawFeeCore(code, parameters));
    }

    private DepositWithdrawFee fetchDepositWithdrawFeeCore(String code, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchDepositWithdrawFees"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchDepositWithdrawFees")), false)))) {
            throw new NotSupported((this.id + " fetchDepositWithdrawFee() is not supported yet"));
        }
        Map<String, Object> fees = (Map<String, Object>) (Object) ((this.fetchDepositWithdrawFees(new ArrayList<String>(Arrays.asList(code)), parameters)).join());
        return new DepositWithdrawFee(this.safeDict(fees, code, (Map<String, Object>) null));
    }

    public String getSupportedMapping(String key, Map<String, Object> mapping) {
        if (mapping == null) { mapping = new HashMap<String, Object>(); }
        if (((key) == null)) {
            throw new ArgumentsRequired((this.id + " getSupportedMapping() requires a key argument"));
        }
        if (((mapping) != null && (mapping).containsKey(key))) {
            return this.safeString(mapping, key, key);
        } else {
            List<String> keys = new ArrayList<String>((mapping).keySet());
            // "mapping" must stay literal-final and the list must not be introduced with ": ":
            // the php transpiler rewrites a param name inside string literals ("$mapping",
            // "mapping->") and turns ": " after a non-space into " => ".
            throw new NotSupported((((((this.id + " ") + key) + " does not have a value in mapping") + ", must be one of ") + String.join(", ", keys)));
        }
    }

    public CompletableFuture<CrossBorrowRate> fetchCrossBorrowRate(String code, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchCrossBorrowRateCore(code, parameters));
    }

    private CrossBorrowRate fetchCrossBorrowRateCore(String code, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        (this.loadMarkets(false, new HashMap<String, Object>())).join();
        if (((((((this.has) == null ? null : (this.has).get("fetchBorrowRates"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchBorrowRates")), false)))) {
            throw new NotSupported((this.id + " fetchCrossBorrowRate() is not supported yet"));
        }
        Map<String, Object> borrowRates = (Map<String, Object>) (Object) ((this.fetchCrossBorrowRates(parameters)).join());
        Map<String, Object> rate = this.safeDict(borrowRates, code, (Map<String, Object>) null);
        if (((rate) == null)) {
            throw new ExchangeError(((this.id + " fetchCrossBorrowRate() could not find the borrow rate for currency code ") + code));
        }
        return new CrossBorrowRate(rate);
    }

    public CompletableFuture<IsolatedBorrowRate> fetchIsolatedBorrowRate(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchIsolatedBorrowRateCore(symbol, parameters));
    }

    private IsolatedBorrowRate fetchIsolatedBorrowRateCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        (this.loadMarkets(false, new HashMap<String, Object>())).join();
        if (((((((this.has) == null ? null : (this.has).get("fetchBorrowRates"))) == null)) || (java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchBorrowRates")), false)))) {
            throw new NotSupported((this.id + " fetchIsolatedBorrowRate() is not supported yet"));
        }
        Map<String, Object> borrowRates = (Map<String, Object>) (Object) ((this.fetchIsolatedBorrowRates(parameters)).join());
        Map<String, Object> rate = this.safeDict(borrowRates, symbol, (Map<String, Object>) null);
        if (((rate) == null)) {
            throw new ExchangeError(((this.id + " fetchIsolatedBorrowRate() could not find the borrow rate for market symbol ") + symbol));
        }
        return new IsolatedBorrowRate(rate);
    }

    /* eslint-enable no-unused-vars */
    public Object requireValue(Object value, String message) {
        if (((value) == null)) {
            String errorMessage = (((((message) != null))) ? (message) : ("value is required"));
            throw new ArgumentsRequired(((this.id + " ") + errorMessage));
        }
        return value;
    }

    /* eslint-enable no-unused-vars */
    public Object handleOptionAndParams(Object parameters, Object methodName, Object optionName, Object defaultValue) {
        // This method can be used to obtain method specific properties, i.e: this.handleOptionAndParams (params, 'fetchPosition', 'marginMode', 'isolated')
        String defaultOptionName = ("default" + this.capitalize(optionName));
        // check if params contain the key
        Object value = this.safeValue2(parameters, optionName, defaultOptionName);
        if (((value) != null)) {
            Object paramsOmitted = this.omit(parameters, new ArrayList<Object>(Arrays.asList(optionName, defaultOptionName)));
            return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
        } else {
            // handle routed methods like "watchTrades > watchTradesForSymbols" (or "watchTicker > watchTickers")
            List<?> _arr0 = (List<?>) (this.handleParamString(parameters, "callerMethodName", (String) (methodName)));
            String callerMethodName = (String) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)));
            Object paramsCallerMethodName = (_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1));
            // check if exchange has properties for this method
            Map<String, Object> exchangeWideMethodOptions = this.safeDict(this.options, callerMethodName, (Map<String, Object>) null);
            if (((exchangeWideMethodOptions) != null)) {
                // check if the option is defined inside this method's props
                value = this.safeValue2(exchangeWideMethodOptions, optionName, defaultOptionName);
            }
            if (((value) == null)) {
                // if it's still undefined, check if global exchange-wide option exists
                value = this.safeValue2(this.options, optionName, defaultOptionName);
            }
            // if it's still undefined, use the default value
            if (((value) == null)) {
                value = defaultValue;
            }
            return new ArrayList<Object>(Arrays.asList(value, paramsCallerMethodName));
        }
    }

    /* eslint-enable no-unused-vars */
    public Object handleOptionAndParams2(Object parameters, Object methodName1, Object optionName1, Object optionName2, Object defaultValue) {
        List<?> _arr0 = (List<?>) (this.handleOptionAndParams(parameters, methodName1, optionName1, null));
        Object value = (_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0));
        Object paramsOption1 = (_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1));
        if (((value) != null)) {
            // omit optionName2 too from params
            Object paramsOmitted = this.omit(paramsOption1, optionName2);
            return new ArrayList<Object>(Arrays.asList(value, paramsOmitted));
        }
        // if still undefined, try optionName2
        return this.handleOptionAndParams(paramsOption1, methodName1, optionName2, defaultValue);
    }

    /* eslint-enable no-unused-vars */
    public Object handleOptionIntegerAndParams(Object parameters, String methodName, Object optionName, Long defaultValue) {
        // handleOptionAndParams read as an integer; the statically typed ports throw on another type
        List<?> _arr0 = (List<?>) (this.handleOptionAndParams(parameters, methodName, optionName, defaultValue));
        Object value = (_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0));
        Object newParams = (_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1));
        return new ArrayList<Object>(Arrays.asList(this.checkOptionInteger(methodName, optionName, value), newParams));
    }

    /* eslint-enable no-unused-vars */
    public Object handleOptionIntegerAndParams2(Object parameters, Object methodName, Object optionName1, Object optionName2, Long defaultValue) {
        List<?> _arr0 = (List<?>) (this.handleOptionAndParams2(parameters, methodName, optionName1, optionName2, defaultValue));
        Object value = (_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0));
        Object newParams = (_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1));
        return new ArrayList<Object>(Arrays.asList(this.checkOptionInteger(methodName, optionName1, value), newParams));
    }

    public Object handleOption(Object methodName, Object optionName, Object defaultValue) {
        List<?> _arr0 = (List<?>) (this.handleOptionAndParams(new HashMap<String, Object>(), methodName, optionName, defaultValue));
        Object value = (_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0));
        return ((Boolean.TRUE.equals(this.isEmptyString(value))) ? (null) : (value));
    }

    public String findBroadlyMatchedKey(Map<String, Object> broad, String errorString) {
        // a helper for matching error strings exactly vs broadly
        Map<String, Object> broadDict = this.extend(new HashMap<String, Object>(), broad);
        List<String> keys = new ArrayList<String>((broadDict).keySet());
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            if (((errorString) != null)) {
                if ((((long) ((errorString) == null ? -1 : (errorString).indexOf(key))) >= (0L))) {
                    return key;
                }
            }
        }
        return null;
    }

    public Boolean handleErrors(Long code, String reason, String url, String method, Map<String, Object> headers, String body, Object response, Map<String, Object> requestHeaders, String requestBody) {
        // it is a stub method that must be overrided in the derived exchange classes
        // throw new NotSupported (this.id + ' handleErrors() not implemented yet');
        return null;
    }

    public Object calculateRateLimiterCost(List<String> api, String method, String path, Object parameters, Map<String, Object> config) {
        if (config == null) { config = new HashMap<String, Object>(); }
        return this.safeValue(config, "cost", 1L);
    }

    public CompletableFuture<Tickers> fetchSpotTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchSpotTickers() is not supported yet")));
    }

    public CompletableFuture<Tickers> fetchContractTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractTickers() is not supported yet")));
    }

    public CompletableFuture<OrderBooks> fetchOrderBooks(List<String> symbols, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrderBooks() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchTickers(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchTickers() is not supported yet")));
    }

    public CompletableFuture<Object> unWatchFundingRate(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchFundingRate() is not supported yet")));
    }

    public CompletableFuture<Order> createTwapOrder(String symbol, String side, Object amount, Object duration, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createTwapOrder() is not supported yet")));
    }

    public CompletableFuture<Conversion> createConvertTrade(String id, String fromCode, String toCode, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createConvertTrade() is not supported yet")));
    }

    public CompletableFuture<Conversion> fetchConvertTrade(String id, String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertTrade() is not supported yet")));
    }

    public CompletableFuture<List<Conversion>> fetchConvertTradeHistory(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertTradeHistory() is not supported yet")));
    }

    public CompletableFuture<PositionModeInfo> fetchPositionMode(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionMode() is not supported yet")));
    }

    public CompletableFuture<ADL> fetchADLRank(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchADLRank() is not supported yet")));
    }

    public CompletableFuture<List<ADL>> fetchPositionsADLRank(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchPositionsADLRank() is not supported yet")));
    }

    public CompletableFuture<ADL> fetchPositionADLRank(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchPositionADLRankCore(symbol, parameters));
    }

    private ADL fetchPositionADLRankCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchPositionsADLRank"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchPositionsADLRank")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            List<Object> ranks = (List<Object>) (Object) ((this.fetchPositionsADLRank(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> rank = this.safeDict(ranks, 0L, (Map<String, Object>) null);
            if (((rank) == null)) {
                throw new NullResponse(((this.id + " fetchPositionsADLRank() could not find a rank for ") + symbolResolved));
            } else {
                return new ADL(rank);
            }
        } else {
            throw new NotSupported((this.id + " fetchPositionsADLRank() is not supported yet"));
        }
    }

    public Map<String, Object> setTakeProfitAndStopLossParams(String symbol, String type, String side, Object amount, Object price, Object takeProfit, Object stopLoss, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if ((((((takeProfit) == null))) && ((((stopLoss) == null))))) {
            throw new ArgumentsRequired((this.id + " createOrderWithTakeProfitAndStopLoss() requires either a takeProfit or stopLoss argument"));
        }
        String takeProfitType = this.safeString(parameters, "takeProfitType");
        String takeProfitPriceType = this.safeString(parameters, "takeProfitPriceType");
        String takeProfitLimitPrice = this.safeString(parameters, "takeProfitLimitPrice");
        String takeProfitAmount = this.safeString(parameters, "takeProfitAmount");
        String stopLossType = this.safeString(parameters, "stopLossType");
        String stopLossPriceType = this.safeString(parameters, "stopLossPriceType");
        String stopLossLimitPrice = this.safeString(parameters, "stopLossLimitPrice");
        String stopLossAmount = this.safeString(parameters, "stopLossAmount");
        if (((takeProfit) != null)) {
            Map<String, Object> takeProfitRequest = new HashMap<String, Object>();
            takeProfitRequest.put("triggerPrice", takeProfit);
            if (((takeProfitType) != null)) {
                (takeProfitRequest).put("type", takeProfitType);
            }
            if (((takeProfitPriceType) != null)) {
                (takeProfitRequest).put("priceType", takeProfitPriceType);
            }
            if (((takeProfitLimitPrice) != null)) {
                (takeProfitRequest).put("price", this.parseToNumeric(takeProfitLimitPrice));
            }
            if (((takeProfitAmount) != null)) {
                (takeProfitRequest).put("amount", this.parseToNumeric(takeProfitAmount));
            }
            (parameters).put("takeProfit", takeProfitRequest);
        }
        if (((stopLoss) != null)) {
            Map<String, Object> stopLossRequest = new HashMap<String, Object>();
            stopLossRequest.put("triggerPrice", stopLoss);
            if (((stopLossType) != null)) {
                (stopLossRequest).put("type", stopLossType);
            }
            if (((stopLossPriceType) != null)) {
                (stopLossRequest).put("priceType", stopLossPriceType);
            }
            if (((stopLossLimitPrice) != null)) {
                (stopLossRequest).put("price", this.parseToNumeric(stopLossLimitPrice));
            }
            if (((stopLossAmount) != null)) {
                (stopLossRequest).put("amount", this.parseToNumeric(stopLossAmount));
            }
            (parameters).put("stopLoss", stopLossRequest);
        }
        Map<String, Object> paramsOmitted = this.omit(parameters, new ArrayList<String>(Arrays.asList("takeProfitType", "takeProfitPriceType", "takeProfitLimitPrice", "takeProfitAmount", "stopLossType", "stopLossPriceType", "stopLossLimitPrice", "stopLossAmount")));
        return paramsOmitted;
    }

    public CompletableFuture<List<Order>> createSpotOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createSpotOrders() is not supported yet")));
    }

    public CompletableFuture<List<Order>> createContractOrders(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createContractOrders() is not supported yet")));
    }

    public CompletableFuture<Order> cancelSpotOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelSpotOrder() is not supported yet")));
    }

    public CompletableFuture<Order> cancelContractOrder(String id, String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelContractOrder() is not supported yet")));
    }

    public CompletableFuture<List<Order>> cancelAllSpotOrders(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllSpotOrders() is not supported yet")));
    }

    public CompletableFuture<List<Order>> cancelAllContractOrders(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllContractOrders() is not supported yet")));
    }

    public CompletableFuture<Map<String, Object>> cancelAllOrdersAfter(Long timeout, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelAllOrdersAfter() is not supported yet")));
    }

    public CompletableFuture<List<Order>> cancelOrdersForSymbols(List<?> orders, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " cancelOrdersForSymbols() is not supported yet")));
    }

    public CompletableFuture<List<Liquidation>> fetchMyLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchMyLiquidations() is not supported yet")));
    }

    public CompletableFuture<List<Liquidation>> fetchLiquidations(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLiquidations() is not supported yet")));
    }

    public CompletableFuture<Greeks> fetchGreeks(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchGreeks() is not supported yet")));
    }

    public CompletableFuture<AllGreeks> fetchAllGreeks(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchAllGreeks() is not supported yet")));
    }

    public CompletableFuture<OptionChain> fetchOptionChain(String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOptionChain() is not supported yet")));
    }

    public CompletableFuture<Option> fetchOption(String symbol, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOption() is not supported yet")));
    }

    public CompletableFuture<Conversion> fetchConvertQuote(String fromCode, String toCode, Double amount, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertQuote() is not supported yet")));
    }

    public CompletableFuture<List<Transaction>> fetchDepositsWithdrawals(String code, Long since, Long limit, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchDepositsWithdrawals
         * @description fetch history of deposits and withdrawals
         * @param {string} [code] unified currency code for the currency of the deposit/withdrawals, default is undefined
         * @param {int} [since] timestamp in ms of the earliest deposit/withdrawal, default is undefined
         * @param {int} [limit] max number of deposit/withdrawals to return, default is undefined
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a list of [transaction structures]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositsWithdrawals() is not supported yet")));
    }

    public CompletableFuture<List<Transaction>> fetchDeposits(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDeposits() is not supported yet")));
    }

    public CompletableFuture<List<Transaction>> fetchWithdrawals(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchWithdrawals() is not supported yet")));
    }

    public CompletableFuture<List<Transaction>> fetchDepositsWs(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchDepositsWs() is not supported yet")));
    }

    public CompletableFuture<List<Transaction>> fetchWithdrawalsWs(String code, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchWithdrawalsWs() is not supported yet")));
    }

    public CompletableFuture<List<FundingRateHistory>> fetchFundingRateHistory(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingRateHistory() is not supported yet")));
    }

    public CompletableFuture<List<FundingHistory>> fetchFundingHistory(String symbol, Long since, Long limit, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchFundingHistory() is not supported yet")));
    }

    public Map<String, Object> parseLastPrice(Map<String, Object> price, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseLastPrice() is not supported yet"));
    }

    public CompletableFuture<DepositAddress> fetchDepositAddress(String code, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchDepositAddressCore(code, parameters));
    }

    private DepositAddress fetchDepositAddressCore(String code, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchDepositAddresses"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchDepositAddresses")), false)))) {
            List<Object> depositAddressesList = (List<Object>) (Object) ((this.fetchDepositAddresses(new ArrayList<String>(Arrays.asList(code)), parameters)).join());
            Map<String, Object> depositAddresses = this.indexBy(depositAddressesList, "currency");
            if (((this.safeDict(depositAddresses, code, (Map<String, Object>) null)) == null)) {
                throw new InvalidAddress((((this.id + " fetchDepositAddress() could not find a deposit address for ") + code) + ", make sure you have created a corresponding deposit address in your wallet on the exchange website"));
            }
            return new DepositAddress(this.safeDict(depositAddresses, code, (Map<String, Object>) null));
        } else if (((((((this.has) == null ? null : (this.has).get("fetchDepositAddressesByNetwork"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchDepositAddressesByNetwork")), false)))) {
            String network = this.safeString(parameters, "network");
            Map<String, Object> paramsOmitted = this.omit(parameters, "network");
            Map<String, Object> addressStructures = (this.fetchDepositAddressesByNetwork(code, paramsOmitted)).join();
            if (((network) != null)) {
                return new DepositAddress(this.safeDict(addressStructures, network, (Map<String, Object>) null));
            } else {
                List<String> keys = new ArrayList<String>((addressStructures).keySet());
                String key = ((keys) == null || (0) < 0 || (0) >= (keys).size() ? null : (keys).get(0));
                return new DepositAddress(this.safeDict(addressStructures, key, (Map<String, Object>) null));
            }
        } else {
            throw new NotSupported((this.id + " fetchDepositAddress() is not supported yet"));
        }
    }

    public CompletableFuture<DepositAddress> fetchContractDepositAddress(String code, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchContractDepositAddress() is not supported yet")));
    }

    public Map<String, Object> account() {
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("free", null);
        _m0.put("used", null);
        _m0.put("total", null);
        return _m0;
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
    public Object mergeBalanceAccount(Map<String, Object> result, String code, Map<String, Object> account) {
        if (!((((result) != null && (result).containsKey(code))))) {
            (result).put(code, account);
            return result;
        }
        List<String> fields = new ArrayList<String>(Arrays.asList("free", "used", "total", "debt"));
        Map<String, Object> merged = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) (fields).size()); i++) {
            String field = ((fields) == null || (i) < 0 || (i) >= (fields).size() ? null : (fields).get(i));
            String current = this.safeString(((result) == null ? null : (result).get(code)), field);
            String incoming = this.safeString(account, field);
            if (((current) == null)) {
                (merged).put(field, incoming);
            } else if (((incoming) != null)) {
                (merged).put(field, Precise.stringAdd(current, incoming));
            }
        }
        Map<String, Object> mergedAccount = this.extend(((result) == null ? null : (result).get(code)), merged);
        (result).put(code, mergedAccount);
        return result;
    }

    public String commonCurrencyCode(Object code) {
        if (!(this.substituteCommonCurrencyCodes)) {
            return (String) (code);
        }
        return this.safeString(this.commonCurrencies, code, code);
    }

    public Map<String, Object> currency(String code) {
        if (((code) == null)) {
            throw new ArgumentsRequired((this.id + " currency() requires a code argument"));
        }
        List<String> keys = new ArrayList<String>((this.currencies).keySet());
        Long numCurrencies = Long.valueOf((long) (keys).size());
        if (java.util.Objects.equals(numCurrencies, 0L)) {
            throw new ExchangeError((this.id + " currencies not loaded"));
        }
        Map<String, Object> currencies = this.currencies;
        Map<String, Object> currenciesById = this.currencies_by_id;
        if (((currencies) != null && (currencies).containsKey(code))) {
            return (Map<String, Object>) (((currencies) == null ? null : (currencies).get(code)));
        } else if ((((((currenciesById) != null))) && ((((currenciesById) != null && (currenciesById).containsKey(code)))))) {
            return (Map<String, Object>) (((currenciesById) == null ? null : (currenciesById).get(code)));
        }
        throw new ExchangeError(((this.id + " does not have currency code ") + code));
    }

    public Map<String, Object> market(Object symbol) {
        if (((symbol) == null)) {
            throw new ArgumentsRequired((this.id + " market() requires a symbol argument"));
        }
        Map<String, Object> markets = this.markets;
        if (((markets) == null)) {
            throw new ExchangeError((this.id + " markets not loaded"));
        }
        Map<String, Object> marketsById = this.markets_by_id;
        if (((markets) != null && (markets).containsKey(symbol))) {
            return (Map<String, Object>) (((markets) == null ? null : (markets).get(symbol)));
        } else if ((((((marketsById) != null))) && ((((marketsById) != null && (marketsById).containsKey(symbol)))))) {
            List<Object> marketsList = (List<Object>) (((marketsById) == null ? null : (marketsById).get(symbol)));
            String defaultType = this.safeString2(this.options, "defaultType", "defaultSubType", "spot");
            for (int i = 0; i < (int) ((long) (marketsList).size()); i++) {
                Map<String, Object> market = (Map<String, Object>) (((marketsList) == null || (i) < 0 || (i) >= (marketsList).size() ? null : (marketsList).get(i)));
                if (Boolean.TRUE.equals(this.safeBool(market, defaultType, false))) {
                    return market;
                }
            }
            return (Map<String, Object>) (((marketsList) == null || (0) < 0 || (0) >= (marketsList).size() ? null : (marketsList).get(0)));
        } else if (((((((((((String) (symbol)) != null && ((String) (symbol)).endsWith("-C")))) || (((((String) (symbol)) != null && ((String) (symbol)).endsWith("-P")))))) || (((((String) (symbol)) != null && ((String) (symbol)).startsWith("C-")))))) || (((((String) (symbol)) != null && ((String) (symbol)).startsWith("P-")))))) {
            return this.createExpiredOptionMarket(symbol);
        }
        throw new BadSymbol(((this.id + " does not have market symbol ") + symbol));
    }

    public MarketInterface createExpiredOptionMarket(Object symbol) {
        throw new NotSupported((this.id + " createExpiredOptionMarket () is not supported yet"));
    }

    public Boolean isLeveragedCurrency(String currencyCode, Boolean checkBaseCoin, Object existingCurrencies) {
        if (checkBaseCoin == null) { checkBaseCoin = false; }
        List<String> leverageSuffixes = new ArrayList<String>(Arrays.asList("2L", "2S", "3L", "3S", "4L", "4S", "5L", "5S", "UP", "DOWN", "BULL", "BEAR"));
        for (int i = 0; i < (int) ((long) (leverageSuffixes).size()); i++) {
            String leverageSuffix = ((leverageSuffixes) == null || (i) < 0 || (i) >= (leverageSuffixes).size() ? null : (leverageSuffixes).get(i));
            Boolean endsWithSuffix = ((currencyCode) != null && (currencyCode).endsWith(leverageSuffix));
            if (Boolean.TRUE.equals(endsWithSuffix)) {
                if (!(Boolean.TRUE.equals(checkBaseCoin))) {
                    return true;
                } else {
                    // check if base currency is inside dict
                    String baseCurrencyCode = (currencyCode).replaceFirst(java.util.regex.Pattern.quote(leverageSuffix), java.util.regex.Matcher.quoteReplacement(""));
                    if ((((((existingCurrencies) != null))) && ((((Object) (existingCurrencies) instanceof Map<?, ?> _map0 && _map0.containsKey(baseCurrencyCode)))))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    public String costToPrecision(Object symbol, Object cost) {
        if (((cost) == null)) {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        return this.decimalToPrecision(cost, TRUNCATE, this.safeString2(((market) == null ? null : (market).get("precision")), "cost", "price"), this.precisionMode, this.paddingMode);
    }

    public String priceToPrecision(Object symbol, Object price) {
        if (((price) == null)) {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        String marketSymbol = (String) (((market) == null ? null : (market).get("symbol")));
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>());
        String result = this.decimalToPrecision(price, ROUND, ((precision) == null ? null : (precision).get("price")), this.precisionMode, this.paddingMode);
        if (java.util.Objects.equals(result, "0")) {
            String pricePrecision = this.numberToString(((precision) == null ? null : (precision).get("price")));
            if (((pricePrecision) == null)) {
                throw new BadSymbol((((this.id + " priceToPrecision() market ") + marketSymbol) + " has no price precision"));
            }
            throw new InvalidOrder(((((this.id + " price of ") + marketSymbol) + " must be greater than minimum price precision of ") + pricePrecision));
        }
        return result;
    }

    public String amountToPrecision(Object symbol, Object amount) {
        if (((amount) == null)) {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        String marketSymbol = (String) (((market) == null ? null : (market).get("symbol")));
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>());
        String result = this.decimalToPrecision(amount, TRUNCATE, ((precision) == null ? null : (precision).get("amount")), this.precisionMode, this.paddingMode);
        if (java.util.Objects.equals(result, "0")) {
            String amountPrecision = this.numberToString(((precision) == null ? null : (precision).get("amount")));
            if (((amountPrecision) == null)) {
                throw new BadSymbol((((this.id + " amountToPrecision() market ") + marketSymbol) + " has no amount precision"));
            }
            throw new InvalidOrder(((((this.id + " amount of ") + marketSymbol) + " must be greater than minimum amount precision of ") + amountPrecision));
        }
        return result;
    }

    public String feeToPrecision(String symbol, Object fee) {
        if (((fee) == null)) {
            return null;
        }
        Map<String, Object> market = this.market(symbol);
        Map<String, Object> precision = this.safeDict(market, "precision", new HashMap<String, Object>());
        return this.decimalToPrecision(fee, ROUND, ((precision) == null ? null : (precision).get("price")), this.precisionMode, this.paddingMode);
    }

    public Object currencyToPrecision(String code, Object fee, String networkCode) {
        if (((code) == null)) {
            throw new ArgumentsRequired((this.id + " currencyToPrecision() requires a code argument"));
        }
        Object currency = ((this.currencies) == null ? null : (this.currencies).get(code));
        Object precision = this.safeValue(currency, "precision");
        if (((networkCode) != null)) {
            Map<String, Object> networks = this.safeDict(currency, "networks", new HashMap<String, Object>());
            Map<String, Object> networkItem = this.safeDict(networks, networkCode, new HashMap<String, Object>());
            precision = this.safeValue(networkItem, "precision", precision);
        }
        if (((precision) == null)) {
            return this.forceString(fee);
        } else {
            Long roundingMode = this.safeInteger(this.options, "currencyToPrecisionRoundingMode", ROUND);
            return this.decimalToPrecision(fee, roundingMode, precision, this.precisionMode, this.paddingMode);
        }
    }

    public Object forceString(Object value) {
        if (!((value) instanceof String)) {
            return this.numberToString(value);
        }
        return value;
    }

    public Boolean isTickPrecision() {
        return ((this.precisionMode) == (TICK_SIZE));
    }

    public Boolean isSignificantPrecision() {
        return ((this.precisionMode) == (SIGNIFICANT_DIGITS));
    }

    public Double safeNumber(Object obj, Object key, Object defaultNumber) {
        String value = this.safeString(obj, key);
        return this.parseNumber(value, defaultNumber);
    }

    public Double safeNumberN(Object obj, Object arr, Object defaultNumber) {
        String value = this.safeStringN(obj, arr);
        return this.parseNumber(value, defaultNumber);
    }

    public String parsePrecision(Object precision) {
        /**
         * @ignore
         * @method
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (((precision) == null)) {
            return null;
        }
        Long precisionNumber = this.parseToInt(precision);
        if (((precisionNumber) == null)) {
            return null;
        }
        if (java.util.Objects.equals(precisionNumber, 0L)) {
            return "1";
        }
        if (((precisionNumber) != null && ((precisionNumber).longValue() > (0L)))) {
            String parsedPrecision = "0.";
            for (int i = 0; i < (int) ((java.util.Objects.requireNonNullElse(precisionNumber, 0L).longValue() - 1L)); i++) {
                parsedPrecision = (parsedPrecision + "0");
            }
            return (parsedPrecision + "1");
        } else {
            String parsedPrecision2 = "1";
            for (int i2 = 0; i2 < (int) (((-(1L)) - java.util.Objects.requireNonNullElse(precisionNumber, 0L).longValue())); i2++) {
                parsedPrecision2 = (parsedPrecision2 + "0");
            }
            return (parsedPrecision2 + "0");
        }
    }

    public String integerPrecisionToAmount(String precision) {
        /**
         * @ignore
         * @method
         * @description handles positive & negative numbers too. parsePrecision() does not handle negative numbers, but this method handles
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (((precision) == null)) {
            return null;
        }
        if (Precise.stringGe(precision, "0")) {
            return this.parsePrecision(precision);
        } else {
            String positivePrecisionString = Precise.stringAbs(precision);
            if (((positivePrecisionString) == null)) {
                return null;
            }
            Long positivePrecision = Long.valueOf(positivePrecisionString);
            if (((positivePrecision) == null)) {
                return null;
            }
            String parsedPrecision = "1";
            for (int i = 0; i < (int) ((java.util.Objects.requireNonNullElse(positivePrecision, 0L).longValue() - 1L)); i++) {
                parsedPrecision = (parsedPrecision + "0");
            }
            return (parsedPrecision + "0");
        }
    }

    public CompletableFuture<Object> loadTimeDifference(Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.loadTimeDifferenceCore(parameters));
    }

    private Object loadTimeDifferenceCore(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Long serverTime = (this.fetchTime(parameters)).join();
        Long after = this.milliseconds();
        if (((serverTime) == null)) {
            throw new ExchangeError((this.id + " loadTimeDifference() missing serverTime"));
        }
        (this.options).put("timeDifference", (java.util.Objects.requireNonNullElse(after, 0L).longValue() - java.util.Objects.requireNonNullElse(serverTime, 0L).longValue()));
        return this.parseToInt(((this.options) == null ? null : (this.options).get("timeDifference")));
    }

    public String implodeHostname(Object url) {
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("hostname", this.hostname);
        return this.implodeParams(url, _m0);
    }

    public CompletableFuture<List<LeverageTier>> fetchMarketLeverageTiers(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchMarketLeverageTiersCore(symbol, parameters));
    }

    private List<LeverageTier> fetchMarketLeverageTiersCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchLeverageTiers"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchLeverageTiers")), false)))) {
            Map<String, Object> market = this.market(symbol);
            if (!(Boolean.TRUE.equals(((market) == null ? null : (market).get("contract"))))) {
                throw new BadSymbol((this.id + " fetchMarketLeverageTiers() supports contract markets only"));
            }
            Map<String, Object> tiers = (Map<String, Object>) (Object) ((this.fetchLeverageTiers(new ArrayList<String>(Arrays.asList(symbol)), new HashMap<String, Object>())).join());
            List<Object> marketTiers = this.safeList(tiers, symbol, (List<Object>) null);
            return ((List<?>) (marketTiers)).stream().map(LeverageTier::new).collect(Collectors.toList());
        } else {
            throw new NotSupported((this.id + " fetchMarketLeverageTiers() is not supported yet"));
        }
    }

    public CompletableFuture<Map<String, Object>> createSubAccount(String name, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " createSubAccount() is not supported yet")));
    }

    public String safeCurrencyCode(String currencyId, Map<String, Object> currency) {
        // Code-only lookups do not need a full currency structure on a cache miss.
        if (((currencyId) == null)) {
            return this.safeString(currency, "code");
        }
        if (((this.currencies_by_id) != null)) {
            Map<String, Object> cached = this.safeDict(this.currencies_by_id, currencyId, (Map<String, Object>) null);
            if (((cached) != null)) {
                return this.safeString(cached, "code");
            }
        }
        String code = this.commonCurrencyCode((currencyId).toUpperCase());
        return (((java.util.Objects.equals(code, ""))) ? (null) : (code));
    }

    public List<Object> filterBySymbolSinceLimit(Object array, String symbol, Long since, Long limit, Boolean tail) {
        if (tail == null) { tail = false; }
        return this.filterByValueSinceLimit(array, "symbol", symbol, since, limit, "timestamp", tail);
    }

    public List<Object> filterByCurrencySinceLimit(Object array, String code, Long since, Long limit, Boolean tail) {
        if (tail == null) { tail = false; }
        return this.filterByValueSinceLimit(array, "currency", code, since, limit, "timestamp", tail);
    }

    public List<Object> filterBySymbolsSinceLimit(Object array, List<String> symbols, Long since, Long limit, Boolean tail) {
        if (tail == null) { tail = false; }
        List<Object> result = (List<Object>) (this.filterByArray(array, "symbol", symbols, false));
        return this.filterBySinceLimit(result, since, limit, "timestamp", tail);
    }

    public Object parseLastPrices(Object pricesData, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((pricesData) instanceof List)) {
            return this.parseLastPricesList(pricesData, symbols, parameters);
        }
        return this.parseLastPricesDict((Map<String, Object>) (Object) (pricesData), symbols, parameters);
    }

    public Object parseLastPricesList(Object pricesData, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (pricesData)).size()); i++) {
            (results).add(this.extend(this.parseLastPrice(this.extend(new HashMap<String, Object>(), ((pricesData) == null || (i) < 0 || (i) >= ((List<?>) (pricesData)).size() ? null : ((List<?>) (pricesData)).get(i))), (Map<String, Object>) null), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Object parseLastPricesDict(Map<String, Object> pricesData, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        Map<String, Object> pricesDict = this.extend(new HashMap<String, Object>(), pricesData);
        List<String> marketIds = new ArrayList<String>((pricesDict).keySet());
        for (int i = 0; i < (int) ((long) (marketIds).size()); i++) {
            String marketId = ((marketIds) == null || (i) < 0 || (i) >= (marketIds).size() ? null : (marketIds).get(i));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, null);
            (results).add(this.extend(this.parseLastPrice(this.extend(new HashMap<String, Object>(), ((pricesDict) == null ? null : (pricesDict).get(marketId))), market), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Map<String, Object> parseTickers(Object tickers, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((tickers) instanceof List)) {
            return (Map<String, Object>) (Object) (this.parseTickersList(tickers, symbols, parameters));
        }
        return (Map<String, Object>) (Object) (this.parseTickersDict((Map<String, Object>) (Object) (tickers), symbols, parameters));
    }

    public Object parseTickersList(Object tickers, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        List<Object> tickersArray = (List<Object>) (Object) (this.toArray(tickers));
        for (int i = 0; i < (int) ((long) (tickersArray).size()); i++) {
            Map<String, Object> ticker = this.extend(this.parseTicker(this.safeDict(tickersArray, i, new HashMap<String, Object>()), (Map<String, Object>) null), parameters);
            (results).add(ticker);
        }
        return this.filterByArrayTickers(results, "symbol", this.marketSymbols(symbols, null, true, false, false));
    }

    public Object parseTickersDict(Map<String, Object> tickers, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        Map<String, Object> tickersDict = this.extend(new HashMap<String, Object>(), tickers);
        List<String> marketIds = new ArrayList<String>((tickersDict).keySet());
        for (int i = 0; i < (int) ((long) (marketIds).size()); i++) {
            String marketId = ((marketIds) == null || (i) < 0 || (i) >= (marketIds).size() ? null : (marketIds).get(i));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, null);
            Map<String, Object> rawTicker = this.safeDict(tickersDict, marketId, new HashMap<String, Object>());
            Map<String, Object> ticker = this.extend(this.parseTicker(rawTicker, market), parameters);
            (results).add(ticker);
        }
        return this.filterByArrayTickers(results, "symbol", this.marketSymbols(symbols, null, true, false, false));
    }

    public List<Object> parseDepositAddresses(List<Object> addresses, List<String> codes, Boolean indexed, Map<String, Object> parameters) {
        if (indexed == null) { indexed = true; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (addresses).size()); i++) {
            Map<String, Object> address = this.extend(this.parseDepositAddress(this.safeDict(addresses, i, new HashMap<String, Object>()), (Map<String, Object>) null), parameters);
            if ((((((codes) == null))) || ((this.inArray(this.safeString(address, "currency"), codes))))) {
                (result).add(address);
            }
        }
        if (Boolean.TRUE.equals(indexed)) {
            result = (List<Object>) (Object) (this.toArray(this.filterByArray(result, "currency", null, indexed)));
        }
        return result;
    }

    public List<Object> parseBorrowInterests(Object response, Map<String, Object> market) {
        List<Object> interests = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            Map<String, Object> row = this.safeDict(response, i, new HashMap<String, Object>());
            (interests).add(this.parseBorrowInterest(row, market));
        }
        return interests;
    }

    public Map<String, Object> parseBorrowRate(Object info, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseBorrowRate() is not supported yet"));
    }

    public Object parseBorrowRateHistory(List<Object> response, String code, Long since, Long limit) {
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (response).size()); i++) {
            (result).add(this.parseBorrowRate(this.safeDict(response, i, (Map<String, Object>) null), (Map<String, Object>) null));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        return this.filterByCurrencySinceLimit(sorted, code, since, limit, false);
    }

    public Map<String, Object> parseIsolatedBorrowRates(Object info) {
        Map<String, Object> result = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (info)).size()); i++) {
            Map<String, Object> item = this.safeDict(info, i, new HashMap<String, Object>());
            Object borrowRate = this.parseIsolatedBorrowRate(item, (Map<String, Object>) null);
            String symbol = this.safeString(borrowRate, "symbol");
            (result).put(symbol, borrowRate);
        }
        return result;
    }

    public List<Object> parseFundingRateHistories(Object response, Map<String, Object> market, Long since, Long limit) {
        List<Object> rates = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            (rates).add(this.parseFundingRateHistory((Map<String, Object>) (((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i))), market));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(rates, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public String safeSymbol(Object marketId, Map<String, Object> market, String delimiter, String marketType) {
        Map<String, Object> marketResolved = this.safeMarket((String) (marketId), market, delimiter, marketType);
        return (String) (((marketResolved) == null ? null : (marketResolved).get("symbol")));
    }

    public Map<String, Object> parseFundingRate(Map<String, Object> contract, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseFundingRate() is not supported yet"));
    }

    public Object parseFundingRates(Object response, List<String> symbols) {
        Map<String, Object> fundingRates = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            Map<String, Object> parsed = this.parseFundingRate(this.safeDict(response, i, new HashMap<String, Object>()), (Map<String, Object>) null);
            String symbol = (String) (((parsed) == null ? null : (parsed).get("symbol")));
            if (((symbol) != null)) {
                (fundingRates).put(symbol, parsed);
            }
        }
        return this.indexBy(this.filterByArray(fundingRates, "symbol", symbols, false), "symbol");
    }

    public Map<String, Object> parseLongShortRatio(Map<String, Object> info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseLongShortRatio() is not supported yet"));
    }

    public List<Object> parseLongShortRatioHistory(Object response, Map<String, Object> market, Long since, Long limit) {
        List<Object> rates = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            (rates).add(this.parseLongShortRatio(this.extend(new HashMap<String, Object>(), ((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i))), market));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(rates, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Object handleTriggerPricesAndParams(String symbol, Map<String, Object> parameters, Boolean omitParams) {
        if (omitParams == null) { omitParams = true; }
        //
        Double triggerPrice = this.safeNumber2(parameters, "triggerPrice", "stopPrice", null);
        String triggerPriceStr = null;
        Double stopLossPrice = this.safeNumber(parameters, "stopLossPrice", null);
        String stopLossPriceStr = null;
        Double takeProfitPrice = this.safeNumber(parameters, "takeProfitPrice", null);
        String takeProfitPriceStr = null;
        //
        List<String> keysToOmit = (List<String>) (Object) (new ArrayList<Object>());
        if (((triggerPrice) != null)) {
            if (Boolean.TRUE.equals(omitParams)) {
                (keysToOmit).add("triggerPrice");
                (keysToOmit).add("stopPrice");
            }
            triggerPriceStr = this.priceToPrecision(symbol, triggerPrice);
        }
        if (((stopLossPrice) != null)) {
            if (Boolean.TRUE.equals(omitParams)) {
                (keysToOmit).add("stopLossPrice");
            }
            stopLossPriceStr = this.priceToPrecision(symbol, stopLossPrice);
        }
        if (((takeProfitPrice) != null)) {
            if (Boolean.TRUE.equals(omitParams)) {
                (keysToOmit).add("takeProfitPrice");
            }
            takeProfitPriceStr = this.priceToPrecision(symbol, takeProfitPrice);
        }
        Long keysToOmitLength = Long.valueOf((long) (keysToOmit).size());
        Map<String, Object> paramsOmitted = (((((keysToOmitLength) != null && ((keysToOmitLength).longValue() > (0L))))) ? (this.omit(parameters, keysToOmit)) : (parameters));
        return new ArrayList<Object>(Arrays.asList(triggerPriceStr, stopLossPriceStr, takeProfitPriceStr, paramsOmitted));
    }

    public Object handleTriggerDirectionAndParams(Map<String, Object> parameters, String exchangeSpecificKey, Boolean allowEmpty) {
        if (allowEmpty == null) { allowEmpty = false; }
        /**
         * @ignore
         * @method
         * @returns {[string, object]} the trigger-direction value and omited params
         */
        String triggerDirection = this.safeString(parameters, "triggerDirection");
        Boolean exchangeSpecificDefined = (((((exchangeSpecificKey) != null))) && ((((parameters) != null && (parameters).containsKey(exchangeSpecificKey)))));
        Map<String, Object> paramsOmitted = (((((triggerDirection) != null))) ? (this.omit(parameters, "triggerDirection")) : (parameters));
        // throw exception if:
        // A) if provided value is not unified (support old "up/down" strings too)
        // B) if exchange specific "trigger direction key" (eg. "stopPriceSide") was not provided
        if (((((!(this.inArray(triggerDirection, new ArrayList<String>(Arrays.asList("ascending", "descending", "up", "down", "above", "below"))))) && (!(Boolean.TRUE.equals(exchangeSpecificDefined))))) && (!(Boolean.TRUE.equals(allowEmpty))))) {
            throw new ArgumentsRequired((this.id + " createOrder() : trigger orders require params[\"triggerDirection\"] to be either \"ascending\" or \"descending\""));
        }
        // if old format was provided, overwrite to new
        if (((java.util.Objects.equals(triggerDirection, "up")) || (java.util.Objects.equals(triggerDirection, "above")))) {
            triggerDirection = "ascending";
        } else if (((java.util.Objects.equals(triggerDirection, "down")) || (java.util.Objects.equals(triggerDirection, "below")))) {
            triggerDirection = "descending";
        }
        return new ArrayList<Object>(Arrays.asList(triggerDirection, paramsOmitted));
    }

    public Object handleTriggerAndParams(Map<String, Object> parameters) {
        Boolean isTrigger = this.safeBool2(parameters, "trigger", "stop", null);
        Map<String, Object> paramsOmitted = (((java.util.Objects.equals(isTrigger, true))) ? (this.omit(parameters, new ArrayList<String>(Arrays.asList("trigger", "stop")))) : (parameters));
        return new ArrayList<Object>(Arrays.asList(isTrigger, paramsOmitted));
    }

    public Object isTriggerOrder(Map<String, Object> parameters) {
        // for backwards compatibility
        return this.handleTriggerAndParams(parameters);
    }

    public Boolean isPostOnly(Object isMarketOrder, Object exchangeSpecificParam, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        Boolean postOnly = ((((Boolean.TRUE.equals(this.safeBool2(parameters, "postOnly", "post_only", false))) || (Boolean.TRUE.equals(timeInForcePostOnly)))) || (((exchangeSpecificParam) != null && !Boolean.FALSE.equals(exchangeSpecificParam) && !"".equals(exchangeSpecificParam))));
        if (Boolean.TRUE.equals(postOnly)) {
            if (((Boolean.TRUE.equals(ioc)) || (Boolean.TRUE.equals(fok)))) {
                throw new InvalidOrder(((this.id + " postOnly orders cannot have timeInForce equal to ") + timeInForce));
            } else if (((isMarketOrder) != null && !Boolean.FALSE.equals(isMarketOrder) && !"".equals(isMarketOrder))) {
                throw new InvalidOrder((this.id + " market orders cannot be postOnly"));
            } else {
                return true;
            }
        } else {
            return false;
        }
    }

    public CompletableFuture<LastPrices> fetchLastPrices(List<String> symbols, Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchLastPrices() is not supported yet")));
    }

    public CompletableFuture<TradingFees> fetchTradingFees(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingFees() is not supported yet")));
    }

    public CompletableFuture<TradingFees> fetchTradingFeesWs(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTradingFeesWs() is not supported yet")));
    }

    public CompletableFuture<Currencies> fetchConvertCurrencies(Map<String, Object> parameters) {
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchConvertCurrencies() is not supported yet")));
    }

    public Map<String, Object> parseOpenInterest(Object interest, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseOpenInterest () is not supported yet"));
    }

    public Object parseOpenInterests(List<Object> response, List<String> symbols) {
        Map<String, Object> result = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) (response).size()); i++) {
            Map<String, Object> parsed = this.parseOpenInterest(((response) == null || (i) < 0 || (i) >= (response).size() ? null : (response).get(i)), (Map<String, Object>) null);
            String symbol = this.safeString(parsed, "symbol");
            if (((symbol) != null)) {
                (result).put(symbol, parsed);
            }
        }
        return this.indexBy(this.filterByArray(result, "symbol", symbols, false), "symbol");
    }

    public List<Object> parseOpenInterestsHistory(List<Object> response, Map<String, Object> market, Long since, Long limit) {
        List<Object> interests = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (response).size()); i++) {
            (interests).add(this.parseOpenInterest(((response) == null || (i) < 0 || (i) >= (response).size() ? null : (response).get(i)), market));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(interests, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public CompletableFuture<FundingRate> fetchFundingRate(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchFundingRateCore(symbol, parameters));
    }

    private FundingRate fetchFundingRateCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchFundingRates"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchFundingRates")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            if (!(Boolean.TRUE.equals(((market) == null ? null : (market).get("contract"))))) {
                throw new BadSymbol((this.id + " fetchFundingRate() supports contract markets only"));
            }
            Map<String, Object> rates = (Map<String, Object>) (Object) ((this.fetchFundingRates(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> rate = this.safeDict(rates, symbolResolved, (Map<String, Object>) null);
            if (((rate) == null)) {
                throw new NullResponse(((this.id + " fetchFundingRate () returned no data for ") + symbolResolved));
            } else {
                return new FundingRate(rate);
            }
        } else {
            throw new NotSupported((this.id + " fetchFundingRate () is not supported yet"));
        }
    }

    public CompletableFuture<FundingRate> fetchFundingInterval(String symbol, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchFundingIntervalCore(symbol, parameters));
    }

    private FundingRate fetchFundingIntervalCore(String symbol, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (((((((this.has) == null ? null : (this.has).get("fetchFundingIntervals"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchFundingIntervals")), false)))) {
            (this.loadMarkets(false, new HashMap<String, Object>())).join();
            Map<String, Object> market = this.market(symbol);
            String symbolResolved = (String) (((market) == null ? null : (market).get("symbol")));
            if (!(Boolean.TRUE.equals(((market) == null ? null : (market).get("contract"))))) {
                throw new BadSymbol((this.id + " fetchFundingInterval() supports contract markets only"));
            }
            Map<String, Object> rates = (Map<String, Object>) (Object) ((this.fetchFundingIntervals(new ArrayList<String>(Arrays.asList(symbolResolved)), parameters)).join());
            Map<String, Object> rate = this.safeDict(rates, symbolResolved, (Map<String, Object>) null);
            if (((rate) == null)) {
                throw new NullResponse(((this.id + " fetchFundingInterval() returned no data for ") + symbolResolved));
            } else {
                return new FundingRate(rate);
            }
        } else {
            throw new NotSupported((this.id + " fetchFundingInterval() is not supported yet"));
        }
    }

    public CompletableFuture<List<OHLCV>> fetchMarkOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchMarkOHLCVCore(symbol, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchMarkOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((((((this.has) == null ? null : (this.has).get("fetchMarkOHLCV"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchMarkOHLCV")), false)))) {
            Map<String, Object> request = new HashMap<String, Object>();
            request.put("price", "mark");
            return (this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, parameters))).join();
        } else {
            throw new NotSupported((this.id + " fetchMarkOHLCV () is not supported yet"));
        }
    }

    public CompletableFuture<List<OHLCV>> fetchIndexOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchIndexOHLCVCore(symbol, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchIndexOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((((((this.has) == null ? null : (this.has).get("fetchIndexOHLCV"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchIndexOHLCV")), false)))) {
            Map<String, Object> request = new HashMap<String, Object>();
            request.put("price", "index");
            return (this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, parameters))).join();
        } else {
            throw new NotSupported((this.id + " fetchIndexOHLCV () is not supported yet"));
        }
    }

    public CompletableFuture<List<OHLCV>> fetchPremiumIndexOHLCV(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchPremiumIndexOHLCVCore(symbol, timeframe, since, limit, parameters));
    }

    private List<OHLCV> fetchPremiumIndexOHLCVCore(String symbol, String timeframe, Long since, Long limit, Map<String, Object> parameters) {
        if (timeframe == null) { timeframe = "1m"; }
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((((((this.has) == null ? null : (this.has).get("fetchPremiumIndexOHLCV"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchPremiumIndexOHLCV")), false)))) {
            Map<String, Object> request = new HashMap<String, Object>();
            request.put("price", "premiumIndex");
            return (this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, parameters))).join();
        } else {
            throw new NotSupported((this.id + " fetchPremiumIndexOHLCV () is not supported yet"));
        }
    }

    public String handleTimeInForce(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        /**
         * @ignore
         * @method
         * Must add timeInForce to this.options to use this method
         * @returns {string} returns the exchange specific value for timeInForce
         */
        String timeInForce = this.safeStringUpper(parameters, "timeInForce");
        if (((timeInForce) != null)) {
            String exchangeValue = this.safeString(((this.options) == null ? null : (this.options).get("timeInForce")), timeInForce);
            if (((exchangeValue) == null)) {
                throw new ExchangeError((((this.id + " does not support timeInForce \"") + timeInForce) + "\""));
            }
            return exchangeValue;
        }
        return null;
    }

    public String convertTypeToAccount(Object account) {
        /**
         * @ignore
         * @method
         * Must add accountsByType to this.options to use this method
         * @param {string} account key for account name in this.options['accountsByType']
         * @returns the exchange specific account name or the isolated margin id for transfers
         */
        Map<String, Object> accountsByType = this.safeDict(this.options, "accountsByType", new HashMap<String, Object>());
        String lowercaseAccount = ((String) (account)).toLowerCase();
        if (((accountsByType) != null && (accountsByType).containsKey(lowercaseAccount))) {
            return this.safeString(accountsByType, lowercaseAccount, account);
        }
        Map<String, Object> markets = this.markets;
        Map<String, Object> marketsById = this.markets_by_id;
        if (((((((((markets) != null))) && ((((markets) != null && (markets).containsKey(account))))))) || (((((((marketsById) != null))) && ((((marketsById) != null && (marketsById).containsKey(account))))))))) {
            Map<String, Object> market = this.market(account);
            return this.safeString(market, "id", account);
        } else {
            return (String) (account);
        }
    }

    public void checkRequiredArgument(Object methodName, Object argument, Object argumentName, Object options) {
        if (options == null) { options = new ArrayList<Object>(); }
        /**
         * @ignore
         * @method
         * @param {string} methodName the name of the method that the argument is being checked for
         * @param {string} argument the argument's actual value provided
         * @param {string} argumentName the name of the argument being checked (for logging purposes)
         * @param {string[]} options a list of options that the argument can be
         * @returns {undefined}
         */
        Long optionsLength = Long.valueOf((long) ((List<?>) (options)).size());
        if ((((((argument) == null))) || (((((((optionsLength) != null && ((optionsLength).longValue() > (0L))))) && ((!((this.inArray(argument, options)))))))))) {
            String messageOptions = ((List<?>) (options)).stream().map(x -> x == null ? "" : String.valueOf(x)).collect(Collectors.joining(", "));
            String message = (((((this.id + " ") + methodName) + "() requires a ") + argumentName) + " argument");
            if (!java.util.Objects.equals(messageOptions, "")) {
                message = (message + (((", one of " + "(") + messageOptions) + ")"));
            }
            throw new ArgumentsRequired(message);
        }
    }

    public void checkRequiredMarginArgument(Object methodName, String symbol, Object marginMode) {
        /**
         * @ignore
         * @method
         * @param {string} symbol unified symbol of the market
         * @param {string} methodName name of the method that requires a symbol
         * @param {string} marginMode is either 'isolated' or 'cross'
         */
        if ((((java.util.Objects.equals(marginMode, "isolated"))) && ((((symbol) == null))))) {
            throw new ArgumentsRequired((((this.id + " ") + methodName) + "() requires a symbol argument for isolated margin"));
        } else if ((((java.util.Objects.equals(marginMode, "cross"))) && ((((symbol) != null))))) {
            throw new ArgumentsRequired((((this.id + " ") + methodName) + "() cannot have a symbol argument for cross margin"));
        }
    }

    public Map<String, Object> parseDepositWithdrawFees(Object response, List<String> codes, String currencyIdKey) {
        /**
         * @ignore
         * @method
         * @param {object[]|object} response unparsed response from the exchange
         * @param {string[]|undefined} codes the unified currency codes to fetch transactions fees for, returns all currencies when undefined
         * @param {str} currencyIdKey *should only be undefined when response is a dictionary* the object key that corresponds to the currency id
         * @returns {object} objects with withdraw and deposit fees, indexed by currency codes
         */
        Map<String, Object> depositWithdrawFees = new HashMap<String, Object>();
        if (((response) instanceof List)) {
            List<Object> feeRows = (List<Object>) (Object) (response);
            for (int i = 0; i < (int) ((long) (feeRows).size()); i++) {
                Object dictionary = ((feeRows) == null || (i) < 0 || (i) >= (feeRows).size() ? null : (feeRows).get(i));
                String currencyId = null;
                if (((currencyIdKey) != null)) {
                    currencyId = this.safeString(dictionary, currencyIdKey);
                }
                Map<String, Object> currency = this.safeCurrency(currencyId, (Map<String, Object>) null);
                String code = this.safeString(currency, "code");
                if ((((((codes) == null))) || ((this.inArray(code, codes))))) {
                    (depositWithdrawFees).put(code, this.parseDepositWithdrawFee(dictionary, currency));
                }
            }
            return depositWithdrawFees;
        }
        Map<String, Object> dictResponse = this.extend(new HashMap<String, Object>(), response);
        List<String> keys = new ArrayList<String>((dictResponse).keySet());
        for (int i2 = 0; i2 < (int) ((long) (keys).size()); i2++) {
            String currencyId2 = ((keys) == null || (i2) < 0 || (i2) >= (keys).size() ? null : (keys).get(i2));
            Map<String, Object> currency2 = this.safeCurrency(currencyId2, (Map<String, Object>) null);
            String code2 = this.safeString(currency2, "code");
            if ((((((codes) == null))) || ((this.inArray(code2, codes))))) {
                (depositWithdrawFees).put(code2, this.parseDepositWithdrawFee(((dictResponse) == null ? null : (dictResponse).get(currencyId2)), currency2));
            }
        }
        return depositWithdrawFees;
    }

    public Map<String, Object> parseDepositWithdrawFee(Object fee, Map<String, Object> currency) {
        throw new NotSupported((this.id + " parseDepositWithdrawFee() is not supported yet"));
    }

    public Object depositWithdrawFee(Object info) {
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("info", info);
        Map<String, Object> _m1 = new HashMap<String, Object>();
        _m1.put("fee", null);
        _m1.put("percentage", null);
        _m0.put("withdraw", _m1);
        Map<String, Object> _m2 = new HashMap<String, Object>();
        _m2.put("fee", null);
        _m2.put("percentage", null);
        _m0.put("deposit", _m2);
        _m0.put("networks", new HashMap<String, Object>());
        return _m0;
    }

    public Map<String, Object> assignDefaultDepositWithdrawFees(Map<String, Object> fee, Map<String, Object> currency) {
        /**
         * @ignore
         * @method
         * @description Takes a depositWithdrawFee structure and assigns the default values for withdraw and deposit
         * @param {object} fee A deposit withdraw fee structure
         * @param {object} currency A currency structure, the response from this.currency ()
         * @returns {object} A deposit withdraw fee structure
         */
        Map<String, Object> feeDict = this.extend(new HashMap<String, Object>(), fee);
        Map<String, Object> feeNetworks = this.extend(new HashMap<String, Object>(), ((feeDict) == null ? null : (feeDict).get("networks")));
        List<String> networkKeys = new ArrayList<String>((feeNetworks).keySet());
        Long numNetworks = Long.valueOf((long) (networkKeys).size());
        String currencyCode = this.safeString(currency, "code");
        for (int i = 0; i < java.util.Objects.requireNonNullElse(numNetworks, 0L).intValue(); i++) {
            String network = ((networkKeys) == null || (i) < 0 || (i) >= (networkKeys).size() ? null : (networkKeys).get(i));
            if ((((java.util.Objects.equals(numNetworks, 1L))) || ((java.util.Objects.equals(network, currencyCode))))) {
                Map<String, Object> networkFee = this.safeDict(feeNetworks, network, new HashMap<String, Object>());
                (fee).put("withdraw", ((networkFee) == null ? null : (networkFee).get("withdraw")));
                (fee).put("deposit", ((networkFee) == null ? null : (networkFee).get("deposit")));
            }
        }
        return fee;
    }

    public Map<String, Object> parseIncome(Map<String, Object> info, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseIncome () is not supported yet"));
    }

    public List<Object> parseIncomes(Object incomes, Map<String, Object> market, Long since, Long limit) {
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
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (incomes)).size()); i++) {
            (result).add(this.parseIncome(this.extend(new HashMap<String, Object>(), ((incomes) == null || (i) < 0 || (i) >= ((List<?>) (incomes)).size() ? null : ((List<?>) (incomes)).get(i))), market));
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Map<String, Object> getMarketFromSymbols(Object symbols) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols (first element selects the market)
         * @returns {MarketInterface|undefined} market structure for the first symbol, or undefined if symbols is undefined
         * Overloads: non-null `string[]` input yields `MarketInterface`; optional input yields `Market`.
         */
        if (((symbols) == null)) {
            return (Map<String, Object>) null;
        }
        String firstMarket = this.safeString(symbols, 0L);
        if (((firstMarket) == null)) {
            // an empty symbols list must behave like an undefined one,
            // this.market (undefined) would throw an unreadable error
            return (Map<String, Object>) null;
        }
        Map<String, Object> market = this.market(firstMarket);
        return market;
    }

    public Object parseWsOHLCVs(Object ohlcvs, Map<String, Object> market, String timeframe, Long since, Long limit) {
        if (timeframe == null) { timeframe = "1m"; }
        List<Object> results = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (ohlcvs)).size()); i++) {
            (results).add(this.parseWsOHLCV(((ohlcvs) == null || (i) < 0 || (i) >= ((List<?>) (ohlcvs)).size() ? null : ((List<?>) (ohlcvs)).get(i)), market));
        }
        return results;
    }

    public CompletableFuture<List<Transaction>> fetchTransactions(String code, Long since, Long limit, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.fetchTransactionsCore(code, since, limit, parameters));
    }

    private List<Transaction> fetchTransactionsCore(String code, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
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
        if (((((((this.has) == null ? null : (this.has).get("fetchDepositsWithdrawals"))) != null)) && (!java.util.Objects.equals(((this.has) == null ? null : (this.has).get("fetchDepositsWithdrawals")), false)))) {
            return (this.fetchDepositsWithdrawals(code, since, limit, parameters)).join();
        } else {
            throw new NotSupported((this.id + " fetchTransactions () is not supported yet"));
        }
    }

    public List<Object> filterByArrayPositions(Object objects, String key, Object values) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of positions
         */
        return (List<Object>) (Object) (this.toArray(this.filterByArray(objects, key, values, false)));
    }

    public Map<String, Object> filterByArrayTickers(Object objects, String key, Object values) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a dictionary of tickers
         */
        return this.indexBy(this.filterByArray(objects, key, values, false), key);
    }

    public Object filterByArrayADLRanks(Object objects, String key, List<String> values) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of ADL Ranks
         */
        return (List<Object>) (Object) (this.toArray(this.filterByArray(objects, key, values, false)));
    }

    public Map<String, Object> createOHLCVObject(Object symbol, Object timeframe, Object data) {
        Map<String, Object> res = new HashMap<String, Object>();
        Map<String, Object> inner = new HashMap<String, Object>();
        (inner).put(String.valueOf(timeframe), data);
        (res).put(String.valueOf(symbol), inner);
        return res;
    }

    public Object handleMaxEntriesPerRequestAndParams(Object method, Long maxEntriesPerRequest, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        // the option wins, then the argument, then 1000; the default goes through the integer reader so every port gets an integer
        Long maxEntriesPerRequestDefault = (((((maxEntriesPerRequest) == null))) ? (Long.valueOf(1000L)) : (maxEntriesPerRequest));
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "maxEntriesPerRequest", maxEntriesPerRequestDefault));
        Long maxEntriesPerRequestResolved = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        return new ArrayList<Object>(Arrays.asList(maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest));
    }

    public CompletableFuture<Object> fetchPaginatedCallDynamic(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, Long maxEntriesPerRequest, Boolean removeRepeated) {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallDynamicCore(method, methodEndpoint, symbol, since, limit, parameters, maxEntriesPerRequest, removeRepeated));
    }

    private Object fetchPaginatedCallDynamicCore(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, Long maxEntriesPerRequest, Boolean removeRepeated) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        if (removeRepeated == null) { removeRepeated = true; }
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", 10L));
        Long maxCallsPaginationCalls = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        List<?> _arr1 = (List<?>) (this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", 3L));
        Long maxRetriesOption = (((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0))) == null ? null : Long.valueOf(((Number) ((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0)))).longValue()));
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) (Object) ((_arr1 == null || 1 >= _arr1.size() ? null : _arr1.get(1)));
        Pair<Boolean, Map<String, Object>> _arr2 = this.handleOptionBoolAndParams(paramsMaxRetries, method, "removeRepeated", removeRepeated);
        Boolean removeRepeatedOption = _arr2.first();
        Map<String, Object> paramsRemoveRepeated = _arr2.second();
        Pair<String, Map<String, Object>> _arr3 = this.handleOptionStringAndParams(paramsRemoveRepeated, method, "paginationDirection", "backward");
        String paginationDirection = _arr3.first();
        Map<String, Object> paramsPaginationDirection = _arr3.second();
        Long paginationTimestamp = null;
        List<Object> result = new ArrayList<Object>();
        Long errors = 0L;
        Long until = this.safeIntegerN(paramsPaginationDirection, new ArrayList<String>(Arrays.asList("until", "untill", "till")));
        List<?> _arr4 = (List<?>) (this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationDirection));
        Long maxEntriesPerRequestOption = (((_arr4 == null || 0 >= _arr4.size() ? null : _arr4.get(0))) == null ? null : Long.valueOf(((Number) ((_arr4 == null || 0 >= _arr4.size() ? null : _arr4.get(0)))).longValue()));
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) (Object) ((_arr4 == null || 1 >= _arr4.size() ? null : _arr4.get(1)));
        if ((java.util.Objects.equals(paginationDirection, "forward"))) {
            if (((since) == null)) {
                throw new ArgumentsRequired((this.id + " pagination requires a since argument when paginationDirection set to forward"));
            }
            paginationTimestamp = since;
        }
        Boolean shouldBreak = false;
        for (int i = 0; i < java.util.Objects.requireNonNullElse(maxCallsPaginationCalls, 0L).intValue(); i++) {
            try {
                if (java.util.Objects.equals(paginationDirection, "backward")) {
                    // do it backwards, starting from the last
                    // UNTIL filtering is required in order to work
                    if (((paginationTimestamp) != null)) {
                        (paramsMaxEntriesPerRequest).put("until", (java.util.Objects.requireNonNullElse(paginationTimestamp, 0L).longValue() - 1L));
                    }
                    List<Object> response = (List<Object>) (Object) ((methodEndpoint.call(symbol, null, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join());
                    Long responseLength = Long.valueOf((long) (response).size());
                    if (this.verbose) {
                        String backwardMessage = ((((("Dynamic pagination call " + String.valueOf((((long) (i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength));
                        if (((paginationTimestamp) != null)) {
                            backwardMessage = (backwardMessage + (" timestamp " + this.numberToString(paginationTimestamp)));
                        }
                        this.log(backwardMessage);
                    }
                    if (java.util.Objects.equals(responseLength, 0L)) {
                        shouldBreak = true;
                        break;
                    }
                    errors = 0L;
                    result = this.arrayConcat(result, response);
                    Map<String, Object> firstElement = this.safeDict(response, 0L, (Map<String, Object>) null);
                    paginationTimestamp = this.safeInteger2(firstElement, "timestamp", 0L);
                    if (((paginationTimestamp) == null)) {
                        shouldBreak = true;
                        break;
                    }
                    if ((((((since) != null))) && ((((paginationTimestamp) != null && (since) != null && ((paginationTimestamp).longValue() <= (since).longValue())))))) {
                        shouldBreak = true;
                        break;
                    }
                } else {
                    // do it forwards, starting from the since
                    List<Object> forwardResponse = (List<Object>) (Object) ((methodEndpoint.call(symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join());
                    Long responseLength2 = Long.valueOf((long) (forwardResponse).size());
                    if (this.verbose) {
                        String forwardMessage = ((((("Dynamic pagination call " + String.valueOf((((long) (i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength2));
                        if (((paginationTimestamp) != null)) {
                            forwardMessage = (forwardMessage + (" timestamp " + this.numberToString(paginationTimestamp)));
                        }
                        this.log(forwardMessage);
                    }
                    if (java.util.Objects.equals(responseLength2, 0L)) {
                        shouldBreak = true;
                        break;
                    }
                    errors = 0L;
                    result = this.arrayConcat(result, forwardResponse);
                    Map<String, Object> last = this.safeDict(forwardResponse, (java.util.Objects.requireNonNullElse(responseLength2, 0L).longValue() - 1L), (Map<String, Object>) null);
                    Long lastTimestamp = this.safeInteger(last, "timestamp", 0L);
                    if (((lastTimestamp) == null)) {
                        shouldBreak = true;
                        break;
                    }
                    Long nextPaginationTimestamp = Long.valueOf((java.util.Objects.requireNonNullElse(lastTimestamp, 0L).longValue() + 1L));
                    paginationTimestamp = nextPaginationTimestamp;
                    if ((((((until) != null))) && ((((nextPaginationTimestamp) != null && (until) != null && ((nextPaginationTimestamp).longValue() >= (until).longValue())))))) {
                        shouldBreak = true;
                        break;
                    }
                }
            } catch (Throwable _ex5) {
                Throwable e = (_ex5 instanceof java.util.concurrent.CompletionException && _ex5.getCause() != null) ? _ex5.getCause() : _ex5;
                errors = Long.valueOf((java.util.Objects.requireNonNullElse(errors, 0L).longValue() + 1L));
                if (((errors) != null && (maxRetriesOption) != null && ((errors).longValue() > (maxRetriesOption).longValue()))) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak)) {
                break;
            }
        }
        List<Object> uniqueResults = result;
        if (Boolean.TRUE.equals(removeRepeatedOption)) {
            uniqueResults = this.removeRepeatedElementsFromArray(result, true);
        }
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV"))) ? (0L) : ("timestamp"));
        List<Object> sortedRes = (List<Object>) (Object) (this.sortBy(uniqueResults, key));
        return this.filterBySinceLimit(sortedRes, since, limit, key, false);
    }

    public CompletableFuture<Object> safeDeterministicCall(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.safeDeterministicCallCore(method, methodEndpoint, methodTimeframeEndpoint, symbol, since, limit, timeframe, parameters));
    }

    private Object safeDeterministicCallCore(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Long maxRetries = 3L;
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "maxRetries", maxRetries));
        Long maxRetriesOption = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        Long errors = 0L;
        while (((errors) != null && (maxRetriesOption) != null && ((errors).longValue() <= (maxRetriesOption).longValue()))) {
            try {
                if ((((((((timeframe) != null)) && (!java.util.Objects.equals(timeframe, ""))))) && (!java.util.Objects.equals(method, "fetchFundingRateHistory")))) {
                    return (methodTimeframeEndpoint.call(symbol, timeframe, since, limit, paramsMaxRetries)).join();
                } else {
                    return (methodEndpoint.call(symbol, since, limit, paramsMaxRetries)).join();
                }
            } catch (Throwable _ex1) {
                Throwable e = (_ex1 instanceof java.util.concurrent.CompletionException && _ex1.getCause() != null) ? _ex1.getCause() : _ex1;
                if ((((Object) (e)) instanceof RateLimitExceeded)) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
                errors = Long.valueOf((java.util.Objects.requireNonNullElse(errors, 0L).longValue() + 1L));
                if (((errors) != null && (maxRetriesOption) != null && ((errors).longValue() > (maxRetriesOption).longValue()))) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
        }
        return new ArrayList<Object>();
    }

    public CompletableFuture<Object> fetchPaginatedCallDeterministic(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters, Long maxEntriesPerRequest) {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallDeterministicCore(method, methodEndpoint, methodTimeframeEndpoint, symbol, since, limit, timeframe, parameters, maxEntriesPerRequest));
    }

    private Object fetchPaginatedCallDeterministicCore(Object method, PagedEndpoint methodEndpoint, TimeframeEndpoint methodTimeframeEndpoint, String symbol, Long since, Long limit, String timeframe, Map<String, Object> parameters, Long maxEntriesPerRequest) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Long maxCalls = 10L;
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls));
        Long maxCallsPaginationCalls = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        Long maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        List<?> _arr1 = (List<?>) (this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationCalls));
        Long maxEntriesPerRequestOption = (((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0))) == null ? null : Long.valueOf(((Number) ((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0)))).longValue()));
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) (Object) ((_arr1 == null || 1 >= _arr1.size() ? null : _arr1.get(1)));
        // paginationDirection is only relevant to fetchPaginatedCallDynamic/Cursor; deterministic
        // pagination always walks forward internally, so strip it here to avoid leaking an
        // unrecognized param into the underlying exchange request (e.g. binance -1104 errors)
        Map<String, Object> paramsOmitted = this.omit(paramsMaxEntriesPerRequest, "paginationDirection");
        Long current = this.milliseconds();
        List<Object> tasks = new ArrayList<Object>();
        Long time = Long.valueOf(((long) (this.parseTimeframe(timeframe)) * 1000L));
        Number _num2 = (Number) (this.requireValue(maxEntriesPerRequestOption, "fetchPaginatedCallDeterministic() maxEntriesPerRequest is required"));
        Long maxEntriesPerRequestValue = ((_num2) == null ? null : Long.valueOf((_num2).longValue()));
        Long step = Long.valueOf((java.util.Objects.requireNonNullElse(time, 0L).longValue() * java.util.Objects.requireNonNullElse(this.parseToInt(maxEntriesPerRequestValue), 0L).longValue()));
        Long until = this.safeInteger2(paramsOmitted, "until", "till");
        Long firstSince = Long.valueOf(((java.util.Objects.requireNonNullElse(current, 0L).longValue() - ((java.util.Objects.requireNonNullElse(maxCallsLimit, 0L).longValue() * java.util.Objects.requireNonNullElse(step, 0L).longValue()))) - 1L));
        if (((since) != null)) {
            if (((until) != null)) {
                // the recent-window floor below would jump past a fully-historical [ since, until ]
                // range and return an empty result - requiredCalls is validated against maxCalls
                // further down, so anchoring at since directly is safe here,
                // see https://github.com/ccxt/ccxt/issues/26252
                firstSince = since;
            } else {
                firstSince = Long.valueOf(Math.max(java.util.Objects.requireNonNullElse(firstSince, 0L).longValue(), java.util.Objects.requireNonNullElse(since, 0L).longValue()));
            }
        } else {
            firstSince = Long.valueOf(Math.max(java.util.Objects.requireNonNullElse(firstSince, 0L).longValue(), 1241440531000L));
        }
        if (((until) != null)) {
            if (((since) == null)) {
                throw new ArgumentsRequired((this.id + " fetchPaginatedCallDeterministic() requires a since argument when until is set"));
            }
            Long requiredCalls = this.parseToInt((long) Math.ceil(((double) (((java.util.Objects.requireNonNullElse(until, 0L).longValue() - java.util.Objects.requireNonNullElse(since, 0L).longValue()))) / java.util.Objects.requireNonNullElse(step, 0L).doubleValue())));
            if (((requiredCalls) != null && (maxCallsLimit) != null && ((requiredCalls).longValue() > (maxCallsLimit).longValue()))) {
                throw new BadRequest(((((this.id + " the number of required calls is greater than the max number of calls allowed, either increase the paginationCalls or decrease the since-until gap. Current paginationCalls limit is ") + String.valueOf(maxCallsLimit)) + " required calls is ") + String.valueOf(requiredCalls)));
            }
        }
        // Measure each page from the same clock reading, overlapping adjacent pages by one millisecond.
        Long windowSize = Long.valueOf((java.util.Objects.requireNonNullElse(current, 0L).longValue() - java.util.Objects.requireNonNullElse(firstSince, 0L).longValue()));
        for (int i = 0; i < java.util.Objects.requireNonNullElse(maxCallsLimit, 0L).intValue(); i++) {
            Long pageOffset = Long.valueOf(((((long) (i) * ((java.util.Objects.requireNonNullElse(step, 0L).longValue() - 1L)))) - java.util.Objects.requireNonNullElse(windowSize, 0L).longValue()));
            Long currentSince = Long.valueOf((java.util.Objects.requireNonNullElse(pageOffset, 0L).longValue() + java.util.Objects.requireNonNullElse(current, 0L).longValue()));
            if ((((((until) != null))) && ((((currentSince) != null && (until) != null && ((currentSince).longValue() >= (until).longValue())))))) {
                break;
            }
            if (((currentSince) != null && (current) != null && ((currentSince).longValue() >= (current).longValue()))) {
                break;
            }
            (tasks).add(this.safeDeterministicCall(method, methodEndpoint, methodTimeframeEndpoint, symbol, currentSince, maxEntriesPerRequestValue, timeframe, paramsOmitted));
        }
        List<CompletableFuture<?>> _pf3 = (tasks).stream().map(_pi4 -> (_pi4 instanceof io.github.ccxt.ws.Future ? ((io.github.ccxt.ws.Future) _pi4).getFuture() : (CompletableFuture<?>) _pi4)).collect(Collectors.toList());
        List<Object> results = (CompletableFuture.allOf(_pf3.toArray(new CompletableFuture<?>[0])).thenApply(_pd5 -> (List<Object>) new ArrayList<Object>(_pf3.stream().<Object>map(CompletableFuture::join).collect(Collectors.toList())))).join();
        List<Object> result = new ArrayList<Object>();
        for (int i2 = 0; i2 < (int) ((long) (results).size()); i2++) {
            result = this.arrayConcat(result, ((results) == null || (i2) < 0 || (i2) >= (results).size() ? null : (results).get(i2)));
        }
        List<Object> uniqueResults = this.removeRepeatedElementsFromArray(result, true);
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV"))) ? (0L) : ("timestamp"));
        return this.filterBySinceLimit(uniqueResults, since, limit, key, false);
    }

    // the 'symbol' slot is forwarded to `this[method]` untouched and is only compared against
    // undefined here, so fetchPositions/fetchPositionsHistory legitimately pass a symbol list
    public <S> CompletableFuture<Object> fetchPaginatedCallCursor(Object method, CursorEndpoint<S> methodEndpoint, CursorTimeframeEndpoint<S> methodTimeframeEndpoint, CursorSymbolEndpoint<S> methodSymbolEndpoint, S symbol, Long since, Long limit, Map<String, Object> parameters, String cursorReceived, String cursorSent, Long cursorIncrement, Long maxEntriesPerRequest) {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallCursorCore(method, methodEndpoint, methodTimeframeEndpoint, methodSymbolEndpoint, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest));
    }

    private <S> Object fetchPaginatedCallCursorCore(Object method, CursorEndpoint<S> methodEndpoint, CursorTimeframeEndpoint<S> methodTimeframeEndpoint, CursorSymbolEndpoint<S> methodSymbolEndpoint, S symbol, Long since, Long limit, Map<String, Object> parameters, String cursorReceived, String cursorSent, Long cursorIncrement, Long maxEntriesPerRequest) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Long maxCalls = 10L;
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls));
        Long maxCallsPaginationCalls = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        Long maxRetries = 3L;
        List<?> _arr1 = (List<?>) (this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", maxRetries));
        Long maxRetriesOption = (((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0))) == null ? null : Long.valueOf(((Number) ((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0)))).longValue()));
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) (Object) ((_arr1 == null || 1 >= _arr1.size() ? null : _arr1.get(1)));
        List<?> _arr2 = (List<?>) (this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries));
        Long maxEntriesPerRequestOption = (((_arr2 == null || 0 >= _arr2.size() ? null : _arr2.get(0))) == null ? null : Long.valueOf(((Number) ((_arr2 == null || 0 >= _arr2.size() ? null : _arr2.get(0)))).longValue()));
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) (Object) ((_arr2 == null || 1 >= _arr2.size() ? null : _arr2.get(1)));
        Object cursorValue = null;
        Long errors = 0L;
        List<Object> result = new ArrayList<Object>();
        String timeframe = this.safeString(paramsMaxEntriesPerRequest, "timeframe");
        Map<String, Object> paramsOmitted = this.omit(paramsMaxEntriesPerRequest, "timeframe");
        Boolean shouldBreak = false;
        for (int i = 0; i < java.util.Objects.requireNonNullElse(maxCallsPaginationCalls, 0L).intValue(); i++) {
            try {
                if (((cursorValue) != null)) {
                    if (((cursorIncrement) != null)) {
                        cursorValue = this.sum(this.parseToInt(cursorValue), cursorIncrement);
                    }
                    (paramsOmitted).put(cursorSent, cursorValue);
                }
                List<Object> response = (List<Object>) null;
                if (java.util.Objects.equals(method, "fetchAccounts")) {
                    response = (List<Object>) (Object) ((this.fetchAccounts(paramsOmitted)).join());
                } else if (((java.util.Objects.equals(method, "getLeverageTiersPaginated")) || (java.util.Objects.equals(method, "fetchPositions")))) {
                    response = (List<Object>) (Object) ((methodSymbolEndpoint.call(symbol, paramsOmitted)).join());
                } else if (java.util.Objects.equals(method, "fetchOpenInterestHistory")) {
                    if (!(((Object) (symbol)) instanceof String)) {
                        // fetchOpenInterestHistory takes a single symbol, never a list
                        throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a symbol argument"));
                    }
                    if (((timeframe) == null)) {
                        throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a timeframe argument"));
                    }
                    response = (List<Object>) (Object) ((methodTimeframeEndpoint.call(symbol, timeframe, since, maxEntriesPerRequestOption, paramsOmitted)).join());
                } else {
                    response = (List<Object>) (Object) ((methodEndpoint.call(symbol, since, maxEntriesPerRequestOption, paramsOmitted)).join());
                }
                errors = 0L;
                if (((response) == null)) {
                    throw new NullResponse((this.id + " fetchPaginatedCallCursor() returned empty response"));
                }
                Long responseLength = Long.valueOf((long) (response).size());
                if (this.verbose) {
                    String cursorString = this.safeString(paramsOmitted, cursorSent, "");
                    String cursorMessage = ((((((("Cursor pagination call " + String.valueOf((((long) (i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength)) + " cursor ") + cursorString);
                    this.log(cursorMessage);
                }
                if (java.util.Objects.equals(responseLength, 0L)) {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
                Map<String, Object> last = this.safeDict(response, (java.util.Objects.requireNonNullElse(responseLength, 0L).longValue() - 1L), (Map<String, Object>) null);
                // cursorValue = this.safeValue (last['info'], cursorReceived);
                cursorValue = null;
                // guard instead of break: inside a try block go turns break into a panic that ends the whole iteration
                for (int j = 0; j < java.util.Objects.requireNonNullElse(responseLength, 0L).intValue(); j++) {
                    if (((cursorValue) == null)) {
                        Long index = Long.valueOf(((java.util.Objects.requireNonNullElse(responseLength, 0L).longValue() - (long) (j)) - 1L));
                        Map<String, Object> entry = this.safeDict(response, index, (Map<String, Object>) null);
                        Map<String, Object> info = this.safeDict(entry, "info", (Map<String, Object>) null);
                        if (((cursorReceived) != null)) {
                            cursorValue = this.safeValue(info, cursorReceived);
                        }
                    }
                }
                if (((cursorValue) == null)) {
                    shouldBreak = true;
                    break;
                }
                Long lastTimestamp = this.safeInteger(last, "timestamp");
                if (((since) == null)) {
                    throw new ArgumentsRequired((this.id + " fetchPaginatedCallCursor() requires a since argument"));
                }
                if (((((lastTimestamp) != null)) && (((lastTimestamp) != null && (since) != null && ((lastTimestamp).longValue() < (since).longValue()))))) {
                    shouldBreak = true;
                    break;
                }
            } catch (Throwable _ex3) {
                Throwable e = (_ex3 instanceof java.util.concurrent.CompletionException && _ex3.getCause() != null) ? _ex3.getCause() : _ex3;
                errors = Long.valueOf((java.util.Objects.requireNonNullElse(errors, 0L).longValue() + 1L));
                if (((errors) != null && (maxRetriesOption) != null && ((errors).longValue() > (maxRetriesOption).longValue()))) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak)) {
                break;
            }
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortCursorPaginatedResult(result));
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV"))) ? (0L) : ("timestamp"));
        return this.filterBySinceLimit(sorted, since, limit, key, false);
    }

    public CompletableFuture<Object> fetchPaginatedCallIncremental(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, String pageKey, Long maxEntriesPerRequest) {
        return BaseExchange.supplyAsync(() -> this.fetchPaginatedCallIncrementalCore(method, methodEndpoint, symbol, since, limit, parameters, pageKey, maxEntriesPerRequest));
    }

    private Object fetchPaginatedCallIncrementalCore(Object method, PagedEndpoint methodEndpoint, String symbol, Long since, Long limit, Map<String, Object> parameters, String pageKey, Long maxEntriesPerRequest) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        Long maxCalls = 10L;
        List<?> _arr0 = (List<?>) (this.handleOptionIntegerAndParams(parameters, (String) (method), "paginationCalls", maxCalls));
        Long maxCallsPaginationCalls = (((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0))) == null ? null : Long.valueOf(((Number) ((_arr0 == null || 0 >= _arr0.size() ? null : _arr0.get(0)))).longValue()));
        Map<String, Object> paramsPaginationCalls = (Map<String, Object>) (Object) ((_arr0 == null || 1 >= _arr0.size() ? null : _arr0.get(1)));
        Long maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        Long maxRetries = 3L;
        List<?> _arr1 = (List<?>) (this.handleOptionIntegerAndParams(paramsPaginationCalls, (String) (method), "maxRetries", maxRetries));
        Long maxRetriesOption = (((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0))) == null ? null : Long.valueOf(((Number) ((_arr1 == null || 0 >= _arr1.size() ? null : _arr1.get(0)))).longValue()));
        Map<String, Object> paramsMaxRetries = (Map<String, Object>) (Object) ((_arr1 == null || 1 >= _arr1.size() ? null : _arr1.get(1)));
        List<?> _arr2 = (List<?>) (this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries));
        Long maxEntriesPerRequestOption = (((_arr2 == null || 0 >= _arr2.size() ? null : _arr2.get(0))) == null ? null : Long.valueOf(((Number) ((_arr2 == null || 0 >= _arr2.size() ? null : _arr2.get(0)))).longValue()));
        Map<String, Object> paramsMaxEntriesPerRequest = (Map<String, Object>) (Object) ((_arr2 == null || 1 >= _arr2.size() ? null : _arr2.get(1)));
        Long errors = 0L;
        List<Object> result = new ArrayList<Object>();
        Boolean shouldBreak = false;
        for (int i = 0; i < java.util.Objects.requireNonNullElse(maxCallsLimit, 0L).intValue(); i++) {
            try {
                (paramsMaxEntriesPerRequest).put(pageKey, ((long) (i) + 1L));
                List<Object> response = (List<Object>) (Object) ((methodEndpoint.call(symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest)).join());
                errors = 0L;
                Long responseLength = Long.valueOf((long) (response).size());
                if (this.verbose) {
                    String incrementalMessage = ((((("Incremental pagination call " + String.valueOf((((long) (i) + 1L)))) + " method ") + method) + " response length ") + String.valueOf(responseLength));
                    this.log(incrementalMessage);
                }
                if (java.util.Objects.equals(responseLength, 0L)) {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
            } catch (Throwable _ex3) {
                Throwable e = (_ex3 instanceof java.util.concurrent.CompletionException && _ex3.getCause() != null) ? _ex3.getCause() : _ex3;
                errors = Long.valueOf((java.util.Objects.requireNonNullElse(errors, 0L).longValue() + 1L));
                if (((errors) != null && (maxRetriesOption) != null && ((errors).longValue() > (maxRetriesOption).longValue()))) {
                    throw (e instanceof RuntimeException ? (RuntimeException) (e) : new RuntimeException((Throwable) (e)));
                }
            }
            if (Boolean.TRUE.equals(shouldBreak)) {
                break;
            }
        }
        Object key = (((java.util.Objects.equals(method, "fetchOHLCV"))) ? (0L) : ("timestamp"));
        return this.filterBySinceLimit(this.sortCursorPaginatedResult(result), since, limit, key, false);
    }

    public Object sortCursorPaginatedResult(List<Object> result) {
        Map<String, Object> first = this.safeDict(result, 0L, (Map<String, Object>) null);
        if (((first) != null)) {
            if (((first) != null && (first).containsKey("timestamp"))) {
                return this.sortBy(result, "timestamp", true);
            }
            if (((first) != null && (first).containsKey("id"))) {
                return this.sortBy(result, "id", true);
            }
        }
        return result;
    }

    public List<Object> removeRepeatedElementsFromArray(List<Object> input, Boolean fallbackToTimestamp) {
        if (fallbackToTimestamp == null) { fallbackToTimestamp = true; }
        Map<String, Object> uniqueDic = new HashMap<String, Object>();
        List<Object> uniqueResult = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) (input).size()); i++) {
            Object entry = ((input) == null || (i) < 0 || (i) >= (input).size() ? null : (input).get(i));
            String uniqValue = this.safeString(entry, "id");
            if (Boolean.TRUE.equals(fallbackToTimestamp)) {
                uniqValue = this.safeStringN(entry, new ArrayList<Object>(Arrays.asList("id", "timestamp", 0L)));
            }
            if (((((uniqValue) != null)) && (!((((uniqueDic) != null && (uniqueDic).containsKey(uniqValue))))))) {
                (uniqueDic).put(uniqValue, 1L);
                (uniqueResult).add(entry);
            }
        }
        Long valuesLength = Long.valueOf((long) (uniqueResult).size());
        if (((valuesLength) != null && ((valuesLength).longValue() > (0L)))) {
            return uniqueResult;
        }
        return input;
    }

    public Object removeRepeatedTradesFromArray(Object input) {
        Map<String, Object> uniqueResult = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (input)).size()); i++) {
            Object entry = ((input) == null || (i) < 0 || (i) >= ((List<?>) (input)).size() ? null : ((List<?>) (input)).get(i));
            // safeString treats an empty id as missing, so '' marks an absent id
            String id = this.safeString(entry, "id", "");
            if (java.util.Objects.equals(id, "")) {
                String price = this.safeString(entry, "price", "");
                String amount = this.safeString(entry, "amount", "");
                String timestamp = this.safeString(entry, "timestamp");
                String side = this.safeString(entry, "side", "");
                // unique trade identifier
                if (((timestamp) == null)) {
                    throw new ExchangeError((this.id + " removeRepeatedTradesFromArray() missing timestamp"));
                }
                // optional parts are empty when absent, separators keep positions distinct
                id = (((("t_" + String.valueOf(timestamp)) + "_") + side) + "_");
                id = (id + (((price + "_") + amount)));
            }
            if (!((((uniqueResult) != null && (uniqueResult).containsKey(id))))) {
                (uniqueResult).put(id, entry);
            }
        }
        List<Object> values = new ArrayList<Object>((uniqueResult).values());
        return values;
    }

    public Map<String, Object> removeKeysFromDict(Map<String, Object> dict, Object removeKeys) {
        List<String> keys = new ArrayList<String>((dict).keySet());
        Map<String, Object> newDict = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) (keys).size()); i++) {
            String key = ((keys) == null || (i) < 0 || (i) >= (keys).size() ? null : (keys).get(i));
            if (!(this.inArray(key, removeKeys))) {
                (newDict).put(key, ((dict) == null ? null : (dict).get(key)));
            }
        }
        return newDict;
    }

    public Map<String, Object> safeOpenInterest(Object interest, Map<String, Object> market) {
        String symbol = this.safeString(interest, "symbol");
        if (((symbol) == null)) {
            symbol = this.safeString(market, "symbol");
        }
        Map<String, Object> _m0 = new HashMap<String, Object>();
        _m0.put("symbol", symbol);
        _m0.put("baseVolume", this.safeNumber(interest, "baseVolume", null));
        _m0.put("quoteVolume", this.safeNumber(interest, "quoteVolume", null));
        _m0.put("openInterestAmount", this.safeNumber(interest, "openInterestAmount", null));
        _m0.put("openInterestValue", this.safeNumber(interest, "openInterestValue", null));
        _m0.put("timestamp", this.safeInteger(interest, "timestamp"));
        _m0.put("datetime", this.safeString(interest, "datetime"));
        _m0.put("info", this.safeValue(interest, "info"));
        return this.extend(interest, _m0);
    }

    public Map<String, Object> parseLiquidation(Object liquidation, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseLiquidation () is not supported yet"));
    }

    public List<Object> parseLiquidations(Object liquidations, Map<String, Object> market, Long since, Long limit) {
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
        List<Object> result = new ArrayList<Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (liquidations)).size()); i++) {
            Map<String, Object> parsed = this.parseLiquidation(((liquidations) == null || (i) < 0 || (i) >= ((List<?>) (liquidations)).size() ? null : ((List<?>) (liquidations)).get(i)), market);
            (result).add(parsed);
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        String symbol = this.safeString(market, "symbol");
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit, false);
    }

    public Map<String, Object> parseGreeks(Map<String, Object> greeks, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseGreeks () is not supported yet"));
    }

    public Object parseAllGreeks(Object greeks, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        //
        // the value of greeks is either a dict or a list
        //
        if (((greeks) instanceof List)) {
            return this.parseAllGreeksList(greeks, symbols, parameters);
        }
        return this.parseAllGreeksDict((Map<String, Object>) (Object) (greeks), symbols, parameters);
    }

    public Object parseAllGreeksList(Object greeks, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        List<Object> greeksArray = (List<Object>) (Object) (this.toArray(greeks));
        for (int i = 0; i < (int) ((long) (greeksArray).size()); i++) {
            (results).add(this.extend(this.parseGreeks(this.safeDict(greeksArray, i, new HashMap<String, Object>()), (Map<String, Object>) null), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Object parseAllGreeksDict(Map<String, Object> greeks, List<String> symbols, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> results = new ArrayList<Object>();
        Map<String, Object> greeksDict = this.extend(new HashMap<String, Object>(), greeks);
        List<String> marketIds = new ArrayList<String>((greeksDict).keySet());
        for (int i = 0; i < (int) ((long) (marketIds).size()); i++) {
            String marketId = ((marketIds) == null || (i) < 0 || (i) >= (marketIds).size() ? null : (marketIds).get(i));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, null);
            (results).add(this.extend(this.parseGreeks(this.safeDict(greeksDict, marketId, new HashMap<String, Object>()), market), parameters));
        }
        return this.indexBy(this.filterByArray(results, "symbol", this.marketSymbols(symbols, null, true, false, false), false), "symbol");
    }

    public Map<String, Object> parseOption(Map<String, Object> chain, Map<String, Object> currency, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseOption () is not supported yet"));
    }

    public Map<String, Object> parseOptionChain(Object response, String currencyKey, String symbolKey) {
        Map<String, Object> optionStructures = new HashMap<String, Object>();
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            String currencyId = (((((currencyKey) == null))) ? (null) : (this.safeString(((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i)), currencyKey)));
            Map<String, Object> currency = this.safeCurrency(currencyId, (Map<String, Object>) null);
            String marketId = (((((symbolKey) == null))) ? (null) : (this.safeString(((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i)), symbolKey)));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, "option");
            String optionSymbol = this.safeString(market, "symbol", "");
            (optionStructures).put(optionSymbol, this.parseOption(this.safeDict(response, i, new HashMap<String, Object>()), currency, market));
        }
        return optionStructures;
    }

    public Map<String, Object> parseMarginModes(Object response, List<String> symbols, String symbolKey, String marketType) {
        Map<String, Object> marginModeStructures = new HashMap<String, Object>();
        String marketTypeResolved = (((((marketType) == null))) ? ("swap") : (marketType));
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            Object info = ((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i));
            String marketId = (((((symbolKey) == null))) ? (null) : (this.safeString(info, symbolKey)));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, marketTypeResolved);
            if ((((((symbols) == null))) || (this.inArray(((market) == null ? null : (market).get("symbol")), symbols)))) {
                String marginModeSymbol = this.safeString(market, "symbol", "");
                (marginModeStructures).put(marginModeSymbol, this.parseMarginMode(this.safeDict(response, i, new HashMap<String, Object>()), market));
            }
        }
        return marginModeStructures;
    }

    public Map<String, Object> parseMarginMode(Map<String, Object> marginMode, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseMarginMode () is not supported yet"));
    }

    public Map<String, Object> parseLeverages(Object response, List<String> symbols, String symbolKey, String marketType) {
        Map<String, Object> leverageStructures = new HashMap<String, Object>();
        String marketTypeResolved = (((((marketType) == null))) ? ("swap") : (marketType));
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            Map<String, Object> info = (Map<String, Object>) (((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i)));
            String marketId = (((((symbolKey) == null))) ? (null) : (this.safeString(info, symbolKey)));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, marketTypeResolved);
            if ((((((symbols) == null))) || (this.inArray(((market) == null ? null : (market).get("symbol")), symbols)))) {
                String leverageSymbol = this.safeString(market, "symbol", "");
                (leverageStructures).put(leverageSymbol, this.parseLeverage(this.extend(new HashMap<String, Object>(), info), market));
            }
        }
        return leverageStructures;
    }

    public Map<String, Object> parseLeverage(Map<String, Object> leverage, Map<String, Object> market) {
        throw new NotSupported((this.id + " parseLeverage () is not supported yet"));
    }

    public List<Object> parseConversions(Object conversions, String code, String fromCurrencyKey, String toCurrencyKey, Long since, Long limit, Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        List<Object> conversionsArray = (List<Object>) (Object) (this.toArray(conversions));
        List<Object> result = new ArrayList<Object>();
        Map<String, Object> fromCurrency = (Map<String, Object>) null;
        Map<String, Object> toCurrency = (Map<String, Object>) null;
        for (int i = 0; i < (int) ((long) (conversionsArray).size()); i++) {
            Map<String, Object> entry = (Map<String, Object>) (((conversionsArray) == null || (i) < 0 || (i) >= (conversionsArray).size() ? null : (conversionsArray).get(i)));
            String fromId = (((((fromCurrencyKey) == null))) ? (null) : (this.safeString(entry, fromCurrencyKey)));
            String toId = (((((toCurrencyKey) == null))) ? (null) : (this.safeString(entry, toCurrencyKey)));
            if (((fromId) != null)) {
                fromCurrency = this.safeCurrency(fromId, (Map<String, Object>) null);
            }
            if (((toId) != null)) {
                toCurrency = this.safeCurrency(toId, (Map<String, Object>) null);
            }
            Map<String, Object> conversion = this.extend(this.parseConversion(entry, fromCurrency, toCurrency), parameters);
            (result).add(conversion);
        }
        List<Object> sorted = (List<Object>) (Object) (this.sortBy(result, "timestamp"));
        if (((code) == null)) {
            return this.filterBySinceLimit(sorted, since, limit, "timestamp", false);
        }
        Map<String, Object> currency = this.safeCurrency(code, (Map<String, Object>) null);
        if (((currency) == null)) {
            throw new ExchangeError((this.id + " parseConversions() could not resolve currency"));
        }
        String currencyCode = this.safeString(currency, "code");
        List<Object> fromConversion = (List<Object>) (Object) (this.filterBy(sorted, "fromCurrency", currencyCode));
        List<Object> toConversion = (List<Object>) (Object) (this.filterBy(sorted, "toCurrency", currencyCode));
        List<Object> both = this.arrayConcat(fromConversion, toConversion);
        return this.filterBySinceLimit(both, since, limit, "timestamp", false);
    }

    public Map<String, Object> parseConversion(Map<String, Object> conversion, Map<String, Object> fromCurrency, Map<String, Object> toCurrency) {
        throw new NotSupported((this.id + " parseConversion () is not supported yet"));
    }

    public Object convertExpireDate(String date) {
        if (((date) == null)) {
            return null;
        }
        // parse YYMMDD to datetime string
        String year = ((date) == null ? null : (date).substring(0, Math.min(2, (date).length())));
        String month = ((date) == null ? null : (date).substring(Math.min(2, (date).length()), Math.min(4, (date).length())));
        String day = ((date) == null ? null : (date).substring(Math.min(4, (date).length()), Math.min(6, (date).length())));
        // the milliseconds are spelled out because every caller writes the result into
        // expiryDatetime, which types.ts documents in the ISO 8601 form with them
        String reconstructedDate = (((((("20" + year) + "-") + month) + "-") + day) + "T00:00:00.000Z");
        return reconstructedDate;
    }

    public String convertExpireDateToMarketIdDate(String date) {
        if (((date) == null)) {
            return null;
        }
        // parse 240119 to 19JAN24
        String year = ((date) == null ? null : (date).substring(0, Math.min(2, (date).length())));
        String monthRaw = ((date) == null ? null : (date).substring(Math.min(2, (date).length()), Math.min(4, (date).length())));
        String month = null;
        String day = ((date) == null ? null : (date).substring(Math.min(4, (date).length()), Math.min(6, (date).length())));
        if (java.util.Objects.equals(monthRaw, "01")) {
            month = "JAN";
        } else if (java.util.Objects.equals(monthRaw, "02")) {
            month = "FEB";
        } else if (java.util.Objects.equals(monthRaw, "03")) {
            month = "MAR";
        } else if (java.util.Objects.equals(monthRaw, "04")) {
            month = "APR";
        } else if (java.util.Objects.equals(monthRaw, "05")) {
            month = "MAY";
        } else if (java.util.Objects.equals(monthRaw, "06")) {
            month = "JUN";
        } else if (java.util.Objects.equals(monthRaw, "07")) {
            month = "JUL";
        } else if (java.util.Objects.equals(monthRaw, "08")) {
            month = "AUG";
        } else if (java.util.Objects.equals(monthRaw, "09")) {
            month = "SEP";
        } else if (java.util.Objects.equals(monthRaw, "10")) {
            month = "OCT";
        } else if (java.util.Objects.equals(monthRaw, "11")) {
            month = "NOV";
        } else if (java.util.Objects.equals(monthRaw, "12")) {
            month = "DEC";
        }
        if (((month) == null)) {
            throw new BadSymbol(((this.id + " invalid expiry date ") + date));
        }
        String reconstructedDate = ((day + month) + year);
        return reconstructedDate;
    }

    public String convertMarketIdExpireDate(String date) {
        if (((date) == null)) {
            return null;
        }
        // parse 03JAN24 to 240103.
        Map<String, Object> monthMappping = new HashMap<String, Object>();
        monthMappping.put("JAN", "01");
        monthMappping.put("FEB", "02");
        monthMappping.put("MAR", "03");
        monthMappping.put("APR", "04");
        monthMappping.put("MAY", "05");
        monthMappping.put("JUN", "06");
        monthMappping.put("JUL", "07");
        monthMappping.put("AUG", "08");
        monthMappping.put("SEP", "09");
        monthMappping.put("OCT", "10");
        monthMappping.put("NOV", "11");
        monthMappping.put("DEC", "12");
        // if exchange omits first zero and provides i.e. '3JAN24' instead of '03JAN24'
        String datePadded = date;
        if ((((long) (date).length()) == (6L))) {
            datePadded = ("0" + date);
        }
        String year = ((datePadded) == null ? null : (datePadded).substring(0, Math.min(2, (datePadded).length())));
        String monthName = ((datePadded) == null ? null : (datePadded).substring(Math.min(2, (datePadded).length()), Math.min(5, (datePadded).length())));
        String month = this.safeString(monthMappping, monthName);
        String day = ((datePadded) == null ? null : (datePadded).substring(Math.min(5, (datePadded).length()), Math.min(7, (datePadded).length())));
        if (((month) == null)) {
            throw new BadSymbol(((this.id + " invalid expiry date ") + date));
        }
        String reconstructedDate = ((day + month) + year);
        return reconstructedDate;
    }

    public CompletableFuture<Object> loadMarketsAndSignIn() {
        return BaseExchange.supplyAsync(() -> this.loadMarketsAndSignInCore());
    }

    private Object loadMarketsAndSignInCore() {
        CompletableFuture<?> _f0 = this.loadMarkets(false, new HashMap<String, Object>());
        CompletableFuture<?> _f1 = this.signIn(new HashMap<String, Object>());
        (CompletableFuture.allOf(_f0, _f1).thenApply(_v2 -> (List<Object>) new ArrayList<Object>(Arrays.asList((_f0).join(), (_f1).join())))).join();
        return null;
    }

    public Map<String, Object> parseMarginModification(Map<String, Object> data, Map<String, Object> market) {
        if (((data) == null)) {
            throw new NotSupported((this.id + " parseMarginModification() is not supported yet"));
        }
        throw new NotSupported((this.id + " parseMarginModification() is not supported yet"));
    }

    public List<Object> parseMarginModifications(Object response, List<String> symbols, String symbolKey, String marketType) {
        List<Object> marginModifications = new ArrayList<Object>();
        if (((response) == null)) {
            return marginModifications;
        }
        for (int i = 0; i < (int) ((long) ((List<?>) (response)).size()); i++) {
            String marketId = (((((symbolKey) == null))) ? (null) : (this.safeString(((response) == null || (i) < 0 || (i) >= ((List<?>) (response)).size() ? null : ((List<?>) (response)).get(i)), symbolKey)));
            Map<String, Object> market = this.safeMarket(marketId, (Map<String, Object>) null, null, marketType);
            if ((((((symbols) == null))) || (this.inArray(((market) == null ? null : (market).get("symbol")), symbols)))) {
                (marginModifications).add(this.parseMarginModification(this.safeDict(response, i, new HashMap<String, Object>()), market));
            }
        }
        return marginModifications;
    }

    public CompletableFuture<TransferEntry> fetchTransfer(String id, String code, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchTransfer
         * @description fetches a transfer
         * @param {string} id transfer id
         * @param {[string]} code unified currency code
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTransfer () is not supported yet")));
    }

    public CompletableFuture<List<TransferEntry>> fetchTransfers(String code, Long since, Long limit, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchTransfer
         * @description fetches a transfer
         * @param {string} id transfer id
         * @param {int} [since] timestamp in ms of the earliest transfer to fetch
         * @param {int} [limit] the maximum amount of transfers to fetch
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchTransfers () is not supported yet")));
    }

    public CompletableFuture<Object> unWatchOHLCV(String symbol, String timeframe, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#unWatchOHLCV
         * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchOHLCV () is not supported yet")));
    }

    public CompletableFuture<Transaction> withdrawWs(String code, Object amount, Object address, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#withdrawWs
         * @description make a withdrawal
         * @param {string} code unified currency code
         * @param {float} amount the amount to withdraw
         * @param {string} address the address to withdraw to
         * @param {object} [params] extra parameters specific to the bitvavo api endpoint
         * @param {string} [params.tag] memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']
         * @returns {object} a [transaction structure]{@link https://docs.ccxt.com/?id=transaction-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " withdrawWs () is not supported yet")));
    }

    public CompletableFuture<Object> unWatchMyTrades(String symbol, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#unWatchMyTrades
         * @description unWatches information on multiple trades made by the user
         * @param {string} symbol unified market symbol of the market orders were made in
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchMyTrades () is not supported yet")));
    }

    public CompletableFuture<List<Order>> fetchOrdersByStatusWs(Object status, String symbol, Long since, Long limit, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#fetchOrdersByStatusWs
         * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
         * @param {string} symbol unified symbol of the market to fetch the order book for
         * @param {int} [limit] the maximum amount of order book entries to return
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " fetchOrdersByStatusWs () is not supported yet")));
    }

    public CompletableFuture<Object> unWatchBidsAsks(List<String> symbols, Map<String, Object> parameters) {
        /**
         * @method
         * @name exchange#unWatchBidsAsks
         * @description unWatches best bid & ask for symbols
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        return CompletableFuture.failedFuture(new NotSupported((this.id + " unWatchBidsAsks () is not supported yet")));
    }

    public void cleanUnsubscription(Client client, String subHash, String unsubHash, Object subHashIsPrefix) {
        if (subHashIsPrefix == null) { subHashIsPrefix = false; }
        if ((((((unsubHash) != null))) && ((((client.subscriptions) != null && (client.subscriptions).containsKey(unsubHash)))))) {
            (client.subscriptions).remove(unsubHash);
        }
        if (((subHash) != null)) {
            if (!(((subHashIsPrefix) != null && !Boolean.FALSE.equals(subHashIsPrefix) && !"".equals(subHashIsPrefix)))) {
                Map<String, Object> _m0 = client.subscriptions;
                if (((_m0) != null && (_m0).containsKey(subHash))) {
                    (client.subscriptions).remove(subHash);
                }
                Map<String, io.github.ccxt.ws.Future> _m1 = client.futures;
                if (((_m1) != null && (_m1).containsKey(subHash))) {
                    UnsubscribeError error = new UnsubscribeError(((this.id + " ") + subHash));
                    (client).reject(error, subHash);
                }
            } else {
                List<String> clientSubscriptions = new ArrayList<String>((client.subscriptions).keySet());
                for (int i = 0; i < (int) ((long) (clientSubscriptions).size()); i++) {
                    String sub = ((clientSubscriptions) == null || (i) < 0 || (i) >= (clientSubscriptions).size() ? null : (clientSubscriptions).get(i));
                    if (((sub) != null && (sub).startsWith(subHash))) {
                        (client.subscriptions).remove(sub);
                    }
                }
                List<String> clientFutures = new ArrayList<String>((client.futures).keySet());
                for (int i2 = 0; i2 < (int) ((long) (clientFutures).size()); i2++) {
                    String future = ((clientFutures) == null || (i2) < 0 || (i2) >= (clientFutures).size() ? null : (clientFutures).get(i2));
                    if (((future) != null && (future).startsWith(subHash))) {
                        UnsubscribeError error2 = new UnsubscribeError(((this.id + " ") + future));
                        (client).reject(error2, future);
                    }
                }
            }
        }
        (client).resolve(true, unsubHash);
    }

    public void cleanCache(Object subscription) {
        String topic = this.safeString(subscription, "topic");
        List<Object> symbols = this.safeList(subscription, "symbols", new ArrayList<Object>());
        Long symbolsLength = Long.valueOf((long) (symbols).size());
        if (java.util.Objects.equals(topic, "ohlcv")) {
            List<Object> symbolsAndTimeframes = this.safeList(subscription, "symbolsAndTimeframes", new ArrayList<Object>());
            for (int i = 0; i < (int) ((long) (symbolsAndTimeframes).size()); i++) {
                List<String> symbolAndTimeFrame = (List<String>) (Object) (((symbolsAndTimeframes) == null || (i) < 0 || (i) >= (symbolsAndTimeframes).size() ? null : (symbolsAndTimeframes).get(i)));
                String symbol = this.safeString(symbolAndTimeFrame, 0L);
                String timeframe = this.safeString(symbolAndTimeFrame, 1L);
                if (((symbol) == null)) {
                    throw new ArgumentsRequired((this.id + " cleanCache() requires a symbol argument"));
                }
                if (((timeframe) == null)) {
                    throw new ArgumentsRequired((this.id + " cleanCache() requires a timeframe argument"));
                }
                if (((this.ohlcvs) != null && (this.ohlcvs).containsKey(symbol))) {
                    Map<String, Object> _m0 = ((this.ohlcvs) == null ? null : (this.ohlcvs).get(symbol));
                    if (((_m0) != null && (_m0).containsKey(timeframe))) {
                        (((this.ohlcvs) == null ? null : (this.ohlcvs).get(symbol))).remove(timeframe);
                    }
                }
            }
        } else if (((symbolsLength) != null && ((symbolsLength).longValue() > (0L)))) {
            for (int i2 = 0; i2 < (int) ((long) (symbols).size()); i2++) {
                String symbol2 = this.safeString(symbols, i2, "");
                if (java.util.Objects.equals(topic, "trades")) {
                    if (((this.trades) != null && (this.trades).containsKey(symbol2))) {
                        (this.trades).remove(symbol2);
                    }
                } else if (java.util.Objects.equals(topic, "orderbook")) {
                    if (((this.orderbooks) != null && (this.orderbooks).containsKey(symbol2))) {
                        (this.orderbooks).remove(symbol2);
                    }
                } else if (java.util.Objects.equals(topic, "ticker")) {
                    if (((this.tickers) != null && (this.tickers).containsKey(symbol2))) {
                        (this.tickers).remove(symbol2);
                    }
                } else if (java.util.Objects.equals(topic, "bidsasks")) {
                    if (((this.bidsasks) != null && (this.bidsasks).containsKey(symbol2))) {
                        (this.bidsasks).remove(symbol2);
                    }
                }
            }
        } else if (java.util.Objects.equals(topic, "myTrades")) {
            this.myTrades = null;
        } else if (java.util.Objects.equals(topic, "orders")) {
            this.orders = null;
        } else if (((java.util.Objects.equals(topic, "positions")) && ((((this.positions) != null))))) {
            this.positions = null;
            List<Object> clients = new ArrayList<Object>((this.clients).values());
            for (int i3 = 0; i3 < (int) ((long) (clients).size()); i3++) {
                Client client = (Client) (((clients) == null || (i3) < 0 || (i3) >= (clients).size() ? null : (clients).get(i3)));
                Map<String, io.github.ccxt.ws.Future> _m1 = client.futures;
                if (((_m1) != null && (_m1).containsKey("fetchPositionsSnapshot"))) {
                    (client.futures).remove("fetchPositionsSnapshot");
                }
            }
        } else if ((((((java.util.Objects.equals(topic, "ticker")) || (java.util.Objects.equals(topic, "markPrice"))))) && ((((this.tickers) != null))))) {
            List<String> tickerSymbols = new ArrayList<String>((this.tickers).keySet());
            for (int i4 = 0; i4 < (int) ((long) (tickerSymbols).size()); i4++) {
                String tickerSymbol = ((tickerSymbols) == null || (i4) < 0 || (i4) >= (tickerSymbols).size() ? null : (tickerSymbols).get(i4));
                if (((this.tickers) != null && (this.tickers).containsKey(tickerSymbol))) {
                    (this.tickers).remove(tickerSymbol);
                }
            }
        } else if (((java.util.Objects.equals(topic, "bidsasks")) && ((((this.bidsasks) != null))))) {
            Map<String, Object> bidsasksSnapshot = this.extend(new HashMap<String, Object>(), this.bidsasks);
            List<String> bidsaskSymbols = new ArrayList<String>((bidsasksSnapshot).keySet());
            for (int i5 = 0; i5 < (int) ((long) (bidsaskSymbols).size()); i5++) {
                String bidsaskSymbol = ((bidsaskSymbols) == null || (i5) < 0 || (i5) >= (bidsaskSymbols).size() ? null : (bidsaskSymbols).get(i5));
                if (((this.bidsasks) != null && (this.bidsasks).containsKey(bidsaskSymbol))) {
                    (this.bidsasks).remove(bidsaskSymbol);
                }
            }
        }
    }

    public String timeframeFromMilliseconds(Object ms) {
        Long msInt = this.parseToInt(ms);
        if (((msInt) != null && ((msInt).longValue() <= (0L)))) {
            return "";
        }
        Long second = 1000L;
        Long minute = Long.valueOf((60L * java.util.Objects.requireNonNullElse(second, 0L).longValue()));
        Long hour = Long.valueOf((60L * java.util.Objects.requireNonNullElse(minute, 0L).longValue()));
        Long day = Long.valueOf((24L * java.util.Objects.requireNonNullElse(hour, 0L).longValue()));
        Long week = Long.valueOf((7L * java.util.Objects.requireNonNullElse(day, 0L).longValue()));
        if ((((java.util.Objects.requireNonNullElse(msInt, 0L).longValue() % java.util.Objects.requireNonNullElse(week, 0L).longValue())) == (0L))) {
            return (String.valueOf(this.parseToInt((java.util.Objects.requireNonNullElse(msInt, 0L).doubleValue() / java.util.Objects.requireNonNullElse(week, 0L).doubleValue()))) + "w");
        }
        if ((((java.util.Objects.requireNonNullElse(msInt, 0L).longValue() % java.util.Objects.requireNonNullElse(day, 0L).longValue())) == (0L))) {
            return (String.valueOf(this.parseToInt((java.util.Objects.requireNonNullElse(msInt, 0L).doubleValue() / java.util.Objects.requireNonNullElse(day, 0L).doubleValue()))) + "d");
        }
        if ((((java.util.Objects.requireNonNullElse(msInt, 0L).longValue() % java.util.Objects.requireNonNullElse(hour, 0L).longValue())) == (0L))) {
            return (String.valueOf(this.parseToInt((java.util.Objects.requireNonNullElse(msInt, 0L).doubleValue() / java.util.Objects.requireNonNullElse(hour, 0L).doubleValue()))) + "h");
        }
        if ((((java.util.Objects.requireNonNullElse(msInt, 0L).longValue() % java.util.Objects.requireNonNullElse(minute, 0L).longValue())) == (0L))) {
            return (String.valueOf(this.parseToInt((java.util.Objects.requireNonNullElse(msInt, 0L).doubleValue() / java.util.Objects.requireNonNullElse(minute, 0L).doubleValue()))) + "m");
        }
        if ((((java.util.Objects.requireNonNullElse(msInt, 0L).longValue() % 1000L)) == (0L))) {
            return (String.valueOf(this.parseToInt((java.util.Objects.requireNonNullElse(msInt, 0L).doubleValue() / 1000.0))) + "s");
        }
        return "";
    }

    public CompletableFuture<Boolean> isUTAEnabled(Map<String, Object> parameters) {
        return BaseExchange.supplyAsync(() -> this.isUTAEnabledCore(parameters));
    }

    private Boolean isUTAEnabledCore(Map<String, Object> parameters) {
        if (parameters == null) { parameters = new HashMap<String, Object>(); }
        return false;
    }
}
