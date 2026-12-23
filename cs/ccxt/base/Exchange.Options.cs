namespace ccxt;

using System.Collections.Concurrent;

using dict = Dictionary<string, object>;
using list = List<object>;

public partial class BaseExchange
{
    public HttpClient httpClient { get; set; }
    public object fetchResponse = null; // tmp for response tests
    // response-test mock keyed by url fragment, for methods that call several endpoints
    public object fetchResponseByUrl = null;
    public string id { get; set; } = "Exchange";

    public string[] countries = null;
    public bool certified = false;
    public bool pro = false;

    public bool alias { get; set; } = false;

    public string version { get; set; } = "";
    public string userAgent { get; set; }
    public bool verbose { get; set; } = true;
    public bool enableRateLimit { get; set; } = true;
    public double rollingWindowSize { get; set; } = 0.0;  // set to 0.0 to use leaky bucket rate limiter
    public string rateLimiterAlgorithm { get; set; } = "leakyBucket";
    public long lastRestRequestTimestamp { get; set; } = 0;
    public string url { get; set; } = "";

    public string hostname { get; set; } = "";

    public IDictionary<string, object> baseCurrencies { get; set; } = null;

    public bool reloadingMarkets { get; set; } = false;

    public Task<IDictionary<string, object>> marketsLoading { get; set; } = null;

    public IDictionary<string, object> quoteCurrencies { get; set; } = null;

    public Dictionary<string, object> api { get; set; } = new dict();

    public Dictionary<string, object> transformedApi { get; set; } = new dict();

    public bool reduceFees { get; set; } = true;

    public IDictionary<string, List<object>> markets_by_id { get; set; } = null;

    public List<object> symbols { get; set; } = null;

    public List<object> codes { get; set; } = null;

    public List<object> ids { get; set; } = null;

    public bool substituteCommonCurrencyCodes { get; set; } = true;

    public Dictionary<string, object> commonCurrencies { get; set; } = new dict();

    public object limits { get; set; } = new dict();

    public Int64? precisionMode { get; set; } = DECIMAL_PLACES;

    public IDictionary<string, object> currencies_by_id { get; set; } = null;

    public List<object> accounts { get; set; } = new List<object>();

    public object accountsById { get; set; } = null;

    public object status { get; set; } = new dict();

    public int paddingMode { get; set; } = NO_PADDING;

    public object number { get; set; } = typeof(float);
    public Dictionary<string, object> has { get; set; } = new dict();
    public Dictionary<string, object> features { get; set; }
    public System.Collections.Concurrent.ConcurrentDictionary<string, object> options { get; set; } = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();
    public bool isSandboxModeEnabled { get; set; } = false;

    public IDictionary<string, object> markets { get; set; } = null;
    public object currencies { get; set; } = new dict();
    public IDictionary<string, object> fees { get; set; } = new dict();
    public IDictionary<string, object> requiredCredentials { get; set; } = new dict();
    public Dictionary<string, object> timeframes { get; set; } = null;
    public double rateLimit { get; set; } = 2000;
    public IDictionary<string, object> exceptions { get; set; } = new dict();
    public IDictionary<string, object> urls { get; set; } = new dict();

    // urls['api'] is a Dict in the TS base declaration (`urls: { api: Dict }`), and every write of
    // it stores a section dictionary, so this view is the dictionary itself.
    public IDictionary<string, object> urlsApi
    {
        get
        {
            var sections = this.urls;
            if (sections == null || !sections.ContainsKey("api"))
            {
                return null;
            }
            return sections["api"] as IDictionary<string, object>;
        }
    }
    // exceptions['ws'] / options['ws']: read live, null when absent or not a dictionary
    public IDictionary<string, object> exceptionsWs
    {
        get { var d = this.exceptions; return (d != null && d.ContainsKey("ws")) ? d["ws"] as IDictionary<string, object> : null; }
    }
    // exceptions['exact'] / exceptions['ws']['exact']: read live, null when absent or not a dictionary
    public IDictionary<string, object> exceptionsExact
    {
        get { var d = this.exceptions; return (d != null && d.ContainsKey("exact")) ? d["exact"] as IDictionary<string, object> : null; }
    }
    public IDictionary<string, object> exceptionsWsExact
    {
        get { var d = this.exceptionsWs; return (d != null && d.ContainsKey("exact")) ? d["exact"] as IDictionary<string, object> : null; }
    }
    // exceptions['broad'] / exceptions['ws']['broad']: read live, null when absent or not a dictionary
    public IDictionary<string, object> exceptionsBroad
    {
        get { var d = this.exceptions; return (d != null && d.ContainsKey("broad")) ? d["broad"] as IDictionary<string, object> : null; }
    }
    public IDictionary<string, object> exceptionsWsBroad
    {
        get { var d = this.exceptionsWs; return (d != null && d.ContainsKey("broad")) ? d["broad"] as IDictionary<string, object> : null; }
    }
    public IDictionary<string, object> optionsWs
    {
        get { var d = this.options; return (d != null && d.ContainsKey("ws")) ? d["ws"] as IDictionary<string, object> : null; }
    }
    // urls['api'] entries that are themselves dictionaries, so urlsApi['ws'] indexes as a map.
    // urls is written at config time only; RefreshUrlsViews re-derives this at every such write.
    public Dictionary<string, IDictionary<string, object>> urlsApiSections { get; private set; } = new Dictionary<string, IDictionary<string, object>>();

