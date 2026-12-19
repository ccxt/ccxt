using System.Collections;
using System.Text;
using System.Text.RegularExpressions;
using System.Globalization;
using System.Net;
using StarkSharp.StarkCurve.Signature;
using StarkSharp.Rpc.Utils;
using StarkSharp.StarkSharp.Base.StarkSharp.Hash;
using System.IO.Compression;
using System.Numerics;
namespace ccxt;


using dict = Dictionary<string, object>;

public partial class BaseExchange
{

    protected readonly object idLock = new object();

    protected readonly object lastNonceLock = new object();

    public BaseExchange(object userConfig2 = null)
    {
        var userConfig = (dict)userConfig2;
        this.initializeProperties(userConfig);
        var empty = new List<string>();
        transformApiNew(this.api);

        this.initHttpClient();

        this.afterConstruct(userConfig);
    }

    private void initHttpClient()
    {
        var handler = new HttpClientHandler { AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate };
        if (!this.validateServerSsl)
        {
            handler.ServerCertificateCustomValidationCallback = (request, certificate, chain, errors) => true;
        }
        if (this.httpProxy != null && this.httpProxy.ToString().Length > 0)
        {
            var proxy = new WebProxy(this.httpProxy.ToString());
            handler.Proxy = proxy;
            this.httpClient = new HttpClient(handler);
        }
        else if (this.httpsProxy != null && this.httpsProxy.ToString().Length > 0)
        {
            var proxy = new WebProxy(this.httpsProxy.ToString());
            handler.Proxy = proxy;
            this.httpClient = new HttpClient(handler);
        }
        else
        {
            this.httpClient = new HttpClient(handler);
        }
        // each request is bound by this.timeout instead (see fetch), which may be longer than HttpClient's 100 s
        this.httpClient.Timeout = System.Threading.Timeout.InfiniteTimeSpan;
    }

    private void transformApiNew(Dictionary<string, object> api, List<string> paths = null)
    {
        if (api == null)
            return;
        paths ??= new List<string>();
        List<string> keyList = new List<string>(api.Keys);
        foreach (string key in keyList)
        {
            var value = api[key];

            if (isHttpMethod(key))
            {
                var dictValue = value as dict;
                List<string> endpoints = null;
                if (dictValue != null)
                {
                    endpoints = new List<string>(dictValue.Keys);
                }
                else
                {
                    if (value is IList<object>)
                    {
                        // when endpoints are a list of string
                        endpoints = new List<string>();
                        var listValue = value as IList<object>;
                        foreach (var item in listValue)
                        {
                            endpoints.Add(item.ToString());
                        }
                    }
                }
                // var endpoints = new List<string>(dictValue.Keys);
                foreach (string endpoint in endpoints)
                {
                    double cost = 1;
                    if (dictValue != null)
                    {
                        var config = dictValue[endpoint];

                        if (config.GetType() == typeof(dict))
                        {
                            var dictConfig = config as dict;
                            var success = dictConfig.TryGetValue("cost", out var rl);
                            cost = success ? Convert.ToDouble(rl) : 1;
                        }
                        else
                        {
                            try
                            {
                                if (config != null)
                                {
                                    cost = Convert.ToDouble(config);
                                }
                            }
                            catch { }
                        }
                    }

                    // calculate the endpoint
                    // string input = string.Join("/", paths) + "/" + key + "/" + endpoint;
                    string pattern = @"[^a-zA-Z0-9]";
                    Regex rgx = new Regex(pattern);
                    var result = rgx.Split(endpoint);
                    // create unified endpoint name
                    var listKey = new List<string>() { key };
                    var pathParts = paths.Concat(listKey).Concat(result.Where(x => x.Length > 0));
                    var completePaths = pathParts.Select(x => char.ToUpperInvariant(x[0]) + x.Substring(1)).ToList();
                    var path = string.Join("", completePaths);
                    path = char.ToLowerInvariant(path[0]) + path.Substring(1); // lowercase first letter
                    var apiObj = new List<object>(paths);
                    this.transformedApi[path] = new dict {
                            { "method", key.ToUpperInvariant() },
                            { "path",   endpoint },
                            { "api",    apiObj},
                            { "cost",  cost}
                        };
                }
            }
            else
            {
                transformApiNew((dict)value, paths.Concat(new List<string> { key }).ToList());
            }
        }
    }

    // params are concretely typed: the only call site (in fetch below) passes an int
    // status code, the reason/url/method strings it already resolved from `as String` casts,
    // and the raw response body string — every use in the body behaves identically
    public void handleHttpStatusCode(int code, string? reason, string? url, string? method, string body)
    {
        var codeString = code.ToString();
        if (this.httpExceptions != null && this.httpExceptions.TryGetValue(codeString, out var codeInHttpExceptions) && codeInHttpExceptions is Type exceptionType)
        {
            var errorMessage = this.id + ' ' + method + ' ' + url + ' ' + codeString + ' ' + reason + ' ' + body;
            if (Activator.CreateInstance(exceptionType, errorMessage) is Exception ex)
            {
                throw ex;
            }
        }
    }

    // Hand-written: instantiate the matched exception Type directly via Activator.CreateInstance.
    public virtual void throwExactlyMatchedException(IDictionary<string, object> exact, object str, object message)
    {
        if (exact != null && str is string key && exact.TryGetValue(key, out var exceptionObj) && exceptionObj is Type exceptionType)
        {
            if (Activator.CreateInstance(exceptionType, message as string) is Exception ex)
            {
                throw ex;
            }
        }
    }

    public virtual void throwBroadlyMatchedException(IDictionary<string, object> broad, object str, object message)
    {
        string? broadKey = this.findBroadlyMatchedKey(broad, str);
        if (broadKey != null && broad != null && broad.TryGetValue(broadKey, out var exceptionObj) && exceptionObj is Type exceptionType)
        {
            if (Activator.CreateInstance(exceptionType, message as string) is Exception ex)
            {
                throw ex;
            }
        }
    }