    public void RefreshUrlsViews()
    {
        var api = this.urlsApi;
        var sections = new Dictionary<string, IDictionary<string, object>>();
        if (api != null)
        {
            foreach (var entry in api)
            {
                var section = entry.Value as IDictionary<string, object>;
                if (section != null)
                {
                    sections[entry.Key] = section;
                }
            }
        }
        this.urlsApiSections = sections;
    }
    // currencies stays `object` (cs/tests/Generated/TestMethods.cs assigns a boxed local into it),
    // but every writer stores a string-keyed dictionary: this view is that dictionary.
    public IDictionary<string, object> currenciesDict
    {
        get
        {
            return this.currencies as IDictionary<string, object>;
        }
    }
    public Dictionary<string, object> precision { get; set; } = null;

    public string apiKey { get; set; }
    public string secret { get; set; }
    public string password { get; set; }
    public string uid { get; set; }
    public string accountId { get; set; }
    public string login { get; set; }
    public string privateKey { get; set; }
    public string walletAddress { get; set; }
    public object token { get; set; }
    public string twofa { get; set; }

    // each required credential is read from its own declared member; a name with no member counts as missing
    public virtual bool checkRequiredCredentials(bool? error = null)
    {
        bool raise = error ?? true;
        foreach (string key in new List<string>(this.requiredCredentials.Keys))
        {
            if (!(this.requiredCredentials[key] is true))
            {
                continue;
            }
            bool missing = true;
            if (key == "token")
            {
                missing = (this.token == null) || (this.token is false) || (this.token is "");
            }
            else
            {
                string credential = null;
                if (key == "apiKey") { credential = this.apiKey; }
                else if (key == "secret") { credential = this.secret; }
                else if (key == "uid") { credential = this.uid; }
                else if (key == "accountId") { credential = this.accountId; }
                else if (key == "login") { credential = this.login; }
                else if (key == "password") { credential = this.password; }
                else if (key == "twofa") { credential = this.twofa; }
                else if (key == "privateKey") { credential = this.privateKey; }
                else if (key == "walletAddress") { credential = this.walletAddress; }
                missing = string.IsNullOrEmpty(credential);
            }
            if (missing)
            {
                if (raise)
                {
                    throw new AuthenticationError(this.id + " requires \"" + key + "\" credential");
                }
                return false;
            }
        }
        return true;
    }

    public int minFundingAddressLength { get; set; } = 1;
    public Dictionary<string, object> networkAliases { get; set; } = new Dictionary<string, object>() { { "ETH", "ERC20" }, { "TRX", "TRC20" }, { "BSC", "BEP20" }, { "BSC20", "BEP20" }, { "CRONOS", "CRC20" }, { "ARB", "ARBITRUM" }, { "ARBONE", "ARBITRUM" }, { "ARBNOVA", "ARBITRUM_NOVA" } };

    public Dictionary<string, object> userAgents { get; set; } = new dict(){
        {"chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36"},
        {"chrome39","Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36"},
        {"chrome100","Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36"}
    };
    public string proxy { get; set; }
    public string agent { get; set; }
    public object timeout { get; set; } = 10000;

    public object last_response_headers { get; set; }
    public IDictionary<string, object> last_request_headers { get; set; }
    public object last_json_response { get; set; }
    public string? last_http_response { get; set; } = null;

    private object lastReqBody = null;
    public object last_request_body
    {
        get
        {
            return lastReqBody;
        }
        set
        {
            if (value is Dictionary<string, object> && ((dict)value).Keys.Count == 0)
            {
                lastReqBody = null;
            }
            else
            {
                lastReqBody = value;
            }
        }
    }
    public object last_request_url { get; set; }

    public readonly System.Collections.Concurrent.ConcurrentQueue<Dictionary<string, object>> fetchHistoryCache = new ();

    public int fetchHistoryCacheSize = 0;

    public float MAX_VALUE = float.MaxValue;

    public double marketsCacheMinutes { get; set; } = 0.0;

    public object name { get; set; }

    public IDictionary<string, object> headers { get; set; } = new dict();
    public bool returnResponseHeaders { get; set; } = false;

    public Dictionary<string, object> httpExceptions { get; set; } = new dict();

    public Dictionary<string, object> tokenBucket { get; set; } = new dict();
    public Throttler throttler { get; set; }

    public object proxyUrl { get; set; } = null;
    public object proxy_url { get; set; } = null;

    public Func<object, object, object, object, object> proxyUrlCallback { get; set; } = null;
    public Func<object, object, object, object, object> proxy_url_callback { get; set; } = null;

    // public object httpProxy { get; set; } = null;
    public object http_proxy { get; set; } = null;
    public Func<object, object, object, object, object> httpProxyCallback { get; set; } = null;
    public Func<object, object, object, object, object> httpsProxyCallback { get; set; } = null;
    public Func<object, object, object, object, object> http_proxy_callback { get; set; } = null;
    public Func<object, object, object, object, object> https_proxy_callback { get; set; } = null;
    // public object httpsProxy { get; set; } = null;
    public object https_proxy { get; set; } = null;

    public object socksProxy { get; set; } = null;
    public object socks_proxy { get; set; } = null;

    public string? wsSocksProxy { get; set; } = null;
    public string? ws_socks_proxy { get; set; } = null;

    public Func<object, object, object, object, object> socksProxyCallback { get; set; } = null;
    public Func<object, object, object, object, object> socks_proxy_callback { get; set; } = null;

    // WS options

    // WS caches: concurrent maps, written by ws handlers while user threads read them.
    private IDictionary<string, object> tickersState = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();
    private IDictionary<string, object> fundingRatesState = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();
    private IDictionary<string, object> bidsasksState = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();

    public IDictionary<string, object> tickers
    {
        get { return this.tickersState; }
        set { this.tickersState = this.wrapWsCache(value); }
    }

    public IDictionary<string, object> fundingRates
    {
        get { return this.fundingRatesState; }
        set { this.fundingRatesState = this.wrapWsCache(value); }
    }

    public IDictionary<string, object> bidsasks
    {
        get { return this.bidsasksState; }
        set { this.bidsasksState = this.wrapWsCache(value); }
    }

    public object transactions = new dict();
    // ws caches: always an ArrayCache subclass or null (every writer in cs/**, bitstamp's
    // pruneCachedBySymbols included). positions is one cache; venues that keep one cache per
    // account type store them in positionsByType.
    public ccxt.pro.ArrayCache myTrades;
    public ccxt.pro.ArrayCache orders;
    public object triggerOrders;
    // a plain dict: safeBalance hands the merged balance back by reference and every
    // ws balance handler stores that return value, so a concurrent map type is not kept
    public IDictionary<string, object> balance = new Dictionary<string, object>() {};

    public bool newUpdates;

    public ccxt.pro.ArrayCache positions;
    public IDictionary<string, ccxt.pro.ArrayCache> positionsByType = new System.Collections.Concurrent.ConcurrentDictionary<string, ccxt.pro.ArrayCache>();
    public ccxt.pro.ArrayCache<ccxt.Liquidation> liquidations;
    public ccxt.pro.ArrayCache<ccxt.Liquidation> myLiquidations;
    public IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>> liquidationsBySymbol = new System.Collections.Concurrent.ConcurrentDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>();
    private IDictionary<string, object> tradesState = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();
    private IDictionary<string, object> orderbooksState = new System.Collections.Concurrent.ConcurrentDictionary<string, object>();

    public IDictionary<string, object> trades
    {
        get { return this.tradesState; }
        set { this.tradesState = this.wrapWsCache(value); }
    }

    public IDictionary<string, object> orderbooks
    {
        get { return this.orderbooksState; }
        set { this.orderbooksState = this.wrapWsCache(value); }
    }

    // one row per symbol: timeframe -> candle cache
    private IDictionary<string, IDictionary<string, object>> ohlcvsState = new System.Collections.Concurrent.ConcurrentDictionary<string, IDictionary<string, object>>();