    public async virtual Task<object> fetch(object url2, object method2 = null, object headers2 = null, object body2 = null)
    {

        if (fetchResponseByUrl != null)
        {
            var mockUrl = Convert.ToString(url2);
            var byUrl = fetchResponseByUrl as dict;
            object firstBody = null;
            var isFirst = true;
            foreach (var entry in byUrl)
            {
                if (isFirst)
                {
                    firstBody = entry.Value;
                    isFirst = false;
                }
                if (mockUrl.Contains(entry.Key))
                {
                    return entry.Value;
                }
            }
            return firstBody;
        }

        if (fetchResponse != null)
        {
            return fetchResponse;
        }

        var url = url2 as String;
        var method = method2 as String;
        var headers3 = headers2 as dict;
        var headers = this.extend(this.headers, headers3) as dict;
        var body = body2 as String;

        var proxyUrl = this.checkProxyUrlSettings(url, method, headers, body);
        if (proxyUrl != null)
        {
            proxyUrl = proxyUrl.ToString();
            url = proxyUrl + this.urlEncoderForProxyUrl(url).ToString();
        }

        if (this.verbose)
            this.log("fetch Request:\n" + this.id + " " + method + " " + url + "\nRequestHeaders:\n" + this.stringifyObject(headers) + "\nRequestBody:\n" + this.json(body) + "\n");

        // to do: add all proxies support
        this.checkProxySettings();
        // add headers
        // httpClient.DefaultRequestHeaders.Accept.Clear();
        // httpClient.DefaultRequestHeaders.Clear();
        var headersList = new List<string>(headers.Keys);

        var contentType = "";
        // foreach (string key in headersList)
        // {

        //     if (key.ToLower() != "content-type")
        //     {
        //         httpClient.DefaultRequestHeaders.Add(key, headers[key].ToString());
        //     }
        //     else
        //     {
        //         // can't set content type header here, because it's part of the content
        //         // check: https://nzpcmad.blogspot.com/2017/07/aspnet-misused-header-name-make-sure.html
        //         contentType = headers[key].ToString();

        //     }
        // }

        var request = new HttpRequestMessage();
        request.RequestUri = new Uri(url);

        // set user agent
        if (this.userAgent != null && this.userAgent.Length > 0)
            request.Headers.Add("User-Agent", userAgent);

        // set headers
        foreach (string key in headersList)
        {
            if (key.ToLowerInvariant() != "content-type")
            {
                request.Headers.TryAddWithoutValidation(key, headers[key].ToString());
            }
            else
            {
                // can't set content type header here, because it's part of the content
                // check: https://nzpcmad.blogspot.com/2017/07/aspnet-misused-header-name-make-sure.html
                contentType = headers[key].ToString();
            }
        }
        var result = "";
        HttpResponseMessage response = null;
        object responseBody = null;
        // the request, its response read whole, within this.timeout, as in the other languages
        var timeoutMs = Convert.ToInt32(this.timeout);
        using var timeoutSource = timeoutMs > 0 ? new System.Threading.CancellationTokenSource(timeoutMs) : new System.Threading.CancellationTokenSource();
        var timeoutToken = timeoutSource.Token;
        try
        {
            if (method == "GET")
            {
                request.Method = HttpMethod.Get;
                response = await httpClient.SendAsync(request, timeoutToken);
                result = await response.Content.ReadAsStringAsync();
            }
            else
            {
                contentType = contentType == "" ? "application/json" : contentType;
#if NET7_0_OR_GREATER
                var contentTypeHeader = new MediaTypeWithQualityHeaderValue(contentType);
#else
                var contentTypeHeader = contentType;
#endif

                if (contentType == "multipart/form-data") {
                    var formdata = new MultipartFormDataContent();
                    var body3 = body2 as dict;
                    var bodyList = body3.Keys;
                    foreach (string key in bodyList) {
                        formdata.Add(new StringContent(body3[key].ToString(), Encoding.UTF8), key);
                    }
                    request.Content = formdata;
                } else {
                    var stringContent = body != null ? new StringContent(body, Encoding.UTF8, contentTypeHeader) : null;
                    if (stringContent != null)
                    {
                        stringContent.Headers.ContentType.CharSet = "";
                    }
                    request.Content = stringContent;
                }

                if (method == "POST")
                {
                    // response = await this.httpClient.PostAsync(url, stringContent);
                    request.Method = HttpMethod.Post;
                    response = await this.httpClient.SendAsync(request, timeoutToken);
                }
                else if (method == "PUT")
                {
                    request.Method = HttpMethod.Put;
                    response = await this.httpClient.SendAsync(request, timeoutToken);
                    // response = await this.httpClient.PutAsync(url, stringContent);
                }
                else if (method == "DELETE")
                {
                    request.Method = HttpMethod.Delete;
                    response = await this.httpClient.SendAsync(request, timeoutToken);
                    // response = await this.httpClient.DeleteAsync(url);
                }
                else if (method == "PUT")
                {
                    // response = await this.httpClient.PutAsync(url, stringContent);
                    request.Method = HttpMethod.Put;
                    response = await this.httpClient.SendAsync(request, timeoutToken);
                }
                else if (method == "PATCH")
                {
                    // // workaround for the lack of putAsync
                    // // https://github.com/RicoSuter/NSwag/issues/107
                    // var methodInner = new HttpMethod("PATCH");
                    // var patchRequest = new HttpRequestMessage(methodInner, url)
                    // {
                    //     Content = stringContent
                    // };
                    request.Method = new HttpMethod("PATCH");
                    // response = await httpClient.SendAsync(patchRequest);
                    response = await httpClient.SendAsync(request, timeoutToken);
                }

                var responseEncoding = response.Content.Headers.ContentEncoding;
                if (responseEncoding.Contains("gzip"))
                {
                    using var stream = await response.Content.ReadAsStreamAsync();
                    using var decompressedStream = new GZipStream(stream, CompressionMode.Decompress);
                    using var streamReader = new StreamReader(decompressedStream);
                    result = await streamReader.ReadToEndAsync();
                }
                else
                {
                    result = await response.Content.ReadAsStringAsync();
                }
            }

        }
        catch (Exception e)
        {
            if (e is OperationCanceledException && timeoutToken.IsCancellationRequested)
            {
                throw new RequestTimeout(this.id + " " + method + " " + url + " request timed out (" + this.timeout + " ms)");
            }
            if (e is HttpRequestException || e is WebException || e is HttpListenerException) // add more exceptions here
            {
                var errorMessage = this.id + ' ' + method + ' ' + url + ' ' + e.Message;
                throw new NetworkError(errorMessage);

            }
            throw e;
        }

        this.httpClient.DefaultRequestHeaders.Clear();

        var responseHeaders = response?.Headers.ToDictionary(x => x.Key, y => y.Value.First());
        this.last_response_headers = responseHeaders;
        this.last_request_headers = headers;
        var statusCode = -1;
        if (response != null)
        {
            statusCode = (int)response.StatusCode;
        }
        var httpStatusCode = statusCode;
        var httpStatusText = response?.ReasonPhrase;

        if (this.verbose)
        {
            this.log("handleRestResponse:\n" + this.id + " " + method + " " + url + " " + httpStatusCode + " " + httpStatusText + "\nResponseHeaders:\n" + this.stringifyObject(responseHeaders) + "\nResponseBody:\n" + result + "\n");
        }

        try
        {
            responseBody = JsonHelper.Deserialize(result);
            if (this.returnResponseHeaders && responseBody is Dictionary<string, object> dict)
            {
                dict["headers"] = responseHeaders;
                responseBody = dict;
            }
        }
        catch (Exception e)
        {
            responseBody = result; // if parsing fails, return the original result
        }

        var res = handleErrors(httpStatusCode, httpStatusText, url, method, responseHeaders?.ToDictionary(x => x.Key, x => (object)x.Value), result, responseBody, headers, body);
        if (res == null)
            handleHttpStatusCode(httpStatusCode, httpStatusText, url, method, result);

        return responseBody;
    }

    // public async virtual Task<object> fetch2(string path, string api, string method, dict headers, dict body, dict parameters, dict config, dict context = null)
    // {
    //     if (this.enableRateLimit)
    //     {
    //         var cost = config["cost"]; // protect this call
    //         var now = this.milliseconds();
    //         await this.throttler.throttle(cost);
    //         var delay = this.milliseconds() - now;
    //         Console.WriteLine("throttle delay: " + delay);
    //     }
    //     this.lastRestRequestTimestamp = this.milliseconds();
    //     var request = this.sign(path, api, method, parameters, headers, body);
    //     return await fetch(request["url"] as String, request["method"] as String, request["headers"] as dict, request["body"] as dict);
    // }

    public object call(string implicitEndpoint, object parameters2)
    {
        var parameters = (dict)parameters2;
        if (this.transformedApi.TryGetValue(implicitEndpoint, out var info))
        {
            var endpointInfo = info as dict;
            var method = endpointInfo["method"] as String;
            var path = endpointInfo["path"] as String;
            var api = endpointInfo["api"] as String;
            var cost = endpointInfo["cost"] != null ? endpointInfo["cost"] : 1;

            // return await this.fetch2(path, api, method, new dict(), new dict(), parameters, new dict { { "cost", cost } });

        }
        throw new Exception("Endpoint not found!");
    }

    /// <summary>
    /// Calls one implicit API endpoint by its generated name, narrowed to the
    /// shape that endpoint's api leaf declares.
    /// </summary>
    /// <remarks>
    /// The type argument is the shape the api leaf declares in TypeScript
    /// (<c>{ 'cost': 1 } as Endpoint&lt;List&gt;</c>). <c>res</c> is already a
    /// decoded JSON value (Dictionary / List / string / null). Never answers
    /// default(T) for a useful body that merely fails to match T — that silent
    /// null emptied balances/tickers under STATIC_RESPONSE; a hard shape
    /// disagreement throws instead so the leaf can be corrected.
    /// </remarks>
    public async virtual Task<T> callAsync<T>(object implicitEndpoint2, object parameters = null)
    {
        var res = await this.callAsync(implicitEndpoint2, parameters);
        return NarrowResponse<T>(this.id + " " + Convert.ToString(implicitEndpoint2), res);
    }