    public IDictionary<string, IDictionary<string, object>> ohlcvs
    {
        get { return this.ohlcvsState; }
        set { this.ohlcvsState = this.wrapWsCache(value); }
    }
    public string? wssProxy { get; set; } = null;
    public string? wss_proxy { get; set; } = null;

    public string? wsProxy { get; set; } = null;
    public string? ws_proxy { get; set; } = null;

    public Dictionary<string, object> streaming { get; set; } = new dict();

    private string httpProxyValue = "";
    public object httpProxy
    {
        get
        {
            return this.httpProxyValue;
        }
        set
        {
            httpProxyValue = value as string;
            this.initHttpClient(); // recreate httpClient with new proxy, maybe find a better way to do this
        }
    }

    private string httpsProxyValue = "";
    public object httpsProxy
    {
        get
        {
            return this.httpsProxyValue;
        }
        set
        {
            httpsProxyValue = value as string;
            this.initHttpClient(); // recreate httpClient with new proxy, maybe find a better way to do this
        }
    }

    private bool validateServerSslValue = true;
    // false disables tls certificate and hostname verification for REST and WS
    public bool validateServerSsl
    {
        get
        {
            return this.validateServerSslValue;
        }
        set
        {
            var changed = this.validateServerSslValue != value;
            this.validateServerSslValue = value;
            if (changed && this.httpClient != null)
            {
                this.initHttpClient(); // the handler's certificate validation is fixed at construction
            }
        }
    }

    // enables or disables server ssl certificate validation for REST and WS connections
    public void setValidateServerSsl(bool validate)
    {
        this.validateServerSsl = validate;
    }

    void initializeProperties(Dictionary<string, object> userConfig = null)
    {
        var properties = this.describe();

        var extendedProperties = this.deepExtend(properties, userConfig);

        this.version = SafeString(extendedProperties, "version", null);

        // credentials initis
        this.requiredCredentials = SafeValue(extendedProperties, "requiredCredentials") as dict;

        this.apiKey = SafeString(extendedProperties, "apiKey", null);
        this.secret = SafeString(extendedProperties, "secret", null);
        this.password = SafeString(extendedProperties, "password", null);
        this.login = SafeString(extendedProperties, "login", null);
        this.twofa = SafeString(extendedProperties, "twofa", null);
        this.privateKey = SafeString(extendedProperties, "privateKey", null);
        this.walletAddress = SafeString(extendedProperties, "walletAddress", null);
        this.token = SafeString(extendedProperties, "token", null);
        this.uid = SafeString(extendedProperties, "uid", null);
        this.accountId = SafeString(extendedProperties, "accountId", null);

        this.userAgents = SafeValue(extendedProperties, "userAgents", userAgents) as dict;
        this.userAgent = SafeString(extendedProperties, "userAgent");
        this.timeout = SafeInteger(extendedProperties, "timeout", 10000) ?? 10000;
        this.id = SafeString(extendedProperties, "id");

        this.alias = (bool)SafeValue(extendedProperties, "alias", false);

        this.api = SafeValue(extendedProperties, "api") as dict;
        this.hostname = SafeString(extendedProperties, "hostname");
        this.urls = SafeValue(extendedProperties, "urls") as dict;
        this.RefreshUrlsViews();
        this.limits = SafeValue(extendedProperties, "limits") as dict;

        this.streaming = SafeValue(extendedProperties, "streaming") as dict;

        // handle options
        var extendedOptions = safeDict(extendedProperties, "options");
        if (extendedOptions != null)
        {
            extendedOptions = this.deepExtend(this.getDefaultOptions(), extendedOptions);
            var extendedDict = extendedOptions as dict;
            this.options = new System.Collections.Concurrent.ConcurrentDictionary<string, object>(extendedDict);
        }
        else
        {
            var dict2 = this.getDefaultOptions() as dict;
            this.options = new System.Collections.Concurrent.ConcurrentDictionary<string, object>(dict2);
        }
        this.verbose = (bool)this.safeValue(extendedProperties, "verbose", false);
        this.timeframes = SafeValue(extendedProperties, "timeframes", null) as dict;
        this.fees = SafeValue(extendedProperties, "fees") as dict;
        this.has = SafeValue(extendedProperties, "has") as dict;
        this.httpExceptions = SafeValue(extendedProperties, "httpExceptions") as dict;
        this.exceptions = SafeValue(extendedProperties, "exceptions") as dict;
        this.markets = SafeValue(extendedProperties, "markets") as dict;
        var propCurrencies = SafeValue(extendedProperties, "currencies") as dict;
        if (propCurrencies != null && propCurrencies.Keys.Count > 0)
        {
            this.currencies = propCurrencies;
        }
        // this.currencies = SafeValue(extendedProperties, "currencies", null) as dict;
        this.rateLimit = SafeFloat(extendedProperties, "rateLimit", -1) ?? -1;
        this.status = SafeValue(extendedProperties, "status") as dict;
        this.precisionMode = SafeInteger(extendedProperties, "precisionMode", this.precisionMode);
        var paddingModeOp = SafeInteger(extendedProperties, "paddingMode", this.paddingMode);
        if (paddingModeOp != null)
        {
            this.paddingMode = ((int)paddingModeOp);

        }
        this.commonCurrencies = SafeValue(extendedProperties, "commonCurrencies") as dict;
        var subVal = SafeValue(extendedProperties, "substituteCommonCurrencyCodes", true);
        this.substituteCommonCurrencyCodes = subVal != null ? (bool)subVal : true;
        this.name = SafeString(extendedProperties, "name");
        this.httpsProxy = SafeString(extendedProperties, "httpsProxy");
        this.httpProxy = SafeString(extendedProperties, "httpProxy");
        this.newUpdates = SafeValue(extendedProperties, "newUpdates") as bool? ?? true;
        this.validateServerSsl = SafeValue(extendedProperties, "validateServerSsl") as bool? ?? true;
        this.accounts = SafeValue(extendedProperties, "accounts") as List<object>;
        this.features = SafeValue(extendedProperties, "features", features) as dict;
        this.rollingWindowSize = (int)(SafeInteger(extendedProperties, "rollingWindowSize") ?? 0.0);
        this.rateLimiterAlgorithm = SafeString(extendedProperties, "rateLimiterAlgorithm", "leakyBucket");
        this.returnResponseHeaders = (bool)SafeValue(extendedProperties, "returnResponseHeaders", false);
        this.fetchHistoryCacheSize = (int)(SafeInteger(extendedProperties, "fetchHistoryCacheSize") ?? 0.0);
    }

    public delegate Task<T> WebApiEndpoint<T>(object parameters);
    public delegate Task<List<T>> PagedEndpoint<T>(string symbol, Int64? since, Int64? limit, IDictionary<string, object> parameters);
    public delegate Task<List<T>> TimeframeEndpoint<T>(string symbol, string timeframe, Int64? since, Int64? limit, IDictionary<string, object> parameters);
    public delegate Task<List<T>> SymbolsEndpoint<T>(IList<object> symbols, IDictionary<string, object> parameters);
    public delegate Task<List<T>> SymbolsPagedEndpoint<T>(IList<object> symbols, Int64? since, Int64? limit, IDictionary<string, object> parameters);
    public delegate Task<IList<object>> SymbolObjectEndpoint(string? symbol, IDictionary<string, object>? parameters);
    public delegate Task<List<T>> AccountsEndpoint<T>(IDictionary<string, object> parameters);

    public static List<object> FromTyped<T>(List<T> value) => (List<object>)FromTyped((object)value);

    // Typed list overloads for list-accepting parser overrides (forward to object virtual when not overridden)
    public virtual List<ccxt.LeverageTier> parseMarketLeverageTiers(IList<object> info, IDictionary<string, object> market = null)
        => this.parseMarketLeverageTiers((object)info, market);
    public virtual Dictionary<string, object> parseDepositWithdrawFees(IList<object> response, IList<object> codes = null, string? currencyIdKey = null)
        => this.parseDepositWithdrawFees((object)response, codes, currencyIdKey);
    public virtual Dictionary<string, object> parseLeverageTiers(IList<object> response, IList<object> symbols = null, string marketIdKey = null)
        => this.parseLeverageTiers((object)response, symbols, marketIdKey);
    public virtual ccxt.OrderBook parseOrderBook(IList<object> orderbook, object symbol, object timestamp = null, object bidsKey = null, object asksKey = null, object priceKey = null, object amountKey = null, object countOrIdKey = null)
        => this.parseOrderBook((object)orderbook, symbol, timestamp, bidsKey, asksKey, priceKey, amountKey, countOrIdKey);
    public IDictionary<string, object> setMarkets(IDictionary<string, object> markets, object currencies = null)
        => this.setMarkets(markets == null ? null : new List<object>(markets.Values), currencies);
    public IDictionary<string, object> setMarkets(List<MarketInterface> markets, object currencies = null)
        => this.setMarkets(FromTyped(markets), currencies);
    public virtual Dictionary<string, object> filterOutByArray(IList<object> objects, string key, object values)
        => (Dictionary<string, object>)this.filterOutByArray(objects, key, values, true);
    public virtual List<object> getListFromObjectValues(IDictionary<string, object> objects, string key)
        => this.getListFromObjectValues(objects == null ? null : new List<object>(objects.Values), key);
    public virtual Dictionary<string, object> filterByArray(IList<object> objects, string key, object values)
        => (Dictionary<string, object>)this.filterByArray(objects, key, values, true);
    public virtual Dictionary<string, object> filterByArray(IDictionary<string, object> objects, string key, object values)
        => (Dictionary<string, object>)this.filterByArray(objects == null ? null : new List<object>(objects.Values), key, values, true);
    public virtual object filterByArray(IDictionary<string, object> objects, string key, object values = null, bool? indexed = null)
        => this.filterByArray(objects == null ? null : new List<object>(objects.Values), key, values, indexed);
    public virtual object filterByArrayPositions(IDictionary<string, object> objects, string key, object values = null)
        => this.filterByArrayPositions(objects == null ? null : new List<object>(objects.Values), key, values);
    public virtual object filterByArrayTickers(IDictionary<string, object> objects, string key, object values = null)
        => this.filterByArrayTickers(objects == null ? null : new List<object>(objects.Values), key, values);