    /// <summary>
    /// Narrows one already-decoded implicit API body to the shape its api leaf declares.
    /// </summary>
    public static T NarrowResponse<T>(object endpoint, object res)
    {
        if (res is T typed)
        {
            return typed;
        }
        if (res == null)
        {
            return default(T);
        }
        // declared leaf and body disagree — name both so the Endpoint<> is fixed
        throw new ExchangeError(
            "implicit API endpoint " + Convert.ToString(endpoint) + " is declared as " + DescribeShape(typeof(T))
            + " but answered with " + DescribeShape(res.GetType())
            + " — correct the Endpoint<...> assertion on its api leaf in ts/src, or call the untyped callAsync overload");
    }

    // the api-leaf spelling of a runtime/declared type, for the message above
    private static string DescribeShape(Type type)
    {
        if (type == typeof(Dictionary<string, object>) || type == typeof(IDictionary<string, object>))
        {
            return "a JSON object (Dict)";
        }
        if (type == typeof(List<object>) || type == typeof(IList<object>))
        {
            return "a JSON array (List)";
        }
        if (type == typeof(string))
        {
            return "a JSON scalar (string)";
        }
        if (type == typeof(object))
        {
            return "a JSON value (object)";
        }
        return type.Name;
    }

    public async virtual Task<object> callAsync(object implicitEndpoint2, object parameters = null)
    {
        parameters ??= new Dictionary<string, object>();
        var implicitEndpoint = (string)implicitEndpoint2;
        if (this.transformedApi.TryGetValue(implicitEndpoint, out var info))
        {
            var endpointInfo = info as dict;
            var method = endpointInfo["method"] as String;
            var path = endpointInfo["path"] as String;
            var api = endpointInfo["api"] as IList<object>;
            var cost = endpointInfo["cost"] != null ? endpointInfo["cost"] : 1;

            var res = await this.fetch2(path, api, method, parameters, new dict { { "cost", cost } });
            return res;

        }
        throw new Exception("Endpoint not found!");
    }


    public void handleErrors(int statusCode, string statusText, string url, string method, Dictionary<string, object> responseHeaders, Dictionary<string, object> responseBody, Dictionary<string, object> response, Dictionary<string, object> requestHeaders, Dictionary<string, object> requestBody)
    {
        // it is a stub method that must be virtuald in the derived exchange classes
        // throw new NotSupported (this.id + ' handleErrors() not implemented yet');
    }