    public virtual Task<List<T>> fetchPaginatedCallDeterministic<T>(object method, PagedEndpoint<T> methodEndpoint, object symbol = null, Int64? since = null, Int64? limit = null, string timeframe = null, object parameters = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallDeterministicCore(method, methodEndpoint, null, symbol, since, limit, timeframe, parameters, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallDeterministic<T>(object method, TimeframeEndpoint<T> methodTimeframeEndpoint, object symbol = null, Int64? since = null, Int64? limit = null, string timeframe = null, object parameters = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallDeterministicCore(method, null, methodTimeframeEndpoint, symbol, since, limit, timeframe, parameters, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallCursor<T>(string method, PagedEndpoint<T> pagedEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore(method, pagedEp, null, null, null, null, null, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallCursor<T>(string method, TimeframeEndpoint<T> tfEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore(method, null, tfEp, null, null, null, null, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallCursor<T>(string method, SymbolsEndpoint<T> symEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore(method, null, null, symEp, null, null, null, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallCursorSymbols<T>(string method, SymbolsPagedEndpoint<T> symPagedEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore(method, null, null, null, symPagedEp, null, null, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual Task<List<object>> fetchPaginatedCallCursor(string method, SymbolObjectEndpoint symObjEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore<object>(method, null, null, null, null, symObjEp, null, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual Task<List<T>> fetchPaginatedCallCursor<T>(string method, AccountsEndpoint<T> acctEp, object symbol = null, Int64? since = null, Int64? limit = null, object parameters = null, string? cursorReceived = null, string? cursorSent = null, object cursorIncrement = null, object maxEntriesPerRequest = null)
        => this.fetchPaginatedCallCursorCore(method, null, null, null, null, null, acctEp, symbol, since, limit, parameters, cursorReceived, cursorSent, cursorIncrement, maxEntriesPerRequest);

    public virtual bool? handleOptionBool(object methodName, string optionName, object defaultValue = null)
    {
        var value = this.handleOption(methodName, optionName, defaultValue);
        return value is bool b ? b : (bool?)null;
    }

    public virtual string? handleOptionString(object methodName, string optionName, object defaultValue = null)
    {
        var value = this.handleOption(methodName, optionName, defaultValue);
        if (value == null) return null;
        return value is string s ? s : Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture);
    }

    public virtual Int64? handleOptionInteger(object methodName, string optionName, object defaultValue = null)
    {
        var value = this.handleOption(methodName, optionName, defaultValue);
        return value == null ? (Int64?)null : this.parseToInt(value);
    }

    public virtual IDictionary<string, object> handleOptionDict(object methodName, string optionName, object defaultValue = null)
    {
        return this.handleOption(methodName, optionName, defaultValue) as IDictionary<string, object>;
    }

    public virtual List<object> handleOptionList(object methodName, string optionName, object defaultValue = null)
    {
        return this.handleOption(methodName, optionName, defaultValue) as List<object>;
    }
}