    // it's 32 bits
    public int randNumber(int size)
    {
        Random random = new Random();
        string number = "";
        for (int i = 0; i < size; i++)
        {
            number += random.Next(0, 10);
        }
        return int.Parse(number);
    }
    public int binaryLength(object binary)
    {
        // callers pass a byte[] or the string `encode` hands back; anything else measures 0
        if (binary is byte[] bytes)
        {
            return bytes.Length;
        }
        return (binary is string text) ? text.Length : 0;
    }
    // Spelled out (never the `dict` alias) so the generated overrides aligned to this signature copy
    // the same C# type token the classifier's type tables name.
    public virtual Dictionary<string, object> sign(object path, object api, string method = "GET", Dictionary<string, object> headers = null, object body2 = null, object parameters2 = null)
    {
        api ??= "public";
        headers ??= new dict();
        body2 ??= new dict();
        parameters2 ??= new dict();

        var body = (dict)body2;
        var parameters = (dict)parameters2;

        var url = this.url;
        if (((string)api) == "public")
        {
            if (parameters.Keys.Count > 0)
                url += path + "?" + this.urlencode(parameters);
        }

        return new dict {
            { "url", this.url + path },
            { "method", method },
            { "headers", headers },
            { "body", body },
        };
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<Type, bool> SignHasDictOverride = new System.Collections.Concurrent.ConcurrentDictionary<Type, bool>();
    private static readonly Type[] SignDictParamTypes = new Type[] { typeof(string), typeof(IList<object>), typeof(string), typeof(Dictionary<string, object>) };

    private bool hasDictSignOverride()
    {
        Type cls = this.GetType();
        if (SignHasDictOverride.TryGetValue(cls, out bool cached))
        {
            return cached;
        }
        System.Reflection.MethodInfo mi = cls.GetMethod("sign", SignDictParamTypes);
        bool result = (mi != null) && (mi.DeclaringType != typeof(BaseExchange));
        SignHasDictOverride[cls] = result;
        return result;
    }

    private Dictionary<string, object> signEmpty()
    {
        return new Dictionary<string, object>() {
            { "url", null },
            { "method", null },
            { "headers", null },
            { "body", null },
        };
    }

    // Dict-only subclasses override the Dictionary overload; list-capable subclasses override this object front directly.
    public virtual Dictionary<string, object> sign(string path, IList<object> api = null, string method = null, object parameters = null)
    {
        if (this.hasDictSignOverride())
        {
            if (parameters == null || parameters is Dictionary<string, object>)
            {
                return this.sign(path, api, method, (Dictionary<string, object>)parameters);
            }
            if (parameters is IDictionary<string, object> idict)
            {
                return this.sign(path, api, method, new Dictionary<string, object>(idict));
            }
        }
        return this.signEmpty();
    }

    public virtual Dictionary<string, object> sign(string path, IList<object> api, string method, Dictionary<string, object> parameters)
    {
        return this.sign(path, api, method, (object)parameters);
    }

    public Int64 seconds()
    {
        double res = (DateTime.UtcNow.Subtract(new DateTime(1970, 1, 1)).TotalSeconds);
        return Convert.ToInt64(res);
    }

    public async virtual Task<IDictionary<string, object>> loadMarketsHelper(bool reload = false, IDictionary<string, object> parameters = null)
    {
        if (!reload && this.markets != null)
        {
            if (this.markets_by_id == null)
            {
                return ((IDictionary<string, object>)((object)(this.setMarkets(this.markets))));
            }
            // return Task.FromResult(this.markets);
            return ((IDictionary<string, object>)((object)(this.markets)));
        }

        IDictionary<string, object> currencies = null;
        var has = this.has as dict;
        if (has["fetchCurrencies"] != null)
        {
            currencies = await this.fetchCurrencies();
            this.options.TryAdd("cachedCurrencies", currencies);
        }
        var markets = await this.FetchMarkets();
        this.options.TryRemove("cachedCurrencies", out _);
        return ((IDictionary<string, object>)((object)(this.setMarkets(markets, currencies))));
    }

    public virtual Task<IDictionary<string, object>> loadMarkets(bool? reload2 = null, IDictionary<string, object> parameters2 = null)
    {
        var reload = reload2 == true;
        var parameters = parameters2 ?? new dict();
        if ((reload && !this.reloadingMarkets) || this.marketsLoading == null)
        {
            this.reloadingMarkets = true;
            this.marketsLoading = (this.loadMarketsHelper(reload, parameters).ContinueWith((t) =>
            {
                this.reloadingMarkets = false;
                return t.Result;
            }));
        }

        return marketsLoading;
    }

    public virtual async Task<List<MarketInterface>> FetchMarkets(IDictionary<string, object> parameters = null)
    {
        return ToMarketInterfaceList(this.markets == null ? null : new List<object>(this.markets.Values));
    }

    public virtual async Task<List<MarketInterface>> FetchMarketsWs(IDictionary<string, object> parameters = null)
    {
        return ToMarketInterfaceList(this.markets == null ? null : new List<object>(this.markets.Values));
    }

    public virtual async Task<IDictionary<string, object>> fetchCurrencies(IDictionary<string, object> parameters = null)
    {
        return ((IDictionary<string, object>)((object)(this.currencies)));
    }

    public async Task<Currencies> FetchCurrencies(IDictionary<string, object> parameters = null)
    {
        var res = await this.fetchCurrencies(parameters);
        return new Currencies(res);
    }

    public virtual async Task<IDictionary<string, object>> fetchCurrenciesWs(IDictionary<string, object> parameters = null)
    {
        return ((IDictionary<string, object>)((object)(this.currencies)));
    }

    public async Task<Currencies> FetchCurrenciesWs(IDictionary<string, object> parameters = null)
    {
        var res = await this.fetchCurrenciesWs(parameters);
        return new Currencies(res);
    }

    public void log(object s)
    {
        Console.WriteLine((string)s);
    }

    public string totp(object a)
    {
        return "";
    }

    public string uuid5(object namesp, object name)
    {
        return "";
    }

    // every path hands back distinct strings, boxed so list consumers bind without a re-box
    public List<object> unique(object obj)
    {
        if (obj is List<string> stringList)
        {
            return stringList.Distinct().Select(x => (object)x).ToList();
        }
        if (obj is List<object> objectList)
        {
             return objectList.Select(x => x.ToString()).Distinct().Select(x => (object)x).ToList();
        }
        return new List<object>();
    }

    public int parseTimeframe(object timeframe2)
    {
        var timeframe = (string)timeframe2;
        var amount = Int32.Parse(timeframe.Substring(0, timeframe.Length - 1));
        var unit = timeframe.Substring(timeframe.Length - 1);
        int scale = 0;
        if (unit == "y")
        {
            scale = 60 * 60 * 24 * 365;
        }
        else if (unit == "M")
        {
            scale = 60 * 60 * 24 * 30;
        }
        else if (unit == "w")
        {
            scale = 60 * 60 * 24 * 7;
        }
        else if (unit == "d")
        {
            scale = 60 * 60 * 24;
        }
        else if (unit == "h")
        {
            scale = 60 * 60;
        }
        else if (unit == "m")
        {
            scale = 60;
        }
        else if (unit == "s")
        {
            scale = 1;
        }
        else
        {
            throw new Exception("Invalid timeframe: " + timeframe);
        }
        return amount * scale;
    }

    public async Task throttle(object cost)
    {
        await (await this.throttler.throttle(cost));
    }

    public Dictionary<string, object> clone(IDictionary<string, object> o)
    {
        if (o == null)
        {
            return null;
        }
        var result = new dict(o.Count);
        foreach (var kvp in o)
            result[kvp.Key] = clone(kvp.Value);
        return result;
    }

    public object clone(object o)
    {
        if (o is dict srcDict)
        {
            var result = new dict(srcDict.Count);
            foreach (var kvp in srcDict)
                result[kvp.Key] = clone(kvp.Value);
            return result;
        }
        if (o is List<object> srcList)
        {
            var result = new List<object>(srcList.Count);
            foreach (var item in srcList)
                result.Add(clone(item));
            return result;
        }
        // scalars (string, number, bool, null) are immutable – return as-is
        return o;
    }

    // public virtual void setSandboxMode(object enable2)
    // {
    //     var enable = (bool)enable2;
    //     var urls = safeValue(this.urls, "api");
    //     var apiBackup = safeValue(this.urls, "apiBackup");
    //     if (enable)
    //     {
    //         var urlsDict = this.urls as dict;
    //         var test = safeValue(urlsDict, "test");
    //         var api = safeValue(urlsDict, "api");
    //         if (test != null)
    //         {
    //             if (api.GetType() == typeof(string))
    //             {
    //                 urlsDict["apiBackup"] = urls;
    //                 ((dict)this.urls)["api"] = test as dict;

    //             }
    //             else
    //             {
    //                 urlsDict["apiBackup"] = api;
    //                 ((dict)this.urls)["api"] = test; // clone here?
    //             }
    //         }
    //         else
    //         {
    //             throw new NotSupported("Sandbox mode is not supported by this exchange");

    //         }

    //     }
    //     else if (apiBackup != null)
    //     {
    //         if (api.GetType() == typeof(string))
    //         {
    //             api = apiBackup as dict;

    //         }
    //         else
    //         {
    //             api = apiBackup as dict; // clone this
    //         }
    //     }

    // }

    public void checkRequiredDependencies()
    {
        // stub to implement later
    }

    private async Task closeClient(string key, WebSocketClient client)
    {
        await client.Close();
        // the slot may hold a replacement installed while closing; never detach it unclosed
        if (this.clients.TryRemove(key, out var removed) && !ReferenceEquals(removed, client))
        {
            await removed.Close();
        }
    }

    public async Task Close(bool cleanInstanceCache = false)
    {
        // a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests)
        this.beforeClose();
        // ##### language-specific cleanup of WS & REST resources #####
        // [WS]
        var tasks = new List<Task>();
        var keys = new List<string>(this.clients.Keys);
        if (keys.Count > 0)
        {
            foreach (var key in keys)
            {
                WebSocketClient client;
                if (!this.clients.TryGetValue(key, out client))
                {
                    continue;
                }
                tasks.Add(closeClient(key, client));

            }
            await Task.WhenAll(tasks);
        }
        if (cleanInstanceCache) {
            this.cleanWsData();
        }
        // [REST]
        if (cleanInstanceCache) {
            this.cleanRestData();
        }
    }

    public async Task close()
    {
        await this.Close();
    }

    // TS `parseNumber (value, d)`: returns the parsed number, or `d` when the value is
    // missing/does not parse. The C# signature is `double?` — the box every successful
    // path already produces (Convert.ToDouble) — so a TS-valid `Num` default is
    // converted the same way SafeFloatN converts its default; returning the default
    // unchanged would erase the declared type (and box an Int64 default).
    public virtual double? parseNumber(object value, object defaultValue = null)
    {
        if (value == null || (value.GetType() == typeof(string) && value.ToString().Trim() == ""))
            return ParseNumberDefault(defaultValue);


        try
        {
            return Convert.ToDouble(value, CultureInfo.InvariantCulture);
        }
        catch (Exception e)
        {
            return ParseNumberDefault(defaultValue);
        }
        // if (this.number.GetType() == typeof(float).GetType())
        // {
        //     return double.Parse(value.ToString(), CultureInfo.InvariantCulture);
        // }
        // return value;
    }

    private static double? ParseNumberDefault(object defaultValue)
    {
        return (defaultValue == null) ? null : Convert.ToDouble(defaultValue, CultureInfo.InvariantCulture);
    }

    public BigInteger convertToBigInt(object value)
    {
        // mirrors TS BigInt(value): always return a concrete BigInteger so all ABI/eth/starknet/modPow
        // consumers receive a uniform numeric value without boxing or hex-string branching
        if (value is BigInteger bi)
        {
            return bi;
        }
        if (value is string str)
        {
            if (str.StartsWith("0x") || str.StartsWith("0X"))
            {
                return BigInteger.Parse("0" + str.Substring(2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
            }
            return BigInteger.Parse(str, CultureInfo.InvariantCulture);
        }
        return new BigInteger(Convert.ToInt64(value, CultureInfo.InvariantCulture));
    }

    public bool valueIsDefined(object value)
    {
        return value != null;
    }

    // byte[] receivers (signing seeds) keep their byte[] / List<byte> slices
    public object arraySlice(byte[] byteArray, object first, object second = null)
    {
        var firstInt = Convert.ToInt32(first);
        if (second == null)
        {
            if (firstInt < 0)
            {
                var index = byteArray.Length + firstInt;
                index = index < 0 ? 0 : index;
                return byteArray[index..].ToList();
            }
            return byteArray[firstInt..].ToList();
        }
        var secondInt2 = Convert.ToInt32(second);
        return byteArray[firstInt..secondInt2];
    }

    // typed lists keep their element type; same ranges, throws and fresh copy as the object overload
    public List<T> arraySlice<T>(IList<T> array, object first, object second = null)
    {
        var count = array.Count; // a null array throws NullReferenceException, as the object overload does
        var firstInt = Convert.ToInt32(first);
        T[] items = (array is ccxt.pro.ArrayCache && array is ccxt.pro.SlimConcurrentList<T> cache) ? cache.ToArray() : array.ToArray();
        if (second == null)
        {
            if (firstInt < 0)
            {
                var index = items.Length + firstInt;
                index = index < 0 ? 0 : index;
                return items[index..].ToList();
            }
            return items[firstInt..].ToList();
        }
        var secondInt = Convert.ToInt32(second);
        return items[firstInt..secondInt].ToList();
    }

    public List<object> arraySlice(object array, object first, object second = null)
    {
        // to do; improve this implementation to handle ArrayCache (thread-safe) better
        var firstInt = Convert.ToInt32(first);

        // a typed core hands back List<Dictionary<string, object>> / List<string> / List<T>;
        // List<T> is invariant so none of those IS an IList<object> - re-box through the
        // non-generic IList instead of throwing InvalidCastException
        IList<object> parsedArray;
        if (array is IList<object> objectList)
        {
            parsedArray = objectList;
        }
        else
        {
            var boxed = new List<object>();
            foreach (var item in (System.Collections.IList)array)
            {
                boxed.Add(item);
            }
            parsedArray = boxed;
        }
        var isArrayCache = array is ccxt.pro.ArrayCache;
        // var typedArray = (array is ArrayCache) ? (ArrayCache)array : (IList<object>array);
        if (second == null)
        {
            if (firstInt < 0)
            {
                var index = parsedArray.Count + firstInt;
                index = index < 0 ? 0 : index;

                if (isArrayCache)
                {
                    // we need to make sure our implementation of ToArray is called, otherwise
                    // it will call the default one that is not thread-safe
                    return (((array as ccxt.pro.ArrayCache).ToArray()[index..])).ToList();

                }
                else
                {
                    return (parsedArray.ToArray()[index..]).ToList();
                }
            }
            if (isArrayCache)
            {
                return ((array as ccxt.pro.ArrayCache).ToArray()[firstInt..]).ToList();
            }
            else
            {
                return (parsedArray.ToArray()[firstInt..]).ToList();

            }
        }
        var secondInt = Convert.ToInt32(second);
        if (isArrayCache)
        {
            return ((array as ccxt.pro.ArrayCache).ToArray()[firstInt..secondInt]).ToList();

        }
        else
        {
            return (parsedArray.ToArray()[firstInt..secondInt]).ToList();

        }
    }

    // every path returns the one-char string list built below; List<object> is the box the
    // generated consumers already read (getValue / getArrayLength / `(string)` element casts)
    public List<object> stringToCharsArray(object str)
    {
        var step = str.ToString().ToCharArray();
        var res = new List<object>();
        foreach (var item in step)
        {
            res.Add(item.ToString());
        }
        return res;
    }

    public Task sleep(object ms)
    {
        return Task.Delay(Convert.ToInt32(ms));
    }

    public void initThrottler()
    {
        this.throttler = new Throttler(this.tokenBucket);
    }

    public bool isEmpty(object a)
    {
        if (a == null)
            return true;
        if (a is String)
            return false; // disregard strings
        if (a is IList<object>)
            return ((IList<object>)a).Count == 0;
        if (a is IDictionary<string, object>)
            return ((IDictionary<string, object>)a).Count == 0;
        // This catches List<T>, Dictionary<K,V>, Arrays, etc. without needing to know the specific T, K, or V.
        if (a is ICollection collection)
            return collection.Count == 0;

        // This catches specialized collections that only implement IEnumerable 
        if (a is IEnumerable enumerable) {
            var enumerator = enumerable.GetEnumerator();
            return !enumerator.MoveNext(); 
        }

        return false;
    }

    public object retrieveStarkAccount(object signature, object accountClassHash, object accountProxyClassHash)
    {
        var signatureStr = signature.ToString();
        var accountClassHashStr = accountClassHash.ToString();
        var accountProxyClassHashStr = accountProxyClassHash.ToString();
        BigInteger privatekey = ECDSA.EthSigToPrivate(signatureStr);
        BigInteger publicKey = ECDSA.PrivateToStarkKey(privatekey);
        // compute address
        List<string> calldata = new List<string>{
            accountClassHash.ToString(),
            StarknetOps.CalculateFunctionSelector("initialize"),
            "2",
            publicKey.ToString("x"),
            "0",
        };
        BigInteger accountAddress = Address.ComputeStarknetAddress(
            accountProxyClassHash.ToString(),
            calldata,
            publicKey.ToString("x")
        );
        var account = createSafeDictionary();
        account["privateKey"] = privatekey.ToString("x");
        account["publicKey"] = "0x" + publicKey.ToString("x");
        account["address"] = "0x" + accountAddress.ToString("x");
        return account;
    }

    public object starknetSign(object msgHash, object privateKey)
    {
        var privateKeyString = privateKey.ToString().Replace("0x", "");
        var msgHashStr = msgHash.ToString().Replace("0x", "");
        var bigIntHash = BigInteger.Parse(msgHashStr, System.Globalization.NumberStyles.HexNumber);
        var bigIntKey = BigInteger.Parse(privateKeyString, System.Globalization.NumberStyles.HexNumber); ;
        var res = ECDSA.Sign(bigIntHash, bigIntKey);
        return this.json(new List<string> { res.R.ToString(), res.S.ToString() });
    }

    public string extendedStarknetSign(object msgHash, object privateKey)
    {
        var privateKeyString = privateKey.ToString();
        var msgHashStr = msgHash.ToString();
        var bigIntHash = extendedParseStarknetBigInteger(msgHashStr);
        var bigIntKey = extendedParseStarknetBigInteger(privateKeyString);
        var res = ECDSA.Sign(bigIntHash, bigIntKey);
        return this.json(new List<string> { res.R.ToString(), res.S.ToString() });
    }

    public BigInteger extendedParseStarknetBigInteger(string value)
    {
        if (value.StartsWith("0x", StringComparison.OrdinalIgnoreCase))
        {
            return BigInteger.Parse("00" + value[2..], System.Globalization.NumberStyles.AllowHexSpecifier);
        }
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            if ((c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'))
            {
                return BigInteger.Parse("00" + value, System.Globalization.NumberStyles.AllowHexSpecifier);
            }
        }
        return BigInteger.Parse(value, System.Globalization.CultureInfo.InvariantCulture);
    }

    public object extendedStarknetGetSelectorFromName(object name)
    {
        return StarknetOps.CalculateFunctionSelector(name.ToString());
    }

    public object extendedStarknetComputePoseidonHashOnElements(object data)
    {
        return StarknetPoseidon.HashMany(data).ToString();
    }

    public string starknetEncodeStructuredData(object domain2, object messageTypes2, object messageData2, object address)
    {
        var domain = domain2 as IDictionary<string, object>;
        var messageTypes = messageTypes2 as IDictionary<string, object>;
        var messageTypesKeys = messageTypes.Keys.ToArray();
        var domainValues = domain.Values.ToArray();
        var domainTypes = new Dictionary<string, string>();
        var messageData = messageData2 as IDictionary<string, object>;

        var typeRaw = new TypedDataRaw(); // contains all domain + message info

        // infer types from values
        foreach (var key in domain.Keys)
        {
            // var type = domainValue.GetType();
            var domainValue = domain[key];
            if (domainValue is string && (domainValue as string).StartsWith("0x"))
                domainTypes.Add(key, "address");
            else if (domainValue is string)
                domainTypes.Add(key, "string");
            else
                domainTypes.Add(key, "uint256"); // handle other use cases later
        }

        var types = new Dictionary<string, MemberDescription[]>();

        // fill in domain types
        var domainTypesDescription = new List<MemberDescription> { };
        var domainValuesArray = new List<MemberValue> { };
        var sip12Domain = new List<object[]> { };
        sip12Domain.Add(new object[]{
                "name",
                "felt"
        });
        sip12Domain.Add(new object[]{
                "chainId",
                "felt"
        });
        sip12Domain.Add(new object[]{
                "version",
                "felt"
        });
        foreach (var d in sip12Domain)
        {
            var key = d[0] as string;
            var type = d[1] as string;
            for (var i = 0; i < domain.Count; i++)
            {
                if (String.Equals(key, domain.Keys.ElementAt(i)))
                {
                    var value = domainValues[i];
                    var memberDescription = new MemberDescription();
                    memberDescription.Name = key;
                    memberDescription.Type = type;
                    domainTypesDescription.Add(memberDescription);

                    var memberValue = new MemberValue();
                    memberValue.TypeName = type;
                    memberValue.Value = value;
                    domainValuesArray.Add(memberValue);
                }
            }
        }
        types["StarkNetDomain"] = domainTypesDescription.ToArray();
        typeRaw.DomainRawValues = domainValuesArray.ToArray();

        // fill in message types
        var messageTypesDict = new Dictionary<string, string>();
        var typeName = messageTypesKeys[0];
        var messageTypesContent = messageTypes[typeName] as IList<object>;
        var messageTypesDescription = new List<MemberDescription> { };
        for (var i = 0; i < messageTypesContent.Count; i++)
        {
            var elem = messageTypesContent[i] as IDictionary<string, object>; // {\"name\":\"source\",\"type\":\"string\"}
            var name = elem["name"] as string;
            var type = elem["type"] as string;
            messageTypesDict[name] = type;
            // var key = messageTypesContent.Keys.ElementAt(i);
            // var value = messageTypesContent.Values.ElementAt(i);
            var member = new MemberDescription();
            member.Name = name;
            member.Type = type;
            messageTypesDescription.Add(member);
        }
        types[typeName] = messageTypesDescription.ToArray();

        // fill in message values
        var messageValues = new List<MemberValue> { };
        for (var i = 0; i < messageData.Count; i++)
        {

            var key = messageData.Keys.ElementAt(i);// for instance source
            var type = messageTypesDict[key];
            var value = messageData.Values.ElementAt(i); // 1
            var member = new MemberValue();
            member.TypeName = type;
            member.Value = value;
            messageValues.Add(member);
        }
        typeRaw.Message = messageValues.ToArray();
        typeRaw.Types = types;
        typeRaw.PrimaryType = typeName;

        var encodedFromRaw = new TypedData().EncodeTypedDataRaw((typeRaw), address);

        return encodedFromRaw;
    }

    public object spawn(object action, object[] args = null)
    {
        // stub to implement later
        // var task = Task.Run(() => DynamicInvoker.InvokeMethod(action, args));
        // task.Wait();
        // return task.Result;
        // var res = DynamicInvoker.InvokeMethod(action, args);
        // return res;
        var future = new Future();
        Task.Run(() =>
        {
            try
            {
                var invokedAction = DynamicInvoker.InvokeMethod(action, args);
                // Task<T> is invariant, so a narrowed implicit API method
                // (Task<Dictionary<string, object>>) is not a Task<object> —
                // normalize before testing, or its result never resolves.
                var invokedTask = Exchange.AsTaskOfObject(invokedAction);
                if (invokedTask != null)
                {
                    var res = invokedTask;
                    res.Wait();
                    future.resolve(res.Result);
                    return;
                }
                if (invokedAction is Task)
                {
                    var task = invokedAction as Task;
                    task.Wait();
                    future.resolve(task);
                    return;
                }

            }
            catch (Exception e)
            {
                future.reject(e);
            }
        });
        return future;
    }

    public void delay(object timeout2, object methodName, object[] args = null)
    {
        // Task.Delay rejects negatives; JS setTimeout treats them as 0
        Task.Delay(Math.Max(0, Convert.ToInt32(timeout2))).ContinueWith((t) => spawn(methodName, args));
    }
    public void setProperty(object obj, object property, object defaultValue = null)
    {
        var type = obj.GetType();
        var prop = type.GetProperty(property.ToString());
        if (prop != null)
        {
            prop.SetValue(obj, defaultValue);
        }
    }

    public string exceptionMessage(object exc, bool includeStack = true)
    {
        var e = exc as Exception;
        if (e != null && e is System.AggregateException)
        {
            //     foreach (var innerExc in e.InnerExceptions) {
            //         message += innerExc.Message + '\n';
            var inner = e.InnerException;
            if (inner != null)
            {
                e = inner;
            }
        }
        var message = e != null ? (includeStack ? e.ToString() : e.Message) : "Exception occurred, but no message available.";
        return message.Substring(0, Math.Min(100000, message.Length));
    }

    public object getProperty(object obj, object property, object defaultValue = null)
    {
        var type = obj.GetType();
        var name = property.ToString();

        var prop = type.GetProperty(name);
        if (prop != null) 
        {
            return prop.GetValue(obj);
        }

        var field = type.GetField(name);
        if (field != null) 
        {
            return field.GetValue(obj);
        }

        return defaultValue;
    }

    public string fixStringifiedJsonMembers(object content2)
    {
        var content = (string)content2;
        var modified = content.Replace('\\', ' ');
        modified = modified.Replace("\"{", "{");
        modified = modified.Replace("}\"", "}");
        return modified;
    }

    /// <summary>
    /// Returns the market object for a given market symbol.
    /// </summary>
    /// <remarks>
    /// <list type="table">
    /// <item>
    /// <term>market</term>
    /// <description>
    /// string : the market symbol, example: BTC/USD
    /// </description>
    /// </item>
    /// </list>
    /// </remarks>
    /// <returns> <term>Market</term>Market structure </returns>
    public Market Market(string market)
    {
        var genericMarket = this.market(market);
        return new Market(genericMarket);
    }

    /// <summary>
    /// Returns the Currency object for a given market symbol.
    /// </summary>
    /// <remarks>
    /// <list type="table">
    /// <item>
    /// <term>market</term>
    /// <description>
    /// string : the currency code, example: BTC
    /// </description>
    /// </item>
    /// </list>
    /// </remarks>
    /// <returns> <term>Currency</term>Market structure </returns>

    public Currency Currency(string currency)
    {
        var genericCurrency = this.currency(currency);
        return new Currency(genericCurrency);
    }

    /// <summary>
    /// Returns a dictionary of market objects for all markets.
    /// </summary>
    /// <remarks>
    /// </remarks>
    /// <returns> <term>Dictionary</term>string, MarketInterface</returns>
    public async Task<Dictionary<string, MarketInterface>> LoadMarkets()
    {
        var res = await this.loadMarkets();
        var dictRest = res as Dictionary<string, object>;
        var returnRest = new Dictionary<string, MarketInterface>();
        foreach (var item in dictRest)
        {
            returnRest.Add(item.Key, new MarketInterface(item.Value));
        }
        return returnRest;
        // return ((IList<object>)res).Select(item => new MarketInterface(item)).ToList<MarketInterface>();
    }

    public string randomBytes(object length2)
    {
        var length = Convert.ToInt32(length2);
        var bytes = new byte[length];
        using (var rng = System.Security.Cryptography.RandomNumberGenerator.Create())
        {
            rng.GetBytes(bytes);
        }
        // hex, same as ts/php (callers like interactivebrokers prefix it with '0x' and parse it as a number)
        var sb = new StringBuilder(length * 2);
        foreach (var b in bytes)
        {
            sb.Append(b.ToString("x2"));
        }
        return sb.ToString();
    }

    public void extendExchangeOptions(object options2)
    {
        var options = (dict)options2;
        var extended = this.extend(this.options, options);
        this.options = new System.Collections.Concurrent.ConcurrentDictionary<string, object>(extended);
    }

    public System.Collections.Concurrent.ConcurrentDictionary<string, object> convertToSafeDictionary(object obj)
    {
        return new System.Collections.Concurrent.ConcurrentDictionary<string, object>((IDictionary<string, object>)obj);
    }

    // reads a PEM-encoded DH parameters file (DER SEQUENCE { INTEGER prime, INTEGER generator }) and returns the prime as a hex string
    public string readDhParam(object path)
    {
        var pem = this.readFile(path);
        var der = Convert.FromBase64String(Regex.Replace(pem, @"-----[^-]+-----|\s", ""));
        var pos = 0;
        Func<int> readByte = () =>
        {
            if (pos >= der.Length)
            {
                throw new ExchangeError(this.id + " readDhParam() unexpected end of the DH_param file");
            }
            return der[pos++];
        };
        Func<int> readLen = () =>
        {
            var len = readByte();
            if ((len & 0x80) != 0)
            {
                var n = len & 0x7f;
                len = 0;
                for (var i = 0; i < n; i++)
                {
                    len = (len << 8) | readByte();
                }
            }
            return len;
        };
        Func<string> readInt = () =>
        {
            if (readByte() != 0x02)
            {
                throw new ExchangeError(this.id + " readDhParam() expected INTEGER while reading DH_param file");
            }
            var len = readLen();
            if (pos + len > der.Length)
            {
                throw new ExchangeError(this.id + " readDhParam() unexpected end of the DH_param file");
            }
            var sb = new StringBuilder(len * 2);
            for (var i = pos; i < pos + len; i++)
            {
                sb.Append(der[i].ToString("x2"));
            }
            pos += len;
            var hex = sb.ToString();
            return hex.StartsWith("00") ? hex.Substring(2) : hex; // strip sign byte
        };
        if (readByte() != 0x30)
        {
            throw new ExchangeError(this.id + " readDhParam() expected SEQUENCE while reading DH_param file");
        }
        readLen();
        var prime = readInt();
        readInt(); // generator
        return prime;
    }

    private static BigInteger toUnsignedBigInteger(object value)
    {
        if (value is BigInteger bi)
        {
            return bi;
        }
        if (value is string str)
        {
            if (str.StartsWith("0x") || str.StartsWith("0X"))
            {
                // leading zero keeps BigInteger.Parse from reading the top bit as a sign
                return BigInteger.Parse("0" + str.Substring(2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
            }
            return BigInteger.Parse(str, CultureInfo.InvariantCulture);
        }
        return new BigInteger(Convert.ToInt64(value, CultureInfo.InvariantCulture));
    }

    public BigInteger modPow(object b, object exponent, object modulus)
    {
        return BigInteger.ModPow(toUnsignedBigInteger(b), toUnsignedBigInteger(exponent), toUnsignedBigInteger(modulus));
    }

    // big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
    public byte[] bigToBytes(object value)
    {
        var hex = toUnsignedBigInteger(value).ToString("x").TrimStart('0');
        if (hex.Length == 0)
        {
            hex = "0";
        }
        if ((hex.Length % 2) == 1)
        {
            hex = "0" + hex;
        }
        if (Convert.ToInt32(hex.Substring(0, 1), 16) >= 8)
        {
            hex = "00" + hex; // prepend the sign byte
        }
        return this.base16ToBinary(hex);
    }

    // a present option value of another type is a user error: throw instead of coercing
    public string checkOptionString(object methodName, object optionName, object value)
    {
        if (value == null || value is string)
        {
            return value as string;
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be a string");
    }

    public bool? checkOptionBool(object methodName, object optionName, object value)
    {
        if (value == null)
        {
            return null;
        }
        if (value is bool b)
        {
            return b;
        }
        // "true"/"false" strings and 1/0 numbers read as booleans; anything else throws
        if ((value is string s && s == "true") || ((value is int || value is long || value is double) && System.Convert.ToDouble(value) == 1))
        {
            return true;
        }
        if ((value is string s2 && s2 == "false") || ((value is int || value is long || value is double) && System.Convert.ToDouble(value) == 0))
        {
            return false;
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be a boolean");
    }

    // any JS number box (int, Int64, double) with an integral value reads as Int64; fractions, strings and others throw
    public Int64? checkOptionInteger(object methodName, object optionName, object value)
    {
        if (value == null)
        {
            return null;
        }
        switch (value)
        {
            case Int64 l:
                return l;
            case int i:
                return i;
            case double d when Math.Floor(d) == d && !double.IsInfinity(d):
                return Convert.ToInt64(d);
        }
        throw new BadRequest(this.id + " " + (methodName == null ? "exchange-wide" : methodName + "()") + " option " + optionName + " must be an integer");
    }

    public IDictionary<string, object> createSafeDictionary(bool isWs = false)
    {
        // ws caches are concurrent; REST-side maps stay plain dictionaries like markets/has/fees
        return isWs ? (IDictionary<string, object>)new System.Collections.Concurrent.ConcurrentDictionary<string, object>() : new dict();
    }

    // typed-row twin for caches declared with a typed element (ohlcvs)
    public IDictionary<string, V> createSafeDictionary<V>(bool isWs = false)
    {
        return isWs ? (IDictionary<string, V>)new System.Collections.Concurrent.ConcurrentDictionary<string, V>() : new Dictionary<string, V>();
    }

    public IDictionary<string, object> mapToSafeMap(object obj)
    {
        return (IDictionary<string, object>)obj;
    }

    public IDictionary<string, List<object>> mapToSafeMap(IDictionary<string, List<object>> obj)
    {
        return obj;
    }

    public IDictionary<string, object> safeMapToMap(object obj)
    {
        return (IDictionary<string, object>)obj;
    }

    public class DynamicInvoker
    {
        public static object InvokeMethod(object action, object[] parameters)
        {
            // var methodName = (string)methodName2;
            // // Assuming the method is in the current class for simplicity
            // MethodInfo methodInfo = typeof(DynamicInvoker).GetMethod(methodName);

            // if (methodInfo != null)
            // {
            //     Delegate methodDelegate = Delegate.CreateDelegate(typeof(Action), methodInfo);
            //     methodDelegate.DynamicInvoke(parameters);
            // }
            // else
            // {
            //     throw new Exception("Method not found.");
            // }
            Delegate myDelegate = action as Delegate;

            // Get parameter types
            // MethodInfo methodInfo = myDelegate.Method;
            // ParameterInfo[] parametersAux = methodInfo.GetParameters();

            // Prepare arguments (in a real scenario, these would be dynamically determined)
            // object[] args = new object[parametersAux.Length];
            // args[0] = 123; // Assuming the first parameter is an int
            // args[1] = "Hello"; // Assuming the second parameter is a string

            // Dynamically invoke the action
            var result = myDelegate.DynamicInvoke(parameters);
            return result;
        }
    }

    public async Task<object> getZKContractSignatureObj(object seed, object parameters)
    {
        throw new Exception("Apex currently does not support create order in C# language");
    }

    public async Task<object> getZKTransferSignatureObj(object seed, object parameters)
    {
        throw new Exception("Apex currently does not support create order in C# language");
    }

    public async Task<object> loadDydxProtos()
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public Int64 toDydxLong(object numStr)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    // The body is a single throw (no return path), so the declared type is free; the
    // Dictionary spelling is what lets dydx#retrieveCredentials's `credentials` local join
    // its safeDict initializer (IDictionary) with this write.
    public Dictionary<string, object> retrieveDydxCredentials(object entropy)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxForSimulation(
        object message,
        object memo,
        object sequence,
        object publicKey)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxForSigning(
        object message,
        object memo,
        object chainId,
        object account,
        object authenticators,
        object fee)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxRaw(object signDoc, object signature)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public bool isBinaryMessage(object msg)
    {
        if (msg is byte[] bytes)
        {
            return bytes.Length > 0;
        }
        if (msg is string str)
        {
            return str.StartsWith("0x") && str.Length > 2;
        }
        return false;
    }

    public object decodeProtoMsg(object data)
    {
        if (data is not byte[] bytes)
            throw new Exception("Data is not a valid byte array for protobuf decoding.");
        return MexcProto.Decode(bytes);
    }

    // MEXC PushDataV3ApiWrapper. Key by the entire wire tag so a field with an
    // unexpected wire type is skipped just like an unknown field.
    private static class MexcProto
    {
        private enum Kind { Text, Int32, Int64, Bool, Body, Repeated }

        private sealed class Schema : Dictionary<ulong, (string Name, Kind Type, Schema? Nested, bool Optional)>
        {
            public void Add(ulong number, string name, Kind type = Kind.Text, bool optional = false) =>
                base.Add((number << 3) | (type == Kind.Text ? 2UL : 0UL), (name, type, null, optional));

            public void Add(ulong number, string name, Kind type, Schema nested) =>
                base.Add((number << 3) | 2, (name, type, nested, false));
        }

        private static readonly Schema Level = new() { { 1, "price" }, { 2, "quantity" } };
        private static readonly Schema Depths = new() {
            { 1, "asks", Kind.Repeated, Level }, { 2, "bids", Kind.Repeated, Level }, { 3, "eventType" }, { 4, "version" }
        };
        private static readonly Schema Deals = new() {
            { 1, "deals", Kind.Repeated, new Schema {
                { 1, "price" }, { 2, "quantity" }, { 3, "tradeType", Kind.Int32 }, { 4, "time", Kind.Int64 }
            } }, { 2, "eventType" }
        };
        private static readonly Schema BookTicker = new() {
            { 1, "bidPrice" }, { 2, "bidQuantity" }, { 3, "askPrice" }, { 4, "askQuantity" }
        };
        private static readonly Schema MiniTicker = new() {
            { 1, "symbol" }, { 2, "price" }, { 3, "rate" }, { 4, "zonedRate" }, { 5, "high" }, { 6, "low" },
            { 7, "volume" }, { 8, "quantity" }, { 9, "lastCloseRate" }, { 10, "lastCloseZonedRate" },
            { 11, "lastCloseHigh" }, { 12, "lastCloseLow" }
        };
        private static readonly Schema Wrapper = new() {
            { 1, "channel" }, { 3, "symbol", Kind.Text, true }, { 4, "symbolId", Kind.Text, true },
            { 5, "createTime", Kind.Int64, true }, { 6, "sendTime", Kind.Int64, true },
            { 301, "publicDeals", Kind.Body, Deals },
            { 302, "publicIncreaseDepths", Kind.Body, Depths },
            { 303, "publicLimitDepths", Kind.Body, Depths },
            { 304, "privateOrders", Kind.Body, new Schema {
                { 1, "id" }, { 2, "clientId" }, { 3, "price" }, { 4, "quantity" }, { 5, "amount" }, { 6, "avgPrice" },
                { 7, "orderType", Kind.Int32 }, { 8, "tradeType", Kind.Int32 }, { 9, "isMaker", Kind.Bool },
                { 10, "remainAmount" }, { 11, "remainQuantity" }, { 12, "lastDealQuantity", Kind.Text, true },
                { 13, "cumulativeQuantity" }, { 14, "cumulativeAmount" }, { 15, "status", Kind.Int32 },
                { 16, "createTime", Kind.Int64 }, { 17, "market", Kind.Text, true }, { 18, "triggerType", Kind.Int32, true },
                { 19, "triggerPrice", Kind.Text, true }, { 20, "state", Kind.Int32, true }, { 21, "ocoId", Kind.Text, true },
                { 22, "routeFactor", Kind.Text, true }, { 23, "symbolId", Kind.Text, true }, { 24, "marketId", Kind.Text, true },
                { 25, "marketCurrencyId", Kind.Text, true }, { 26, "currencyId", Kind.Text, true }
            } },
            { 305, "publicBookTicker", Kind.Body, BookTicker },
            { 306, "privateDeals", Kind.Body, new Schema {
                { 1, "price" }, { 2, "quantity" }, { 3, "amount" }, { 4, "tradeType", Kind.Int32 },
                { 5, "isMaker", Kind.Bool }, { 6, "isSelfTrade", Kind.Bool }, { 7, "tradeId" }, { 8, "clientOrderId" },
                { 9, "orderId" }, { 10, "feeAmount" }, { 11, "feeCurrency" }, { 12, "time", Kind.Int64 }
            } },
            { 307, "privateAccount", Kind.Body, new Schema {
                { 1, "vcoinName" }, { 2, "coinId" }, { 3, "balanceAmount" }, { 4, "balanceAmountChange" },
                { 5, "frozenAmount" }, { 6, "frozenAmountChange" }, { 7, "type" }, { 8, "time", Kind.Int64 }
            } },
            { 308, "publicSpotKline", Kind.Body, new Schema {
                { 1, "interval" }, { 2, "windowStart", Kind.Int64 }, { 3, "openingPrice" }, { 4, "closingPrice" },
                { 5, "highestPrice" }, { 6, "lowestPrice" }, { 7, "volume" }, { 8, "amount" }, { 9, "windowEnd", Kind.Int64 }
            } },
            { 309, "publicMiniTicker", Kind.Body, MiniTicker },
            { 310, "publicMiniTickers", Kind.Body, new Schema { { 1, "items", Kind.Repeated, MiniTicker } } },
            { 311, "publicBookTickerBatch", Kind.Body, new Schema { { 1, "items", Kind.Repeated, BookTicker } } },
            { 312, "publicIncreaseDepthsBatch", Kind.Body, new Schema {
                { 1, "items", Kind.Repeated, Depths }, { 2, "eventType" }
            } },
            { 313, "publicAggreDepths", Kind.Body, new Schema {
                { 1, "asks", Kind.Repeated, Level }, { 2, "bids", Kind.Repeated, Level }, { 3, "eventType" },
                { 4, "fromVersion" }, { 5, "toVersion" }
            } },
            { 314, "publicAggreDeals", Kind.Body, Deals },
            { 315, "publicAggreBookTicker", Kind.Body, BookTicker }
        };

        public static Dictionary<string, object> Decode(byte[] data) => ReadMessage(data, 0, data.Length, Wrapper);

        private static ulong ReadVarint(byte[] data, ref int pos, int end)
        {
            ulong value = 0;
            for (int shift = 0; pos < end && shift < 64; shift += 7)
            {
                byte b = data[pos++];
                if (shift == 63 && b > 1) break;
                value |= (ulong)(b & 0x7f) << shift;
                if (b < 0x80) return value;
            }
            throw new FormatException("Failed to decode protobuf message: invalid varint.");
        }

        private static dict ReadMessage(byte[] data, int pos, int end, Schema schema, dict? result = null)
        {
            result ??= new dict();
            string? body = null;
            while (pos < end)
            {
                ulong tag = ReadVarint(data, ref pos, end);
                if (tag < 8 || tag > uint.MaxValue)
                    throw new FormatException("Failed to decode protobuf message: invalid tag.");
                ulong wire = tag & 7;
                ulong value = wire switch {
                    0 or 2 => ReadVarint(data, ref pos, end),
                    1 => 8,
                    5 => 4,
                    _ => throw new FormatException("Failed to decode protobuf message: invalid wire type.")
                };
                int start = pos;
                if (wire != 0)
                {
                    if (value > (ulong)(end - pos))
                        throw new FormatException("Failed to decode protobuf message: truncated field.");
                    pos += (int)value;
                }
                if (!schema.TryGetValue(tag, out var field)) continue;
                if (field.Type == Kind.Body)
                {
                    // The body is a oneof: merge consecutive occurrences of the same variant only.
                    if (body != null && body != field.Name) result.Remove(body);
                    body = field.Name;
                    result.TryGetValue(body, out var previous);
                    result[body] = ReadMessage(data, start, pos, field.Nested!, previous as dict);
                }
                else if (field.Type == Kind.Repeated)
                {
                    if (!result.TryGetValue(field.Name, out var items))
                        result[field.Name] = items = new List<object>();
                    ((List<object>)items).Add(ReadMessage(data, start, pos, field.Nested!));
                }
                else if (value == 0 && !field.Optional)
                {
                    // Preserve proto3 JSON's omission of implicit defaults, but not explicit optionals.
                    result.Remove(field.Name);
                }
                else
                {
                    // The old JSON round trip returned int64 as decimal text and int32 as boxed long.
                    result[field.Name] = field.Type switch {
                        Kind.Int64 => unchecked((long)value).ToString(CultureInfo.InvariantCulture),
                        Kind.Int32 => (long)unchecked((int)value),
                        Kind.Bool => value != 0,
                        _ => Encoding.UTF8.GetString(data, start, pos - start)
                    };
                }
            }
            return result;
        }
    }

    public void lockId()
    {
        Monitor.Enter(this.idLock);
    }

    public void unlockId()
    {
        Monitor.Exit(this.idLock);
    }

    public void lockLastNonce()
    {
        Monitor.Enter(this.lastNonceLock);
    }

    public void unlockLastNonce()
    {
        Monitor.Exit(this.lastNonceLock);
    }


}

public static class BoolExtensions
{
    public static string ToString(this bool _bool)
    {
        return _bool.ToString().ToLowerInvariant();
    }
}
