'use strict';

Object.defineProperty(exports, '__esModule', { value: true });

var secp256k1_js = require('@noble/curves/secp256k1.js');
var sha3_js = require('@noble/hashes/sha3.js');
var starknet = require('@scure/starknet');
var sha2_js = require('@noble/hashes/sha2.js');
var legacy_js = require('@noble/hashes/legacy.js');
var functions = require('./functions.js');
var errors = require('./errors.js');
var Precise = require('./Precise.js');
var WsClient = require('./ws/WsClient.js');
var Future = require('./ws/Future.js');
var OrderBook = require('./ws/OrderBook.js');
var totp = require('./functions/totp.js');
var cryptoDecrypt = require('./functions/crypto-decrypt.js');
var ethabi = require('./functions/ethabi.js');
var zklinkSdkWeb = require('../static_dependencies/zklink/zklink-sdk-web.js');
var starknet$1 = require('./functions/starknet.js');
require('../static_dependencies/dydx-v4-client/helpers.js');
var index = require('../static_dependencies/dydx-v4-client/long/index.cjs.js');
var io = require('./functions/io.js');

function _interopNamespace(e) {
    if (e && e.__esModule) return e;
    var n = Object.create(null);
    if (e) {
        Object.keys(e).forEach(function (k) {
            if (k !== 'default') {
                var d = Object.getOwnPropertyDescriptor(e, k);
                Object.defineProperty(n, k, d.get ? d : {
                    enumerable: true,
                    get: function () { return e[k]; }
                });
            }
        });
    }
    n["default"] = e;
    return Object.freeze(n);
}

// ----------------------------------------------------------------------------
const { isNode, isBun, selfIsDefined, deepExtend, extend, clone, unique, indexBy, sortBy, sortBy2, safeFloat2, groupBy, aggregate, uuid, unCamelCase, precisionFromString, Throttler, capitalize, now, decimalToPrecision, safeValue, safeValue2, safeString, safeString2, seconds, milliseconds, binaryToBase16, numberToBE, base16ToBinary, iso8601, omit, isJsonEncodedObject, safeInteger, sum, omitZero, implodeParams, extractParams, json, binaryConcat, hash, 
// ecdsa,
arrayConcat, encode, urlencode, hmac, numberToString, roundTimeframe, parseTimeframe, safeInteger2, safeStringLower, parse8601, yyyymmdd, safeStringUpper, safeTimestamp, binaryConcatArray, ymdhms, stringToBase64, decode, uuid22, safeIntegerProduct2, safeIntegerProduct, safeStringLower2, yymmdd, base58ToBinary, binaryToBase58, safeTimestamp2, rawencode, keysort, sort, inArray, isEmpty, filterBy, uuid16, safeFloat, base64ToBinary, safeStringUpper2, urlencodeWithArrayRepeat, microseconds, binaryToBase64, strip, toArray, safeFloatN, safeIntegerN, safeIntegerProductN, safeTimestampN, safeValueN, safeStringN, safeStringLowerN, safeStringUpperN, urlencodeNested, urlencodeBase64, parseDate, ymd, base64ToString, crc32, packb, TRUNCATE, ROUND, DECIMAL_PLACES, NO_PADDING, TICK_SIZE, SIGNIFICANT_DIGITS, sleep, readFile, writeFile, existsFile, getTempDir, filePathToFileUrlForWindows, } = functions;
// ----------------------------------------------------------------------------
//
const dynamicImport = async (moduleName) => await (function (t) { return Promise.resolve().then(function () { return /*#__PURE__*/_interopNamespace(require(t)); }); })(/* webpackIgnore: true */ /* @vite-ignore */ moduleName); // both bundler hints needed so optional proxy-agent modules are not statically resolved, see https://github.com/ccxt/ccxt/issues/21555
let protobufMexc = undefined;
let encodeAsAny = undefined;
let AuthInfo = undefined;
let Tx = undefined;
let TxBody = undefined;
let TxRaw = undefined;
let SignDoc = undefined;
let SignMode = undefined;
// onJsonResponse regex, hoisted to module scope (shared safely: String.replace resets
// lastIndex on the global regex) - profiled neutral vs a function-local literal
// (<2%, within noise, V8 caches the compiled literal anyway), kept hoisted for tidiness
// snake_case aliases of prototype members, computed once per class as flat [ camel, snake, ... ]
const aliasPairsCache = new WeakMap();
const unCamelCaseCache = new Map();
const unCamelCaseCached = (k) => {
    let snake = unCamelCaseCache.get(k);
    if (snake === undefined) {
        snake = unCamelCase(k);
        unCamelCaseCache.set(k, snake);
    }
    return snake;
};
const ownerOf = (proto, k) => {
    for (let o = proto; o !== null; o = Object.getPrototypeOf(o)) {
        if (Object.prototype.hasOwnProperty.call(o, k)) {
            return o;
        }
    }
    return undefined;
};
const prototypeAliasPairs = (proto) => {
    let pairs = aliasPairsCache.get(proto);
    if (pairs !== undefined) {
        return pairs;
    }
    pairs = [];
    for (let o = proto; o !== null; o = Object.getPrototypeOf(o)) {
        const names = Object.getOwnPropertyNames(o);
        for (let i = 0; i < names.length; i++) {
            const k = names[i];
            const snake = unCamelCaseCached(k);
            if (snake === k) {
                continue;
            }
            // a class defining both names itself needs no alias
            const owner = ownerOf(proto, k);
            if ((owner !== undefined) && (owner === ownerOf(proto, snake))) {
                continue;
            }
            pairs.push(k, snake);
        }
    }
    aliasPairsCache.set(proto, pairs);
    return pairs;
};
const QUOTE_JSON_NUMBERS_REGEX = /":([+.0-9eE-]+)(?=[,}])/g;
// -----------------------------------------------------------------------------
/**
 * @class Exchange
 */
class BaseExchange {
    // this is updated by vss.js when building
    static { this.ccxtVersion = '4.5.97'; }
    constructor(userConfig = {}) {
        this.isSandboxModeEnabled = false;
        this.certified = false;
        this.pro = false;
        this.countries = undefined;
        this.proxyUrl = undefined;
        this.proxy_url = undefined;
        this.httpProxy = undefined;
        this.http_proxy = undefined;
        this.httpsProxy = undefined;
        this.https_proxy = undefined;
        this.socksProxy = undefined;
        this.socks_proxy = undefined;
        this.userAgent = undefined;
        this.user_agent = undefined;
        this.wsProxy = undefined;
        this.ws_proxy = undefined;
        this.wssProxy = undefined;
        this.wss_proxy = undefined;
        this.wsSocksProxy = undefined;
        this.ws_socks_proxy = undefined;
        //
        this.userAgents = {
            'chrome': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/62.0.3202.94 Safari/537.36',
            'chrome39': 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/39.0.2171.71 Safari/537.36',
            'chrome100': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.4896.75 Safari/537.36',
        };
        this.headers = {};
        this.returnResponseHeaders = false;
        this.origin = '*'; // CORS origin
        this.MAX_VALUE = Number.MAX_VALUE;
        //
        this.agent = undefined; // maintained for backwards compatibility
        this.httpAgent = undefined;
        this.httpsAgent = undefined;
        this.minFundingAddressLength = 1; // used in checkAddress
        // alias -> unified network code; aliases are accepted as input but never returned
        this.networkAliases = {
            'ETH': 'ERC20',
            'TRX': 'TRC20',
            'BSC': 'BEP20',
            'BSC20': 'BEP20',
            'CRONOS': 'CRC20',
            'ARB': 'ARBITRUM',
            'ARBONE': 'ARBITRUM',
            'ARBNOVA': 'ARBITRUM_NOVA',
        };
        this.substituteCommonCurrencyCodes = true; // reserved
        this.quoteJsonNumbers = true; // quote json numbers as precise strings when a response carries precision-risky (16+ digit or exponent) numbers
        // eslint-disable-next-line no-unused-vars
        this.number = Number; // or String (a pointer to a function)
        this.handleContentTypeApplicationZip = false;
        // whether fees should be summed by currency code
        this.reduceFees = true;
        this.fetchIsNative = false;
        this.undiciModule = undefined;
        this.zlibModule = undefined; // node:zlib, for transparent response decompression on the undici.request path
        this.httpStatusTexts = {}; // node:http STATUS_CODES, undici.request carries no reason phrases
        this.fetchDispatcher = undefined; // shared keep-alive undici Agent (node only)
        this.validateServerSsl = true;
        this.validateClientSsl = false;
        this.timeout = 10000; // milliseconds
        this.verbose = false;
        this.balance = {};
        this.liquidations = undefined;
        this.orderbooks = {};
        this.tickers = {};
        this.fundingRates = {};
        this.bidsasks = {};
        this.orders = undefined;
        this.transactions = {};
        this.myLiquidations = undefined;
        this.positions = undefined;
        this.positionsByType = {};
        this.requiresWeb3 = false;
        this.enableLastJsonResponse = false;
        this.enableLastHttpResponse = true;
        this.enableLastResponseHeaders = true;
        this.last_http_response = undefined;
        this.last_json_response = undefined;
        this.last_response_headers = undefined;
        this.last_request_headers = undefined;
        this.last_request_body = undefined;
        this.last_request_url = undefined;
        this.last_request_path = undefined;
        this.fetchHistoryCache = [];
        this.fetchHistoryCacheSize = 0;
        this.id = 'Exchange';
        this.rateLimit = 2000; // milliseconds
        this.enableRateLimit = true;
        this.rollingWindowSize = 0.0; // set to 0.0 to use leaky bucket rate limiter
        this.rateLimiterAlgorithm = 'leakyBucket';
        this.symbols = [];
        this.ids = undefined;
        this.currencies = {};
        this.baseCurrencies = undefined;
        this.quoteCurrencies = undefined;
        this.currencies_by_id = undefined;
        this.codes = undefined;
        this.reloadingMarkets = undefined;
        this.hostname = undefined;
        this.precisionMode = undefined;
        this.paddingMode = undefined;
        // nested by design: exchanges declare { 'exact': {...}, 'broad': {...} }
        // and pro subclasses add a 'ws' sub-tree, with error classes as values
        this.exceptions = {};
        this.timeframes = {};
        this.version = undefined;
        this.name = undefined;
        this.httpProxyAgentModule = undefined;
        this.httpsProxyAgentModule = undefined;
        this.socksProxyAgentModule = undefined;
        this.socksProxyAgentModuleChecked = false;
        this.proxyDictionaries = {}; // proxyUrl -> undici dispatcher (native fetch path) or node-style agent (legacy fetchImplementation / ws paths), distinguished by the 'dispatch' method
        this.proxyDictionariesMaxSize = 8; // FIFO cap - an undici dispatcher entry holds ~23KB of eagerly-allocated pool state, so rotating-proxy setups would otherwise grow the cache without bound; evicted undici dispatchers are closed gracefully, evicted legacy agents are just dropped (they may still back live ws connections)
        this.alias = false;
        // WS/PRO options
        this.clients = {};
        this.newUpdates = true;
        this.streaming = {};
        // INTERNAL METHODS
        this.sleep = sleep;
        this.deepExtend = deepExtend;
        this.deepExtendSafe = deepExtend;
        this.isNode = isNode;
        this.extend = extend;
        this.clone = clone;
        this.unique = unique;
        this.indexBy = indexBy;
        this.roundTimeframe = roundTimeframe;
        this.sortBy = sortBy;
        this.sortBy2 = sortBy2;
        this.groupBy = groupBy;
        this.aggregate = aggregate;
        this.uuid = uuid;
        this.unCamelCase = unCamelCase;
        this.precisionFromString = precisionFromString;
        this.capitalize = capitalize;
        this.now = now;
        this.decimalToPrecision = decimalToPrecision;
        this.safeValue = safeValue;
        this.safeValue2 = safeValue2;
        this.safeString = safeString;
        this.safeString2 = safeString2;
        this.safeFloat = safeFloat;
        this.safeFloat2 = safeFloat2;
        this.seconds = seconds;
        this.milliseconds = milliseconds;
        this.binaryToBase16 = binaryToBase16;
        this.numberToBE = numberToBE;
        this.base16ToBinary = base16ToBinary;
        this.decryptPrivateKey = cryptoDecrypt.decryptPrivateKey;
        this.iso8601 = iso8601;
        this.omit = omit;
        this.isJsonEncodedObject = isJsonEncodedObject;
        this.safeInteger = safeInteger;
        this.sum = sum;
        this.omitZero = omitZero;
        this.implodeParams = implodeParams;
        this.extractParams = extractParams;
        this.json = json;
        this.binaryConcat = binaryConcat;
        this.hash = hash;
        this.arrayConcat = arrayConcat;
        this.encode = encode;
        this.urlencode = urlencode;
        this.hmac = hmac;
        this.numberToString = numberToString;
        this.parseTimeframe = parseTimeframe;
        this.safeInteger2 = safeInteger2;
        this.safeStringLower = safeStringLower;
        this.parse8601 = parse8601;
        this.yyyymmdd = yyyymmdd;
        this.safeStringUpper = safeStringUpper;
        this.safeTimestamp = safeTimestamp;
        this.binaryConcatArray = binaryConcatArray;
        this.ymdhms = ymdhms;
        this.yymmdd = yymmdd;
        this.stringToBase64 = stringToBase64;
        this.decode = decode;
        this.uuid22 = uuid22;
        this.safeIntegerProduct2 = safeIntegerProduct2;
        this.safeIntegerProduct = safeIntegerProduct;
        this.binaryToBase58 = binaryToBase58;
        this.base58ToBinary = base58ToBinary;
        this.base64ToBinary = base64ToBinary;
        this.safeTimestamp2 = safeTimestamp2;
        this.rawencode = rawencode;
        this.keysort = keysort;
        this.sort = sort;
        this.inArray = inArray;
        this.safeStringLower2 = safeStringLower2;
        this.safeStringUpper2 = safeStringUpper2;
        this.isEmpty = isEmpty;
        this.filterBy = filterBy;
        this.uuid16 = uuid16;
        this.urlencodeWithArrayRepeat = urlencodeWithArrayRepeat;
        this.microseconds = microseconds;
        this.binaryToBase64 = binaryToBase64;
        this.strip = strip;
        this.toArray = toArray;
        this.safeFloatN = safeFloatN;
        this.safeIntegerN = safeIntegerN;
        this.safeIntegerProductN = safeIntegerProductN;
        this.safeTimestampN = safeTimestampN;
        this.safeValueN = safeValueN;
        this.safeStringN = safeStringN;
        this.safeStringLowerN = safeStringLowerN;
        this.safeStringUpperN = safeStringUpperN;
        this.urlencodeNested = urlencodeNested;
        this.parseDate = parseDate;
        this.ymd = ymd;
        this.base64ToString = base64ToString;
        this.crc32 = crc32;
        this.packb = packb;
        this.urlencodeBase64 = urlencodeBase64;
        // io
        this.readFile = readFile;
        this.writeFile = writeFile;
        this.existsFile = existsFile;
        this.getTempDir = getTempDir;
        Object.assign(this, functions);
        //
        //     if (isNode) {
        //         this.nodeVersion = process.version.match (/\d+\.\d+\.\d+/)[0]
        //         this.userAgent = {
        //             'User-Agent': 'ccxt/' + Exchange.ccxtVersion +
        //                 ' (+https://github.com/ccxt/ccxt)' +
        //                 ' Node.js/' + this.nodeVersion + ' (JavaScript)'
        //         }
        //     }
        //
        this.options = this.getDefaultOptions(); // exchange-specific options if any
        // fetch implementation options (JS only)
        // http properties
        this.headers = {};
        this.origin = '*'; // CORS origin
        // underlying properties
        this.minFundingAddressLength = 1; // used in checkAddress
        this.substituteCommonCurrencyCodes = true; // reserved
        this.quoteJsonNumbers = true; // quote json numbers as precise strings when a response carries precision-risky numbers
        this.number = Number; // or String (a pointer to a function)
        this.handleContentTypeApplicationZip = false;
        // whether fees should be summed by currency code
        this.reduceFees = true;
        // do not delete this line, it is needed for users to be able to define their own fetchImplementation
        this.fetchImplementation = undefined;
        this.validateServerSsl = true;
        this.validateClientSsl = false;
        // default property values
        this.timeout = 10000; // milliseconds
        this.verbose = false;
        // placeholders for cached data
        this.balance = {};
        this.bidsasks = {};
        this.orderbooks = {};
        this.tickers = {};
        this.liquidations = undefined;
        this.orders = undefined;
        this.trades = {};
        this.transactions = {};
        this.ohlcvs = {};
        this.myLiquidations = undefined;
        this.myTrades = undefined;
        this.positions = undefined;
        this.positionsByType = {};
        // web3 and cryptography flags
        this.requiresWeb3 = false;
        // response handling flags and properties
        this.lastRestRequestTimestamp = 0;
        this.enableLastJsonResponse = false;
        this.enableLastHttpResponse = true;
        this.enableLastResponseHeaders = true;
        this.last_json_response = undefined;
        this.last_request_body = undefined;
        // camelCase and snake_notation support
        const instanceProperties = this;
        const instanceNames = Object.getOwnPropertyNames(this);
        for (let i = 0; i < instanceNames.length; i++) {
            const k = instanceNames[i];
            const snake = unCamelCaseCached(k);
            if (snake !== k) {
                instanceProperties[snake] = instanceProperties[k];
            }
        }
        const pairs = prototypeAliasPairs(Object.getPrototypeOf(this));
        for (let i = 0; i < pairs.length; i += 2) {
            instanceProperties[pairs[i + 1]] = instanceProperties[pairs[i]];
        }
        // merge constructor overrides to this instance
        const configEntries = Object.entries(this.describe()).concat(Object.entries(userConfig));
        for (let i = 0; i < configEntries.length; i++) {
            const [property, value] = configEntries[i];
            if ((value !== undefined) && (value !== null) && (Object.getPrototypeOf(value) === Object.prototype)) {
                instanceProperties[property] = this.deepExtend(instanceProperties[property], value);
            }
            else {
                instanceProperties[property] = value;
            }
        }
        this.newUpdates = (this.options['newUpdates'] !== undefined) ? this.options['newUpdates'] : true;
        this.afterConstruct(userConfig);
        // exchange specific libs
        this.loadExchangeSpecificFiles();
    }
    /**
     * @method
     * @name Exchange#setValidateServerSsl
     * @description enables or disables server ssl certificate validation for REST and WS connections, disable only for servers with self-signed certificates such as a local IBKR client portal gateway
     * @param {boolean} validate false skips certificate and hostname verification
     */
    setValidateServerSsl(validate) {
        this.validateServerSsl = validate;
    }
    async loadExchangeSpecificFiles() {
        if (this.id === 'mexc') {
            try {
                const compiled = await Promise.resolve().then(function () { return require('../protobuf/mexc/compiled.cjs.js'); });
                protobufMexc = compiled.default;
            }
            catch (e) {
                // TODO: handle error
            }
        }
    }
    uuid5(namespace, name) {
        const nsBytes = namespace
            .replace(/-/g, '')
            .match(/.{1,2}/g)
            .map((byte) => parseInt(byte, 16));
        const nameBytes = new TextEncoder().encode(name);
        const data = new Uint8Array([...nsBytes, ...nameBytes]);
        const nsHash = [...legacy_js.sha1(data).slice(0, 16)];
        nsHash[6] = (nsHash[6] & 0x0f) | 0x50;
        nsHash[8] = (nsHash[8] & 0x3f) | 0x80;
        const hex = nsHash
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        return [
            hex.substring(0, 8),
            hex.substring(8, 12),
            hex.substring(12, 16),
            hex.substring(16, 20),
            hex.substring(20, 32),
        ].join('-');
    }
    encodeURIComponent(...args) {
        const [value] = args;
        return encodeURIComponent(value);
    }
    /**
     * @method
     * @name Exchange#getCcxtVersion
     * @description returns the version of the ccxt library, e.g. "4.5.54", or "unknown" when the version constant is not initialized (e.g. when an exchange module is imported directly, bypassing the ccxt entry point)
     * @returns {string} the semver version of the ccxt library, or "unknown" when unavailable
     */
    getCcxtVersion() {
        const staticVersion = Exchange.ccxtVersion;
        return (staticVersion === undefined) ? 'unknown' : staticVersion;
    }
    throttle(cost = undefined) {
        return this.throttler.throttle(cost);
    }
    initThrottler() {
        this.throttler = new Throttler(this.tokenBucket);
    }
    log(...args) {
        console.log(...args);
    }
    async loadProxyModules() {
        // when loading markets, multiple parallel calls are made, so need one promise
        if (this.proxiesModulesLoading === undefined) {
            this.proxiesModulesLoading = (async () => {
                // the vendored proxy agents were removed together with the node-fetch transport -
                // the native fetch paths handle proxies through undici (see getFetchProxyDispatcher),
                // so the node-style agent modules below back only the legacy paths (user-supplied
                // fetchImplementation and ws connections) and are optional user-installed packages
                try {
                    // @ts-ignore
                    this.httpProxyAgentModule = await dynamicImport('http-proxy-agent');
                    // @ts-ignore
                    this.httpsProxyAgentModule = await dynamicImport('https-proxy-agent');
                }
                catch (e) {
                    //  when they are actually needed (in setProxyAgents) 'NotSupported' exception with install instructions is already raised
                }
                if (!this.socksProxyAgentModuleChecked) {
                    try {
                        // @ts-ignore
                        this.socksProxyAgentModule = await dynamicImport('socks-proxy-agent');
                    }
                    catch (e) {
                        // optional module, setProxyAgents raises NotSupported with install instructions when it is actually needed
                    }
                    this.socksProxyAgentModuleChecked = true;
                }
            })();
        }
        return await this.proxiesModulesLoading;
    }
    setProxyAgents(httpProxy, httpsProxy, socksProxy) {
        const cache = this.proxyDictionaries;
        let chosenAgent = undefined;
        const httpProxySet = (httpProxy !== undefined) && (httpProxy !== null) && (httpProxy !== '');
        const httpsProxySet = (httpsProxy !== undefined) && (httpsProxy !== null) && (httpsProxy !== '');
        const socksProxySet = (socksProxy !== undefined) && (socksProxy !== null) && (socksProxy !== '');
        // in browser-side, proxy modules are not supported in 'fetch/ws' methods
        if (!isNode && (httpProxySet || httpsProxySet || socksProxySet)) {
            throw new errors.NotSupported(this.id + ' - proxies in browser-side projects are not supported. You have several choices: [A] Use `exchange.proxyUrl` property to redirect requests through local/remote cors-proxy server (find sample file named "sample-local-proxy-server-with-cors" in https://github.com/ccxt/ccxt/tree/master/examples/ folder, which can be used for REST requests only) [B] override `exchange.fetch` && `exchange.watch` methods to send requests through your custom proxy');
        }
        if (httpProxySet) {
            if (this.httpProxyAgentModule === undefined) {
                throw new errors.NotSupported(this.id + ' - to use httpProxy with ccxt, at first you need install module "npm i http-proxy-agent" and then initialize proxies with `await instance.loadProxyModules()` method');
            }
            const cachedHttpAgent = cache[httpProxy];
            if ((cachedHttpAgent === undefined) || (typeof cachedHttpAgent.dispatch === 'function')) {
                // absent, or the url is occupied by an undici dispatcher from the native fetch path - (re)create the node-style agent
                this.cacheProxyDictionary(httpProxy, new this.httpProxyAgentModule.HttpProxyAgent(httpProxy));
            }
            chosenAgent = cache[httpProxy];
        }
        else if (httpsProxySet) {
            if (this.httpsProxyAgentModule === undefined) {
                throw new errors.NotSupported(this.id + ' - to use httpsProxy with ccxt, at first you need install module "npm i https-proxy-agent" and then initialize proxies with `await instance.loadProxyModules()` method');
            }
            const cachedHttpsAgent = cache[httpsProxy];
            if ((cachedHttpsAgent === undefined) || (typeof cachedHttpsAgent.dispatch === 'function')) {
                this.cacheProxyDictionary(httpsProxy, new this.httpsProxyAgentModule.HttpsProxyAgent(httpsProxy));
            }
            chosenAgent = cache[httpsProxy];
            if (chosenAgent === undefined) {
                throw new errors.ExchangeError(this.id + ' setProxyAgents() missing chosenAgent');
            }
            chosenAgent['keepAlive'] = true;
        }
        else if (socksProxySet) {
            if (this.socksProxyAgentModule === undefined) {
                throw new errors.NotSupported(this.id + ' - to use SOCKS proxy with ccxt, at first you need install module "npm i socks-proxy-agent" and then initialize proxies with `await instance.loadProxyModules()` method');
            }
            const cachedSocksAgent = cache[socksProxy];
            if ((cachedSocksAgent === undefined) || (typeof cachedSocksAgent.dispatch === 'function')) {
                this.cacheProxyDictionary(socksProxy, new this.socksProxyAgentModule.SocksProxyAgent(socksProxy));
            }
            chosenAgent = cache[socksProxy];
        }
        return chosenAgent;
    }
    async loadHttpProxyAgent() {
        // for `http://` protocol proxy-urls, we need to load `http` module only on first call
        if (this.httpAgent === undefined) {
            const httpModule = await Promise.resolve().then(function () { return /*#__PURE__*/_interopNamespace(require(/* webpackIgnore: true */ 'node:http')); });
            this.httpAgent = new httpModule.Agent();
        }
        return this.httpAgent;
    }
    getHttpAgentIfNeeded(url) {
        if (isNode) {
            // only for non-ssl proxy
            if (url.substring(0, 5) === 'ws://') {
                if (this.httpAgent === undefined) {
                    throw new errors.NotSupported(this.id + ' to use proxy with non-ssl ws:// urls, at first run  `await exchange.loadHttpProxyAgent()` method');
                }
                return this.httpAgent;
            }
        }
        return undefined;
    }
    addFetchCache(data) {
        if (this.fetchHistoryCacheSize <= 0) {
            return;
        }
        const fetchHistoryCacheLength = this.fetchHistoryCache.length;
        if (fetchHistoryCacheLength >= this.fetchHistoryCacheSize) {
            this.fetchHistoryCache.shift();
        }
        this.fetchHistoryCache.push(data);
    }
    getFetchCache() {
        return this.fetchHistoryCache;
    }
    isBinaryMessage(msg) {
        return msg instanceof Uint8Array || msg instanceof ArrayBuffer;
    }
    stringToBinary(content) {
        // same as: this.base64ToBinary (this.stringToBase64 (str));
        return this.encode(content);
    }
    binaryToString(binary) {
        return this.decode(binary);
    }
    decodeProtoMsg(data) {
        if (protobufMexc === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to decode messages, please install it with `npm install protobufjs`');
        }
        // browser case: ArrayBuffer -> Uint8Array
        let dataBytes = data;
        if (data instanceof ArrayBuffer) {
            dataBytes = new Uint8Array(data);
        }
        if (dataBytes instanceof Uint8Array) {
            const decoded = protobufMexc['PushDataV3ApiWrapper'].decode(dataBytes);
            const dict = decoded.toJSON();
            //  {
            //    "channel":"spot@public.kline.v3.api.pb@BTCUSDT@Min1",
            //    "symbol":"BTCUSDT",
            //    "symbolId":"2fb942154ef44a4ab2ef98c8afb6a4a7",
            //    "createTime":"1754737941062",
            //    "publicSpotKline":{
            //       "interval":"Min1",
            //       "windowStart":"1754737920",
            //       "openingPrice":"117317.31",
            //       "closingPrice":"117325.26",
            //       "highestPrice":"117341",
            //       "lowestPrice":"117317.3",
            //       "volume":"3.12599854",
            //       "amount":"366804.43",
            //       "windowEnd":"1754737980"
            //    }
            // }
            return dict;
        }
        return dataBytes;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#loadFetchImplementation
     * @description resolves the fetch implementation once per instance - the platform-native fetch is used everywhere (undici in node, native fetch in bun / browsers / deno), a user-supplied this.fetchImplementation always takes precedence
     * @returns {Promise<any>} a promise that resolves when the fetch client is ready
     */
    async loadFetchImplementation() {
        // one shared promise, so parallel first-requests initialize the client only once
        if (this.fetchImplementationLoading === undefined) {
            this.fetchImplementationLoading = (async () => {
                if (this.fetchImplementation !== undefined) {
                    // user-supplied custom implementation - ensure the error classes have sane defaults
                    if (this.AbortError === undefined) {
                        this.AbortError = DOMException;
                    }
                    if (this.FetchError === undefined) {
                        this.FetchError = TypeError;
                    }
                    return;
                }
                this.AbortError = DOMException;
                this.FetchError = TypeError;
                // in the browser (and webworkers / deno / bun) default to the platform's
                // built-in fetch - the undici import below is never even attempted there
                if (!isNode || isBun) {
                    if (selfIsDefined()) {
                        // fetchImplementation cannot be called on this. in browsers:
                        // TypeError Failed to execute 'fetch' on 'Window': Illegal invocation
                        // eslint-disable-next-line
                        this.fetchImplementation = self.fetch;
                    }
                    else if (typeof fetch === 'function') {
                        this.fetchImplementation = fetch;
                    }
                    else {
                        throw new errors.NotSupported(this.id + ' the built-in "fetch" function is not available in this environment, please use a modern browser, bun, or node.js 18+');
                    }
                    this.fetchIsNative = true;
                    return;
                }
                // node: prefer the undici module for tunable pooling and proxy support
                try {
                    // undici (the engine behind node's fetch) gives tunable keep-alive pooling, ProxyAgent,
                    // and the low-level undici.request api used in undiciRequest (~2x faster than undici.fetch)
                    // keep undici >= 7.29.1: 7.28.0-7.29.0 deferred every write on an idle kept-alive socket
                    // behind setTimeout(0) (~1.3ms/request, p50 1.74ms vs 0.43ms), fixed upstream in
                    // https://github.com/nodejs/undici/issues/5493 (PRs 5499 and 5707)
                    const undiciModule = await Promise.resolve().then(function () { return /*#__PURE__*/_interopNamespace(require(/* webpackIgnore: true */ 'undici')); });
                    this.undiciModule = undiciModule;
                    this.fetchImplementation = undiciModule.fetch;
                    // redirects are never followed - exchange rest apis do not redirect legitimately,
                    // so a redirect response raises NetworkError instead (see undiciRequest, and the
                    // 'redirect': 'error' request param on the whatwg-fetch paths)
                    this.fetchDispatcher = new undiciModule.Agent(this.getDispatcherOptions(true));
                    // node:zlib for transparent gzip/br/deflate response decompression (see undiciBody),
                    // node:http for the reason phrases that undici.request responses do not carry
                    this.zlibModule = await Promise.resolve().then(function () { return require(/* webpackIgnore: true */ 'node:zlib'); });
                    const httpModule = await Promise.resolve().then(function () { return /*#__PURE__*/_interopNamespace(require(/* webpackIgnore: true */ 'node:http')); });
                    this.httpStatusTexts = httpModule.STATUS_CODES;
                    this.fetchIsNative = true;
                    return;
                }
                catch (e) {
                    // some environments cannot resolve the undici module (custom bundlers, https://github.com/ccxt/ccxt/pull/20687)
                    // fall through to node's built-in global fetch below (same undici engine, default pooling)
                }
                if (typeof fetch === 'function') {
                    this.fetchImplementation = fetch;
                    this.fetchIsNative = true;
                }
                else {
                    throw new errors.NotSupported(this.id + ' the built-in "fetch" function is not available in this environment, please use node.js 18+, bun, or a modern browser');
                }
            })();
        }
        return await this.fetchImplementationLoading;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#getDispatcherOptions
     * @description builds keep-alive-tuned undici dispatcher options - every in-flight request gets its own socket (no pipelining, no h2 multiplexing), idle sockets are kept alive for reuse because exchanges are polled on the same origins repeatedly - dual-stack is explicit: autoSelectFamily enables the happy eyeballs (rfc 8305) address-family racing so ipv6 and ipv4 are both attempted (off by default on node 18), without forcing either family
     * @param {boolean} [isPlainAgent] true for undici.Agent options ('connect' tls shape), false for undici.ProxyAgent options ('requestTls' shape)
     * @returns {object} undici dispatcher options
     */
    getDispatcherOptions(isPlainAgent = false) {
        const options = {
            'keepAliveTimeout': 60 * 1000, // hold idle sockets for 60s (server keep-alive hints still apply)
            'keepAliveMaxTimeout': 10 * 60 * 1000, // cap server-suggested keep-alive at 10 minutes
            'connections': 256, // per-origin socket cap, prevents fd exhaustion under bursts
            'pipelining': 1, // one in-flight request per socket - concurrent requests never share a socket, each opens (or reuses an idle) one
            'allowH2': false, // force HTTP/1.1 - h2 would multiplex concurrent requests over one shared socket
            'autoSelectFamily': true, // happy eyeballs (rfc 8305) - race ipv6 against ipv4 instead of relying on dns answer order, dual-stack instead of accidental ipv4-only
            // the per-attempt timeout is deliberately not set here: node tries addresses sequentially,
            // aborting each attempt at the timeout before advancing, so any value below a plausible wan
            // handshake rtt makes every such origin unreachable - omitting it defers to
            // net.getDefaultAutoSelectFamilyAttemptTimeout() (250ms, tunable per host)
        };
        if (!this.shouldValidateServerSsl()) {
            const tlsOptions = { 'rejectUnauthorized': false };
            if (isPlainAgent) {
                options['connect'] = tlsOptions;
            }
            else {
                options['requestTls'] = tlsOptions;
            }
        }
        return options;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#shouldValidateServerSsl
     * @description whether server certificates should be validated, honoring both this.validateServerSsl and legacy agents constructed with rejectUnauthorized false
     * @returns {boolean} true when server ssl certificates must be validated
     */
    shouldValidateServerSsl() {
        if (!this.validateServerSsl) {
            return false;
        }
        // backwards compatibility: users disabled tls validation by passing an agent object
        const legacyAgents = [this.agent, this.httpsAgent];
        for (let i = 0; i < legacyAgents.length; i++) {
            const legacyAgent = legacyAgents[i];
            const legacyAgentOptions = (legacyAgent !== undefined && legacyAgent !== null) ? legacyAgent.options : undefined;
            if ((legacyAgentOptions !== undefined) && (legacyAgentOptions !== null) && (legacyAgentOptions.rejectUnauthorized === false)) {
                return false;
            }
        }
        return true;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#extractProxyFromAgent
     * @description backwards compatibility helper - http-proxy-agent, https-proxy-agent and socks-proxy-agent instances all carry their target on a `proxy` property (URL object or string), extract it so it can be passed to the native fetch
     * @param {object} [agent] a legacy proxy-carrying agent object
     * @returns {string|undefined} the proxy url, or undefined when the agent does not carry one
     */
    extractProxyFromAgent(agent) {
        if (agent !== undefined && agent !== null) {
            const proxy = agent['proxy'];
            if (proxy !== undefined && proxy !== null) {
                if (typeof proxy === 'string') {
                    return proxy;
                }
                if (proxy.href !== undefined) {
                    return proxy.href; // URL instance
                }
            }
        }
        return undefined;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#cacheProxyDictionary
     * @description stores a per-proxy-url transport handle (undici dispatcher or legacy node-style agent) in this.proxyDictionaries, evicting the oldest entry beyond proxyDictionariesMaxSize so rotating-proxy setups cannot grow the cache without bound - evicted or replaced undici dispatchers are closed gracefully (in-flight requests finish first), legacy agents are just dropped because live ws connections may still hold them
     * @param {string} proxyUrl the proxy url the handle serves
     * @param {any} value an undici dispatcher or a node-style agent
     * @returns {any} the cached value
     */
    cacheProxyDictionary(proxyUrl, value) {
        const cache = this.proxyDictionaries;
        const existing = cache[proxyUrl];
        if (existing !== undefined) {
            // same url switching between the dispatcher and agent families
            this.releaseProxyDictionaryEntry(existing);
        }
        else {
            const cachedProxyUrls = Object.keys(cache);
            const cachedProxyUrlsLength = cachedProxyUrls.length;
            if (cachedProxyUrlsLength >= this.proxyDictionariesMaxSize) {
                const oldestProxyUrl = cachedProxyUrls[0]; // js objects preserve string-key insertion order
                const oldestEntry = cache[oldestProxyUrl];
                delete cache[oldestProxyUrl];
                this.releaseProxyDictionaryEntry(oldestEntry);
            }
        }
        cache[proxyUrl] = value;
        return value;
    }
    /**
     * @ignore
     * @method
     * @name Exchange#releaseProxyDictionaryEntry
     * @description closes an undici dispatcher that left this.proxyDictionaries - close () drains in-flight requests before releasing sockets, and any close failure is irrelevant because the dispatcher is already unreferenced; legacy node-style agents are left untouched (never destroyed, matching the long-standing behavior, because live ws connections may still use them)
     * @param {any} entry the evicted or replaced proxyDictionaries value
     */
    releaseProxyDictionaryEntry(entry) {
        if ((entry !== undefined) && (entry !== null) && (typeof entry['dispatch'] === 'function') && (typeof entry['close'] === 'function')) {
            entry['close']().catch(() => { });
        }
    }
    /**
     * @ignore
     * @method
     * @name Exchange#getFetchProxyDispatcher
     * @description returns a cached undici ProxyAgent dispatcher for the given proxy url - undici handles http, https, socks5 and socks schemes natively; dispatchers share this.proxyDictionaries with the legacy node-style agents (entries are distinguished by the 'dispatch' method) and the cache is FIFO-capped at proxyDictionariesMaxSize entries so rotating-proxy setups cannot grow it without bound
     * @param {string} proxyUrl the proxy url, e.g. http://user:pass@host:port or socks5://host:port
     * @returns {any} an undici dispatcher
     */
    getFetchProxyDispatcher(proxyUrl) {
        const cache = this.proxyDictionaries;
        const cached = cache[proxyUrl];
        if ((cached !== undefined) && (typeof cached.dispatch === 'function')) {
            return cached;
        }
        // absent, or the url is occupied by a legacy node-style agent - (re)create the dispatcher
        const lowercaseProxyUrl = proxyUrl.toLowerCase();
        if ((lowercaseProxyUrl.indexOf('socks4:') === 0) || (lowercaseProxyUrl.indexOf('socks4a:') === 0)) {
            throw new errors.NotSupported(this.id + ' - socks4 proxies are not supported by the built-in fetch, please use a socks5:// proxy');
        }
        const options = this.getDispatcherOptions(false);
        options['uri'] = proxyUrl;
        return this.cacheProxyDictionary(proxyUrl, new this.undiciModule.ProxyAgent(options));
    }
    /**
     * @ignore
     * @method
     * @name Exchange#undiciRequest
     * @description dispatches through the low-level undici.request api and adapts the result to the minimal fetch-Response surface that handleRestResponse consumes - profiled ~2x faster end-to-end than undici.fetch (node streams instead of the WHATWG Response/Headers/web-streams machinery)
     * @param {string} url the request url
     * @param {object} params fetch-style request params ('method', 'headers', 'body', 'signal', 'dispatcher')
     * @param {string} params.method HTTP request method
     * @param {object} params.headers request headers
     * @returns {Promise<object>} an object with 'status', 'statusText', 'headers' (plain object), 'text' and 'arrayBuffer' methods
     */
    async undiciRequest(url, params) {
        const headers = params['headers'];
        if (!('Accept-Encoding' in headers) && !('accept-encoding' in headers)) {
            headers['Accept-Encoding'] = 'gzip, deflate, br'; // fetch/node-fetch parity, inflated in undiciBody
        }
        const res = await this.undiciModule.request(url, { 'method': params['method'], 'headers': headers, 'body': params['body'], 'signal': params['signal'], 'dispatcher': params['dispatcher'] });
        // undici.request follows no redirects by default and none are composed onto the
        // dispatchers - exchange rest apis do not redirect legitimately, so surface a
        // redirect response as a NetworkError instead of following it or handing its
        // (usually empty) body to handleRestResponse
        const statusCode = res.statusCode;
        const responseHeaders = res.headers;
        const location = responseHeaders['location'];
        if ((statusCode >= 300) && (statusCode < 400) && (location !== undefined)) {
            try {
                await res.body.dump(); // drain the body so the socket returns to the keep-alive pool
            }
            catch (e) {
                // a drain failure only costs the connection, the throw below is what matters
            }
            throw new errors.NetworkError(this.id + ' ' + params['method'] + ' ' + url + ' redirect to ' + location + ' was not followed (HTTP ' + statusCode + ', following redirects is disabled)');
        }
        const statusText = this.safeString(this.httpStatusTexts, statusCode, '');
        return {
            'status': res.statusCode,
            'statusText': statusText,
            'headers': responseHeaders,
            'text': () => this.undiciBody(res, false),
            'arrayBuffer': () => this.undiciBody(res, true),
        };
    }
    /**
     * @ignore
     * @method
     * @name Exchange#undiciBody
     * @description reads an undici.request response body, transparently decompressing gzip/br/deflate content-encodings via node:zlib (undici.request performs no decompression, unlike fetch)
     * @param {object} res an undici.request response
     * @param {boolean} [binary] true to return a Buffer, false to return a utf8 string
     * @returns {Promise<any>} the response body
     */
    async undiciBody(res, binary = false) {
        const responseHeaders = res.headers;
        let contentEncoding = responseHeaders['content-encoding'];
        if ((res.statusCode === 204) || (res.statusCode === 304)) {
            contentEncoding = undefined; // bodyless statuses, nothing to inflate
        }
        let decompressor = undefined;
        if ((contentEncoding === 'gzip') || (contentEncoding === 'x-gzip')) {
            decompressor = this.zlibModule.createGunzip();
        }
        else if (contentEncoding === 'br') {
            decompressor = this.zlibModule.createBrotliDecompress();
        }
        else if (contentEncoding === 'deflate') {
            decompressor = this.zlibModule.createInflate();
        }
        // ponytail: chained content-encodings ('gzip, br') are not handled - no exchange sends them,
        // and neither did the previous node-fetch implementation
        if (decompressor === undefined) {
            return binary ? await res.body.arrayBuffer() : await res.body.text();
        }
        const chunks = [];
        res.body.pipe(decompressor);
        for await (const chunk of decompressor) {
            chunks.push(chunk);
        }
        const buffer = Buffer.concat(chunks);
        return binary ? buffer : buffer.toString('utf8');
    }
    /**
     * @ignore
     * @method
     * @name Exchange#setFetchProxyOptions
     * @description attaches per-platform proxy transport options to the native fetch request params - undici dispatcher on node, the built-in `proxy` option on bun; the shared keep-alive dispatcher is attached when no proxy applies
     * @param {object} params the fetch RequestInit params, mutated in place
     * @param {string} [httpProxy] unified httpProxy setting
     * @param {string} [httpsProxy] unified httpsProxy setting
     * @param {string} [socksProxy] unified socksProxy setting
     */
    setFetchProxyOptions(params, httpProxy, httpsProxy, socksProxy) {
        // unified proxy settings take precedence over legacy proxy-carrying agent objects
        let selectedProxy = undefined;
        if ((httpProxy !== undefined) && (httpProxy !== null) && (httpProxy !== '')) {
            selectedProxy = httpProxy;
        }
        else if ((httpsProxy !== undefined) && (httpsProxy !== null) && (httpsProxy !== '')) {
            selectedProxy = httpsProxy;
        }
        else if ((socksProxy !== undefined) && (socksProxy !== null) && (socksProxy !== '')) {
            selectedProxy = socksProxy;
        }
        if ((selectedProxy === undefined) || (selectedProxy === null) || (selectedProxy === '')) {
            const agentProxy = this.extractProxyFromAgent(this.agent);
            const httpsAgentProxy = this.extractProxyFromAgent(this.httpsAgent);
            const httpAgentProxy = this.extractProxyFromAgent(this.httpAgent);
            if ((agentProxy !== undefined) && (agentProxy !== '')) {
                selectedProxy = agentProxy;
            }
            else if ((httpsAgentProxy !== undefined) && (httpsAgentProxy !== '')) {
                selectedProxy = httpsAgentProxy;
            }
            else {
                selectedProxy = httpAgentProxy;
            }
        }
        if ((selectedProxy === undefined) || (selectedProxy === null) || (selectedProxy === '')) {
            if (this.fetchDispatcher !== undefined) {
                params['dispatcher'] = this.fetchDispatcher;
            }
            return;
        }
        if (!isNode) {
            throw new errors.NotSupported(this.id + ' - proxies in browser-side projects are not supported. You have several choices: [A] Use `exchange.proxyUrl` property to redirect requests through local/remote cors-proxy server (find sample file named "sample-local-proxy-server-with-cors" in https://github.com/ccxt/ccxt/tree/master/examples/ folder, which can be used for REST requests only) [B] override `exchange.fetch` && `exchange.watch` methods to send requests through your custom proxy');
        }
        if (isBun) {
            // bun's native fetch has first-class proxy support
            params['proxy'] = selectedProxy;
            return;
        }
        if (this.undiciModule === undefined) {
            throw new errors.NotSupported(this.id + ' - proxy support with the built-in fetch requires the undici module, please install it with "npm i undici"');
        }
        params['dispatcher'] = this.getFetchProxyDispatcher(selectedProxy);
    }
    async fetch(url, method = 'GET', headers = undefined, body = undefined) {
        // ##### PROXY & HEADERS #####
        let requestHeaders = this.extend(this.headers, headers);
        // proxy-url
        const proxyUrl = this.checkProxyUrlSettings(url, method, requestHeaders, body);
        if ((proxyUrl !== undefined) && isNode) {
            // in node-js we need to set header to *
            requestHeaders = this.extend({ 'Origin': this.origin }, requestHeaders);
        }
        let requestUrl = url;
        if (proxyUrl !== undefined) {
            requestUrl = proxyUrl + this.urlEncoderForProxyUrl(url);
        }
        // proxy agents
        const [httpProxy, httpsProxy, socksProxy] = this.checkProxySettings(requestUrl, method, requestHeaders, body);
        let anyProxySet = undefined;
        if ((httpProxy !== undefined) && (httpProxy !== '')) {
            anyProxySet = httpProxy;
        }
        else if ((httpsProxy !== undefined) && (httpsProxy !== '')) {
            anyProxySet = httpsProxy;
        }
        else {
            anyProxySet = socksProxy;
        }
        this.checkConflictingProxies(anyProxySet, proxyUrl);
        // skip proxies on the browser
        if (isNode) {
            // this is needed in JS, independently whether proxy properties were set or not, we have to load them because of necessity in WS, which would happen beyond 'fetch' method (WS/etc)
            await this.loadProxyModules();
        }
        // user-agent
        let userAgent = (this.userAgent !== undefined) ? this.userAgent : this.user_agent;
        if ((userAgent === undefined) && isNode) {
            userAgent = this.userAgents['chrome'];
        }
        if ((userAgent !== undefined) && (userAgent !== null) && isNode) {
            if (typeof userAgent === 'string') {
                if (userAgent !== '') {
                    requestHeaders = this.extend({ 'User-Agent': userAgent }, requestHeaders);
                }
            }
            else if ((typeof userAgent === 'object') && this.isDictionary(userAgent)) {
                const agentHeaders = userAgent;
                if ('User-Agent' in agentHeaders) {
                    requestHeaders = this.extend(agentHeaders, requestHeaders);
                }
            }
        }
        // set final headers
        requestHeaders = this.setHeaders(requestHeaders);
        // multipart/form-data
        let multipartBody = undefined;
        const headersKeys = Object.keys(requestHeaders);
        for (let i = 0; i < headersKeys.length; i++) {
            const key = headersKeys[i];
            if (key.toLowerCase() === 'content-type') {
                let value = requestHeaders[key];
                if (value === 'multipart/form-data') {
                    const fields = body;
                    const bodyKeys = Object.keys(fields);
                    const boundary = '--------------------------' + this.randomBytes(12);
                    const eol = '\r\n';
                    let newBody = '';
                    for (let j = 0; j < bodyKeys.length; j++) {
                        const bodyKey = bodyKeys[j];
                        newBody += '--' + boundary + eol + 'Content-Disposition: form-data; name="' + bodyKey + '"' + eol + eol + fields[bodyKey] + eol;
                    }
                    newBody += '--' + boundary + '--' + eol;
                    value += '; boundary=' + boundary;
                    requestHeaders[key] = value;
                    multipartBody = newBody;
                    break;
                }
            }
        }
        const requestBody = (multipartBody !== undefined) ? multipartBody : body;
        // log
        if (this.verbose) {
            this.log('fetch Request:\n', this.id, method, requestUrl, '\nRequestHeaders:\n', requestHeaders, '\nRequestBody:\n', requestBody, '\n');
        }
        // end of proxies & headers
        if (this.fetchImplementationLoading === undefined || this.fetchImplementation === undefined) {
            await this.loadFetchImplementation();
        }
        const fetchImplementation = this.fetchImplementation;
        const params = { 'method': method, 'headers': requestHeaders, 'body': requestBody };
        if (this.fetchIsNative) {
            // never follow redirects: the whatwg-fetch paths (browser / bun / global-fetch
            // fallback) reject with TypeError on a redirect response, which the catch below
            // surfaces as NetworkError; the undici.request path raises in undiciRequest instead
            params['redirect'] = 'error';
            this.setFetchProxyOptions(params, httpProxy, httpsProxy, socksProxy);
        }
        else {
            // backwards compatibility for user-supplied fetchImplementation functions
            // that expect node-style 'agent' and 'timeout' request options
            params['timeout'] = this.timeout;
            const chosenAgent = this.setProxyAgents(httpProxy, httpsProxy, socksProxy);
            let legacyAgent = chosenAgent;
            if ((legacyAgent === undefined) || (legacyAgent === null)) {
                legacyAgent = this.agent;
            }
            if ((legacyAgent === undefined) || (legacyAgent === null)) {
                legacyAgent = this.httpsAgent;
            }
            if ((legacyAgent !== undefined) && (legacyAgent !== null)) {
                params['agent'] = legacyAgent;
            }
        }
        const controller = new AbortController();
        params['signal'] = controller.signal;
        const timeout = setTimeout(() => {
            controller.abort();
        }, this.timeout);
        let response;
        try {
            response = (this.fetchIsNative && (this.undiciModule !== undefined)) ? await this.undiciRequest(requestUrl, params) : await fetchImplementation(requestUrl, params);
        }
        catch (error) {
            const e = error;
            if ((e instanceof this.AbortError) || ((e !== undefined) && ((e.name === 'AbortError') || (e.name === 'TimeoutError')))) {
                throw new errors.RequestTimeout(this.id + ' ' + method + ' ' + requestUrl + ' request timed out (' + this.timeout + ' ms)');
            }
            // undici wraps the underlying transport error into TypeError('fetch failed') with a cause
            const causeMessage = ((e !== undefined) && (e.cause !== undefined) && (e.cause !== null) && (e.cause.message !== undefined)) ? (': ' + e.cause.message) : '';
            if ((e instanceof this.FetchError) || (e instanceof TypeError)) {
                throw new errors.NetworkError(this.id + ' ' + method + ' ' + requestUrl + ' fetch failed' + causeMessage);
            }
            // undici.request and other runtimes signal connection failures with error classes carrying a string code
            const networkErrorCodes = ['ConnectionRefused', 'ConnectionClosed', 'ConnectionReset', 'DNSError', 'FailedToOpenSocket', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'];
            if ((e !== undefined) && (typeof e.code === 'string') && (networkErrorCodes.indexOf(e.code) !== -1)) {
                throw new errors.NetworkError(this.id + ' ' + method + ' ' + requestUrl + ' fetch failed: ' + e.message);
            }
            throw e;
        }
        finally {
            clearTimeout(timeout);
        }
        return await this.handleRestResponse(response, requestUrl, method, requestHeaders, requestBody);
    }
    jsonStringifyWithNull(obj) {
        return JSON.stringify(obj, (_, v) => (v === undefined ? null : v));
    }
    hasUnsafeInteger(value) {
        if (typeof value === 'number') {
            return (value > Number.MAX_SAFE_INTEGER) || (value < -Number.MAX_SAFE_INTEGER);
        }
        if (value !== null && typeof value === 'object') {
            if (Array.isArray(value)) {
                const items = value;
                for (let i = 0; i < items.length; i++) {
                    if (this.hasUnsafeInteger(items[i])) {
                        return true;
                    }
                }
            }
            else {
                const entries = value;
                for (const key in entries) {
                    if (this.hasUnsafeInteger(entries[key])) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
    parseJson(jsonString) {
        try {
            if (this.isJsonEncodedObject(jsonString)) {
                if (!this.quoteJsonNumbers) {
                    return JSON.parse(jsonString);
                }
                // fast path: a plain parse followed by a scan for integers beyond
                // Number.MAX_SAFE_INTEGER (2^53), the only values whose original
                // digits a plain parse can lose in practice (exchanges cap decimal
                // precision well below 16 significant digits) — any lossy integer
                // token rounds to a double >= 2^53, so it is always detected here
                const parsed = JSON.parse(jsonString);
                if (this.hasUnsafeInteger(parsed)) {
                    // slow path: requote all numbers as strings and reparse
                    return JSON.parse(this.onJsonResponse(jsonString));
                }
                return parsed;
            }
        }
        catch (e) {
            // SyntaxError
            return undefined;
        }
    }
    getResponseHeaders(response) {
        const result = {};
        const headers = response['headers'];
        if (typeof headers.forEach === 'function') {
            // fetch Headers object
            headers.forEach((value, key) => {
                const headerName = key.split('-').map((word) => this.capitalize(word)).join('-');
                result[headerName] = value;
            });
            return result;
        }
        // undici.request responses carry a plain object (repeated headers arrive as arrays)
        const plainHeaders = headers;
        const keys = Object.keys(plainHeaders);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            let value = plainHeaders[key];
            if (Array.isArray(value)) {
                value = value.join(', ');
            }
            const capitalizedKey = key.split('-').map((word) => this.capitalize(word)).join('-');
            result[capitalizedKey] = value;
        }
        return result;
    }
    handleRestResponse(response, url, method = 'GET', requestHeaders = undefined, requestBody = undefined) {
        const responseHeaders = this.getResponseHeaders(response);
        if (this.handleContentTypeApplicationZip && (responseHeaders['Content-Type'] === 'application/zip')) {
            // native fetch responses have no buffer() method, polyfill it from arrayBuffer()
            // Buffer on node/bun for backwards compatibility, Uint8Array in browsers
            const responseBuffer = response.arrayBuffer().then((arrayBuffer) => ((typeof Buffer !== 'undefined') ? Buffer.from(arrayBuffer) : new Uint8Array(arrayBuffer)));
            if (this.enableLastResponseHeaders) {
                this.last_response_headers = responseHeaders;
            }
            if (this.enableLastHttpResponse) {
                this.last_http_response = responseBuffer;
            }
            if (this.verbose) {
                this.log('handleRestResponse:\n', this.id, method, url, response.status, response.statusText, '\nResponseHeaders:\n', responseHeaders, 'ZIP redacted', '\n');
            }
            // no error handler needed, because it would not be a zip response in case of an error
            return responseBuffer;
        }
        return response.text().then((responseBody) => {
            const bodyText = this.onRestResponse(response.status, response.statusText, url, method, responseHeaders, responseBody, requestHeaders, requestBody);
            const parsedBody = this.parseJson(bodyText);
            if (this.enableLastResponseHeaders) {
                this.last_response_headers = responseHeaders;
            }
            if (this.enableLastHttpResponse) {
                this.last_http_response = responseBody;
            }
            if (this.enableLastJsonResponse) {
                this.last_json_response = parsedBody;
            }
            if (this.verbose) {
                this.log('handleRestResponse:\n', this.id, method, url, response.status, response.statusText, '\nResponseHeaders:\n', responseHeaders, '\nResponseBody:\n', responseBody, '\n');
            }
            const skipFurtherErrorHandling = this.handleErrors(response.status, response.statusText, url, method, responseHeaders, responseBody, parsedBody, requestHeaders, requestBody);
            if (skipFurtherErrorHandling === undefined) {
                this.handleHttpStatusCode(response.status, response.statusText, url, method, responseBody);
            }
            const parsedBodyDefined = (parsedBody !== undefined) && (parsedBody !== null) &&
                ((typeof parsedBody !== 'boolean') || parsedBody) &&
                ((typeof parsedBody !== 'number') || (parsedBody !== 0)) &&
                ((typeof parsedBody !== 'string') || (parsedBody !== ''));
            if (parsedBodyDefined && !Array.isArray(parsedBody) && this.returnResponseHeaders) {
                const responseObject = parsedBody;
                responseObject['responseHeaders'] = responseHeaders;
            }
            return parsedBodyDefined ? parsedBody : responseBody;
        });
    }
    onRestResponse(statusCode, statusText, url, method, responseHeaders, responseBody, requestHeaders, requestBody) {
        return responseBody.trim();
    }
    onJsonResponse(responseBody) {
        // quotes json numbers in-place so JSON.parse preserves their exact source digits as strings
        // (doubles would silently lose precision on big order ids and >15-significant-digit prices)
        // perf: this pass is ~43% of parseJson on 0.3-1.9MB payloads; JS scan/split/rope
        // reimplementations all lose to the single C++ regex replace - keep the regex.
        // no quoteJsonNumbers guard: parseJson only reaches this after finding an unsafe integer
        return responseBody.replace(QUOTE_JSON_NUMBERS_REGEX, '":"$1"');
    }
    async loadMarketsHelper(reload = false, params = {}) {
        if (!reload && (this.markets !== undefined && this.markets !== null)) {
            if (this.markets_by_id === undefined || this.markets_by_id === null) {
                return this.setMarkets(this.markets);
            }
            return this.markets;
        }
        // only call if exchange API provides endpoint (true), thus avoid emulated versions ('emulated')
        const fetchCurrencies = this.has['fetchCurrencies'] === true;
        const currencies = fetchCurrencies ? await this.fetchCurrencies() : undefined;
        if (fetchCurrencies) {
            this.options['cachedCurrencies'] = currencies;
        }
        const markets = await this.fetchMarkets(params);
        if ('cachedCurrencies' in this.options) {
            delete this.options['cachedCurrencies'];
        }
        return this.setMarkets(markets, currencies);
    }
    /**
     * @method
     * @name Exchange#loadMarkets
     * @description Loads and prepares the markets for trading.
     * @param {boolean} reload - If true, the markets will be reloaded from the exchange.
     * @param {object} params - Additional exchange-specific parameters for the request.
     * @returns A promise that resolves to a dictionary of markets.
     * @throws An error if the markets cannot be loaded or prepared.
     * @remarks This method is asynchronous and returns a promise.
     *          It ensures that the markets are only loaded once, even if the method is called multiple times.
     *          If the markets are already loaded and not reloading, the method returns the existing markets.
     *          If the markets are being reloaded, the method waits for the reload to complete before returning the markets.
     *          If an error occurs during the loading or preparation of the markets, the promise is rejected with the error.
     */
    async loadMarkets(reload = false, params = {}) {
        if ((reload && (this.reloadingMarkets !== true)) || (this.marketsLoading === undefined)) {
            this.reloadingMarkets = true;
            this.marketsLoading = this.loadMarketsHelper(reload, params).then((resolved) => {
                this.reloadingMarkets = false;
                return resolved;
            }, (error) => {
                this.reloadingMarkets = false;
                throw error;
            });
        }
        return this.marketsLoading;
    }
    async fetchCurrencies(params = {}) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return new Promise((resolve, reject) => {
            resolve(this.currencies);
        });
    }
    async fetchCurrenciesWs(params = {}) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return new Promise((resolve, reject) => {
            resolve(this.currencies);
        });
    }
    async fetchMarkets(params = {}) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return new Promise((resolve, reject) => {
            const markets = this.markets;
            if (markets === undefined) {
                resolve([]);
                return;
            }
            resolve(Object.values(markets));
        });
    }
    async fetchMarketsWs(params = {}) {
        // markets are returned as a list
        // currencies are returned as a dict
        // this is for historical reasons
        // and may be changed for consistency later
        return new Promise((resolve, reject) => {
            const markets = this.markets;
            if (markets === undefined) {
                resolve([]);
                return;
            }
            resolve(Object.values(markets));
        });
    }
    checkRequiredDependencies() {
    }
    parseNumber(value, d = undefined) {
        if (value === undefined) {
            return d;
        }
        else {
            try {
                // we should handle scientific notation here
                // so if the exchanges returns 1e-8
                // this function will return 0.00000001
                // check https://github.com/ccxt/ccxt/issues/24135
                const numberNormalized = this.numberToString(value);
                if (numberNormalized === undefined) {
                    return d;
                }
                if (numberNormalized.indexOf('e-') > -1) {
                    return this.number(numberToString(parseFloat(numberNormalized)));
                }
                const result = this.number(numberNormalized);
                return (Number.isNaN(result) ? d : result);
            }
            catch (e) {
                return d;
            }
        }
    }
    checkOrderArguments(market, type, side, amount, price, params) {
        if (price === undefined) {
            if (type === 'limit') {
                throw new errors.ArgumentsRequired(this.id + ' createOrder() requires a price argument for a limit order');
            }
        }
        if (amount <= 0) {
            throw new errors.ArgumentsRequired(this.id + ' createOrder() amount should be above 0');
        }
    }
    handleHttpStatusCode(code, reason, url, method, body) {
        const codeAsString = code.toString();
        if (codeAsString in this.httpExceptions) {
            const ErrorClass = this.httpExceptions[codeAsString];
            throw new ErrorClass(this.id + ' ' + method + ' ' + url + ' ' + codeAsString + ' ' + reason + ' ' + body);
        }
    }
    remove0xPrefix(value) {
        const hexData = value;
        if (hexData.slice(0, 2) === '0x') {
            return hexData.slice(2);
        }
        return hexData;
    }
    mapToSafeMap(dict) {
        return dict; // wrapper for go
    }
    safeMapToMap(dict) {
        return dict; // wrapper for go
    }
    spawn(method, ...args) {
        const future = Future.Future();
        // spawned tasks are fire-and-forget - when the caller does not await the
        // returned future, a rejection (e.g. a keepalive pong sent after the test
        // harness closed the socket) must not escalate to unhandledRejection and
        // crash the process, see https://github.com/ccxt/ccxt/actions/runs/31173661492
        future.catch(() => { });
        // using setTimeout 0 to force the execution to run after the future is returned
        setTimeout(() => {
            method.apply(this, args).then(future.resolve).catch(future.reject);
        }, 0);
        return future;
    }
    delay(timeout, method, ...args) {
        setTimeout(() => {
            this.spawn(method, ...args);
        }, timeout);
    }
    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // WS/PRO methods
    orderBook(snapshot = {}, depth = Number.MAX_SAFE_INTEGER) {
        return new OrderBook.OrderBook(snapshot, depth);
    }
    indexedOrderBook(snapshot = {}, depth = Number.MAX_SAFE_INTEGER) {
        return new OrderBook.IndexedOrderBook(snapshot, depth);
    }
    countedOrderBook(snapshot = {}, depth = Number.MAX_SAFE_INTEGER) {
        return new OrderBook.CountedOrderBook(snapshot, depth);
    }
    handleMessage(client, message) { } // stub to override
    handleTextMessage(client, message) { } // stub to override
    handleListMessage(client, message) { } // stub to override
    handleBinaryMessage(client, message) { } // stub to override
    routeMessage(client, message) {
        // the transport hands over a parsed frame: a json object, a json array, a text frame or raw bytes
        if (typeof message === 'string') {
            this.handleTextMessage(client, message);
        }
        else if (Array.isArray(message)) {
            this.handleListMessage(client, message);
        }
        else if (message instanceof Uint8Array) {
            this.handleBinaryMessage(client, message);
        }
        else {
            this.handleMessage(client, message);
        }
    }
    // ping (client: Client) {} // stub to override
    ping(client) {
        return undefined;
    }
    client(url) {
        if (url === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' client() requires a url argument');
        }
        if (this.clients === undefined) {
            this.clients = {};
        }
        if (this.clients[url] === undefined) {
            const onMessage = this.routeMessage.bind(this);
            const onError = this.onError.bind(this);
            const onClose = this.onClose.bind(this);
            const onConnected = this.onConnected.bind(this);
            // decide client type here: ws / signalr / socketio
            const wsOptions = this.safeDict(this.options, 'ws', {});
            // proxy agents
            const [httpProxy, httpsProxy, socksProxy] = this.checkWsProxySettings();
            const chosenAgent = this.setProxyAgents(httpProxy, httpsProxy, socksProxy);
            // part only for node-js
            const httpProxyAgent = this.getHttpAgentIfNeeded(url);
            let finalAgent = this.agent;
            if ((chosenAgent !== undefined) && (chosenAgent !== null)) {
                finalAgent = chosenAgent;
            }
            else if ((httpProxyAgent !== undefined) && (httpProxyAgent !== null)) {
                finalAgent = httpProxyAgent;
            }
            const wsThrottler = new Throttler(this.tokenBucket);
            const connectionOptions = {
                'agent': finalAgent, // add support for proxies
            };
            if (!this.shouldValidateServerSsl()) {
                connectionOptions['rejectUnauthorized'] = false;
            }
            const logFn = (this.log !== undefined) ? this.log.bind(this) : this.log;
            const pingFn = (this.ping !== undefined) ? this.ping.bind(this) : this.ping;
            const options = this.deepExtend(this.streaming, {
                'log': logFn,
                'ping': pingFn,
                'throttle': wsThrottler.throttle.bind(wsThrottler),
                'verbose': this.verbose,
                'throttler': wsThrottler,
                'options': connectionOptions,
                'decompressBinary': this.safeBool(this.options, 'decompressBinary', true),
            }, wsOptions);
            this.clients[url] = new WsClient["default"](url, onMessage, onError, onClose, onConnected, options);
        }
        return this.clients[url];
    }
    calculateWsBackoffDelay(url) {
        // exponential reconnect backoff with rng-free jitter, verified behaviorally,
        // replaces the long-standing hardcoded 0, see https://github.com/ccxt/ccxt/issues/23525
        const wsOptions = this.safeDict(this.options, 'ws', {});
        const backoff = this.safeDict(wsOptions, 'backoff', {});
        const base = this.safeInteger(backoff, 'base', 1000);
        const factor = this.safeInteger(backoff, 'factor', 2);
        const maxDelay = this.safeInteger(backoff, 'max', 60000);
        const stableAfter = this.safeInteger(backoff, 'stableAfter', 30000);
        let state = this.safeDict(wsOptions, 'backoffState');
        if (state === undefined) {
            state = {};
        }
        const nowMillis = this.milliseconds();
        const urlState = this.safeDict(state, url, {});
        const lastAttempt = this.safeInteger(urlState, 'lastAttempt', 0);
        let attempts = this.safeInteger(urlState, 'attempts', 0);
        if ((lastAttempt > 0) && ((nowMillis - lastAttempt) > stableAfter)) {
            attempts = 0; // the previous connection was healthy long enough, start fresh
        }
        urlState['attempts'] = attempts + 1;
        urlState['lastAttempt'] = nowMillis;
        state[url] = urlState;
        // write back unconditionally - transpiled php copies arrays by value, so
        // mutations only persist through an explicit re-assignment into options
        wsOptions['backoffState'] = state;
        this.options['ws'] = wsOptions;
        if (attempts === 0) {
            return 0; // first dial or recovered, connect immediately
        }
        let delay = base;
        const capped = Math.min(attempts, 20); // overflow guard
        for (let i = 1; i < capped; i++) {
            delay = delay * factor;
        }
        const jitterMillis = nowMillis % 1000; // rng-free jitter, transpile-safe
        const jittered = this.parseToInt(delay * (0.8 + (jitterMillis / 2500))); // 0.8x .. 1.2x
        return Math.min(jittered, maxDelay); // the ceiling holds regardless of jitter
    }
    watchMultiple(url, messageHashes, message = undefined, subscribeHashes = undefined, subscription = undefined) {
        //
        // essentially: Future.race over client.future (hash) for each messageHash, then
        // client.connect ().then (send subscribe message once per subscribeHash);
        // the version below adds the bookkeeping around that
        //
        if (url === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' watchMultiple() requires a url argument');
        }
        const clientExisted = (url in this.clients);
        const client = this.client(url);
        //
        // flow: the future is handed to the caller first, then connect → subscribe;
        // the future settles when the matching message is received and resolved
        //
        const future = Future.Future.race(messageHashes.map((messageHash) => client.future(messageHash)));
        // read and write subscription, this is done before connecting the client
        // to avoid race conditions when other parts of the code read or write to the client.subscriptions
        const missingSubscriptions = [];
        if (subscribeHashes !== undefined) {
            for (let i = 0; i < subscribeHashes.length; i++) {
                const subscribeHash = subscribeHashes[i];
                if (client.subscriptions[subscribeHash] === undefined) {
                    missingSubscriptions.push(subscribeHash);
                    client.subscriptions[subscribeHash] = (subscription !== undefined) ? subscription : true;
                }
            }
        }
        // we intentionally do not use await here to avoid unhandled exceptions
        // the policy is to make sure that 100% of promises are resolved or rejected
        // either with a call to client.resolve or client.reject with
        //  a proper exception class instance
        let backoffDelay = 0;
        if (!clientExisted) {
            // count real dials only - re-entrant watch calls for live or in-flight
            // connections must not touch the backoff state, see https://github.com/ccxt/ccxt/pull/29627
            backoffDelay = this.calculateWsBackoffDelay(url);
        }
        const connected = client.connect(backoffDelay);
        // the following is executed only if the catch-clause does not
        // catch any connection-level exceptions from the client
        // (connection established successfully)
        const missingSubscriptionsLength = missingSubscriptions.length;
        if ((subscribeHashes === undefined) || (missingSubscriptionsLength > 0)) {
            connected.then(() => {
                const options = this.safeDict(this.options, 'ws');
                const cost = this.safeFloat(options, 'cost', 1);
                if ((message !== undefined) && (message !== null)) {
                    if (this.enableRateLimit && (client.throttle !== undefined)) {
                        // add cost here |
                        //               |
                        //               V
                        client.throttle(cost).then(() => {
                            return client.send(message);
                        }).catch((e) => {
                            for (let i = 0; i < missingSubscriptions.length; i++) {
                                const subscribeHash = missingSubscriptions[i];
                                delete client.subscriptions[subscribeHash];
                            }
                            future.reject(e);
                        });
                    }
                    else {
                        client.send(message)
                            .catch((e) => {
                            for (let i = 0; i < missingSubscriptions.length; i++) {
                                const subscribeHash = missingSubscriptions[i];
                                delete client.subscriptions[subscribeHash];
                            }
                            future.reject(e);
                        });
                    }
                }
            }).catch((e) => {
                for (let i = 0; i < missingSubscriptions.length; i++) {
                    const subscribeHash = missingSubscriptions[i];
                    delete client.subscriptions[subscribeHash];
                }
                future.reject(e);
            });
        }
        return future;
    }
    watch(url, messageHash, message = undefined, subscribeHash = undefined, subscription = undefined) {
        //
        // essentially: client.future (messageHash), then client.connect ().then (send subscribe
        // message once per subscribeHash); the version below adds the bookkeeping around that
        //
        if (url === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' watch() requires a url argument');
        }
        if (messageHash === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' watch() requires a messageHash argument');
        }
        const clientExisted = (url in this.clients);
        const client = this.client(url);
        //
        // flow: the future is handed to the caller first, then connect → subscribe;
        // the future settles when the matching message is received and resolved
        //
        if ((subscribeHash === undefined) && (messageHash !== undefined) && (messageHash in client.futures)) {
            return client.futures[messageHash];
        }
        const future = client.future(messageHash);
        // read and write subscription, this is done before connecting the client
        // to avoid race conditions when other parts of the code read or write to the client.subscriptions
        const subscriptionKey = String(subscribeHash);
        const clientSubscription = client.subscriptions[subscriptionKey];
        if (clientSubscription === undefined) {
            client.subscriptions[subscriptionKey] = (subscription !== undefined) ? subscription : true;
        }
        // we intentionally do not use await here to avoid unhandled exceptions
        // the policy is to make sure that 100% of promises are resolved or rejected
        // either with a call to client.resolve or client.reject with
        //  a proper exception class instance
        let backoffDelay = 0;
        if (!clientExisted) {
            // count real dials only - re-entrant watch calls for live or in-flight
            // connections must not touch the backoff state, see https://github.com/ccxt/ccxt/pull/29627
            backoffDelay = this.calculateWsBackoffDelay(url);
        }
        const connected = client.connect(backoffDelay);
        // the following is executed only if the catch-clause does not
        // catch any connection-level exceptions from the client
        // (connection established successfully)
        if (clientSubscription === undefined) {
            connected.then(() => {
                const options = this.safeDict(this.options, 'ws');
                const cost = this.safeFloat(options, 'cost', 1);
                if ((message !== undefined) && (message !== null)) {
                    if (this.enableRateLimit && (client.throttle !== undefined)) {
                        // add cost here |
                        //               |
                        //               V
                        client.throttle(cost).then(() => {
                            return client.send(message);
                        }).catch((e) => {
                            client.onError(e);
                        });
                    }
                    else {
                        client.send(message)
                            .catch((e) => {
                            client.onError(e);
                        });
                    }
                }
            }).catch((e) => {
                delete client.subscriptions[subscriptionKey];
                future.reject(e);
            });
        }
        return future;
    }
    onConnected(client, message = undefined) {
        // for user hooks
        // console.log ('Connected to', client.url)
    }
    onError(client, error) {
        if ((client.url in this.clients) && (this.clients[client.url].error !== undefined)) {
            delete this.clients[client.url];
        }
    }
    onClose(client, error) {
        if (client.error !== undefined) ;
        else {
            // server disconnected a working connection
            if (this.clients[client.url] === client) {
                delete this.clients[client.url];
            }
        }
    }
    async close(cleanInstanceCache = false) {
        // a derived exchange stops its own background loops here (e.g. scheduled keep-alive requests)
        this.beforeClose();
        // [WS]
        await this.sleep(0); // allow other futures to run
        const allClients = (this.clients !== undefined) ? this.clients : {};
        const clients = Object.values(allClients);
        const closedClients = [];
        for (let i = 0; i < clients.length; i++) {
            const client = clients[i];
            client.error = new errors.ExchangeClosedByUser(this.id + ' closedByUser');
            closedClients.push(client.close());
        }
        for (let i = 0; i < clients.length; i++) {
            const client = clients[i];
            delete this.clients[client.url];
            closedClients.push(client.close());
        }
        await Promise.all(closedClients);
        if (cleanInstanceCache) {
            this.cleanWsData();
        }
        // [REST]
        if (cleanInstanceCache) {
            this.cleanRestData();
        }
    }
    convertToBigInt(value) {
        return BigInt(value); // used on XT
    }
    stringToCharsArray(value) {
        return value.split('');
    }
    valueIsDefined(value) {
        return value !== undefined && value !== null;
    }
    arraySlice(array, first, second = undefined) {
        if (second === undefined) {
            return array.slice(first);
        }
        return array.slice(first, second);
    }
    getProperty(obj, property, defaultValue = undefined) {
        return (property in obj ? obj[property] : defaultValue);
    }
    setProperty(obj, property, defaultValue = undefined) {
        obj[property] = defaultValue;
    }
    isDictionary(value) {
        return (value !== undefined) && (value !== null) && (typeof value === 'object') && !Array.isArray(value);
    }
    exceptionMessage(exc, includeStack = true) {
        const error = exc;
        const prefix = '[' + error.constructor.name + '] ';
        const details = includeStack ? error.stack : error.message;
        const message = prefix + ((details === undefined) ? String(details) : details);
        const length = Math.min(100000, message.length);
        return message.slice(0, length);
    }
    fixStringifiedJsonMembers(content) {
        // used for instance in bingx
        // when stringified json has members with their values also stringified, like:
        // '{"code":0, "data":{"order":{"orderId":1742968678528512345,"symbol":"BTC-USDT", "takeProfit":"{\"type\":\"TAKE_PROFIT\",\"stopPrice\":43320.1}","reduceOnly":false}}}'
        // we can fix with below manipulations
        // @ts-ignore
        let modifiedContent = content.replaceAll('\\', '');
        modifiedContent = modifiedContent.replaceAll('"{', '{');
        modifiedContent = modifiedContent.replaceAll('}"', '}');
        return modifiedContent;
    }
    ethAbiEncode(types, args) {
        return this.base16ToBinary(ethabi.abiEncode(types, args).slice(2));
    }
    ethEncodeStructuredData(domain, messageTypes, messageData) {
        if (messageData === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' ethEncodeStructuredData() requires message data');
        }
        return this.base16ToBinary(ethabi.TypedDataEncoder.encode(domain, messageTypes, messageData).slice(-132));
    }
    ethGetAddressFromPrivateKey(privateKey) {
        // Accepts a "0x"-prefixed hexstring private key and returns the corresponding Ethereum address
        // Removes the "0x" prefix if present
        const cleanPrivateKey = this.remove0xPrefix(privateKey);
        // Get the public key from the private key using secp256k1 curve
        const publicKeyBytes = secp256k1_js.secp256k1.getPublicKey(this.base16ToBinary(cleanPrivateKey));
        // For Ethereum, we need to use the uncompressed public key (without the first byte which indicates compression)
        // secp256k1.getPublicKey returns compressed key, we need uncompressed
        const publicKeyUncompressed = secp256k1_js.secp256k1.Point.fromBytes(publicKeyBytes).toBytes(false).slice(1); // Remove 0x04 prefix
        // Hash the public key with Keccak256
        const publicKeyHash = sha3_js.keccak_256(publicKeyUncompressed);
        // Take the last 20 bytes (40 hex chars)
        const addressBytes = publicKeyHash.slice(-20);
        // Convert to hex and add 0x prefix
        const addressHex = '0x' + this.binaryToBase16(addressBytes);
        return addressHex;
    }
    retrieveStarkAccount(signature, accountClassHash, accountProxyClassHash) {
        if ((accountClassHash === undefined) || (accountProxyClassHash === undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' retrieveStarkAccount() requires the account and proxy class hashes');
        }
        const privateKey = starknet.ethSigToPrivate(signature);
        const publicKey = starknet.getStarkKey(privateKey);
        const callData = starknet$1.compileCalldata({
            'implementation': accountClassHash,
            'selector': starknet$1.getSelectorFromName('initialize'),
            'calldata': starknet$1.compileCalldata({
                'signer': publicKey,
                'guardian': '0',
            }),
        });
        const address = starknet$1.calculateContractAddressFromHash(publicKey, accountProxyClassHash, callData, 0);
        return {
            privateKey,
            publicKey,
            address,
        };
    }
    starknetEncodeStructuredData(domain, messageTypes, messageData, address) {
        if (address === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' starknetEncodeStructuredData() requires an address');
        }
        const typeDefinitions = messageTypes;
        const types = Object.keys(typeDefinitions);
        const typesLength = types.length;
        if (typesLength > 1) {
            throw new errors.NotSupported(this.id + ' starknetEncodeStructuredData only support single type');
        }
        const request = {
            'domain': domain,
            'primaryType': types[0],
            'types': this.extend({
                'StarkNetDomain': [
                    { 'name': 'name', 'type': 'felt' },
                    { 'name': 'chainId', 'type': 'felt' },
                    { 'name': 'version', 'type': 'felt' },
                ],
            }, typeDefinitions),
            'message': messageData,
        };
        const msgHash = starknet$1.getMessageHash(request, address);
        return msgHash;
    }
    starknetSign(msgHash, pri) {
        // TODO: unify to ecdsa
        const signature = starknet.sign(msgHash.replace('0x', ''), pri.replace('0x', ''));
        return this.json([signature.r.toString(), signature.s.toString()]);
    }
    extendedStarknetSign(msgHash, pri) {
        const signature = starknet.sign(msgHash.replace('0x', ''), pri.replace('0x', ''));
        return this.json([signature.r.toString(), signature.s.toString()]);
    }
    extendedStarknetGetSelectorFromName(name) {
        return starknet$1.getSelectorFromName(name);
    }
    extendedStarknetComputePoseidonHashOnElements(data) {
        return starknet$1.computePoseidonHashOnElements(data);
    }
    async getZKContractSignatureObj(seed, params = {}) {
        const formattedSlotId = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(this.safeString(params, 'slotId', '')), sha2_js.sha256, 'hex'))).toString();
        const formattedNonce = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(this.safeString(params, 'nonce', '')), sha2_js.sha256, 'hex'))).toString();
        const formattedUint64 = '18446744073709551615';
        const formattedUint32 = '4294967295';
        let accountIdString = Precise["default"].stringMod(this.safeString(params, 'accountId', '0'), formattedUint32);
        if (accountIdString === undefined) {
            accountIdString = '0';
        }
        let slotIdString = Precise["default"].stringDiv(Precise["default"].stringMod(formattedSlotId, formattedUint64), formattedUint32);
        if (slotIdString === undefined) {
            slotIdString = '0';
        }
        let nonceString = Precise["default"].stringMod(formattedNonce, formattedUint32);
        if (nonceString === undefined) {
            nonceString = '0';
        }
        const accountId = parseInt(accountIdString, 10);
        const slotId = parseInt(slotIdString, 10);
        const nonce = parseInt(nonceString, 10);
        await zklinkSdkWeb["default"]();
        const _signer = zklinkSdkWeb.newRpcSignerWithProvider({});
        await _signer.initZklinkSigner(seed);
        const pairId = this.safeInteger(params, 'pairId', 0);
        let sizeString = Precise["default"].stringMul(this.safeString(params, 'size', '0'), '1e18');
        if (sizeString === undefined) {
            sizeString = '0';
        }
        let priceString = Precise["default"].stringMul(this.safeString(params, 'price', '0'), '1e18');
        if (priceString === undefined) {
            priceString = '0';
        }
        let makerFeeRateString = Precise["default"].stringMul(this.safeString(params, 'makerFeeRate', '0'), '10000');
        if (makerFeeRateString === undefined) {
            makerFeeRateString = '0';
        }
        let takerFeeRateString = Precise["default"].stringMul(this.safeString(params, 'takerFeeRate', '0'), '10000');
        if (takerFeeRateString === undefined) {
            takerFeeRateString = '0';
        }
        const tx_builder = new zklinkSdkWeb.ContractBuilder(accountId, 0, slotId, nonce, pairId, sizeString, priceString, this.safeString(params, 'direction') === 'BUY', parseInt(makerFeeRateString), parseInt(takerFeeRateString), false);
        const contractor = zklinkSdkWeb.newContract(tx_builder);
        // const signer = ZkLinkSigner.ethSig(seed);
        // const signer = new Signer(seed);
        contractor?.sign(_signer?.getZkLinkSigner());
        const tx = contractor.jsValue();
        const zkSign = tx?.signature?.signature;
        return zkSign;
    }
    async getZKTransferSignatureObj(seed, params = {}) {
        await zklinkSdkWeb["default"]();
        const _signer = zklinkSdkWeb.newRpcSignerWithProvider({});
        await _signer.initZklinkSigner(seed);
        let nonce = this.safeString(params, 'nonce', '0');
        if (this.safeBool(params, 'isContract', false)) {
            const formattedUint32 = '4294967295';
            const formattedNonce = BigInt('0x' + this.remove0xPrefix(this.hash(this.encode(nonce), sha2_js.sha256, 'hex'))).toString();
            nonce = Precise["default"].stringMod(formattedNonce, formattedUint32);
        }
        const zkAccountId = this.safeNumber(params, 'zkAccountId', 0);
        const subAccountId = this.safeNumber(params, 'subAccountId', 0);
        const receiverSubAccountId = this.safeNumber(params, 'receiverSubAccountId', 0);
        const tokenId = this.safeNumber(params, 'tokenId', 0);
        const timestampSeconds = this.safeNumber(params, 'timestampSeconds', 0);
        const zkAccountIdArg = (zkAccountId === undefined) ? 0 : zkAccountId;
        const subAccountIdArg = (subAccountId === undefined) ? 0 : subAccountId;
        const receiverSubAccountIdArg = (receiverSubAccountId === undefined) ? 0 : receiverSubAccountId;
        const tokenIdArg = (tokenId === undefined) ? 0 : tokenId;
        const timestampSecondsArg = (timestampSeconds === undefined) ? 0 : timestampSeconds;
        const tx_builder = new zklinkSdkWeb.TransferBuilder(zkAccountIdArg, this.safeString(params, 'receiverAddress', ''), subAccountIdArg, receiverSubAccountIdArg, tokenIdArg, this.safeString(params, 'fee', '0'), this.safeString(params, 'amount', '0'), this.parseToInt(nonce), timestampSecondsArg);
        const contractor = zklinkSdkWeb.newTransfer(tx_builder);
        // const signer = ZkLinkSigner.ethSig(seed);
        // const signer = new Signer(seed);
        contractor?.sign(_signer?.getZkLinkSigner());
        const tx = contractor.jsValue();
        const zkSign = tx?.signature?.signature;
        return zkSign;
    }
    async loadDydxProtos() {
        // load dydx protos
        const [registry, transaction, signing] = await Promise.all([
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/registry.js'); }),
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/cosmos/tx/v1beta1/tx.js'); }),
            Promise.resolve().then(function () { return require('../static_dependencies/dydx-v4-client/cosmos/tx/signing/v1beta1/signing.js'); }),
        ]);
        encodeAsAny = registry.encodeAsAny;
        AuthInfo = transaction.AuthInfo;
        Tx = transaction.Tx;
        TxBody = transaction.TxBody;
        TxRaw = transaction.TxRaw;
        SignDoc = transaction.SignDoc;
        SignMode = signing.SignMode;
    }
    toDydxLong(numStr) {
        return index["default"].fromString(numStr);
    }
    retrieveDydxCredentials(privateKey) {
        const privateKeyBytes = this.base16ToBinary(this.remove0xPrefix(privateKey));
        const publicKeyBytes = secp256k1_js.secp256k1.getPublicKey(privateKeyBytes, true);
        return {
            'privateKey': privateKeyBytes,
            'publicKey': publicKeyBytes,
        };
    }
    encodeDydxTxForSimulation(message, memo, sequence, publicKey) {
        const encodeFn = encodeAsAny;
        if (encodeFn === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((Tx === undefined) || (TxBody === undefined) || (AuthInfo === undefined) || (SignMode === undefined)) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((publicKey === undefined) || (publicKey === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const messages = [message];
        const encodedMessages = messages.map((msg) => encodeFn(msg));
        const tx = Tx.fromPartial({
            'body': TxBody.fromPartial({
                'messages': encodedMessages,
                'memo': memo,
            }),
            'authInfo': AuthInfo.fromPartial({
                'fee': {},
                'signerInfos': [
                    {
                        'publicKey': encodeFn({
                            'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                            'value': publicKey,
                        }),
                        'sequence': sequence,
                        'modeInfo': { 'single': { 'mode': SignMode.SIGN_MODE_UNSPECIFIED } },
                    },
                ],
            }),
            'signatures': [new Uint8Array()],
        });
        return this.binaryToBase64(Tx.encode(tx).finish());
    }
    encodeDydxTxForSigning(message, memo, chainId, account, authenticators, fee = undefined) {
        const encodeFn = encodeAsAny;
        if (encodeFn === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((TxBody === undefined) || (AuthInfo === undefined) || (SignMode === undefined) || (SignDoc === undefined)) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if ((account['pub_key'] === undefined) || (account['pub_key'] === null)) {
            throw new Error('Public key cannot be undefined');
        }
        const messages = [message];
        const sequence = this.milliseconds();
        const emptyAmount = [];
        const defaultFee = {
            'amount': emptyAmount,
            'gasLimit': 1000000,
        };
        const feeResolved = (fee === undefined) ? defaultFee : fee;
        const encodedMessages = messages.map((msg) => encodeFn(msg));
        const nonCriticalExtensionOptions = [
            encodeFn({
                'typeUrl': '/dydxprotocol.accountplus.TxExtension',
                'value': {
                    'selectedAuthenticators': authenticators ?? [],
                },
            }),
        ];
        const txBodyBytes = TxBody.encode(TxBody.fromPartial({
            'messages': encodedMessages,
            'memo': memo,
            'extensionOptions': [],
            'nonCriticalExtensionOptions': nonCriticalExtensionOptions,
        })).finish();
        const authInfoBytes = AuthInfo.encode(AuthInfo.fromPartial({
            'fee': feeResolved,
            'signerInfos': [
                {
                    'publicKey': encodeFn({
                        'typeUrl': '/cosmos.crypto.secp256k1.PubKey',
                        'value': account['pub_key'],
                    }),
                    'sequence': sequence,
                    'modeInfo': { 'single': { 'mode': SignMode.SIGN_MODE_DIRECT } },
                },
            ],
        })).finish();
        const signDoc = SignDoc.fromPartial({
            'accountNumber': account['account_number'],
            'authInfoBytes': authInfoBytes,
            'bodyBytes': txBodyBytes,
            'chainId': chainId,
        });
        const signingHash = this.hash(SignDoc.encode(signDoc).finish(), sha2_js.sha256, 'hex');
        return [signingHash, signDoc];
    }
    encodeDydxTxRaw(signDoc, signature) {
        if (encodeAsAny === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        if (TxRaw === undefined) {
            throw new errors.NotSupported(this.id + ' requires protobuf to encode messages, please install it with `npm install protobufjs`');
        }
        return '0x' + this.binaryToBase16(TxRaw.encode(TxRaw.fromPartial({
            'bodyBytes': signDoc['bodyBytes'],
            'authInfoBytes': signDoc['authInfoBytes'],
            'signatures': [this.base16ToBinary(signature)],
        })).finish());
    }
    async initFileSystem() {
        // node:fs / node:path are loaded asynchronously, await them before the first synchronous readFile call
        await io.initFileSystem();
        return undefined;
    }
    intToBase16(elem) {
        if (elem === undefined) {
            throw new TypeError('intToBase16() requires an integer');
        }
        return elem.toString(16);
    }
    extendExchangeOptions(newOptions) {
        this.options = this.extend(this.options, newOptions);
    }
    createSafeDictionary(isWs = false) {
        return {};
    }
    convertToSafeDictionary(dict) {
        return dict;
    }
    readDhParam(path) {
        const pem = readFile(path);
        const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
        let pos = 0;
        const readLen = () => {
            let len = der[pos++];
            if (len & 0x80) {
                const n = len & 0x7f;
                len = 0;
                for (let i = 0; i < n; i++) {
                    len = (len << 8) | der[pos++];
                }
            }
            return len;
        };
        const readInt = () => {
            if (der[pos++] !== 0x02) {
                throw new Error('expected INTEGER while reading DH_param file');
            }
            const len = readLen();
            const hex = der.subarray(pos, pos + len).toString('hex');
            pos += len;
            return hex.replace(/^00/, ''); // strip sign byte
        };
        if (der[pos++] !== 0x30) {
            throw new Error('expected SEQUENCE');
        }
        readLen();
        const result = { 'prime': readInt(), 'generator': BigInt('0x' + readInt()) };
        return result['prime'];
    }
    modPow(base, exponent, modulus) {
        const zero = this.convertToBigInt('0');
        const one = this.convertToBigInt('1');
        let result = one;
        let b = base % modulus;
        let e = exponent;
        while (e > zero) {
            if ((e & one) === one) {
                result = (result * b) % modulus;
            }
            b = (b * b) % modulus;
            e = e >> one;
        }
        return result;
    }
    bigToBytes(value) {
        // big-endian two's complement bytes, same as java's BigInteger.toByteArray () expected by IBKR
        let hex = this.intToBase16(value);
        if ((hex.length % 2) === 1) {
            hex = '0' + hex;
        }
        if (parseInt(hex.charAt(0), 16) >= 8) {
            hex = '00' + hex; // prepend the sign byte
        }
        return this.base16ToBinary(hex);
    }
    checkOptionString(methodName, optionName, value) {
        // the statically typed ports throw on a present non-string value; here it passes through unchanged
        return value;
    }
    checkOptionBool(methodName, optionName, value) {
        // "true"/"false" strings and 1/0 numbers read as booleans; any other present non-boolean throws BadRequest
        if ((value === undefined) || (value === null)) {
            return undefined;
        }
        if (typeof value === 'boolean') {
            return value;
        }
        if ((typeof value === 'string') || (typeof value === 'number')) {
            if ((value === 'true') || (value === 1)) {
                return true;
            }
            if ((value === 'false') || (value === 0)) {
                return false;
            }
        }
        const label = (methodName === undefined) ? 'exchange-wide' : methodName + '()';
        throw new errors.BadRequest(this.id + ' ' + label + ' option ' + optionName + ' must be a boolean');
    }
    checkOptionInteger(methodName, optionName, value) {
        // the statically typed ports throw on a present value that is not an integral number; here it passes through unchanged
        return value;
    }
    randomBytes(length) {
        const x = new Uint8Array(length);
        crypto.getRandomValues(x);
        return this.binaryToBase16(x);
    }
    randNumber(size) {
        let number = '';
        for (let i = 0; i < size; i++) {
            number += Math.floor(Math.random() * 10);
        }
        return parseInt(number, 10);
    }
    binaryLength(binary) {
        return binary.length;
    }
    lockId() {
        return undefined; // c# stub
    }
    unlockId() {
        return undefined; // c# stub
    }
    lockLastNonce() {
        return undefined; // c# stub
    }
    unlockLastNonce() {
        return undefined; // c# stub
    }
    async loadLighterLibrary(libraryPath, chainId, privateKey, apiKeyIndex, accountIndex, createClient = false) {
        // wasmExecPathExample: '/opt/homebrew/opt/go/libexec/lib/wasm/wasm_exec.js';
        // libraryPath eg: '/Users/cjg/Git/lighter-go/lighter.wasm';
        if (libraryPath === undefined || libraryPath === '') {
            throw new Error('loadLighterLibrary() requires "libraryPath" that should point to "lighter-signer.wasm". The binaries this version of ccxt is built against are in the ccxt repository under "ts/src/test/static/binaries", they can also be built from source using the official Lighter SDK or downloaded here https://github.com/ccxt/lighter-wasm. Please provide the path to it, the binary has to match your ccxt version.\nExample: exchanges.options["libraryPath"] = "/user/cjg/Git/lighter-wasm/lighter-signer.wasm"');
        }
        if (!isNode) {
            throw new errors.NotSupported(this.id + ' loadLighterLibrary() is only supported in node environment.');
        }
        await io.initFileSystem();
        const wasmExecPath = this.safeString(this.options, 'wasmExecPath');
        if (wasmExecPath === undefined || wasmExecPath === '') {
            throw new Error('loadLighterLibrary() requires "wasmExecPath" that should point to `wasm_exec.js`. You can check the location of the file locally if you have GO installed or download it here https://github.com/ccxt/lighter-wasm.\nExample: exchanges.options["wasmExecPath"] = "/opt/homebrew/opt/go/libexec/lib/wasm/wasm_exec.js"');
        }
        await (function (t) { return Promise.resolve().then(function () { return /*#__PURE__*/_interopNamespace(require(t)); }); })(filePathToFileUrlForWindows(wasmExecPath));
        const go = new globalThis.Go();
        // read wasm from disks
        const bytes = new Uint8Array(readFile(libraryPath, null)); // it should point to lighter.wasm
        const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
        go.run(instance);
        if (createClient) {
            this.lighterCreateClient(undefined, chainId, privateKey, apiKeyIndex, accountIndex);
        }
        return {}; // empty object we will read it from globalThis
    }
    lighterCreateClient(signer, chainId, privateKey, apiKeyIndex, accountIndex) {
        const url = this.implodeHostname(this.urls['api']['public']);
        const res = globalThis.CreateClient(url, privateKey, chainId, apiKeyIndex, accountIndex);
        this.checkLighterSignedError('lighterCreateClient', res, { 'api_key_index': apiKeyIndex, 'account_index': accountIndex });
        return signer;
    }
    lighterSignCreateGroupedOrders(signer, request) {
        const orders = this.safeList(request, 'orders', []);
        const ordersArr = [];
        for (let i = 0; i < orders.length; i++) {
            const order = orders[i];
            ordersArr.push({
                'MarketIndex': parseInt(order['market_index']),
                'ClientOrderIndex': order['client_order_index'],
                'BaseAmount': order['base_amount'],
                'Price': order['avg_execution_price'],
                'IsAsk': order['is_ask'],
                'Type': order['order_type'],
                'TimeInForce': order['time_in_force'],
                'ReduceOnly': order['reduce_only'],
                'TriggerPrice': order['trigger_price'],
                'OrderExpiry': order['order_expiry'],
            });
        }
        const res = globalThis.SignCreateGroupedOrders(request['grouping_type'], ordersArr, this.safeInteger(request, 'integrator_account_index', 0), this.safeInteger(request, 'integrator_taker_fee', 0), this.safeInteger(request, 'integrator_maker_fee', 0), this.safeInteger(request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
        this.safeInteger(request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
        1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterSignCreateGroupedOrders', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignCreateOrder(signer, request) {
        const res = (globalThis.SignCreateOrder(parseInt(request['market_index']), request['client_order_index'], request['base_amount'], request['avg_execution_price'], request['is_ask'], request['order_type'], request['time_in_force'], request['reduce_only'], request['trigger_price'], request['order_expiry'], this.safeInteger(request, 'integrator_account_index', 0), this.safeInteger(request, 'integrator_taker_fee', 0), this.safeInteger(request, 'integrator_maker_fee', 0), this.safeInteger(request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
        this.safeInteger(request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
        1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignCreateOrder', res, request);
        return [res.txType, res.txInfo];
    }
    checkLighterSignedError(method, result, request = undefined) {
        if ('error' in result) {
            this.raiseLighterSignerError(method, result['error'], request);
        }
    }
    raiseLighterSignerError(method, error, request = undefined) {
        const errorText = String(error);
        let message = method + '() failed with error: ' + errorText;
        // the native signer keeps one client per (apiKeyIndex, accountIndex) pair, so this
        // particular error means it was called with indices it has no client for. When the
        // indices it reports are not the ones ccxt passed, the signer binary is not the one
        // this version of ccxt binds against and the arguments are landing in the wrong slots
        if (errorText.indexOf('client is not created for') >= 0) {
            let passed = '';
            if (request !== undefined) {
                passed = ' ccxt signed this request with apiKeyIndex: ' + this.safeString(request, 'api_key_index', '') + ' accountIndex: ' + this.safeString(request, 'account_index', '') + '.';
            }
            message += '.' + passed + ' If those indices are not the ones reported above then the signer binary set in options["libraryPath"] is not the one this version of ccxt binds against. The signer has to match this version of ccxt: use the binaries ccxt is tested against, in the ccxt repository under "ts/src/test/static/binaries", or upgrade ccxt if your binary is newer than it.';
        }
        throw new Error(message);
    }
    lighterSignCancelOrder(signer, request) {
        const res = (globalThis.SignCancelOrder(request['market_index'], request['order_index'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignCancelOrder', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignWithdraw(signer, request) {
        const res = (globalThis.SignWithdraw(request['asset_index'], request['route_type'], request['amount'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignWithdraw', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignCreateSubAccount(signer, request) {
        const res = (globalThis.SignCreateSubAccount(1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignCreateSubAccount', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignCancelAllOrders(signer, request) {
        const res = (globalThis.SignCancelAllOrders(request['time_in_force'], request['time'], this.safeInteger(request, 'cancel_all_market_index', 255), // NilMarketIndex, every market
        1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignCancelAllOrders', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignModifyOrder(signer, request) {
        const res = (globalThis.SignModifyOrder(request['market_index'], request['index'], request['base_amount'], request['price'], request['trigger_price'], this.safeInteger(request, 'integrator_account_index', 0), this.safeInteger(request, 'integrator_taker_fee', 0), this.safeInteger(request, 'integrator_maker_fee', 0), this.safeInteger(request, 'self_trade_behavior_mode', 0), // SelfTradeBehaviorExpireMaker
        this.safeInteger(request, 'self_trade_equality_mode', 0), // SelfTradeEqualityAccountIndex
        1, // skip nonce
        request['nonce'], this.safeInteger(request, 'order_version', 0), // NilOrderVersion
        request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignModifyOrder', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignTransfer(signer, request) {
        const res = globalThis.SignTransfer(request['to_account_index'], request['asset_index'], request['from_route_type'], request['to_route_type'], request['amount'], request['usdc_fee'], request['memo'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterSignTransfer', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignUpdateLeverage(signer, request) {
        const res = (globalThis.SignUpdateLeverage(request['market_index'], request['initial_margin_fraction'], request['margin_mode'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']));
        this.checkLighterSignedError('lighterSignUpdateLeverage', res, request);
        return [res.txType, res.txInfo];
    }
    lighterCreateAuthToken(signer, request) {
        const res = globalThis.CreateAuthToken(request['deadline'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterCreateAuthToken', res, request);
        return res.authToken;
    }
    lighterSignUpdateMargin(signer, request) {
        const res = globalThis.SignUpdateMargin(request['market_index'], request['usdc_amount'], request['direction'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterSignUpdateMargin', res, request);
        return [res.txType, res.txInfo];
    }
    lighterSignApproveIntegrator(signer, request) {
        const res = globalThis.SignApproveIntegrator(request['integrator_account_index'], request['integrator_taker_fee'], request['integrator_maker_fee'], request['integrator_taker_fee'], request['integrator_maker_fee'], request['approval_expiry'], 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterSignApproveIntegrator', res, request);
        return [res.txType, res.txInfo, res.messageToSign];
    }
    // eslint-disable-next-line no-unused-vars
    lighterGenerateApiKey(signer) {
        const res = globalThis.GenerateAPIKey();
        this.checkLighterSignedError('lighterGenerateApiKey', res, undefined);
        return [res.privateKey, res.publicKey];
    }
    lighterSignChangePubkey(signer, request) {
        const res = globalThis.SignChangePubKey(Buffer.from(request['pubkey']).toString(), 1, // skip nonce
        request['nonce'], request['api_key_index'], request['account_index']);
        this.checkLighterSignedError('lighterSignChangePubkey', res, request);
        return [res.txType, res.txInfo, res.messageToSign];
    }
    setLastRestRequestTimestamp() {
        // hand-written per language (not transpiled): in most languages this is a
        // plain assignment, but the Go implementation guards the write with a mutex
        // because concurrent requests would otherwise data-race on this field
        this.lastRestRequestTimestamp = this.milliseconds();
    }
    setLastRequest(request) {
        // hand-written per language (not transpiled): plain assignments in most
        // languages, but the Go implementation guards the writes with a mutex because
        // concurrent requests would otherwise data-race on these bookkeeping fields
        this.last_request_headers = request['headers'];
        this.last_request_body = request['body'];
        this.last_request_url = request['url'];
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
    // ------------------------------------------------------------------------
    // METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT
    describe() {
        return {
            'id': this.id,
            'name': this.name,
            'countries': this.countries,
            'enableRateLimit': this.enableRateLimit,
            'rateLimit': this.rateLimit, // milliseconds = seconds * 1000
            'rateLimiterAlgorithm': this.rateLimiterAlgorithm,
            'timeout': this.timeout, // milliseconds = seconds * 1000
            'certified': this.certified, // if certified by the CCXT dev team
            'pro': this.pro, // if it is integrated with CCXT Pro for WebSocket support
            'alias': this.alias, // whether this exchange is an alias to another exchange
            'dex': false,
            'has': {
                'publicAPI': true,
                'privateAPI': true,
                'CORS': undefined,
                'sandbox': undefined,
                'spot': undefined,
                'margin': undefined,
                'swap': undefined,
                'future': undefined,
                'option': undefined,
                'index': undefined,
                'addMargin': undefined,
                'borrowCrossMargin': undefined,
                'borrowIsolatedMargin': undefined,
                'borrowMargin': undefined,
                'cancelAllOrders': undefined,
                'cancelAllOrdersWs': undefined,
                'cancelOrder': undefined,
                'cancelOrderWithClientOrderId': undefined,
                'cancelOrderWs': undefined,
                'cancelOrders': undefined,
                'cancelOrdersWithClientOrderId': undefined,
                'cancelOrdersWs': undefined,
                'closeAllPositions': undefined,
                'closePosition': undefined,
                'createDepositAddress': undefined,
                'createLimitBuyOrder': undefined,
                'createLimitBuyOrderWs': undefined,
                'createLimitOrder': undefined,
                'createLimitOrderWs': undefined,
                'createLimitSellOrder': undefined,
                'createLimitSellOrderWs': undefined,
                'createMarketBuyOrder': undefined,
                'createMarketBuyOrderWs': undefined,
                'createMarketBuyOrderWithCost': undefined,
                'createMarketBuyOrderWithCostWs': undefined,
                'createMarketOrder': undefined,
                'createMarketOrderWs': undefined,
                'createMarketOrderWithCost': undefined,
                'createMarketOrderWithCostWs': undefined,
                'createMarketSellOrder': undefined,
                'createMarketSellOrderWs': undefined,
                'createMarketSellOrderWithCost': undefined,
                'createMarketSellOrderWithCostWs': undefined,
                'createOrder': undefined,
                'createOrderWs': undefined,
                'createOrders': undefined,
                'createOrderWithTakeProfitAndStopLoss': undefined,
                'createOrderWithTakeProfitAndStopLossWs': undefined,
                'createPostOnlyOrder': undefined,
                'createPostOnlyOrderWs': undefined,
                'createReduceOnlyOrder': undefined,
                'createReduceOnlyOrderWs': undefined,
                'createStopLimitOrder': undefined,
                'createStopLimitOrderWs': undefined,
                'createStopLossOrder': undefined,
                'createStopLossOrderWs': undefined,
                'createStopMarketOrder': undefined,
                'createStopMarketOrderWs': undefined,
                'createStopOrder': undefined,
                'createStopOrderWs': undefined,
                'createTakeProfitOrder': undefined,
                'createTakeProfitOrderWs': undefined,
                'createTrailingAmountOrder': undefined,
                'createTrailingAmountOrderWs': undefined,
                'createTrailingPercentOrder': undefined,
                'createTrailingPercentOrderWs': undefined,
                'createTriggerOrder': undefined,
                'createTriggerOrderWs': undefined,
                'deposit': undefined,
                'editOrder': 'emulated',
                'editOrderWithClientOrderId': undefined,
                'editOrders': undefined,
                'editOrderWs': undefined,
                'fetchAccounts': undefined,
                'fetchADLRank': undefined,
                'fetchBalance': undefined,
                'fetchBalanceWs': undefined,
                'fetchBidsAsks': undefined,
                'fetchBorrowInterest': undefined,
                'fetchBorrowRate': undefined,
                'fetchBorrowRateHistories': undefined,
                'fetchBorrowRateHistory': undefined,
                'fetchBorrowRates': undefined,
                'fetchBorrowRatesPerSymbol': undefined,
                'fetchCanceledAndClosedOrders': undefined,
                'fetchCanceledOrders': undefined,
                'fetchClosedOrder': undefined,
                'fetchClosedOrders': undefined,
                'fetchClosedOrdersWs': undefined,
                'fetchConvertCurrencies': undefined,
                'fetchConvertQuote': undefined,
                'fetchConvertTrade': undefined,
                'fetchConvertTradeHistory': undefined,
                'fetchCrossBorrowRate': undefined,
                'fetchCrossBorrowRates': undefined,
                'fetchCurrencies': 'emulated',
                'fetchCurrenciesWs': 'emulated',
                'fetchDeposit': undefined,
                'fetchDepositAddress': undefined,
                'fetchDepositAddresses': undefined,
                'fetchDepositAddressesByNetwork': undefined,
                'fetchDeposits': undefined,
                'fetchDepositsWithdrawals': undefined,
                'fetchDepositsWs': undefined,
                'fetchDepositWithdrawFee': undefined,
                'fetchDepositWithdrawFees': undefined,
                'fetchFundingHistory': undefined,
                'fetchFundingRate': undefined,
                'fetchFundingRateHistory': undefined,
                'fetchFundingInterval': undefined,
                'fetchFundingIntervals': undefined,
                'fetchFundingRates': undefined,
                'fetchGreeks': undefined,
                'fetchIndexOHLCV': undefined,
                'fetchIsolatedBorrowRate': undefined,
                'fetchIsolatedBorrowRates': undefined,
                'fetchMarginAdjustmentHistory': undefined,
                'fetchIsolatedPositions': undefined,
                'fetchL2OrderBook': undefined,
                'fetchL3OrderBook': undefined,
                'fetchLastPrices': undefined,
                'fetchLedger': undefined,
                'fetchLedgerEntry': undefined,
                'fetchLeverage': undefined,
                'fetchLeverages': undefined,
                'fetchLeverageTiers': undefined,
                'fetchLiquidations': undefined,
                'fetchLongShortRatio': undefined,
                'fetchLongShortRatioHistory': undefined,
                'fetchMarginMode': undefined,
                'fetchMarginModes': undefined,
                'fetchMarketLeverageTiers': undefined,
                'fetchMarkets': true,
                'fetchMarketsWs': undefined,
                'fetchMarkOHLCV': undefined,
                'fetchMyLiquidations': undefined,
                'fetchMySettlementHistory': undefined,
                'fetchMyTrades': undefined,
                'fetchMyTradesWs': undefined,
                'fetchOHLCV': undefined,
                'fetchOHLCVWs': undefined,
                'fetchOpenInterest': undefined,
                'fetchOpenInterests': undefined,
                'fetchOpenInterestHistory': undefined,
                'fetchOpenOrder': undefined,
                'fetchOpenOrders': undefined,
                'fetchOpenOrdersWs': undefined,
                'fetchOption': undefined,
                'fetchOptionChain': undefined,
                'fetchOrder': undefined,
                'fetchOrderWithClientOrderId': undefined,
                'fetchOrderBook': undefined,
                'fetchOrderBooks': undefined,
                'fetchOrderBookWs': undefined,
                'fetchOrders': undefined,
                'fetchOrdersByStatus': undefined,
                'fetchOrdersWs': undefined,
                'fetchOrderTrades': undefined,
                'fetchOrderWs': undefined,
                'fetchPosition': undefined,
                'fetchPositionADLRank': undefined,
                'fetchPositionsADLRank': undefined,
                'fetchPositionHistory': undefined,
                'fetchPositionsHistory': undefined,
                'fetchPositionWs': undefined,
                'fetchPositionMode': undefined,
                'fetchPositions': undefined,
                'fetchPositionsWs': undefined,
                'fetchPositionsForSymbol': undefined,
                'fetchPositionsForSymbolWs': undefined,
                'fetchPositionsRisk': undefined,
                'fetchPremiumIndexOHLCV': undefined,
                'fetchSettlementHistory': undefined,
                'fetchStatus': undefined,
                'fetchTicker': 'emulated',
                'fetchTickerWs': undefined,
                'fetchTickers': undefined,
                'fetchMarkPrices': undefined,
                'fetchTickersWs': undefined,
                'fetchTime': undefined,
                'fetchTrades': undefined,
                'fetchTradesWs': undefined,
                'fetchTradingFee': undefined,
                'fetchTradingFees': undefined,
                'fetchTradingFeesWs': undefined,
                'fetchTradingLimits': undefined,
                'fetchTransactionFee': undefined,
                'fetchTransactionFees': undefined,
                'fetchTransactions': undefined,
                'fetchTransfer': undefined,
                'fetchTransfers': undefined,
                'fetchUnderlyingAssets': undefined,
                'fetchVolatilityHistory': undefined,
                'fetchWithdrawAddresses': undefined,
                'fetchWithdrawal': undefined,
                'fetchWithdrawals': undefined,
                'fetchWithdrawalsWs': undefined,
                'fetchWithdrawalWhitelist': undefined,
                'reduceMargin': undefined,
                'repayCrossMargin': undefined,
                'repayIsolatedMargin': undefined,
                'setLeverage': undefined,
                'setMargin': undefined,
                'setMarginMode': undefined,
                'setPositionMode': undefined,
                'signIn': undefined,
                'transfer': undefined,
                'watchBalance': undefined,
                'watchMyTrades': undefined,
                'watchOHLCV': undefined,
                'watchOHLCVForSymbols': undefined,
                'watchOrderBook': undefined,
                'watchBidsAsks': undefined,
                'watchOrderBookForSymbols': undefined,
                'watchOrders': undefined,
                'watchOrdersForSymbols': undefined,
                'watchPosition': undefined,
                'watchPositions': undefined,
                'watchStatus': undefined,
                'watchTicker': undefined,
                'watchTickers': undefined,
                'watchTrades': undefined,
                'watchTradesForSymbols': undefined,
                'watchLiquidations': undefined,
                'watchLiquidationsForSymbols': undefined,
                'watchMyLiquidations': undefined,
                'unWatchOrders': undefined,
                'unWatchTrades': undefined,
                'unWatchTradesForSymbols': undefined,
                'unWatchOHLCVForSymbols': undefined,
                'unWatchOrderBookForSymbols': undefined,
                'unWatchPositions': undefined,
                'unWatchOrderBook': undefined,
                'unWatchTickers': undefined,
                'unWatchMyTrades': undefined,
                'unWatchTicker': undefined,
                'unWatchOHLCV': undefined,
                'watchMyLiquidationsForSymbols': undefined,
                'withdraw': undefined,
                'ws': undefined,
            },
            'urls': {
                'logo': undefined,
                'api': undefined,
                'test': undefined,
                'www': undefined,
                'doc': undefined,
                'api_management': undefined,
                'fees': undefined,
                'referral': undefined,
            },
            'api': undefined,
            'requiredCredentials': {
                'apiKey': true,
                'secret': true,
                'uid': false,
                'accountId': false,
                'login': false,
                'password': false,
                'twofa': false, // 2-factor authentication (one-time password key)
                'privateKey': false, // a "0x"-prefixed hexstring private key for a wallet
                'walletAddress': false, // the wallet address "0x"-prefixed hexstring
                'token': false, // reserved for HTTP auth in some cases
            },
            'markets': undefined, // to be filled manually or by fetchMarkets
            'currencies': {}, // to be filled manually or by fetchMarkets
            'timeframes': undefined, // redefine if the exchange has.fetchOHLCV
            'fees': {
                'trading': {
                    'tierBased': undefined,
                    'percentage': undefined,
                    'taker': undefined,
                    'maker': undefined,
                },
                'funding': {
                    'tierBased': undefined,
                    'percentage': undefined,
                    'withdraw': {},
                    'deposit': {},
                },
            },
            'status': {
                'status': 'ok',
                'updated': undefined,
                'eta': undefined,
                'url': undefined,
                'info': undefined,
            },
            'exceptions': undefined,
            'httpExceptions': {
                '422': errors.ExchangeError,
                '418': errors.DDoSProtection,
                '429': errors.RateLimitExceeded,
                '404': errors.ExchangeNotAvailable,
                '409': errors.ExchangeNotAvailable,
                '410': errors.ExchangeNotAvailable,
                '451': errors.ExchangeNotAvailable,
                '500': errors.ExchangeNotAvailable,
                '501': errors.ExchangeNotAvailable,
                '502': errors.ExchangeNotAvailable,
                '520': errors.ExchangeNotAvailable,
                '521': errors.ExchangeNotAvailable,
                '522': errors.ExchangeNotAvailable,
                '525': errors.ExchangeNotAvailable,
                '526': errors.ExchangeNotAvailable,
                '400': errors.ExchangeNotAvailable,
                '403': errors.ExchangeNotAvailable,
                '405': errors.ExchangeNotAvailable,
                '503': errors.ExchangeNotAvailable,
                '530': errors.ExchangeNotAvailable,
                '408': errors.RequestTimeout,
                '504': errors.RequestTimeout,
                '401': errors.AuthenticationError,
                '407': errors.AuthenticationError,
                '511': errors.AuthenticationError,
            },
            'commonCurrencies': {
                'XBT': 'BTC',
                'BCHSV': 'BSV',
            },
            'precisionMode': TICK_SIZE,
            'paddingMode': NO_PADDING,
            'limits': {
                'leverage': { 'min': undefined, 'max': undefined },
                'amount': { 'min': undefined, 'max': undefined },
                'price': { 'min': undefined, 'max': undefined },
                'cost': { 'min': undefined, 'max': undefined },
            },
            'rollingWindowSize': 60000, // default 60 seconds, requires rateLimiterAlgorithm to be set as 'rollingWindow'
        };
    }
    cleanRestData() {
        this.ids = undefined;
        this.markets = undefined;
        this.markets_by_id = undefined;
        this.symbols = [];
        this.codes = undefined;
        this.currencies = this.createSafeDictionary();
        this.currencies_by_id = undefined;
        this.baseCurrencies = undefined;
        this.quoteCurrencies = undefined;
        this.last_http_response = undefined;
        // this.last_json_response = undefined; // not unified prop
        this.last_response_headers = undefined;
        this.last_request_headers = undefined;
    }
    cleanWsData() {
        this.balance = this.createSafeDictionary(true);
        this.orderbooks = this.createSafeDictionary(true);
        this.tickers = this.createSafeDictionary(true);
        this.liquidations = undefined;
        this.myLiquidations = undefined;
        this.orders = undefined;
        this.trades = this.createSafeDictionary(true);
        this.transactions = this.createSafeDictionary();
        this.ohlcvs = this.createSafeDictionary(true);
        this.myTrades = undefined;
        this.positions = undefined;
        this.positionsByType = {};
    }
    beforeClose() {
        // called first by close (), a derived exchange overrides it to stop its own background loops
        // (e.g. scheduled keep-alive requests that would otherwise keep the event loop alive)
        return undefined;
    }
    safeBoolN(dictionaryOrList, keys, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        const value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (typeof value === 'boolean') {
            return value;
        }
        return defaultValue;
    }
    safeBool2(dictionaryOrList, key1, key2, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key1);
        if (typeof value === 'boolean') {
            return value;
        }
        const value2 = this.safeValue(dictionaryOrList, key2);
        if (typeof value2 === 'boolean') {
            return value2;
        }
        return defaultValue;
    }
    safeBool(dictionaryOrList, key, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract boolean value from dictionary or list
         * @returns {bool | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (typeof value === 'boolean') {
            return value;
        }
        return defaultValue;
    }
    safeDictN(dictionaryOrList, keys, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        const value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (this.isDictionary(value)) {
            return value;
        }
        return defaultValue;
    }
    safeDict(dictionaryOrList, key, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (this.isDictionary(value)) {
            return value;
        }
        return defaultValue;
    }
    safeDict2(dictionaryOrList, key1, key2, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract a dictionary from dictionary or list
         * @returns {object | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key1);
        if (this.isDictionary(value)) {
            return value;
        }
        const value2 = this.safeValue(dictionaryOrList, key2);
        if (this.isDictionary(value2)) {
            return value2;
        }
        return defaultValue;
    }
    safeListN(dictionaryOrList, keys, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        const value = this.safeValueN(dictionaryOrList, keys, defaultValue);
        if (value === undefined) {
            return defaultValue;
        }
        if (Array.isArray(value)) {
            return value;
        }
        return defaultValue;
    }
    safeList2(dictionaryOrList, key1, key2, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key1);
        if ((value !== undefined) && Array.isArray(value)) {
            return value;
        }
        const value2 = this.safeValue(dictionaryOrList, key2);
        if ((value2 !== undefined) && Array.isArray(value2)) {
            return value2;
        }
        return defaultValue;
    }
    safeStringList(dictionaryOrList, keys) {
        /**
         * @ignore
         * @method
         * @description a value that is a string or a list of strings by API contract, read as a list (a string becomes a one-element list)
         * @returns {string[]|undefined}
         */
        const str = this.safeStringN(dictionaryOrList, keys);
        if (str !== undefined) {
            return [str];
        }
        return this.safeListN(dictionaryOrList, keys);
    }
    safeList(dictionaryOrList, key, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @description safely extract an Array from dictionary or list
         * @returns {Array | undefined}
         */
        const value = this.safeValue(dictionaryOrList, key, defaultValue);
        if (value === undefined) {
            return defaultValue;
        }
        if (Array.isArray(value)) {
            return value;
        }
        return defaultValue;
    }
    handleDeltas(bookside, deltas) {
        for (let i = 0; i < deltas.length; i++) {
            this.handleDelta(bookside, deltas[i]);
        }
    }
    handleDelta(bookside, delta) {
        throw new errors.NotSupported(this.id + ' handleDelta not supported yet');
    }
    handleBookDeltas(orderbook, deltas) {
        for (let i = 0; i < deltas.length; i++) {
            this.handleBookDelta(orderbook, deltas[i]);
        }
    }
    handleBookDelta(orderbook, delta) {
        throw new errors.NotSupported(this.id + ' handleBookDelta not supported yet');
    }
    handleDeltasWithKeys(bookSide, deltas, priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        for (let i = 0; i < deltas.length; i++) {
            const bidAsk = this.parseOrderBookBidAsk(deltas[i], priceKey, amountKey, countOrIdKey);
            bookSide.storeArray(bidAsk);
        }
    }
    getCacheIndex(orderbook, deltas) {
        // return the first index of the cache that can be applied to the orderbook or -1 if not possible.
        return -1;
    }
    arraysConcat(arraysOfArrays) {
        let result = [];
        for (let i = 0; i < arraysOfArrays.length; i++) {
            result = this.arrayConcat(result, arraysOfArrays[i]);
        }
        return result;
    }
    findTimeframe(timeframe, timeframes = undefined) {
        const timeframesResolved = (timeframes === undefined) ? this.timeframes : timeframes;
        const keys = Object.keys(timeframesResolved);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (this.safeString(timeframesResolved, key) === timeframe) {
                return key;
            }
        }
        return undefined;
    }
    checkProxyUrlSettings(url = undefined, method = undefined, headers = undefined, body = undefined) {
        const usedProxies = [];
        let proxyUrl = undefined;
        if (this.proxyUrl !== undefined) {
            usedProxies.push('proxyUrl');
            proxyUrl = this.proxyUrl;
        }
        if (this.proxy_url !== undefined) {
            usedProxies.push('proxy_url');
            proxyUrl = this.proxy_url;
        }
        if (this.proxyUrlCallback !== undefined) {
            usedProxies.push('proxyUrlCallback');
            proxyUrl = this.proxyUrlCallback(url, method, headers, body);
        }
        if (this.proxy_url_callback !== undefined) {
            usedProxies.push('proxy_url_callback');
            proxyUrl = this.proxy_url_callback(url, method, headers, body);
        }
        // backwards-compatibility
        if (this.proxy !== undefined) {
            usedProxies.push('proxy');
            if (typeof this.proxy === 'function') {
                proxyUrl = this.proxy(url, method, headers, body);
            }
            else {
                proxyUrl = this.proxy;
            }
        }
        const length = usedProxies.length;
        if (length > 1) {
            const joinedProxyNames = usedProxies.join(',');
            throw new errors.InvalidProxySettings(this.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from : proxyUrl, proxy_url, proxyUrlCallback, proxy_url_callback');
        }
        return proxyUrl;
    }
    urlEncoderForProxyUrl(targetUrl) {
        // to be overriden
        if (targetUrl.indexOf('?') >= 0) {
            return this.encodeURIComponent(targetUrl);
        }
        return targetUrl;
    }
    checkProxySettings(url = undefined, method = undefined, headers = undefined, body = undefined) {
        const usedProxies = [];
        let httpProxy = undefined;
        let httpsProxy = undefined;
        let socksProxy = undefined;
        // httpProxy
        const isHttpProxyDefined = this.valueIsDefined(this.httpProxy);
        const isHttp_proxy_defined = this.valueIsDefined(this.http_proxy);
        if (isHttpProxyDefined || isHttp_proxy_defined) {
            usedProxies.push('httpProxy');
            httpProxy = isHttpProxyDefined ? this.httpProxy : this.http_proxy;
        }
        const ishttpProxyCallbackDefined = this.valueIsDefined(this.httpProxyCallback);
        const ishttp_proxy_callback_defined = this.valueIsDefined(this.http_proxy_callback);
        if (ishttpProxyCallbackDefined || ishttp_proxy_callback_defined) {
            usedProxies.push('httpProxyCallback');
            httpProxy = ishttpProxyCallbackDefined ? this.httpProxyCallback(url, method, headers, body) : this.http_proxy_callback(url, method, headers, body);
        }
        // httpsProxy
        const isHttpsProxyDefined = this.valueIsDefined(this.httpsProxy);
        const isHttps_proxy_defined = this.valueIsDefined(this.https_proxy);
        if (isHttpsProxyDefined || isHttps_proxy_defined) {
            usedProxies.push('httpsProxy');
            httpsProxy = isHttpsProxyDefined ? this.httpsProxy : this.https_proxy;
        }
        const ishttpsProxyCallbackDefined = this.valueIsDefined(this.httpsProxyCallback);
        const ishttps_proxy_callback_defined = this.valueIsDefined(this.https_proxy_callback);
        if (ishttpsProxyCallbackDefined || ishttps_proxy_callback_defined) {
            usedProxies.push('httpsProxyCallback');
            httpsProxy = ishttpsProxyCallbackDefined ? this.httpsProxyCallback(url, method, headers, body) : this.https_proxy_callback(url, method, headers, body);
        }
        // socksProxy
        const isSocksProxyDefined = this.valueIsDefined(this.socksProxy);
        const isSocks_proxy_defined = this.valueIsDefined(this.socks_proxy);
        if (isSocksProxyDefined || isSocks_proxy_defined) {
            usedProxies.push('socksProxy');
            socksProxy = isSocksProxyDefined ? this.socksProxy : this.socks_proxy;
        }
        const issocksProxyCallbackDefined = this.valueIsDefined(this.socksProxyCallback);
        const issocks_proxy_callback_defined = this.valueIsDefined(this.socks_proxy_callback);
        if (issocksProxyCallbackDefined || issocks_proxy_callback_defined) {
            usedProxies.push('socksProxyCallback');
            socksProxy = issocksProxyCallbackDefined ? this.socksProxyCallback(url, method, headers, body) : this.socks_proxy_callback(url, method, headers, body);
        }
        // check
        const length = usedProxies.length;
        if (length > 1) {
            const joinedProxyNames = usedProxies.join(',');
            throw new errors.InvalidProxySettings(this.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from: httpProxy, httpsProxy, httpProxyCallback, httpsProxyCallback, socksProxy, socksProxyCallback');
        }
        return [httpProxy, httpsProxy, socksProxy];
    }
    checkWsProxySettings() {
        const usedProxies = [];
        let wsProxy = undefined;
        let wssProxy = undefined;
        let wsSocksProxy = undefined;
        // ws proxy
        const isWsProxyDefined = this.valueIsDefined(this.wsProxy);
        const is_ws_proxy_defined = this.valueIsDefined(this.ws_proxy);
        if (isWsProxyDefined || is_ws_proxy_defined) {
            usedProxies.push('wsProxy');
            wsProxy = (isWsProxyDefined) ? this.wsProxy : this.ws_proxy;
        }
        // wss proxy
        const isWssProxyDefined = this.valueIsDefined(this.wssProxy);
        const is_wss_proxy_defined = this.valueIsDefined(this.wss_proxy);
        if (isWssProxyDefined || is_wss_proxy_defined) {
            usedProxies.push('wssProxy');
            wssProxy = (isWssProxyDefined) ? this.wssProxy : this.wss_proxy;
        }
        // ws socks proxy
        const isWsSocksProxyDefined = this.valueIsDefined(this.wsSocksProxy);
        const is_ws_socks_proxy_defined = this.valueIsDefined(this.ws_socks_proxy);
        if (isWsSocksProxyDefined || is_ws_socks_proxy_defined) {
            usedProxies.push('wsSocksProxy');
            wsSocksProxy = (isWsSocksProxyDefined) ? this.wsSocksProxy : this.ws_socks_proxy;
        }
        // check
        const length = usedProxies.length;
        if (length > 1) {
            const joinedProxyNames = usedProxies.join(',');
            throw new errors.InvalidProxySettings(this.id + ' you have multiple conflicting proxy settings (' + joinedProxyNames + '), please use only one from: wsProxy, wssProxy, wsSocksProxy');
        }
        return [wsProxy, wssProxy, wsSocksProxy];
    }
    checkConflictingProxies(proxyAgentSet, proxyUrlSet) {
        const proxyAgentIsSet = (proxyAgentSet !== undefined) && (proxyAgentSet !== null) && (proxyAgentSet !== '');
        const proxyUrlIsSet = (proxyUrlSet !== undefined) && (proxyUrlSet !== null) && (proxyUrlSet !== '');
        if (proxyAgentIsSet && proxyUrlIsSet) {
            throw new errors.InvalidProxySettings(this.id + ' you have multiple conflicting proxy settings, please use only one from : proxyUrl, httpProxy, httpsProxy, socksProxy');
        }
    }
    checkAddress(address = undefined, code = undefined, tag = undefined) {
        if (address === undefined) {
            throw new errors.InvalidAddress(this.id + ' address is undefined');
        }
        // check the address is not the same letter like 'aaaaa' nor too short nor has a space
        const uniqChars = (this.unique(this.stringToCharsArray(address)));
        const length = uniqChars.length; // py transpiler trick
        if (length === 1 || address.length < this.minFundingAddressLength || address.indexOf(' ') > -1) {
            throw new errors.InvalidAddress(this.id + ' address is invalid or has less than ' + this.minFundingAddressLength.toString() + ' characters: "' + address.toString() + '"');
        }
        if (code !== undefined) {
            const tagRequiredCurrencies = this.safeList(this.options, 'withdrawTagRequiredCurrencies', []);
            if (this.inArray(code, tagRequiredCurrencies)) {
                if (tag === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' withdraw() requires params["tag"] for ' + code);
                }
            }
        }
        return address;
    }
    findMessageHashes(client, element) {
        const result = [];
        const messageHashes = Object.keys(client.futures);
        for (let i = 0; i < messageHashes.length; i++) {
            const messageHash = messageHashes[i];
            if (messageHash.indexOf(element) >= 0) {
                result.push(messageHash);
            }
        }
        return result;
    }
    filterByLimit(array, limit = undefined, key = 'timestamp', fromStart = false) {
        if (limit !== undefined && limit !== null) {
            const arrayLength = array.length;
            if (arrayLength > 0) {
                let ascending = true;
                // a missing key reads as undefined, so no presence test is needed
                const first = this.safeFloat(array[0], key);
                const last = this.safeFloat(array[arrayLength - 1], key);
                if (first !== undefined && last !== undefined) {
                    ascending = last >= first; // true if array is sorted in ascending order based on 'timestamp'
                }
                if (fromStart) {
                    if (ascending) {
                        const limitResolved = (limit > arrayLength) ? arrayLength : limit;
                        return this.arraySlice(array, 0, limitResolved);
                    }
                }
                else if (!ascending) {
                    return this.arraySlice(array, 0, limit);
                }
                return this.arraySlice(array, -limit);
            }
        }
        return array;
    }
    filterBySinceLimit(array, since = undefined, limit = undefined, key = 'timestamp', tail = false) {
        if (array === undefined) {
            return [];
        }
        const sinceIsDefined = since !== undefined && since !== null;
        const parsedArray = this.toArray(array);
        let result = parsedArray;
        if (sinceIsDefined) {
            result = [];
            for (let i = 0; i < parsedArray.length; i++) {
                const entry = parsedArray[i];
                const value = this.safeInteger(entry, key);
                if ((value !== undefined) && (value !== 0) && (value >= since)) {
                    result.push(entry);
                }
            }
        }
        if (tail && limit !== undefined) {
            return this.arraySlice(result, -limit);
        }
        // if the user provided a 'since' argument
        // we want to limit the result starting from the 'since'
        const shouldFilterFromStart = !tail && sinceIsDefined;
        return this.filterByLimit(result, limit, key, shouldFilterFromStart);
    }
    filterByValueSinceLimit(array, field, value = undefined, since = undefined, limit = undefined, key = 'timestamp', tail = false) {
        const valueIsDefined = this.valueIsDefined(value);
        const sinceIsDefined = since !== undefined && since !== null;
        const parsedArray = this.toArray(array);
        let result = parsedArray;
        // single-pass filter for both symbol and since
        if (valueIsDefined || sinceIsDefined) {
            result = [];
            for (let i = 0; i < parsedArray.length; i++) {
                const entry = parsedArray[i];
                // safeString (not entry[field]) so a missing field is a non-match, not a
                // KeyError in python/php — prediction structures key on outcome, not symbol
                const entryFiledEqualValue = this.safeString(entry, field) === value;
                const firstCondition = !valueIsDefined || entryFiledEqualValue;
                const entryKeyValue = this.safeInteger(entry, key);
                const entryKeyGESince = (entryKeyValue !== undefined) && (entryKeyValue !== 0) && (since !== undefined) && (entryKeyValue >= since);
                const secondCondition = !sinceIsDefined || entryKeyGESince;
                if (firstCondition && secondCondition) {
                    result.push(entry);
                }
            }
        }
        if (tail && limit !== undefined) {
            return this.arraySlice(result, -limit);
        }
        return this.filterByLimit(result, limit, key, sinceIsDefined);
    }
    /**
     * @method
     * @name Exchange#setSandboxMode
     * @description set the sandbox mode for the exchange
     * @param {boolean} enabled true to enable sandbox mode, false to disable it
     */
    setSandboxMode(enabled) {
        if (enabled) {
            if ('test' in this.urls) {
                if (typeof this.urls['api'] === 'string') {
                    this.urls['apiBackup'] = this.urls['api'];
                    this.urls['api'] = this.urls['test'];
                }
                else {
                    this.urls['apiBackup'] = this.clone(this.urls['api']);
                    this.urls['api'] = this.clone(this.urls['test']);
                }
            }
            else {
                throw new errors.NotSupported(this.id + ' does not have a sandbox URL');
            }
            // set flag
            this.isSandboxModeEnabled = true;
        }
        else if ('apiBackup' in this.urls) {
            if (typeof this.urls['api'] === 'string') {
                this.urls['api'] = this.urls['apiBackup'];
            }
            else {
                this.urls['api'] = this.clone(this.urls['apiBackup']);
            }
            const newUrls = this.omit(this.urls, 'apiBackup');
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
    enableDemoTrading(enable) {
        if (this.isSandboxModeEnabled) {
            throw new errors.NotSupported(this.id + ' demo trading does not support in sandbox environment. Please check https://www.binance.com/en/support/faq/detail/9be58f73e5e14338809e3b705b9687dd to see the differences');
        }
        if (enable) {
            this.urls['apiBackupDemoTrading'] = this.urls['api'];
            this.urls['api'] = this.urls['demo'];
        }
        else if ('apiBackupDemoTrading' in this.urls) {
            this.urls['api'] = this.urls['apiBackupDemoTrading'];
            const newUrls = this.omit(this.urls, 'apiBackupDemoTrading');
            this.urls = newUrls;
        }
        this.options['enableDemoTrading'] = enable;
    }
    sign(path, api = ['public'], method = 'GET', params = {}) {
        return { 'url': undefined, 'method': undefined, 'headers': undefined, 'body': undefined };
    }
    async fetchAccounts(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchAccounts() is not supported yet');
    }
    async watchLiquidations(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.has['watchLiquidationsForSymbols'] !== undefined && this.has['watchLiquidationsForSymbols'] !== false) {
            return await this.watchLiquidationsForSymbols([symbol], since, limit, params);
        }
        throw new errors.NotSupported(this.id + ' watchLiquidations() is not supported yet');
    }
    async watchLiquidationsForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchLiquidationsForSymbols() is not supported yet');
    }
    async watchMyLiquidations(symbol, since = undefined, limit = undefined, params = {}) {
        if (this.has['watchMyLiquidationsForSymbols'] !== undefined && this.has['watchMyLiquidationsForSymbols'] !== false) {
            return await this.watchMyLiquidationsForSymbols([symbol], since, limit, params);
        }
        throw new errors.NotSupported(this.id + ' watchMyLiquidations() is not supported yet');
    }
    async watchMyLiquidationsForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchMyLiquidationsForSymbols() is not supported yet');
    }
    async unWatchOrders(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchOrders() is not supported yet');
    }
    async unWatchTrades(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchTrades() is not supported yet');
    }
    async unWatchTradesForSymbols(symbols, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchTradesForSymbols() is not supported yet');
    }
    async watchOHLCVForSymbols(symbolsAndTimeframes, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOHLCVForSymbols() is not supported yet');
    }
    async unWatchOHLCVForSymbols(symbolsAndTimeframes, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchOHLCVForSymbols() is not supported yet');
    }
    async unWatchOrderBookForSymbols(symbols, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchOrderBookForSymbols() is not supported yet');
    }
    async unWatchPositions(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchPositions() is not supported yet');
    }
    async unWatchTicker(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchTicker() is not supported yet');
    }
    async unWatchMarkPrice(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchMarkPrice() is not supported yet');
    }
    async unWatchMarkPrices(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchMarkPrices() is not supported yet');
    }
    async fetchDepositAddresses(codes = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchDepositAddresses() is not supported yet');
    }
    async fetchMarginMode(symbol, params = {}) {
        if (this.has['fetchMarginModes'] !== undefined && this.has['fetchMarginModes'] !== false) {
            const marginModes = await this.fetchMarginModes([symbol], params);
            const marginMode = this.safeDict(marginModes, symbol);
            return marginMode;
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchMarginMode() is not supported yet');
        }
    }
    async fetchMarginModes(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchMarginModes () is not supported yet');
    }
    async unWatchOrderBook(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchOrderBook() is not supported yet');
    }
    async fetchTime(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTime() is not supported yet');
    }
    async fetchTradingLimits(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTradingLimits() is not supported yet');
    }
    parseCurrency(rawCurrency) {
        throw new errors.NotSupported(this.id + ' parseCurrency() is not supported yet');
    }
    parseCurrencies(rawCurrencies) {
        const result = {};
        const arr = this.toArray(rawCurrencies);
        for (let i = 0; i < arr.length; i++) {
            const parsed = this.parseCurrency(arr[i]);
            if (parsed === undefined) {
                continue;
            }
            const code = this.safeString(parsed, 'code');
            if (code !== undefined) {
                result[code] = parsed;
            }
        }
        return result;
    }
    parseMarket(market) {
        throw new errors.NotSupported(this.id + ' parseMarket() is not supported yet');
    }
    parseMarkets(markets) {
        const result = [];
        for (let i = 0; i < markets.length; i++) {
            const market = this.parseMarket(markets[i]);
            // parseMarket returns undefined for a market it cannot build (e.g. unknown base or quote)
            if (market !== undefined && this.safeString(market, 'id') !== undefined) {
                result.push(market);
            }
        }
        return result;
    }
    parseTicker(ticker, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseTicker() is not supported yet');
    }
    parseDepositAddress(depositAddress, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseDepositAddress() is not supported yet');
    }
    parseTrade(trade, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseTrade() is not supported yet');
    }
    parseTransaction(transaction, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseTransaction() is not supported yet');
    }
    parseTransfer(transfer, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseTransfer() is not supported yet');
    }
    parseAccount(account) {
        throw new errors.NotSupported(this.id + ' parseAccount() is not supported yet');
    }
    parseLedgerEntry(item, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseLedgerEntry() is not supported yet');
    }
    parseOrder(order, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseOrder() is not supported yet');
    }
    async fetchCrossBorrowRates(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchCrossBorrowRates() is not supported yet');
    }
    async fetchIsolatedBorrowRates(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchIsolatedBorrowRates() is not supported yet');
    }
    parseMarketLeverageTiers(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseMarketLeverageTiers() is not supported yet');
    }
    async fetchLeverageTiers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLeverageTiers() is not supported yet');
    }
    parsePosition(position, market = undefined) {
        throw new errors.NotSupported(this.id + ' parsePosition() is not supported yet');
    }
    parseFundingRateHistory(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseFundingRateHistory() is not supported yet');
    }
    parseBorrowInterest(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseBorrowInterest() is not supported yet');
    }
    parseIsolatedBorrowRate(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseIsolatedBorrowRate() is not supported yet');
    }
    parseWsTrade(trade, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseWsTrade() is not supported yet');
    }
    parseWsOrder(order, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseWsOrder() is not supported yet');
    }
    parseWsOrderTrade(trade, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseWsOrderTrade() is not supported yet');
    }
    parseWsOHLCV(ohlcv, market = undefined) {
        return this.parseOHLCV(ohlcv, market);
    }
    async fetchFundingRates(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchFundingRates() is not supported yet');
    }
    async fetchFundingIntervals(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchFundingIntervals() is not supported yet');
    }
    async watchFundingRate(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' watchFundingRate() is not supported yet');
    }
    async watchFundingRates(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchFundingRates() is not supported yet');
    }
    async unWatchFundingRates(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchFundingRates() is not supported yet');
    }
    async watchFundingRatesForSymbols(symbols, params = {}) {
        return await this.watchFundingRates(symbols, params);
    }
    async transfer(code, amount, fromAccount, toAccount, params = {}) {
        throw new errors.NotSupported(this.id + ' transfer() is not supported yet');
    }
    async withdraw(code, amount, address, params = {}) {
        throw new errors.NotSupported(this.id + ' withdraw() is not supported yet');
    }
    async createDepositAddress(code, params = {}) {
        throw new errors.NotSupported(this.id + ' createDepositAddress() is not supported yet');
    }
    async setLeverage(leverage, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' setLeverage() is not supported yet');
    }
    async fetchLeverage(symbol, params = {}) {
        if (this.has['fetchLeverages'] !== undefined && this.has['fetchLeverages'] !== false) {
            const leverages = await this.fetchLeverages([symbol], params);
            const leverage = this.safeDict(leverages, symbol);
            return leverage;
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchLeverage() is not supported yet');
        }
    }
    async fetchLeverages(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLeverages() is not supported yet');
    }
    async setPositionMode(hedged, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' setPositionMode() is not supported yet');
    }
    async addMargin(symbol, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' addMargin() is not supported yet');
    }
    async reduceMargin(symbol, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' reduceMargin() is not supported yet');
    }
    async setMargin(symbol, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' setMargin() is not supported yet');
    }
    async fetchLongShortRatio(symbol, timeframe = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLongShortRatio() is not supported yet');
    }
    async fetchLongShortRatioHistory(symbol = undefined, timeframe = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLongShortRatioHistory() is not supported yet');
    }
    async fetchMarginAdjustmentHistory(symbol = undefined, type = undefined, since = undefined, limit = undefined, params = {}) {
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
        throw new errors.NotSupported(this.id + ' fetchMarginAdjustmentHistory() is not supported yet');
    }
    async setMarginMode(marginMode, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' setMarginMode() is not supported yet');
    }
    async fetchDepositAddressesByNetwork(code, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchDepositAddressesByNetwork() is not supported yet');
    }
    async fetchOpenInterestHistory(symbol, timeframe = '1h', since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOpenInterestHistory() is not supported yet');
    }
    async fetchOpenInterests(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOpenInterests() is not supported yet');
    }
    async signIn(params = {}) {
        throw new errors.NotSupported(this.id + ' signIn() is not supported yet');
    }
    async fetchPaymentMethods(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPaymentMethods() is not supported yet');
    }
    parseToInt(number) {
        // Solve Common parseInt misuse ex: parseInt ((since / 1000).toString ())
        // using a number as parameter which is not valid in ts
        // numberToString is typed as nullable under strictNullChecks; cast to string
        // the cast is erased at transpile-time, so output matches every target language, rather than
        // branching to a bare `NaN` literal, which has no symbol in Go/Java/C#
        const stringifiedNumber = this.numberToString(number);
        const convertedNumber = parseFloat(stringifiedNumber);
        return parseInt(convertedNumber);
    }
    parseToNumeric(number) {
        const stringVersion = this.numberToString(number); // this will convert 1.0 and 1 to "1" and 1.1 to "1.1"
        // keep this in mind:
        // in JS:     1 === 1.0 is true
        // in Python: 1 == 1.0 is true
        // in PHP:    1 == 1.0 is true, but 1 === 1.0 is false.
        if (stringVersion.indexOf('.') >= 0) {
            return parseFloat(stringVersion);
        }
        return parseInt(stringVersion);
    }
    isRoundNumber(value) {
        // this method is similar to isInteger, but this is more loyal and does not check for types.
        // i.e. isRoundNumber(1.000) returns true, while isInteger(1.000) returns false
        const remainder = this.numberToString(value % 1);
        return (remainder === '0') || (remainder === '-0');
    }
    isEmptyString(value) {
        return !this.valueIsDefined(value) || value === '';
    }
    safeNumberOmitZero(obj, key, defaultValue = undefined) {
        const value = this.safeString(obj, key);
        const final = this.parseNumber(this.omitZero(value));
        return (final === undefined) ? defaultValue : final;
    }
    safeIntegerOmitZero(obj, key, defaultValue = undefined) {
        const timestamp = this.safeInteger(obj, key, defaultValue);
        if (timestamp === undefined || timestamp === 0) {
            return undefined;
        }
        return timestamp;
    }
    afterConstruct(userConfig = {}) {
        // networksById: inverse of options.networks, explicit options.networksById entries win
        const networkIdsToCodesGenerated = this.invertFlatStringDictionary(this.safeDict(this.options, 'networks', {}));
        this.options['networksById'] = this.extend(networkIdsToCodesGenerated, this.safeDict(this.options, 'networksById', {}));
        this.featuresGenerator();
        this.hasAutocorrect();
        // init predefined markets if any
        if (this.markets !== undefined) {
            this.setMarkets(this.markets);
        }
        // init the request rate limiter
        this.initRestRateLimiter();
        // sanbox mode
        const isSandbox = this.safeBool2(this.options, 'sandbox', 'testnet', false);
        if (isSandbox) {
            this.setSandboxMode(true);
        }
        // compatibility for sandbox/testnet options in userConfig
        if ((this.safeBool(userConfig, 'sandbox', false)) || (this.safeBool(userConfig, 'testnet', false))) {
            this.setSandboxMode(true);
        }
    }
    hasAutocorrect() {
        const fallbacks = {
            'fetchL2OrderBook': 'fetchOrderBook',
            'createLimitOrder': 'createOrder',
            'createMarketOrder': 'createOrder',
            'createLimitOrderWs': 'createOrderWs',
            'createMarketOrderWs': 'createOrderWs',
        };
        const targets = Object.keys(fallbacks);
        for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            const source = this.safeString(fallbacks, target, '');
            const sourceDefined = (source in this.has) && (this.has[source] !== undefined);
            const targetDefined = (target in this.has) && (this.has[target] !== undefined);
            if (sourceDefined && !targetDefined) {
                this.has[target] = this.has[source];
            }
        }
    }
    initRestRateLimiter() {
        if (this.rateLimit === undefined || (this.id !== undefined && this.rateLimit === -1)) {
            throw new errors.ExchangeError(this.id + '.rateLimit property is not configured');
        }
        let refillRate = this.MAX_VALUE;
        if (this.rateLimit > 0) {
            refillRate = 1 / this.rateLimit;
        }
        const useLeaky = (this.rollingWindowSize === 0.0) || (this.rateLimiterAlgorithm === 'leakyBucket');
        const algorithm = useLeaky ? 'leakyBucket' : 'rollingWindow';
        const defaultBucket = {
            'delay': 0.001,
            'capacity': 1,
            'cost': 1,
            'refillRate': refillRate,
            'algorithm': algorithm,
            'windowSize': this.rollingWindowSize,
            'rateLimit': this.rateLimit,
        };
        const existingBucket = (this.tokenBucket === undefined) ? {} : this.tokenBucket;
        this.tokenBucket = this.extend(defaultBucket, existingBucket);
        this.initThrottler();
    }
    featuresGenerator() {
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
        if (this.features === undefined) {
            return;
        }
        // reconstruct
        const initialFeatures = this.features;
        this.features = {};
        const unifiedMarketTypes = ['spot', 'swap', 'future', 'option'];
        const subTypes = ['linear', 'inverse'];
        // atm only support basic methods, eg: 'createOrder', 'fetchOrder', 'fetchOrders', 'fetchMyTrades'
        for (let i = 0; i < unifiedMarketTypes.length; i++) {
            const marketType = unifiedMarketTypes[i];
            // if marketType is not filled for this exchange, don't add that in `features`
            if (!(marketType in initialFeatures)) {
                this.features[marketType] = undefined;
            }
            else {
                if (marketType === 'spot') {
                    this.features[marketType] = this.featuresMapper(initialFeatures, marketType);
                }
                else {
                    const subTypeFeatures = {};
                    for (let j = 0; j < subTypes.length; j++) {
                        const subType = subTypes[j];
                        subTypeFeatures[subType] = this.featuresMapper(initialFeatures, marketType, subType);
                    }
                    this.features[marketType] = subTypeFeatures;
                }
            }
        }
    }
    featuresMapper(initialFeatures, marketType, subType = undefined) {
        let featuresObj = this.safeDict(initialFeatures, marketType);
        if (subType !== undefined) {
            featuresObj = this.safeDict(featuresObj, subType);
        }
        const extendsStr = this.safeString(featuresObj, 'extends');
        if (extendsStr !== undefined) {
            featuresObj = this.omit(featuresObj, 'extends');
            const extendObj = this.featuresMapper(initialFeatures, extendsStr);
            featuresObj = this.deepExtend(extendObj, featuresObj);
        }
        // if exchange does not have that market-type (eg. future>inverse)
        if (featuresObj === undefined) {
            return undefined;
        }
        //
        // ### corrections ###
        //
        // createOrder
        if ('createOrder' in featuresObj) {
            const createOrder = this.extend({}, featuresObj['createOrder']);
            const value = this.safeDict(createOrder, 'attachedStopLossTakeProfit');
            createOrder['stopLoss'] = value;
            createOrder['takeProfit'] = value;
            if (marketType === 'spot') {
                // default 'hedged': false
                createOrder['hedged'] = false;
                // default 'leverage': false
                if (!('leverage' in createOrder)) {
                    createOrder['leverage'] = false;
                }
            }
            // default 'GTC' to true
            if (this.safeBool(createOrder['timeInForce'], 'GTC') === undefined) {
                createOrder['timeInForce'] = this.extend(this.safeDict(createOrder, 'timeInForce', {}), {
                    'GTC': true,
                });
            }
            featuresObj['createOrder'] = createOrder;
        }
        // other methods
        const keys = Object.keys(featuresObj);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const featureBlock = this.safeDict(featuresObj, key);
            if (!this.inArray(key, ['sandbox']) && featureBlock !== undefined) {
                // default "symbolRequired" to false to all methods (except `createOrder`)
                if (!('symbolRequired' in featureBlock)) {
                    featureBlock['symbolRequired'] = this.inArray(key, ['createOrder', 'createOrders', 'fetchOHLCV']);
                    featuresObj[key] = featureBlock;
                }
            }
        }
        return featuresObj;
    }
    featureValue(symbol, methodName = undefined, paramName = undefined, defaultValue = undefined) {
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
        const market = this.market(symbol);
        return this.featureValueByType(market['type'], this.safeString(market, 'subType'), methodName, paramName, defaultValue);
    }
    featureValueByType(marketType, subType, methodName = undefined, paramName = undefined, defaultValue = undefined) {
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
        if (this.features === undefined) {
            return defaultValue;
        }
        if (marketType === undefined) {
            return defaultValue; // marketType is required
        }
        // if marketType (e.g. 'option') does not exist in features
        if (!(marketType in this.features)) {
            return defaultValue; // unsupported marketType, check "exchange.features" for details
        }
        let methodsContainer = this.safeDict(this.features, marketType);
        // if marketType dict undefined
        if (methodsContainer === undefined) {
            return defaultValue;
        }
        if (subType === undefined) {
            if (marketType !== 'spot') {
                return defaultValue; // subType is required for non-spot markets
            }
        }
        else {
            if (!(subType in methodsContainer)) {
                return defaultValue; // unsupported subType, check "exchange.features" for details
            }
            methodsContainer = this.safeDict(methodsContainer, subType);
            // if subType dict undefined
            if (methodsContainer === undefined) {
                return defaultValue;
            }
        }
        // if user wanted only marketType and didn't provide methodName, eg: featureIsSupported('spot')
        if (methodName === undefined) {
            if (defaultValue !== undefined) {
                return defaultValue;
            }
            return methodsContainer;
        }
        if (!(methodName in methodsContainer)) {
            return defaultValue; // unsupported method, check "exchange.features" for details');
        }
        // if user wanted only method and didn't provide `paramName`, eg: featureIsSupported('swap', 'linear', 'createOrder')
        if (paramName === undefined) {
            if (defaultValue !== undefined) {
                return defaultValue;
            }
            return methodsContainer[methodName];
        }
        const methodDict = this.safeDict(methodsContainer, methodName);
        if (methodDict === undefined) {
            return defaultValue;
        }
        const splited = paramName.split('.'); // can be only parent key (`stopLoss`) or with child (`stopLoss.triggerPrice`)
        const parentKey = splited[0];
        const subKey = this.safeString(splited, 1);
        if (!(parentKey in methodDict)) {
            return defaultValue; // unsupported paramName, check "exchange.features" for details');
        }
        const dictionary = this.safeDict(methodDict, parentKey);
        if (dictionary === undefined) {
            // if the value is not dictionary but a scalar value (or undefined), return as is
            return methodDict[parentKey];
        }
        // return as is, when calling without subKey eg: featureValueByType('spot', undefined, 'createOrder', 'stopLoss')
        if (subKey === undefined) {
            return methodDict[parentKey];
        }
        // throw an exception for unsupported subKey
        if (!(subKey in dictionary)) {
            return defaultValue; // unsupported subKey, check "exchange.features" for details
        }
        const subValue = dictionary[subKey];
        return this.isEmptyString(subValue) ? undefined : subValue;
    }
    orderbookChecksumMessage(symbol) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' orderbookChecksumMessage() requires a symbol argument');
        }
        return symbol + ' : orderbook data checksum validation failed. You can reconnect by calling watchOrderBook again or you can mute the error by setting exchange.options["watchOrderBook"]["checksum"] = false';
    }
    getDefaultOptions() {
        return {
            // native-chain withdrawals of these currencies may need a destination tag / memo
            'withdrawTagRequiredCurrencies': ['XRP', 'XLM', 'EOS', 'ATOM', 'HBAR', 'TON', 'KAVA', 'STX', 'XEM', 'IOST', 'OSMO', 'WAXP'],
        };
    }
    safeLedgerEntry(entry, currency = undefined) {
        const currencyResolved = this.safeCurrency(undefined, currency);
        let direction = this.safeString(entry, 'direction');
        let before = this.safeString(entry, 'before');
        let after = this.safeString(entry, 'after');
        const amount = this.safeString(entry, 'amount');
        if (amount !== undefined) {
            if (before === undefined && after !== undefined) {
                before = Precise["default"].stringSub(after, amount);
            }
            else if (before !== undefined && after === undefined) {
                after = Precise["default"].stringAdd(before, amount);
            }
        }
        if (before !== undefined && after !== undefined) {
            if (direction === undefined) {
                if (Precise["default"].stringGt(before, after)) {
                    direction = 'out';
                }
                if (Precise["default"].stringGt(after, before)) {
                    direction = 'in';
                }
            }
        }
        const rawFee = this.safeDict(entry, 'fee');
        const fee = (rawFee === undefined) ? undefined : this.parseFeeNumeric(rawFee);
        const timestamp = this.safeInteger(entry, 'timestamp');
        const info = this.safeDict(entry, 'info', {});
        return {
            'id': this.safeString(entry, 'id'),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'direction': direction,
            'account': this.safeString(entry, 'account'),
            'referenceId': this.safeString(entry, 'referenceId'),
            'referenceAccount': this.safeString(entry, 'referenceAccount'),
            'type': this.safeString(entry, 'type'),
            'currency': currencyResolved['code'],
            'amount': this.parseNumber(amount),
            'before': this.parseNumber(before),
            'after': this.parseNumber(after),
            'status': this.safeString(entry, 'status'),
            'fee': fee,
            'info': info,
        };
    }
    safeCurrencyStructure(currency) {
        // derive data from networks: deposit, withdraw, active, fee, limits, precision
        // Skip dictionary checks and key enumeration when no networks were supplied.
        if ('networks' in currency) {
            const networks = this.safeDict(currency, 'networks', {});
            const keys = Object.keys(networks);
            const length = keys.length;
            for (let i = 0; i < length; i++) {
                const key = keys[i];
                const network = this.safeDict(networks, key, {});
                const deposit = this.safeBool(network, 'deposit');
                const currencyDeposit = this.safeBool(currency, 'deposit');
                if (currencyDeposit === undefined || (deposit === true)) {
                    currency['deposit'] = deposit;
                }
                const withdraw = this.safeBool(network, 'withdraw');
                const currencyWithdraw = this.safeBool(currency, 'withdraw');
                if (currencyWithdraw === undefined || (withdraw === true)) {
                    currency['withdraw'] = withdraw;
                }
                // find lowest fee (which is more desired)
                const fee = this.safeString(network, 'fee');
                const feeMain = this.safeString(currency, 'fee');
                if (feeMain === undefined || Precise["default"].stringLt(fee, feeMain)) {
                    currency['fee'] = this.parseNumber(fee);
                }
                // find lowest precision (which is more desired)
                const precision = this.safeString(network, 'precision');
                const precisionMain = this.safeString(currency, 'precision');
                if (precisionMain === undefined || Precise["default"].stringGt(precision, precisionMain)) {
                    currency['precision'] = this.parseNumber(precision);
                }
                // limits
                const limits = this.safeDict(network, 'limits');
                const limitsMain = this.safeDict(currency, 'limits', {});
                // deposits
                const limitsDeposit = this.safeDict(limits, 'deposit');
                const limitsDepositMain = this.safeDict(limitsMain, 'deposit', {});
                const limitsDepositNew = {};
                const limitsDepositMin = this.safeString(limitsDeposit, 'min');
                const limitsDepositMax = this.safeString(limitsDeposit, 'max');
                const limitsDepositMinMain = this.safeString(limitsDepositMain, 'min');
                const limitsDepositMaxMain = this.safeString(limitsDepositMain, 'max');
                // find min
                if (limitsDepositMinMain === undefined || Precise["default"].stringLt(limitsDepositMin, limitsDepositMinMain)) {
                    limitsDepositNew['min'] = this.parseNumber(limitsDepositMin);
                }
                // find max
                if (limitsDepositMaxMain === undefined || Precise["default"].stringGt(limitsDepositMax, limitsDepositMaxMain)) {
                    limitsDepositNew['max'] = this.parseNumber(limitsDepositMax);
                }
                // withdrawals
                const limitsWithdraw = this.safeDict(limits, 'withdraw');
                const limitsWithdrawMain = this.safeDict(limitsMain, 'withdraw', {});
                const limitsWithdrawNew = {};
                const limitsWithdrawMin = this.safeString(limitsWithdraw, 'min');
                const limitsWithdrawMax = this.safeString(limitsWithdraw, 'max');
                const limitsWithdrawMinMain = this.safeString(limitsWithdrawMain, 'min');
                const limitsWithdrawMaxMain = this.safeString(limitsWithdrawMain, 'max');
                // find min
                if (limitsWithdrawMinMain === undefined || Precise["default"].stringLt(limitsWithdrawMin, limitsWithdrawMinMain)) {
                    limitsWithdrawNew['min'] = this.parseNumber(limitsWithdrawMin);
                }
                // find max
                if (limitsWithdrawMaxMain === undefined || Precise["default"].stringGt(limitsWithdrawMax, limitsWithdrawMaxMain)) {
                    limitsWithdrawNew['max'] = this.parseNumber(limitsWithdrawMax);
                }
                currency['limits'] = this.extend(limitsMain, {
                    'deposit': this.extend(limitsDepositMain, limitsDepositNew),
                    'withdraw': this.extend(limitsWithdrawMain, limitsWithdrawNew),
                });
            }
        }
        // Avoid building nested limits when the exchange already supplied them.
        let defaultLimits = undefined;
        if (!('limits' in currency)) {
            defaultLimits = {
                'deposit': {
                    'min': undefined,
                    'max': undefined,
                },
                'withdraw': {
                    'min': undefined,
                    'max': undefined,
                },
            };
        }
        return this.extend({
            'info': undefined,
            'id': undefined,
            'numericId': undefined,
            'code': undefined,
            'precision': undefined,
            'type': undefined,
            'name': undefined,
            'active': undefined,
            'deposit': undefined,
            'withdraw': undefined,
            'fee': undefined,
            'fees': {},
            'networks': {},
            'limits': defaultLimits,
        }, currency);
    }
    safeMarketStructure(market = undefined) {
        const cleanStructure = {
            'id': undefined,
            'lowercaseId': undefined,
            'symbol': undefined,
            'base': undefined,
            'quote': undefined,
            'settle': undefined,
            'baseId': undefined,
            'quoteId': undefined,
            'settleId': undefined,
            'type': undefined,
            'spot': false,
            'margin': undefined,
            'swap': false,
            'future': false,
            'option': false,
            'index': undefined,
            'active': undefined,
            'contract': false,
            'linear': undefined,
            'inverse': undefined,
            'subType': undefined,
            'taker': undefined,
            'maker': undefined,
            'contractSize': undefined,
            'expiry': undefined,
            'expiryDatetime': undefined,
            'strike': undefined,
            'optionType': undefined,
            'precision': {
                'amount': undefined,
                'price': undefined,
                'cost': undefined,
                'base': undefined,
                'quote': undefined,
            },
            'limits': {
                'leverage': {
                    'min': undefined,
                    'max': undefined,
                },
                'amount': {
                    'min': undefined,
                    'max': undefined,
                },
                'price': {
                    'min': undefined,
                    'max': undefined,
                },
                'cost': {
                    'min': undefined,
                    'max': undefined,
                },
            },
            'marginModes': {
                'cross': undefined,
                'isolated': undefined,
            },
            'created': undefined,
            'info': undefined,
        };
        if (market !== undefined) {
            const result = this.extend(cleanStructure, market);
            // set undefined swap/future/etc
            if (this.safeBool(result, 'spot', false)) {
                if (this.safeBool(result, 'contract') === undefined) {
                    result['contract'] = false;
                }
                if (this.safeBool(result, 'swap') === undefined) {
                    result['swap'] = false;
                }
                if (this.safeBool(result, 'future') === undefined) {
                    result['future'] = false;
                }
                if (this.safeBool(result, 'option') === undefined) {
                    result['option'] = false;
                }
                if (this.safeBool(result, 'index') === undefined) {
                    result['index'] = false;
                }
            }
            return result;
        }
        return this.extend(cleanStructure);
    }
    setMarkets(markets, currencies = undefined) {
        const values = [];
        // build the id index locally and publish it in one swap, so ws handlers never see a half-built table
        const marketsById = {};
        // handle marketId conflicts
        // we insert spot markets first
        const marketValues = this.sortBy(this.toArray(markets), 'spot', true, true);
        for (let i = 0; i < marketValues.length; i++) {
            const value = this.safeDict(marketValues, i, {});
            // strip undefined-valued keys from the parsed market before deepExtend,
            // otherwise an explicit `taker: undefined` (from safeMarketStructure)
            // would clobber the fee defaults from this.fees['trading'] in the merge
            const valueDefined = {};
            const valueKeys = Object.keys(value);
            for (let j = 0; j < valueKeys.length; j++) {
                const valueKey = valueKeys[j];
                if (value[valueKey] !== undefined) {
                    valueDefined[valueKey] = value[valueKey];
                }
            }
            const market = this.deepExtend(this.safeMarketStructure(), {
                'precision': this.precision,
                'limits': this.limits,
            }, this.fees['trading'], valueDefined);
            if (this.safeBool(market, 'linear', false)) {
                market['subType'] = 'linear';
            }
            else if (this.safeBool(market, 'inverse', false)) {
                market['subType'] = 'inverse';
            }
            else {
                market['subType'] = undefined;
            }
            const id = this.safeString(market, 'id', '');
            if (!(id in marketsById)) {
                marketsById[id] = [];
            }
            marketsById[id].push(market);
            values.push(market);
        }
        this.markets = this.mapToSafeMap(this.indexBy(values, 'symbol'));
        this.markets_by_id = this.mapToSafeMap(marketsById);
        const marketsSortedBySymbol = this.keysort(this.markets);
        const marketsSortedById = this.keysort(this.markets_by_id);
        this.symbols = Object.keys(marketsSortedBySymbol);
        this.ids = Object.keys(marketsSortedById);
        let numCurrencies = 0;
        if (currencies !== undefined) {
            const currenciesDict = this.extend({}, currencies);
            const keys = Object.keys(currenciesDict);
            numCurrencies = keys.length;
        }
        if (numCurrencies > 0) {
            // currencies is always undefined when called in constructor but not when called from loadMarkets
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, currencies));
        }
        else {
            let baseCurrencies = [];
            let quoteCurrencies = [];
            for (let i = 0; i < values.length; i++) {
                const market = values[i];
                const defaultCurrencyPrecision = (this.precisionMode === DECIMAL_PLACES) ? 8 : this.parseNumber('1e-8');
                const marketPrecision = this.safeDict(market, 'precision', {});
                if ('base' in market) {
                    const currency = this.safeCurrencyStructure({
                        'id': this.safeString2(market, 'baseId', 'base'),
                        'numericId': this.safeInteger(market, 'baseNumericId'),
                        'code': this.safeString(market, 'base'),
                        'precision': this.safeNumber2(marketPrecision, 'base', 'amount', defaultCurrencyPrecision),
                    });
                    baseCurrencies.push(currency);
                }
                if ('quote' in market) {
                    const currency = this.safeCurrencyStructure({
                        'id': this.safeString2(market, 'quoteId', 'quote'),
                        'numericId': this.safeInteger(market, 'quoteNumericId'),
                        'code': this.safeString(market, 'quote'),
                        'precision': this.safeNumber2(marketPrecision, 'quote', 'price', defaultCurrencyPrecision),
                    });
                    quoteCurrencies.push(currency);
                }
            }
            baseCurrencies = this.sortBy(baseCurrencies, 'code', false, '');
            quoteCurrencies = this.sortBy(quoteCurrencies, 'code', false, '');
            this.baseCurrencies = this.mapToSafeMap(this.indexBy(baseCurrencies, 'code'));
            this.quoteCurrencies = this.mapToSafeMap(this.indexBy(quoteCurrencies, 'code'));
            const groupedCurrencies = this.groupBy(this.arrayConcat(baseCurrencies, quoteCurrencies), 'code');
            const codes = Object.keys(groupedCurrencies);
            const resultingCurrencies = [];
            for (let i = 0; i < codes.length; i++) {
                const code = codes[i];
                const groupedCurrenciesCode = this.safeList(groupedCurrencies, code, []);
                let highestPrecisionCurrency = groupedCurrenciesCode[0];
                for (let j = 1; j < groupedCurrenciesCode.length; j++) {
                    const currentCurrency = groupedCurrenciesCode[j];
                    const currentPrecision = this.safeNumber(currentCurrency, 'precision');
                    const highestPrecision = this.safeNumber(highestPrecisionCurrency, 'precision');
                    if ((currentPrecision === undefined) || (highestPrecision === undefined)) {
                        continue;
                    }
                    if (this.precisionMode === TICK_SIZE) {
                        if (highestPrecision > currentPrecision) {
                            highestPrecisionCurrency = currentCurrency;
                        }
                    }
                    else if (currentPrecision > highestPrecision) {
                        highestPrecisionCurrency = currentCurrency;
                    }
                }
                resultingCurrencies.push(highestPrecisionCurrency);
            }
            this.currencies = this.mapToSafeMap(this.deepExtend(this.currencies, this.indexBy(this.sortBy(resultingCurrencies, 'code'), 'code')));
        }
        this.currencies_by_id = this.indexBy(this.currencies, 'id');
        const currenciesSortedByCode = this.keysort(this.currencies);
        this.codes = Object.keys(currenciesSortedByCode);
        if (this.markets === undefined) {
            throw new errors.ExchangeError(this.id + ' setMarkets() markets not set');
        }
        return this.markets;
    }
    setMarketsFromExchange(sourceExchange) {
        // Validate that both exchanges are of the same type
        if (this.id !== sourceExchange.id) {
            throw new errors.ArgumentsRequired(this.id + ' shareMarkets() can only share markets with exchanges of the same type (got ' + sourceExchange.id + ')');
        }
        // Validate that source exchange has loaded markets
        if ((sourceExchange.markets === undefined) || (sourceExchange.markets === null)) {
            throw new errors.ExchangeError('setMarketsFromExchange() source exchange must have loaded markets first. Can call by using loadMarkets function');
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
        const sourceOptions = sourceExchange.options;
        const sourceExchangeHelpers = this.safeList(sourceOptions, 'marketHelperProps', []);
        for (let i = 0; i < sourceExchangeHelpers.length; i++) {
            const helper = this.safeString(sourceExchangeHelpers, i, '');
            if (sourceOptions[helper] !== undefined) {
                this.options[helper] = sourceOptions[helper];
            }
        }
        return this;
    }
    getDescribeForExtendedWsExchange(currentRestInstance, parentRestInstance, wsBaseDescribe) {
        const extendedRestDescribe = this.deepExtend(parentRestInstance.describe(), currentRestInstance.describe());
        const superWithRestDescribe = this.deepExtend(extendedRestDescribe, wsBaseDescribe);
        return superWithRestDescribe;
    }
    safeBalance(balance) {
        const balances = this.omit(balance, ['info', 'timestamp', 'datetime', 'free', 'used', 'total']);
        const codes = Object.keys(balances);
        const freeBalance = {};
        const usedBalance = {};
        const totalBalance = {};
        const debtBalance = {};
        for (let i = 0; i < codes.length; i++) {
            const code = codes[i];
            let total = this.safeString(balances[code], 'total');
            let free = this.safeString(balances[code], 'free');
            let used = this.safeString(balances[code], 'used');
            const debt = this.safeString(balances[code], 'debt');
            if ((total === undefined) && (free !== undefined) && (used !== undefined)) {
                total = Precise["default"].stringAdd(free, used);
            }
            if ((free === undefined) && (total !== undefined) && (used !== undefined)) {
                free = Precise["default"].stringSub(total, used);
            }
            if ((used === undefined) && (total !== undefined) && (free !== undefined)) {
                used = Precise["default"].stringSub(total, free);
            }
            freeBalance[code] = this.parseNumber(free);
            usedBalance[code] = this.parseNumber(used);
            totalBalance[code] = this.parseNumber(total);
            const entry = {
                'free': freeBalance[code],
                'used': usedBalance[code],
                'total': totalBalance[code],
            };
            if (debt !== undefined) {
                debtBalance[code] = this.parseNumber(debt);
                entry['debt'] = debtBalance[code];
            }
            balance[code] = this.extend(balances[code], entry);
        }
        balance['free'] = freeBalance;
        balance['used'] = usedBalance;
        balance['total'] = totalBalance;
        const debtBalanceArray = Object.keys(debtBalance);
        const length = debtBalanceArray.length;
        if (length !== 0) {
            balance['debt'] = debtBalance;
        }
        return balance;
    }
    safeOrder(order, market = undefined) {
        // parses numbers as strings
        // * it is important pass the trades as unparsed rawTrades
        let orderDict = order;
        if (order === undefined) {
            orderDict = {};
        }
        let amount = this.omitZero(this.safeString(orderDict, 'amount'));
        let remaining = this.safeString(orderDict, 'remaining');
        let filled = this.safeString(orderDict, 'filled');
        let cost = this.safeString(orderDict, 'cost');
        let average = this.omitZero(this.safeString(orderDict, 'average'));
        let price = this.omitZero(this.safeString(orderDict, 'price'));
        let lastTradeTimeTimestamp = this.safeInteger(orderDict, 'lastTradeTimestamp');
        let symbol = this.safeString(orderDict, 'symbol');
        let side = this.safeString(orderDict, 'side');
        const status = this.safeString(orderDict, 'status');
        const parseFilled = (filled === undefined);
        const parseCost = (cost === undefined);
        const parseLastTradeTimeTimestamp = (lastTradeTimeTimestamp === undefined);
        const fee = this.safeDict(orderDict, 'fee');
        const parseFee = (fee === undefined);
        const parseFees = this.safeList(orderDict, 'fees') === undefined;
        const parseSymbol = symbol === undefined;
        const parseSide = side === undefined;
        const shouldParseFees = parseFee || parseFees;
        const tradeFeeCopies = [];
        let trades = [];
        if (parseFilled || parseCost || shouldParseFees) {
            trades = this.safeList(orderDict, 'trades', []);
            // Skip trade parsing for orders with no fills.
            const rawTradesLength = trades.length;
            if (rawTradesLength > 0) {
                const firstTrade = this.safeDict(trades, 0);
                const tradesAreParsed = ((firstTrade !== undefined) && ('info' in firstTrade) && ('id' in firstTrade));
                if (!tradesAreParsed) {
                    trades = this.parseTrades(trades, market);
                }
            }
            const tradesLength = trades.length;
            if (tradesLength > 0) {
                if (parseFilled) {
                    filled = '0';
                }
                if (parseCost) {
                    cost = '0';
                }
                for (let i = 0; i < trades.length; i++) {
                    const trade = trades[i];
                    if (i === 0) {
                        // move properties that are defined in trades up into the order
                        if (parseSymbol) {
                            orderDict['symbol'] = trade['symbol'];
                        }
                        if (parseSide) {
                            orderDict['side'] = trade['side'];
                        }
                        if (this.safeString(orderDict, 'type') === undefined) {
                            orderDict['type'] = trade['type'];
                        }
                        if (this.safeString(orderDict, 'id') === undefined) {
                            orderDict['id'] = trade['order'];
                        }
                    }
                    const tradeAmount = this.safeString(trade, 'amount');
                    if (parseFilled && (tradeAmount !== undefined)) {
                        filled = Precise["default"].stringAdd(filled, tradeAmount);
                    }
                    const tradeCost = this.safeString(trade, 'cost');
                    if (parseCost && (tradeCost !== undefined)) {
                        cost = Precise["default"].stringAdd(cost, tradeCost);
                    }
                    if (parseSymbol) {
                        symbol = this.safeString(trade, 'symbol');
                    }
                    if (parseSide) {
                        side = this.safeString(trade, 'side');
                    }
                    const tradeTimestamp = this.safeInteger(trade, 'timestamp');
                    if (parseLastTradeTimeTimestamp && (tradeTimestamp !== undefined)) {
                        if (lastTradeTimeTimestamp === undefined || tradeTimestamp > lastTradeTimeTimestamp) {
                            lastTradeTimeTimestamp = tradeTimestamp;
                        }
                    }
                    if (shouldParseFees) {
                        const tradeFees = this.safeList(trade, 'fees');
                        if (tradeFees !== undefined) {
                            for (let j = 0; j < tradeFees.length; j++) {
                                const tradeFee = tradeFees[j];
                                tradeFeeCopies.push(this.extend({}, tradeFee));
                            }
                        }
                        else {
                            const tradeFee = this.safeDict(trade, 'fee');
                            if (tradeFee !== undefined) {
                                tradeFeeCopies.push(this.extend({}, tradeFee));
                            }
                        }
                    }
                }
            }
        }
        // Skip fee aggregation when neither the order nor its trades report fees.
        const tradeFeeCount = tradeFeeCopies.length;
        if (parseFee && parseFees && (tradeFeeCount === 0)) {
            orderDict['fees'] = [];
        }
        else if (shouldParseFees) {
            const fees = this.arrayConcat(this.safeList(orderDict, 'fees', []), tradeFeeCopies);
            let reducedFees = fees;
            if (this.reduceFees) {
                reducedFees = this.reduceFeesByCurrency(fees);
            }
            const reducedLength = reducedFees.length;
            const numericFees = [];
            for (let i = 0; i < reducedFees.length; i++) {
                numericFees.push(this.parseFeeNumeric(reducedFees[i]));
                if (parseFee && (reducedLength === 1)) {
                    orderDict['fee'] = this.parseFeeNumeric(reducedFees[i]);
                }
            }
            if (!parseFee && (reducedLength === 0)) {
                // copy fee to avoid modification by reference
                orderDict['fees'] = [this.parseFeeNumeric(fee)];
            }
            else {
                orderDict['fees'] = numericFees;
            }
        }
        if (amount === undefined) {
            // ensure amount = filled + remaining
            if (filled !== undefined && remaining !== undefined) {
                amount = Precise["default"].stringAdd(filled, remaining);
            }
            else if (status === 'closed') {
                amount = filled;
            }
        }
        if (filled === undefined) {
            if (amount !== undefined && remaining !== undefined) {
                filled = Precise["default"].stringSub(amount, remaining);
            }
            else if (status === 'closed' && amount !== undefined) {
                filled = amount;
            }
        }
        if (remaining === undefined) {
            if (amount !== undefined && filled !== undefined) {
                remaining = Precise["default"].stringSub(amount, filled);
            }
            else if (status === 'closed') {
                remaining = '0';
            }
        }
        // Defer market lookups and decimal math until we need to derive average or cost.
        const calculateAverage = (average === undefined) && (filled !== undefined) && (cost !== undefined) && Precise["default"].stringGt(filled, '0');
        const calculateCost = parseCost && (filled !== undefined) && ((average !== undefined) || (price !== undefined) || calculateAverage);
        if (calculateAverage || calculateCost) {
            const inverse = this.safeBool(market, 'inverse', false);
            const contractSize = this.numberToString(this.safeValue(market, 'contractSize', 1));
            const filledTimesContractSize = Precise["default"].stringMul(filled, contractSize);
            if (calculateAverage) {
                average = (inverse) ? Precise["default"].stringDiv(filledTimesContractSize, cost) : Precise["default"].stringDiv(cost, filledTimesContractSize);
            }
            if (parseCost && ((average !== undefined) || (price !== undefined))) {
                const multiplyPrice = (average === undefined) ? price : average;
                cost = (inverse) ? Precise["default"].stringDiv(filledTimesContractSize, multiplyPrice) : Precise["default"].stringMul(filledTimesContractSize, multiplyPrice);
            }
        }
        // support for market orders
        const orderType = this.safeString(orderDict, 'type');
        if ((orderType === 'market') && ((price === undefined) || Precise["default"].stringEquals(price, '0'))) {
            price = average;
        }
        // we have trades with string values at this point so we will mutate them
        const numericTrades = [];
        for (let i = 0; i < trades.length; i++) {
            const entry = this.extend({}, this.safeDict(trades, i, {}));
            entry['amount'] = this.safeNumber(entry, 'amount');
            entry['price'] = this.safeNumber(entry, 'price');
            entry['cost'] = this.safeNumber(entry, 'cost');
            const tradeFee = this.safeDict(entry, 'fee', {});
            tradeFee['cost'] = this.safeNumber(tradeFee, 'cost');
            if ('rate' in tradeFee) {
                tradeFee['rate'] = this.safeNumber(tradeFee, 'rate');
            }
            const entryFees = this.safeList(entry, 'fees');
            const numericEntryFees = [];
            if (entryFees !== undefined) {
                for (let j = 0; j < entryFees.length; j++) {
                    const entryFee = this.extend({}, this.safeDict(entryFees, j, {}));
                    entryFee['cost'] = this.safeNumber(entryFee, 'cost');
                    numericEntryFees.push(entryFee);
                }
            }
            entry['fees'] = numericEntryFees;
            entry['fee'] = tradeFee;
            numericTrades.push(entry);
        }
        trades = numericTrades;
        let timeInForce = this.safeString(orderDict, 'timeInForce');
        const requestedPostOnly = this.safeBool(orderDict, 'postOnly');
        let postOnly = requestedPostOnly;
        // Only look up trigger prices for market orders missing timeInForce.
        if (timeInForce === undefined) {
            if ((orderType === 'market') && (this.safeString(orderDict, 'triggerPrice') === undefined) && (this.safeString(orderDict, 'stopLossPrice') === undefined) && (this.safeString(orderDict, 'takeProfitPrice') === undefined)) {
                timeInForce = 'IOC';
            }
            // allow postOnly override
            if (requestedPostOnly === true) {
                timeInForce = 'PO';
            }
        }
        else if (requestedPostOnly === undefined) {
            postOnly = timeInForce === 'PO';
        }
        const timestamp = this.safeInteger(orderDict, 'timestamp');
        const lastUpdateTimestamp = this.safeInteger(orderDict, 'lastUpdateTimestamp');
        let datetime = this.safeString(orderDict, 'datetime');
        if (datetime === undefined) {
            datetime = this.iso8601(timestamp);
        }
        const triggerPrice = this.parseNumber(this.safeString2(orderDict, 'triggerPrice', 'stopPrice'));
        const takeProfitPrice = this.parseNumber(this.safeString(orderDict, 'takeProfitPrice'));
        const stopLossPrice = this.parseNumber(this.safeString(orderDict, 'stopLossPrice'));
        return this.extend(orderDict, {
            'id': this.safeString(orderDict, 'id'),
            'clientOrderId': this.safeString(orderDict, 'clientOrderId'),
            'timestamp': timestamp,
            'datetime': datetime,
            'symbol': symbol,
            'type': orderType,
            'side': side,
            'lastTradeTimestamp': lastTradeTimeTimestamp,
            'lastUpdateTimestamp': lastUpdateTimestamp,
            'price': this.parseNumber(price),
            'amount': this.parseNumber(amount),
            'cost': this.parseNumber(cost),
            'average': this.parseNumber(average),
            'filled': this.parseNumber(filled),
            'remaining': this.parseNumber(remaining),
            'timeInForce': timeInForce,
            'postOnly': postOnly,
            'trades': trades,
            'reduceOnly': this.safeBool(orderDict, 'reduceOnly'),
            'stopPrice': triggerPrice, // ! deprecated, use triggerPrice instead
            'triggerPrice': triggerPrice,
            'takeProfitPrice': takeProfitPrice,
            'stopLossPrice': stopLossPrice,
            'status': status,
            'fee': this.safeDict(orderDict, 'fee'),
        });
    }
    parseOrders(orders, market = undefined, since = undefined, limit = undefined, params = {}) {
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
        if (orders === undefined) {
            return [];
        }
        let results = [];
        if (Array.isArray(orders)) {
            for (let i = 0; i < orders.length; i++) {
                const parsed = this.parseOrder(this.safeDict(orders, i, {}), market); // don't inline this call
                const order = this.extend(parsed, params);
                results.push(order);
            }
        }
        else {
            const noExtraKeys = {};
            return this.parseOrders(this.addKeyInArrayItems(this.extend(orders, noExtraKeys), 'id'), market, since, limit, params);
        }
        results = this.sortBy(results, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(results, symbol, since, limit);
    }
    calculateFeeWithRate(symbol, type, side, amount, price, takerOrMaker = 'taker', feeRate = undefined, params = {}) {
        if (type === 'market' && takerOrMaker === 'maker') {
            throw new errors.ArgumentsRequired(this.id + ' calculateFee() - you have provided incompatible arguments - "market" type order can not be "maker". Change either the "type" or the "takerOrMaker" argument to calculate the fee.');
        }
        const markets = this.markets;
        if (markets === undefined) {
            throw new errors.ExchangeError(this.id + ' markets not loaded');
        }
        const market = this.safeDict(markets, symbol, {});
        const feeSide = this.safeString(market, 'feeSide', 'quote');
        let useQuote = undefined;
        if (feeSide === 'get') {
            // the fee is always in the currency you get
            useQuote = side === 'sell';
        }
        else if (feeSide === 'give') {
            // the fee is always in the currency you give
            useQuote = side === 'buy';
        }
        else {
            // the fee is always in feeSide currency
            useQuote = feeSide === 'quote';
        }
        let cost = this.numberToString(amount);
        let key = undefined;
        if (useQuote) {
            const priceString = this.numberToString(price);
            cost = Precise["default"].stringMul(cost, priceString);
            key = 'quote';
        }
        else {
            key = 'base';
        }
        // for derivatives, the fee is in 'settle' currency
        if (!this.safeBool(market, 'spot', false)) {
            key = 'settle';
        }
        // even if `takerOrMaker` argument was set to 'maker', for 'market' orders we should forcefully override it to 'taker'
        const takerOrMakerResolved = (type === 'market') ? 'taker' : takerOrMaker;
        const rate = (feeRate !== undefined) ? this.numberToString(feeRate) : this.safeString(market, takerOrMakerResolved);
        cost = Precise["default"].stringMul(cost, rate);
        return {
            'type': takerOrMakerResolved,
            'currency': market[key],
            'rate': this.parseNumber(rate),
            'cost': this.parseNumber(cost),
        };
    }
    calculateFee(symbol, type, side, amount, price, takerOrMaker = 'taker', params = {}) {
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
        return this.calculateFeeWithRate(symbol, type, side, amount, price, takerOrMaker, undefined, params);
    }
    safeLiquidation(liquidation, market = undefined) {
        const contracts = this.safeString(liquidation, 'contracts');
        const contractSize = this.safeString(market, 'contractSize');
        const price = this.safeString(liquidation, 'price');
        let baseValue = this.safeString(liquidation, 'baseValue');
        let quoteValue = this.safeString(liquidation, 'quoteValue');
        if ((baseValue === undefined) && (contracts !== undefined) && (contractSize !== undefined) && (price !== undefined)) {
            baseValue = Precise["default"].stringMul(contracts, contractSize);
        }
        if ((quoteValue === undefined) && (baseValue !== undefined) && (price !== undefined)) {
            quoteValue = Precise["default"].stringMul(baseValue, price);
        }
        liquidation['contracts'] = this.parseNumber(contracts);
        liquidation['contractSize'] = this.parseNumber(contractSize);
        liquidation['price'] = this.parseNumber(price);
        liquidation['baseValue'] = this.parseNumber(baseValue);
        liquidation['quoteValue'] = this.parseNumber(quoteValue);
        return liquidation;
    }
    safeTrade(trade, market = undefined) {
        const amount = this.safeString(trade, 'amount');
        const price = this.safeString(trade, 'price');
        let cost = this.safeString(trade, 'cost');
        // Avoid contract lookups and decimal math unless we can derive cost.
        if ((cost === undefined) && (price !== undefined) && (amount !== undefined)) {
            const contractSize = this.safeString(market, 'contractSize');
            if (contractSize === undefined) {
                cost = Precise["default"].stringMul(price, amount);
            }
            else {
                const inverse = this.safeBool(market, 'inverse', false);
                const multiplyPrice = (inverse) ? Precise["default"].stringDiv('1', price) : price;
                cost = Precise["default"].stringMul(Precise["default"].stringMul(multiplyPrice, contractSize), amount);
            }
        }
        // Bypass fee parsing for public trades without fee data.
        if ((this.safeDict(trade, 'fee') === undefined) && (this.safeList(trade, 'fees') === undefined)) {
            const emptyFee = {
                'cost': undefined,
                'currency': undefined,
            };
            trade['fee'] = emptyFee;
            trade['fees'] = [];
        }
        else {
            const [resultFee, resultFees] = this.parsedFeeAndFees(trade);
            trade['fee'] = resultFee;
            trade['fees'] = resultFees;
        }
        trade['amount'] = this.parseNumber(amount);
        trade['price'] = this.parseNumber(price);
        trade['cost'] = this.parseNumber(cost);
        return trade;
    }
    createCcxtTradeId(timestamp = undefined, side = undefined, amount = undefined, price = undefined, takerOrMaker = undefined) {
        // this approach is being used by multiple exchanges (mexc, woo, coinsbit, dydx, ...)
        if (timestamp !== undefined) {
            let id = this.numberToString(timestamp);
            if (side !== undefined) {
                id += '-' + side;
            }
            if (amount !== undefined) {
                id += '-' + amount;
            }
            if (price !== undefined) {
                id += '-' + price;
            }
            if (takerOrMaker !== undefined) {
                id += '-' + takerOrMaker;
            }
            return id;
        }
        return undefined;
    }
    parsedFeeAndFees(container) {
        const parsedFees = [];
        let fee = this.safeDict(container, 'fee');
        const feeDefined = fee !== undefined;
        const feesDefined = this.safeList(container, 'fees') !== undefined;
        if (!feeDefined && !feesDefined) {
            // the common case for public trades: the fee is empty and `fees` is an empty array
            const emptyFee = {
                'cost': undefined,
                'currency': undefined,
            };
            return [emptyFee, parsedFees];
        }
        // parsing only if at least one of them is defined
        if (feeDefined || feesDefined) {
            const feeList = [];
            if (fee !== undefined) {
                fee = this.parseFeeNumeric(fee);
                feeList.push(fee);
            }
            // when 'fees' are not set, the single fee is the list, otherwise reparse them
            const rawFees = this.arrayConcat(this.safeList(container, 'fees', feeList), []);
            let reducedFees = rawFees;
            if (this.reduceFees) {
                reducedFees = this.reduceFeesByCurrency(rawFees);
            }
            const reducedLength = reducedFees.length;
            for (let i = 0; i < reducedFees.length; i++) {
                parsedFees.push(this.parseFeeNumeric(reducedFees[i]));
                if (reducedLength === 1) {
                    fee = this.parseFeeNumeric(reducedFees[i]);
                }
            }
            if (reducedLength === 0) {
                fee = undefined;
            }
        }
        // in case `fee & fees` are undefined, the fee is empty and `fees` is an empty array
        if (fee === undefined) {
            fee = {
                'cost': undefined,
                'currency': undefined,
            };
        }
        return [this.extend({}, fee), parsedFees];
    }
    parseFeeNumeric(fee) {
        const result = this.extend({}, fee);
        result['cost'] = this.safeNumber(result, 'cost'); // ensure numeric
        if ('rate' in result) {
            result['rate'] = this.safeNumber(result, 'rate');
        }
        return result;
    }
    findNearestCeiling(arr, providedValue) {
        //  i.e. findNearestCeiling ([ 10, 30, 50],  23) returns 30
        const length = arr.length;
        for (let i = 0; i < length; i++) {
            const current = arr[i];
            if (providedValue <= current) {
                return current;
            }
        }
        return arr[length - 1];
    }
    addKeyInArrayItems(obj, keyName) {
        const result = [];
        const objDict = this.extend({}, obj);
        const keys = Object.keys(objDict);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const item = obj[key];
            if (item === undefined) {
                continue;
            }
            const itemWithKey = this.extend({}, item);
            itemWithKey[keyName] = key;
            result.push(itemWithKey);
        }
        return result;
    }
    invertFlatStringDictionary(dict) {
        const reversed = {};
        const keys = Object.keys(dict);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const value = dict[key];
            if (typeof value === 'string') {
                reversed[value] = key;
            }
        }
        return reversed;
    }
    stringToBase16(str) {
        return '0x' + this.binaryToBase16(this.base64ToBinary(this.stringToBase64(str)));
    }
    reduceFeesByCurrency(fees) {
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
        const reduced = {};
        const feesList = this.toArray(fees);
        for (let i = 0; i < feesList.length; i++) {
            const fee = feesList[i];
            const code = this.safeString(fee, 'currency');
            const feeCurrencyCode = (code !== undefined) ? code : i.toString();
            if (feeCurrencyCode !== undefined) {
                const rate = this.safeString(fee, 'rate');
                const cost = this.safeString(fee, 'cost');
                if (cost === undefined) {
                    // omit undefined cost, as it does not make sense, however, don't omit '0' costs, as they still make sense
                    continue;
                }
                const rates = this.safeDict(reduced, feeCurrencyCode, {});
                const rateKey = (rate === undefined) ? '' : rate;
                if (rateKey in rates) {
                    const previousCost = this.safeString(rates[rateKey], 'cost');
                    const summedRateFee = {
                        'currency': code,
                        'cost': Precise["default"].stringAdd(previousCost, cost),
                    };
                    if (rate !== undefined) {
                        summedRateFee['rate'] = rate;
                    }
                    rates[rateKey] = summedRateFee;
                }
                else {
                    const newRateFee = {
                        'currency': code,
                        'cost': cost,
                    };
                    if (rate !== undefined) {
                        newRateFee['rate'] = rate;
                    }
                    rates[rateKey] = newRateFee;
                }
                reduced[feeCurrencyCode] = rates;
            }
        }
        let result = [];
        const feeValues = Object.values(reduced);
        for (let i = 0; i < feeValues.length; i++) {
            const feeValue = this.safeDict(feeValues, i, {});
            const reducedFeeValues = Object.values(feeValue);
            result = this.arrayConcat(result, reducedFeeValues);
        }
        return result;
    }
    safeTicker(ticker, market = undefined) {
        let open = this.omitZero(this.safeString(ticker, 'open'));
        let close = this.omitZero(this.safeString2(ticker, 'close', 'last'));
        let change = this.safeString(ticker, 'change'); // change can be a legitimate zero on a flat day, do not omitZero it, see https://github.com/ccxt/ccxt/issues/25971
        let percentage = this.omitZero(this.safeString(ticker, 'percentage'));
        let average = this.omitZero(this.safeString(ticker, 'average'));
        let vwap = this.safeString(ticker, 'vwap');
        const baseVolume = this.safeString(ticker, 'baseVolume');
        const quoteVolume = this.safeString(ticker, 'quoteVolume');
        // Skip decimal division when either volume is missing.
        if ((vwap === undefined) && (baseVolume !== undefined) && (quoteVolume !== undefined)) {
            vwap = Precise["default"].stringDiv(this.omitZero(quoteVolume), baseVolume);
        }
        // calculate open
        if (change !== undefined) {
            if (close === undefined && average !== undefined) {
                close = Precise["default"].stringAdd(average, Precise["default"].stringDiv(change, '2'));
            }
            if (open === undefined && close !== undefined) {
                open = Precise["default"].stringSub(close, change);
            }
        }
        else if (percentage !== undefined) {
            if (close === undefined && average !== undefined) {
                const openAddClose = Precise["default"].stringMul(average, '2');
                // openAddClose = open * (1 + (100 + percentage)/100)
                const denominator = Precise["default"].stringAdd('2', Precise["default"].stringDiv(percentage, '100'));
                const calcOpen = (open !== undefined) ? open : Precise["default"].stringDiv(openAddClose, denominator);
                close = Precise["default"].stringMul(calcOpen, Precise["default"].stringAdd('1', Precise["default"].stringDiv(percentage, '100')));
            }
            if (open === undefined && close !== undefined) {
                open = Precise["default"].stringDiv(close, Precise["default"].stringAdd('1', Precise["default"].stringDiv(percentage, '100')));
            }
        }
        // change
        if (change === undefined) {
            if (close !== undefined && open !== undefined) {
                change = Precise["default"].stringSub(close, open);
            }
            else if (close !== undefined && percentage !== undefined) {
                change = Precise["default"].stringMul(Precise["default"].stringDiv(percentage, '100'), Precise["default"].stringDiv(close, '100'));
            }
            else if (open !== undefined && percentage !== undefined) {
                change = Precise["default"].stringMul(open, Precise["default"].stringDiv(percentage, '100'));
            }
        }
        // calculate things according to "open" (similar can be done with "close")
        if (open !== undefined) {
            // percentage (using change)
            if (percentage === undefined && change !== undefined) {
                percentage = Precise["default"].stringMul(Precise["default"].stringDiv(change, open), '100');
            }
            // close (using change)
            if (close === undefined && change !== undefined) {
                close = Precise["default"].stringAdd(open, change);
            }
            // close (using average)
            if (close === undefined && average !== undefined) {
                // average is the midpoint of open and close, so twice it is their sum
                close = Precise["default"].stringSub(Precise["default"].stringMul(average, '2'), open);
            }
            // average
            if (average === undefined && close !== undefined) {
                let precision = 18;
                if (market !== undefined && this.isTickPrecision()) {
                    const marketPrecision = this.safeDict(market, 'precision');
                    const precisionPrice = this.safeString(marketPrecision, 'price');
                    if (precisionPrice !== undefined) {
                        precision = this.precisionFromString(precisionPrice);
                    }
                }
                average = Precise["default"].stringDiv(Precise["default"].stringAdd(open, close), '2', precision);
            }
        }
        // timestamp and symbol operations don't belong in safeTicker
        // they should be done in the derived classes
        const closeParsed = this.parseNumber(this.omitZero(close));
        return this.extend(ticker, {
            'bid': this.parseNumber(this.omitZero(this.safeString(ticker, 'bid'))),
            'bidVolume': this.safeNumber(ticker, 'bidVolume'),
            'ask': this.parseNumber(this.omitZero(this.safeString(ticker, 'ask'))),
            'askVolume': this.safeNumber(ticker, 'askVolume'),
            'high': this.parseNumber(this.omitZero(this.safeString(ticker, 'high'))),
            'low': this.parseNumber(this.omitZero(this.safeString(ticker, 'low'))),
            'open': this.parseNumber(this.omitZero(open)),
            'close': closeParsed,
            'last': closeParsed,
            'change': this.parseNumber(change),
            'percentage': this.parseNumber(percentage),
            'average': this.parseNumber(average),
            'vwap': this.parseNumber(vwap),
            'baseVolume': this.parseNumber(baseVolume),
            'quoteVolume': this.parseNumber(quoteVolume),
            'previousClose': this.safeNumber(ticker, 'previousClose'),
            'indexPrice': this.safeNumber(ticker, 'indexPrice'),
            'markPrice': this.safeNumber(ticker, 'markPrice'),
        });
    }
    async fetchBorrowRate(code, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchBorrowRate is deprecated, please use fetchCrossBorrowRate or fetchIsolatedBorrowRate instead');
    }
    async repayCrossMargin(code, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' repayCrossMargin is not support yet');
    }
    async repayIsolatedMargin(symbol, code, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' repayIsolatedMargin is not support yet');
    }
    async borrowCrossMargin(code, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' borrowCrossMargin is not support yet');
    }
    async borrowIsolatedMargin(symbol, code, amount, params = {}) {
        throw new errors.NotSupported(this.id + ' borrowIsolatedMargin is not support yet');
    }
    async borrowMargin(code, amount, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' borrowMargin is deprecated, please use borrowCrossMargin or borrowIsolatedMargin instead');
    }
    async repayMargin(code, amount, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' repayMargin is deprecated, please use repayCrossMargin or repayIsolatedMargin instead');
    }
    async fetchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        let message = '';
        if (this.has['fetchTrades'] !== undefined && this.has['fetchTrades'] !== false) {
            message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file';
        }
        throw new errors.NotSupported(this.id + ' fetchOHLCV() is not supported yet' + message);
    }
    async fetchSpotOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchSpotOHLCV() is not supported yet');
    }
    async fetchContractOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchContractOHLCV() is not supported yet');
    }
    async fetchOHLCVWs(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        let message = '';
        if (this.has['fetchTradesWs'] !== undefined && this.has['fetchTradesWs'] !== false) {
            message = '. If you want to build OHLCV candles from trade executions data, visit https://github.com/ccxt/ccxt/tree/master/examples/ and see "build-ohlcv-bars" file';
        }
        throw new errors.NotSupported(this.id + ' fetchOHLCVWs() is not supported yet. Try using fetchOHLCV instead.' + message);
    }
    async watchOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOHLCV() is not supported yet');
    }
    convertTradingViewToOHLCV(ohlcvs, timestamp = 't', open = 'o', high = 'h', low = 'l', close = 'c', volume = 'v', ms = false) {
        const result = [];
        const timestamps = this.safeList(ohlcvs, timestamp, []);
        const opens = this.safeList(ohlcvs, open, []);
        const highs = this.safeList(ohlcvs, high, []);
        const lows = this.safeList(ohlcvs, low, []);
        const closes = this.safeList(ohlcvs, close, []);
        const volumes = this.safeList(ohlcvs, volume, []);
        for (let i = 0; i < timestamps.length; i++) {
            const timestampValue = ms ? this.safeInteger(timestamps, i) : this.safeTimestamp(timestamps, i);
            result.push([
                timestampValue,
                this.safeNumber(opens, i),
                this.safeNumber(highs, i),
                this.safeNumber(lows, i),
                this.safeNumber(closes, i),
                this.safeNumber(volumes, i),
            ]);
        }
        return result;
    }
    convertOHLCVToTradingView(ohlcvs, timestamp = 't', open = 'o', high = 'h', low = 'l', close = 'c', volume = 'v', ms = false) {
        const result = {};
        result[timestamp] = [];
        result[open] = [];
        result[high] = [];
        result[low] = [];
        result[close] = [];
        result[volume] = [];
        for (let i = 0; i < ohlcvs.length; i++) {
            const ohlcv = ohlcvs[i];
            const rawTs = this.safeInteger(ohlcv, 0);
            let ts = rawTs;
            if (!ms && (rawTs !== undefined)) {
                ts = this.parseToInt(rawTs / 1000);
            }
            const resultTimestamp = result[timestamp];
            resultTimestamp.push(ts);
            const resultOpen = result[open];
            resultOpen.push(ohlcv[1]);
            const resultHigh = result[high];
            resultHigh.push(ohlcv[2]);
            const resultLow = result[low];
            resultLow.push(ohlcv[3]);
            const resultClose = result[close];
            resultClose.push(ohlcv[4]);
            const resultVolume = result[volume];
            resultVolume.push(ohlcv[5]);
        }
        return result;
    }
    async fetchWebEndpoint(method, endpointMethod, returnAsJson, startRegex = undefined, endRegex = undefined) {
        const options = this.safeDict(this.options, method, {});
        const muteOnFailure = this.safeBool(options, 'webApiMuteFailure', true);
        try {
            // if it was not explicitly disabled, then don't fetch
            if (!this.safeBool(options, 'webApiEnable', true)) {
                return undefined;
            }
            const maxRetries = this.safeInteger(options, 'webApiRetries', 10);
            let response = undefined;
            let shouldBreak = false;
            for (let retry = 0; retry < maxRetries; retry++) {
                try {
                    response = await this[endpointMethod]({});
                    shouldBreak = true;
                    break;
                }
                catch (e) {
                    if (retry + 1 >= maxRetries) {
                        throw e;
                    }
                }
                if (shouldBreak) {
                    break; // this is needed because of GO
                }
            }
            if (response === undefined) {
                throw new errors.NullResponse(this.id + ' fetchWebEndpoint() returned empty content');
            }
            if (typeof response !== 'string') {
                if ((startRegex !== undefined) || (endRegex !== undefined)) {
                    throw new errors.BadResponse(this.id + ' fetchWebEndpoint() returned non-string content');
                }
                return response;
            }
            let content = response;
            if (startRegex !== undefined) {
                const splitted_by_start = content.split(startRegex);
                const startLen = splitted_by_start.length;
                if (startLen < 2) {
                    throw new errors.NullResponse(this.id + ' fetchWebEndpoint() returned empty content');
                }
                content = splitted_by_start[1]; // we need second part after start
            }
            if (endRegex !== undefined) {
                const splitted_by_end = content.split(endRegex);
                const endLen = splitted_by_end.length;
                if (endLen < 1) {
                    throw new errors.NullResponse(this.id + ' fetchWebEndpoint() returned empty content');
                }
                content = splitted_by_end[0]; // we need first part after start
            }
            if (returnAsJson === true) {
                const jsoned = this.parseJson(content.trim()); // content should be trimmed before json parsing
                if ((jsoned !== undefined) && (jsoned !== null)) {
                    return jsoned; // if parsing was not successfull, exception should be thrown
                }
                else {
                    throw new errors.BadResponse('could not parse the response into json');
                }
            }
            else {
                return content;
            }
        }
        catch (e) {
            if (!muteOnFailure) {
                throw new errors.BadResponse(this.id + ' ' + method + '() failed to fetch correct data from website. Probably webpage markup has been changed, breaking the page custom parser.');
            }
        }
        return undefined;
    }
    marketIds(symbols = undefined) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @returns {string[]|undefined} list of exchange-specific market ids
         * Overloads: non-null `string[]` input yields `string[]`; optional input yields `Strings`.
         */
        if (symbols === undefined) {
            return symbols;
        }
        const result = [];
        for (let i = 0; i < symbols.length; i++) {
            const id = this.marketId(symbols[i]);
            if (id !== undefined) {
                result.push(id);
            }
        }
        return result;
    }
    currencyIds(codes = undefined) {
        if (codes === undefined) {
            return codes;
        }
        const result = [];
        for (let i = 0; i < codes.length; i++) {
            const id = this.currencyId(codes[i]);
            if (id !== undefined) {
                result.push(id);
            }
        }
        return result;
    }
    marketsForSymbols(symbols = undefined) {
        if (symbols === undefined) {
            return undefined;
        }
        const result = [];
        for (let i = 0; i < symbols.length; i++) {
            result.push(this.market(symbols[i]));
        }
        return result;
    }
    marketSymbols(symbols = undefined, type = undefined, allowEmpty = true, sameTypeOnly = false, sameSubTypeOnly = false) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols
         * @param {string|undefined} type filter by market type
         * @param {boolean} allowEmpty whether empty/undefined symbols is allowed
         * @param {boolean} sameTypeOnly require all markets to share type
         * @param {boolean} sameSubTypeOnly require all markets to share linear/inverse subType
         * @returns {string[]|undefined} validated unified symbols
         * Overloads: `allowEmpty: false` or non-null `string[]` input yields `string[]`; permissive form yields `Strings`.
         */
        if (symbols === undefined) {
            if (!allowEmpty) {
                throw new errors.ArgumentsRequired(this.id + ' empty list of symbols is not supported');
            }
            return undefined;
        }
        const symbolsLength = symbols.length;
        if ((symbolsLength === 0) && !allowEmpty) {
            throw new errors.ArgumentsRequired(this.id + ' empty list of symbols is not supported');
        }
        const result = [];
        let marketType = undefined;
        let isLinearSubType = undefined;
        for (let i = 0; i < symbols.length; i++) {
            const market = this.market(symbols[i]);
            if (sameTypeOnly && (marketType !== undefined)) {
                if (market['type'] !== marketType) {
                    throw new errors.BadRequest(this.id + ' symbols must be of the same type, either ' + marketType + ' or ' + market['type'] + '.');
                }
            }
            if (sameSubTypeOnly && (isLinearSubType !== undefined)) {
                if (market['linear'] !== isLinearSubType) {
                    throw new errors.BadRequest(this.id + ' symbols must be of the same subType, either linear or inverse.');
                }
            }
            if (type !== undefined && market['type'] !== type) {
                throw new errors.BadRequest(this.id + ' symbols must be of the same type ' + type + '. If the type is incorrect you can change it in options or the params of the request');
            }
            marketType = market['type'];
            if (!market['spot']) {
                isLinearSubType = market['linear'];
            }
            const symbol = this.safeString(market, 'symbol', symbols[i]);
            result.push(symbol);
        }
        return result;
    }
    marketCodes(codes = undefined) {
        if (codes === undefined) {
            return codes;
        }
        const result = [];
        for (let i = 0; i < codes.length; i++) {
            result.push(this.commonCurrencyCode(codes[i]));
        }
        return result;
    }
    parseOrderBookBidsAsks(bidasks, priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const bidasksValue = this.toArray(bidasks);
        const result = [];
        for (let i = 0; i < bidasksValue.length; i++) {
            result.push(this.parseOrderBookBidAsk(bidasksValue[i], priceKey, amountKey, countOrIdKey));
        }
        return result;
    }
    parseOrderBookBidsAsksL3(bidasks, priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const bidasksValue = this.toArray(bidasks);
        const result = [];
        for (let i = 0; i < bidasksValue.length; i++) {
            result.push(this.parseOrderBookBidAskL3(bidasksValue[i], priceKey, amountKey, countOrIdKey));
        }
        return result;
    }
    filterByKey(objects, key, value = undefined) {
        const result = [];
        for (let i = 0; i < objects.length; i++) {
            const objectValue = this.safeString(objects[i], key);
            if ((value === undefined) || (objectValue === value)) {
                result.push(objects[i]);
            }
        }
        return result;
    }
    filterBySymbol(objects, symbol = undefined) {
        return this.filterByKey(objects, 'symbol', symbol);
    }
    parseOHLCV(ohlcv, market = undefined) {
        if (Array.isArray(ohlcv)) {
            return [
                this.safeInteger(ohlcv, 0), // timestamp
                this.safeNumber(ohlcv, 1), // open
                this.safeNumber(ohlcv, 2), // high
                this.safeNumber(ohlcv, 3), // low
                this.safeNumber(ohlcv, 4), // close
                this.safeNumber(ohlcv, 5), // volume
            ];
        }
        return [
            this.safeInteger(ohlcv, 'timestamp'),
            this.safeNumber(ohlcv, 'open'),
            this.safeNumber(ohlcv, 'high'),
            this.safeNumber(ohlcv, 'low'),
            this.safeNumber(ohlcv, 'close'),
            this.safeNumber(ohlcv, 'volume'),
        ];
    }
    safeNetwork(network) {
        const withdrawEnabled = this.safeBool(network, 'withdraw');
        const depositEnabled = this.safeBool(network, 'deposit');
        const limits = this.safeDict(network, 'limits');
        const withdraw = this.safeDict(limits, 'withdraw');
        const deposit = this.safeDict(limits, 'deposit');
        let isEnabled = withdrawEnabled;
        if (withdrawEnabled === true) {
            isEnabled = depositEnabled;
        }
        return {
            'info': network['info'],
            'id': this.safeString(network, 'id'),
            'name': this.safeString(network, 'name'),
            'network': this.safeString(network, 'network'),
            'active': this.safeBool(network, 'active', isEnabled),
            'deposit': depositEnabled,
            'withdraw': withdrawEnabled,
            'fee': this.safeNumber(network, 'fee'),
            'precision': this.safeNumber(network, 'precision'),
            'limits': {
                'withdraw': {
                    'min': this.safeNumber(withdraw, 'min'),
                    'max': this.safeNumber(withdraw, 'max'),
                },
                'deposit': {
                    'min': this.safeNumber(deposit, 'min'),
                    'max': this.safeNumber(deposit, 'max'),
                },
            },
        };
    }
    networkCodeToId(networkCode, currencyCode = undefined) {
        /**
         * @ignore
         * @method
         * @name exchange#networkCodeToId
         * @description tries to convert the provided networkCode (a unified network code or one of its aliases) to a network id. In order to achieve this, derived class needs to have 'options->networks' defined.
         * @param {string} networkCode unified network code
         * @param {string} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} exchange-specific network id
         */
        if (networkCode === undefined) {
            return undefined;
        }
        const unifiedCode = this.safeString(this.networkAliases, networkCode, networkCode);
        const networkIdsByCodes = this.safeDict(this.options, 'networks', {});
        const networkId = this.safeString(networkIdsByCodes, unifiedCode);
        if (networkId !== undefined) {
            return networkId;
        }
        // options.networks may still be keyed by an alias of the unified code
        const aliases = this.networkAliases;
        const aliasKeys = Object.keys(aliases);
        for (let i = 0; i < aliasKeys.length; i++) {
            const alias = aliasKeys[i];
            if ((this.safeString(aliases, alias) === unifiedCode) && (alias in networkIdsByCodes)) {
                return this.safeString(networkIdsByCodes, alias);
            }
        }
        // fall back to scanning loaded currencies
        if (currencyCode !== undefined) {
            const currencies = [this.safeDict(this.currencies, currencyCode)];
            const networks = this.safeDict(currencies[0], 'networks', {});
            if (unifiedCode in networks) {
                return this.safeString(networks[unifiedCode], 'id');
            }
        }
        return networkCode;
    }
    networkIdToCode(networkId = undefined, currencyCode = undefined) {
        /**
         * @ignore
         * @method
         * @name exchange#networkIdToCode
         * @description tries to convert the provided exchange-specific networkId to an unified network Code. In order to achieve this, derived class needs to have "options['networksById']" defined.
         * @param {string} networkId exchange specific network id/title, like: TRON, Trc-20, usdt-erc20, etc
         * @param {string|undefined} currencyCode unified currency code, but this argument is not required by default, unless there is an exchange (like huobi) that needs an override of the method to be able to pass currencyCode argument additionally
         * @returns {string|undefined} unified network code
         */
        if (networkId === undefined) {
            return undefined;
        }
        const networkCodesByIds = this.safeDict(this.options, 'networksById', {});
        const mappedCode = this.safeString(networkCodesByIds, networkId);
        const networkCode = (mappedCode === undefined) ? networkId : mappedCode;
        return this.safeString(this.networkAliases, networkCode, networkCode);
    }
    handleNetworkCodeAndParams(params) {
        const networkCodeInParams = this.safeString2(params, 'networkCode', 'network');
        const paramsOmitted = (networkCodeInParams !== undefined) ? this.omit(params, ['networkCode', 'network']) : params;
        // if it was not defined by user, we should not set it from 'defaultNetworks', because handleNetworkCodeAndParams is for only request-side and thus we do not fill it with anything. We can only use 'defaultNetworks' after parsing response-side
        return [networkCodeInParams, paramsOmitted];
    }
    selectNetworkKeyFromNetworks(currencyCode, networkCode, indexedNetworkEntries, isIndexedByUnifiedNetworkCode = false) {
        // this method is used against raw & unparse network entries, which are just indexed by network id
        let chosenNetworkId = undefined;
        const availableNetworkIds = Object.keys(indexedNetworkEntries);
        const responseNetworksLength = availableNetworkIds.length;
        if (networkCode !== undefined) {
            if (responseNetworksLength === 0) {
                throw new errors.NotSupported(this.id + ' - ' + networkCode + ' network did not return any result for ' + currencyCode);
            }
            else {
                // if networkCode was provided by user, we should check it after response, as the referenced exchange doesn't support network-code during request
                const networkIdOrCode = isIndexedByUnifiedNetworkCode ? networkCode : this.networkCodeToId(networkCode, currencyCode);
                if (networkIdOrCode === undefined) {
                    throw new errors.NotSupported(this.id + ' - ' + networkCode + ' network was not found for ' + currencyCode);
                }
                if (networkIdOrCode in indexedNetworkEntries) {
                    chosenNetworkId = networkIdOrCode;
                }
                else {
                    throw new errors.NotSupported(this.id + ' - ' + networkIdOrCode + ' network was not found for ' + currencyCode + ', use one of ' + availableNetworkIds.join(', '));
                }
            }
        }
        else {
            if (responseNetworksLength === 0) {
                throw new errors.NotSupported(this.id + ' - no networks were returned for ' + currencyCode);
            }
            else {
                // if networkCode was not provided by user, then we try to use the default network (if it was defined in "defaultNetworks"), otherwise, we just return the first network entry
                const defaultNetworkCode = this.safeString(this.safeDict(this.options, 'defaultNetworks', {}), currencyCode, this.safeString(this.options, 'defaultNetwork'));
                const defaultNetworkId = isIndexedByUnifiedNetworkCode ? defaultNetworkCode : this.networkCodeToId(defaultNetworkCode, currencyCode);
                if (defaultNetworkId === undefined) {
                    throw new errors.ExchangeError(this.id + ' selectNetworkKeyFromNetworks() missing defaultNetworkId');
                }
                if (defaultNetworkId in indexedNetworkEntries) {
                    return defaultNetworkId;
                }
                throw new errors.NotSupported(this.id + ' - can not determine the default network, please pass param["network"] one from : ' + availableNetworkIds.join(', '));
            }
        }
        return chosenNetworkId;
    }
    safeNumber2(dictionary, key1, key2, d = undefined) {
        const value = this.safeString2(dictionary, key1, key2);
        return this.parseNumber(value, d);
    }
    parseOrderBook(orderbook, symbol, timestamp = undefined, bidsKey = 'bids', asksKey = 'asks', priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const bids = this.parseOrderBookBidsAsks(this.safeList(orderbook, bidsKey, []), priceKey, amountKey, countOrIdKey);
        const asks = this.parseOrderBookBidsAsks(this.safeList(orderbook, asksKey, []), priceKey, amountKey, countOrIdKey);
        return {
            'symbol': symbol,
            'bids': this.sortBy(bids, 0, true),
            'asks': this.sortBy(asks, 0),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'nonce': undefined,
        };
    }
    parseOrderBookL3(orderbook, symbol, timestamp = undefined, bidsKey = 'bids', asksKey = 'asks', priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const bids = this.parseOrderBookBidsAsksL3(this.safeList(orderbook, bidsKey, []), priceKey, amountKey, countOrIdKey);
        const asks = this.parseOrderBookBidsAsksL3(this.safeList(orderbook, asksKey, []), priceKey, amountKey, countOrIdKey);
        return {
            'symbol': symbol,
            'bids': this.sortBy(bids, 0, true),
            'asks': this.sortBy(asks, 0),
            'timestamp': timestamp,
            'datetime': this.iso8601(timestamp),
            'nonce': undefined,
        };
    }
    parseOHLCVs(ohlcvs, market = undefined, timeframe = '1m', since = undefined, limit = undefined, tail = false) {
        if (ohlcvs === undefined) {
            return [];
        }
        const results = [];
        for (let i = 0; i < ohlcvs.length; i++) {
            results.push(this.parseOHLCV(ohlcvs[i], market));
        }
        const sorted = this.sortBy(results, 0);
        return this.filterBySinceLimit(sorted, since, limit, 0, tail);
    }
    parseLeverageTiers(response, symbols = undefined, marketIdKey = undefined) {
        // marketIdKey should only be undefined when response is a dictionary.
        const symbolsNormalized = this.marketSymbols(symbols);
        const tiers = {};
        let symbolsLength = 0;
        if (symbolsNormalized !== undefined) {
            symbolsLength = symbolsNormalized.length;
        }
        const noSymbols = (symbolsNormalized === undefined) || (symbolsLength === 0);
        if (Array.isArray(response)) {
            const tierRows = response;
            for (let i = 0; i < tierRows.length; i++) {
                const item = tierRows[i];
                const id = (marketIdKey === undefined) ? undefined : this.safeString(item, marketIdKey);
                const market = this.safeMarket(id, undefined, undefined, 'swap');
                const symbol = this.safeString(market, 'symbol', '');
                const contract = market['contract'];
                if ((contract) && (noSymbols || ((symbolsNormalized !== undefined) && this.inArray(symbol, symbolsNormalized)))) {
                    tiers[symbol] = this.parseMarketLeverageTiers(item, market);
                }
            }
        }
        else {
            const tiersById = this.extend({}, response);
            const keys = Object.keys(tiersById);
            for (let i = 0; i < keys.length; i++) {
                const marketId = keys[i];
                const item = tiersById[marketId];
                const market = this.safeMarket(marketId, undefined, undefined, 'swap');
                const symbol = this.safeString(market, 'symbol', '');
                const contract = market['contract'];
                if ((contract) && (noSymbols || ((symbolsNormalized !== undefined) && this.inArray(symbol, symbolsNormalized)))) {
                    tiers[symbol] = this.parseMarketLeverageTiers(item, market);
                }
            }
        }
        return tiers;
    }
    async loadTradingLimits(symbols = undefined, reload = false, params = {}) {
        if (this.has['fetchTradingLimits'] !== undefined && this.has['fetchTradingLimits'] !== false) {
            if (reload || !('limitsLoaded' in this.options)) {
                const response = await this.fetchTradingLimits(symbols);
                if (symbols === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' loadTradingLimits() requires a symbols argument');
                }
                const markets = this.markets;
                if (markets === undefined) {
                    throw new errors.ExchangeError(this.id + ' markets not loaded');
                }
                for (let i = 0; i < symbols.length; i++) {
                    const symbol = symbols[i];
                    markets[symbol] = this.deepExtend(markets[symbol], response[symbol], {});
                }
                this.options['limitsLoaded'] = this.milliseconds();
            }
        }
        return this.markets;
    }
    safePosition(position) {
        // simplified version of: /pull/12765/
        // if contractSize is undefined get from market
        let contractSize = this.safeNumber(position, 'contractSize');
        const symbol = this.safeString(position, 'symbol');
        const market = (symbol === undefined) ? undefined : this.safeDict(this.markets, symbol);
        if (contractSize === undefined && market !== undefined) {
            contractSize = this.safeNumber(market, 'contractSize');
            position['contractSize'] = contractSize;
        }
        const isInverse = (market !== undefined) && this.safeBool(market, 'inverse', false);
        const side = this.safeString(position, 'side');
        const marginMode = this.safeString(position, 'marginMode');
        let unrealizedPnlString = this.safeString(position, 'unrealizedPnl');
        let initialMarginString = this.safeString(position, 'initialMargin');
        let maintenanceMarginString = this.safeString(position, 'maintenanceMargin');
        let collateralString = this.safeString(position, 'collateral');
        let entryPriceString = this.safeString(position, 'entryPrice');
        let liquidationPriceString = this.safeString(position, 'liquidationPrice');
        let contractsString = this.safeString(position, 'contracts');
        let contractSizeString = this.safeString(position, 'contractSize');
        // margin is the amount held in the position (excludes unrealized pnl), collateral = margin + unrealizedPnl
        let marginString = this.safeString(position, 'positionMargin');
        if ((marginString === undefined) && (marginMode === 'isolated') && (collateralString !== undefined)) {
            let derivedMargin = collateralString;
            if ((unrealizedPnlString !== undefined) && !Precise["default"].stringEq(collateralString, initialMarginString)) {
                derivedMargin = Precise["default"].stringSub(collateralString, unrealizedPnlString);
            }
            if (Precise["default"].stringGt(derivedMargin, '0')) {
                marginString = derivedMargin;
                position['positionMargin'] = this.parseNumber(derivedMargin);
            }
        }
        if (marginString === undefined) {
            position['positionMargin'] = undefined; // keep the unified key present across all exchanges
        }
        if ((collateralString === undefined) && (marginString !== undefined) && (unrealizedPnlString !== undefined)) {
            collateralString = Precise["default"].stringAdd(marginString, unrealizedPnlString);
            position['collateral'] = this.parseNumber(collateralString);
        }
        if (marginMode === 'isolated') {
            let entryMarginString = marginString;
            if ((entryMarginString === undefined) && (collateralString === undefined)) {
                entryMarginString = initialMarginString;
            }
            const hasEntryMargin = (entryMarginString !== undefined) && Precise["default"].stringGt(entryMarginString, '0');
            const hasEntryPrice = (entryPriceString !== undefined) && Precise["default"].stringGt(entryPriceString, '0');
            const hasLiqPrice = (liquidationPriceString !== undefined) && Precise["default"].stringGt(liquidationPriceString, '0');
            const hasContracts = (contractsString !== undefined) && Precise["default"].stringGt(contractsString, '0');
            const hasContractSize = (contractSizeString !== undefined) && Precise["default"].stringGt(contractSizeString, '0');
            const hasMm = (maintenanceMarginString !== undefined) && Precise["default"].stringGt(maintenanceMarginString, '0');
            let priceDiff = undefined;
            if (hasEntryPrice && hasLiqPrice) {
                if (isInverse) {
                    const invEntry = Precise["default"].stringDiv('1', entryPriceString);
                    const invLiq = Precise["default"].stringDiv('1', liquidationPriceString);
                    if (side === 'long') {
                        priceDiff = Precise["default"].stringSub(invLiq, invEntry);
                    }
                    else if (side === 'short') {
                        priceDiff = Precise["default"].stringSub(invEntry, invLiq);
                    }
                    else {
                        priceDiff = Precise["default"].stringAbs(Precise["default"].stringSub(invEntry, invLiq));
                    }
                }
                else {
                    if (side === 'long') {
                        priceDiff = Precise["default"].stringSub(entryPriceString, liquidationPriceString);
                    }
                    else if (side === 'short') {
                        priceDiff = Precise["default"].stringSub(liquidationPriceString, entryPriceString);
                    }
                    else {
                        priceDiff = Precise["default"].stringAbs(Precise["default"].stringSub(entryPriceString, liquidationPriceString));
                    }
                }
            }
            const hasPriceDiff = (priceDiff !== undefined) && Precise["default"].stringGt(priceDiff, '0');
            if ((maintenanceMarginString === undefined) && hasEntryMargin && hasPriceDiff && hasContracts && hasContractSize) {
                const lossFromEntry = Precise["default"].stringMul(priceDiff, Precise["default"].stringMul(contractsString, contractSizeString));
                const derivedMm = Precise["default"].stringSub(entryMarginString, lossFromEntry);
                if (Precise["default"].stringGt(derivedMm, '0')) {
                    maintenanceMarginString = derivedMm;
                    position['maintenanceMargin'] = this.parseNumber(derivedMm);
                }
            }
            else if ((collateralString === undefined) && (initialMarginString === undefined) && hasMm && hasPriceDiff && hasContracts && hasContractSize) {
                const lossFromEntry = Precise["default"].stringMul(priceDiff, Precise["default"].stringMul(contractsString, contractSizeString));
                const derivedEntryMargin = Precise["default"].stringAdd(maintenanceMarginString, lossFromEntry);
                if (Precise["default"].stringGt(derivedEntryMargin, '0')) {
                    initialMarginString = derivedEntryMargin;
                    position['initialMargin'] = this.parseNumber(derivedEntryMargin);
                    marginString = derivedEntryMargin;
                    position['positionMargin'] = this.parseNumber(derivedEntryMargin);
                    let derivedCollateral = derivedEntryMargin;
                    if (unrealizedPnlString !== undefined) {
                        derivedCollateral = Precise["default"].stringAdd(derivedEntryMargin, unrealizedPnlString);
                    }
                    if (Precise["default"].stringGt(derivedCollateral, '0')) {
                        collateralString = derivedCollateral;
                        position['collateral'] = this.parseNumber(derivedCollateral);
                    }
                }
            }
            else if ((liquidationPriceString === undefined) && hasEntryMargin && hasMm && hasEntryPrice && hasContracts && hasContractSize && ((side === 'long') || (side === 'short'))) {
                const marginBuffer = Precise["default"].stringSub(entryMarginString, maintenanceMarginString);
                const totalSize = Precise["default"].stringMul(contractsString, contractSizeString);
                if (Precise["default"].stringGt(marginBuffer, '0') && Precise["default"].stringGt(totalSize, '0')) {
                    const bufferPerUnit = Precise["default"].stringDiv(marginBuffer, totalSize);
                    let derivedLp = Precise["default"].stringAdd(entryPriceString, bufferPerUnit);
                    if (side === 'long') {
                        derivedLp = Precise["default"].stringSub(entryPriceString, bufferPerUnit);
                    }
                    if (isInverse) {
                        const invEntry = Precise["default"].stringDiv('1', entryPriceString);
                        let invDerivedLp = Precise["default"].stringSub(invEntry, bufferPerUnit);
                        if (side === 'long') {
                            invDerivedLp = Precise["default"].stringAdd(invEntry, bufferPerUnit);
                        }
                        // 1 / invDerivedLp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invDerivedLp > 0 check would
                        derivedLp = Precise["default"].stringDiv('1', invDerivedLp);
                    }
                    if ((derivedLp !== undefined) && Precise["default"].stringGt(derivedLp, '0')) {
                        liquidationPriceString = derivedLp;
                        position['liquidationPrice'] = this.parseNumber(derivedLp);
                    }
                }
            }
            else if ((entryPriceString === undefined) && hasEntryMargin && hasMm && hasLiqPrice && hasContracts && hasContractSize && ((side === 'long') || (side === 'short'))) {
                const marginBuffer = Precise["default"].stringSub(entryMarginString, maintenanceMarginString);
                const totalSize = Precise["default"].stringMul(contractsString, contractSizeString);
                if (Precise["default"].stringGt(marginBuffer, '0') && Precise["default"].stringGt(totalSize, '0')) {
                    const bufferPerUnit = Precise["default"].stringDiv(marginBuffer, totalSize);
                    let derivedEp = Precise["default"].stringSub(liquidationPriceString, bufferPerUnit);
                    if (side === 'long') {
                        derivedEp = Precise["default"].stringAdd(liquidationPriceString, bufferPerUnit);
                    }
                    if (isInverse) {
                        const invLp = Precise["default"].stringDiv('1', liquidationPriceString);
                        let invEp = Precise["default"].stringAdd(invLp, bufferPerUnit);
                        if (side === 'long') {
                            invEp = Precise["default"].stringSub(invLp, bufferPerUnit);
                        }
                        // 1 / invEp keeps its sign (undefined at 0), so the > 0 guard below
                        // rejects exactly the values a separate invEp > 0 check would
                        derivedEp = Precise["default"].stringDiv('1', invEp);
                    }
                    if ((derivedEp !== undefined) && Precise["default"].stringGt(derivedEp, '0')) {
                        entryPriceString = derivedEp;
                        position['entryPrice'] = this.parseNumber(derivedEp);
                    }
                }
            }
            else if ((contractsString === undefined) && hasEntryMargin && hasMm && hasPriceDiff && hasContractSize) {
                const marginBuffer = Precise["default"].stringSub(entryMarginString, maintenanceMarginString);
                const denom = Precise["default"].stringMul(priceDiff, contractSizeString);
                if (Precise["default"].stringGt(marginBuffer, '0') && Precise["default"].stringGt(denom, '0')) {
                    const derivedContracts = Precise["default"].stringDiv(marginBuffer, denom);
                    if (Precise["default"].stringGt(derivedContracts, '0')) {
                        contractsString = derivedContracts;
                        position['contracts'] = this.parseNumber(derivedContracts);
                    }
                }
            }
            else if ((contractSizeString === undefined) && hasEntryMargin && hasMm && hasPriceDiff && hasContracts) {
                const marginBuffer = Precise["default"].stringSub(entryMarginString, maintenanceMarginString);
                const denom = Precise["default"].stringMul(priceDiff, contractsString);
                if (Precise["default"].stringGt(marginBuffer, '0') && Precise["default"].stringGt(denom, '0')) {
                    const derivedContractSize = Precise["default"].stringDiv(marginBuffer, denom);
                    if (Precise["default"].stringGt(derivedContractSize, '0')) {
                        contractSizeString = derivedContractSize;
                        position['contractSize'] = this.parseNumber(derivedContractSize);
                    }
                }
            }
        }
        //
        // POSITION-LOCAL DERIVATIONS (CROSS & ISOLATED)
        //
        const isZeroPosition = (contractsString !== undefined) && Precise["default"].stringEq(contractsString, '0');
        if (!isZeroPosition) {
            let notionalString = this.safeString(position, 'notional');
            let markPriceString = this.safeString(position, 'markPrice');
            const lastPriceString = this.safeString(position, 'lastPrice');
            const hasContracts = (contractsString !== undefined) && Precise["default"].stringGt(contractsString, '0');
            const hasContractSize = (contractSizeString !== undefined) && Precise["default"].stringGt(contractSizeString, '0');
            const hasMarkPrice = (markPriceString !== undefined) && Precise["default"].stringGt(markPriceString, '0');
            const hasNotional = (notionalString !== undefined) && Precise["default"].stringGt(notionalString, '0');
            // 1. notional <-> markPrice / contracts / contractSize
            if ((notionalString === undefined) && hasMarkPrice && hasContracts && hasContractSize) {
                const totalSize = Precise["default"].stringMul(contractsString, contractSizeString);
                let derivedNotional = Precise["default"].stringMul(totalSize, markPriceString);
                if (isInverse) {
                    derivedNotional = Precise["default"].stringDiv(totalSize, markPriceString);
                }
                if (Precise["default"].stringGt(derivedNotional, '0')) {
                    notionalString = derivedNotional;
                    position['notional'] = this.parseNumber(derivedNotional);
                }
            }
            else if ((markPriceString === undefined) && (entryPriceString === undefined) && (lastPriceString === undefined) && hasNotional && hasContracts && hasContractSize) {
                const totalSize = Precise["default"].stringMul(contractsString, contractSizeString);
                let derivedMark = Precise["default"].stringDiv(notionalString, totalSize);
                if (isInverse) {
                    derivedMark = Precise["default"].stringDiv(totalSize, notionalString);
                }
                if (Precise["default"].stringGt(derivedMark, '0')) {
                    markPriceString = derivedMark;
                    position['markPrice'] = this.parseNumber(derivedMark);
                }
            }
            else if ((contractsString === undefined) && hasNotional && hasMarkPrice && hasContractSize) {
                let notionalContracts = Precise["default"].stringDiv(notionalString, Precise["default"].stringMul(markPriceString, contractSizeString));
                if (isInverse) {
                    notionalContracts = Precise["default"].stringDiv(Precise["default"].stringMul(notionalString, markPriceString), contractSizeString);
                }
                if (Precise["default"].stringGt(notionalContracts, '0')) {
                    contractsString = notionalContracts;
                    position['contracts'] = this.parseNumber(notionalContracts);
                }
            }
            else if ((contractSizeString === undefined) && hasNotional && hasMarkPrice && hasContracts) {
                let notionalContractSize = Precise["default"].stringDiv(notionalString, Precise["default"].stringMul(markPriceString, contractsString));
                if (isInverse) {
                    notionalContractSize = Precise["default"].stringDiv(Precise["default"].stringMul(notionalString, markPriceString), contractsString);
                }
                if (Precise["default"].stringGt(notionalContractSize, '0')) {
                    contractSizeString = notionalContractSize;
                    position['contractSize'] = this.parseNumber(notionalContractSize);
                }
            }
            // 2. unrealizedPnl from entryPrice, markPrice, contracts, contractSize, side
            if ((unrealizedPnlString === undefined) && (entryPriceString !== undefined) && (markPriceString !== undefined) && (contractsString !== undefined) && (contractSizeString !== undefined)) {
                if (Precise["default"].stringGt(entryPriceString, '0') && Precise["default"].stringGt(markPriceString, '0') && Precise["default"].stringGt(contractsString, '0') && Precise["default"].stringGt(contractSizeString, '0')) {
                    const totalSize = Precise["default"].stringMul(contractsString, contractSizeString);
                    let pnlDiff = undefined;
                    if (isInverse) {
                        const invEntry = Precise["default"].stringDiv('1', entryPriceString);
                        const invMark = Precise["default"].stringDiv('1', markPriceString);
                        if (side === 'long') {
                            pnlDiff = Precise["default"].stringSub(invEntry, invMark);
                        }
                        else if (side === 'short') {
                            pnlDiff = Precise["default"].stringSub(invMark, invEntry);
                        }
                    }
                    else {
                        if (side === 'long') {
                            pnlDiff = Precise["default"].stringSub(markPriceString, entryPriceString);
                        }
                        else if (side === 'short') {
                            pnlDiff = Precise["default"].stringSub(entryPriceString, markPriceString);
                        }
                    }
                    if (pnlDiff !== undefined) {
                        const candidateUpnl = Precise["default"].stringMul(pnlDiff, totalSize);
                        if (Precise["default"].stringEq(candidateUpnl, '0') || Precise["default"].stringGe(Precise["default"].stringAbs(candidateUpnl), '0.000001')) {
                            unrealizedPnlString = candidateUpnl;
                            position['unrealizedPnl'] = this.parseNumber(unrealizedPnlString);
                        }
                    }
                }
            }
            // 3. initialMargin <-> initialMarginPercentage <-> leverage / notional
            const hasValidNotional = (notionalString !== undefined) && Precise["default"].stringGt(notionalString, '0');
            const hasNegativeCollateral = (collateralString !== undefined) && Precise["default"].stringLt(collateralString, '0');
            let initialMarginPercentageString = this.safeString(position, 'initialMarginPercentage');
            const leverageString = this.safeString(position, 'leverage');
            const hasLeverage = (leverageString !== undefined) && Precise["default"].stringGt(leverageString, '0');
            const hasInitialMargin = (initialMarginString !== undefined) && Precise["default"].stringGt(initialMarginString, '0');
            const hadInitialMargin = (initialMarginString !== undefined);
            if ((initialMarginPercentageString === undefined) && !hasNegativeCollateral && (hasInitialMargin || !hadInitialMargin)) {
                if (hasInitialMargin && hasValidNotional) {
                    initialMarginPercentageString = Precise["default"].stringDiv(initialMarginString, notionalString);
                }
                else if (hasLeverage) {
                    initialMarginPercentageString = Precise["default"].stringDiv('1', leverageString);
                }
                if ((initialMarginPercentageString !== undefined) && Precise["default"].stringGt(initialMarginPercentageString, '0')) {
                    position['initialMarginPercentage'] = this.parseNumber(initialMarginPercentageString);
                }
            }
            const hasImp = (initialMarginPercentageString !== undefined) && Precise["default"].stringGt(initialMarginPercentageString, '0');
            if ((initialMarginString === undefined) && !hasNegativeCollateral && hasValidNotional) {
                if (hasLeverage) {
                    initialMarginString = Precise["default"].stringDiv(notionalString, leverageString);
                }
                else if (hasImp) {
                    initialMarginString = Precise["default"].stringMul(notionalString, initialMarginPercentageString);
                }
                if ((initialMarginString !== undefined) && Precise["default"].stringGt(initialMarginString, '0')) {
                    position['initialMargin'] = this.parseNumber(initialMarginString);
                }
            }
            if ((leverageString === undefined) && !hadInitialMargin && hasImp) {
                const derivedLeverage = Precise["default"].stringDiv('1', initialMarginPercentageString);
                if (Precise["default"].stringGt(derivedLeverage, '0') && Precise["default"].stringLe(derivedLeverage, '200')) {
                    position['leverage'] = this.parseNumber(derivedLeverage);
                }
            }
            // 4. maintenanceMargin <-> maintenanceMarginPercentage / notional
            let maintenanceMarginPercentageString = this.safeString(position, 'maintenanceMarginPercentage');
            const hasValidMm = (maintenanceMarginString !== undefined) && Precise["default"].stringGt(maintenanceMarginString, '0');
            const hasValidMmp = (maintenanceMarginPercentageString !== undefined) && Precise["default"].stringGt(maintenanceMarginPercentageString, '0');
            if ((maintenanceMarginString === undefined) && hasValidNotional && hasValidMmp) {
                const derivedMm = Precise["default"].stringMul(notionalString, maintenanceMarginPercentageString);
                if (Precise["default"].stringGt(derivedMm, '0')) {
                    maintenanceMarginString = derivedMm;
                    position['maintenanceMargin'] = this.parseNumber(derivedMm);
                }
            }
            else if ((maintenanceMarginPercentageString === undefined) && hasValidNotional && hasValidMm) {
                const derivedMmp = Precise["default"].stringDiv(maintenanceMarginString, notionalString);
                if (Precise["default"].stringGt(derivedMmp, '0')) {
                    maintenanceMarginPercentageString = derivedMmp;
                    position['maintenanceMarginPercentage'] = this.parseNumber(derivedMmp);
                }
            }
            // 5. marginRatio = maintenanceMargin / collateral
            const marginRatio = this.safeString(position, 'marginRatio');
            if ((marginRatio === undefined) && (maintenanceMarginString !== undefined) && (collateralString !== undefined)) {
                if (Precise["default"].stringGt(maintenanceMarginString, '0') && Precise["default"].stringGt(collateralString, '0')) {
                    const derivedMarginRatio = Precise["default"].stringDiv(maintenanceMarginString, collateralString, 4);
                    if ((derivedMarginRatio !== undefined) && Precise["default"].stringGt(derivedMarginRatio, '0')) {
                        position['marginRatio'] = this.parseNumber(derivedMarginRatio);
                    }
                }
            }
        }
        //
        // PERCENTAGE
        //
        const percentage = this.safeString(position, 'percentage');
        if ((percentage === undefined) && (unrealizedPnlString !== undefined) && (initialMarginString !== undefined)) {
            // as it was done in all implementations ( aax, btcex, bybit, deribit, gate, kucoinfutures, phemex )
            const percentageString = Precise["default"].stringMul(Precise["default"].stringDiv(unrealizedPnlString, initialMarginString, 4), '100');
            position['percentage'] = this.parseNumber(percentageString);
        }
        return position;
    }
    parsePositions(positions, symbols = undefined, params = {}) {
        const symbolsNormalized = this.marketSymbols(symbols);
        const positionsArray = this.toArray(positions);
        const result = [];
        for (let i = 0; i < positionsArray.length; i++) {
            const position = this.extend(this.parsePosition(this.safeDict(positionsArray, i, {})), params);
            result.push(position);
        }
        return this.filterByArrayPositions(result, 'symbol', symbolsNormalized);
    }
    parseADLRank(info, market = undefined) {
        if (info === undefined) {
            throw new errors.NotSupported(this.id + ' parseADLRank() is not supported yet');
        }
        throw new errors.NotSupported(this.id + ' parseADLRank() is not supported yet');
    }
    parseADLRanks(ranks, symbols = undefined, params = {}) {
        const symbolsNormalized = this.marketSymbols(symbols);
        const ranksArray = this.toArray(ranks);
        const result = [];
        for (let i = 0; i < ranksArray.length; i++) {
            const rank = this.extend(this.parseADLRank(this.extend({}, ranksArray[i])), params);
            result.push(rank);
        }
        return this.filterByArrayPositions(result, 'symbol', symbolsNormalized);
    }
    parseAccounts(accounts, params = {}) {
        const accountsArray = this.toArray(accounts);
        const result = [];
        for (let i = 0; i < accountsArray.length; i++) {
            const account = this.extend(this.parseAccount(this.extend({}, accountsArray[i])), params);
            result.push(account);
        }
        return result;
    }
    parseTradesHelper(isWs, trades, market = undefined, since = undefined, limit = undefined, params = {}) {
        const tradesArray = this.toArray(trades);
        let result = [];
        for (let i = 0; i < tradesArray.length; i++) {
            let parsed = undefined;
            if (isWs) {
                parsed = this.parseWsTrade(tradesArray[i], market);
            }
            else {
                parsed = this.parseTrade(tradesArray[i], market);
            }
            const trade = this.extend(parsed, params);
            result.push(trade);
        }
        result = this.sortBy2(result, 'timestamp', 'id');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(result, symbol, since, limit);
    }
    parseTrades(trades, market = undefined, since = undefined, limit = undefined, params = {}) {
        return this.parseTradesHelper(false, trades, market, since, limit, params);
    }
    parseWsTrades(trades, market = undefined, since = undefined, limit = undefined, params = {}) {
        return this.parseTradesHelper(true, trades, market, since, limit, params);
    }
    parseTransactions(transactions, currency = undefined, since = undefined, limit = undefined, params = {}) {
        const transactionsArray = this.toArray(transactions);
        let result = [];
        for (let i = 0; i < transactionsArray.length; i++) {
            const transaction = this.extend(this.parseTransaction(this.safeDict(transactionsArray, i, {}), currency), params);
            result.push(transaction);
        }
        result = this.sortBy(result, 'timestamp');
        const code = (currency !== undefined) ? this.safeString(currency, 'code') : undefined;
        return this.filterByCurrencySinceLimit(result, code, since, limit);
    }
    parseTransfers(transfers, currency = undefined, since = undefined, limit = undefined, params = {}) {
        const transfersArray = this.toArray(transfers);
        let result = [];
        for (let i = 0; i < transfersArray.length; i++) {
            const transfer = this.extend(this.parseTransfer(this.safeDict(transfersArray, i, {}), currency), params);
            result.push(transfer);
        }
        result = this.sortBy(result, 'timestamp');
        const code = (currency !== undefined) ? this.safeString(currency, 'code') : undefined;
        return this.filterByCurrencySinceLimit(result, code, since, limit);
    }
    parseLedger(data, currency = undefined, since = undefined, limit = undefined, params = {}) {
        let result = [];
        const arrayData = this.toArray(data);
        for (let i = 0; i < arrayData.length; i++) {
            const entry = this.parseLedgerEntry(this.safeDict(arrayData, i, {}), currency);
            result.push(this.extend(entry, params));
        }
        result = this.sortBy(result, 'timestamp');
        const code = (currency !== undefined) ? this.safeString(currency, 'code') : undefined;
        return this.filterByCurrencySinceLimit(result, code, since, limit);
    }
    nonce() {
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
    incrementingNonce() {
        const currentNonce = this.nonce();
        this.lockLastNonce();
        const lastNonce = this.safeInteger(this.options, 'lastNonce', 0);
        const result = (currentNonce > lastNonce) ? currentNonce : lastNonce + 1;
        this.options['lastNonce'] = result;
        this.unlockLastNonce();
        return result;
    }
    setHeaders(headers) {
        return headers;
    }
    currencyId(code) {
        if (code === undefined) {
            return code;
        }
        const currencyById = this.safeDict(this.currencies, code);
        if (currencyById !== undefined) {
            return currencyById['id'];
        }
        const currency = this.safeCurrency(code);
        if (currency !== undefined) {
            return currency['id'];
        }
        return code;
    }
    marketId(symbol) {
        const market = this.market(symbol);
        if (market !== undefined) {
            return market['id'];
        }
        return symbol;
    }
    symbol(symbol) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' symbol() requires a symbol argument');
        }
        const market = this.market(symbol);
        return this.safeString(market, 'symbol', symbol);
    }
    /* eslint-enable no-unused-vars */
    handleParamString(params, paramName, defaultValue = undefined) {
        const value = this.safeString(params, paramName, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, paramName);
        }
        return [value, paramsOmitted];
    }
    /* eslint-enable no-unused-vars */
    handleParamString2(params, paramName1, paramName2, defaultValue = undefined) {
        const value = this.safeString2(params, paramName1, paramName2, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, [paramName1, paramName2]);
        }
        return [value, paramsOmitted];
    }
    handleParamInteger(params, paramName, defaultValue = undefined) {
        const value = this.safeInteger(params, paramName, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, paramName);
        }
        return [value, paramsOmitted];
    }
    handleParamInteger2(params, paramName1, paramName2, defaultValue = undefined) {
        const value = this.safeInteger2(params, paramName1, paramName2, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, [paramName1, paramName2]);
        }
        return [value, paramsOmitted];
    }
    handleParamBool(params, paramName, defaultValue = undefined) {
        const value = this.safeBool(params, paramName, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, paramName);
        }
        return [value, paramsOmitted];
    }
    handleParamBool2(params, paramName1, paramName2, defaultValue = undefined) {
        const value = this.safeBool2(params, paramName1, paramName2, defaultValue);
        let paramsOmitted = params;
        if (value !== undefined) {
            paramsOmitted = this.omit(params, [paramName1, paramName2]);
        }
        return [value, paramsOmitted];
    }
    resolvePath(path, params) {
        return [
            this.implodeParams(path, params),
            this.omit(params, this.extractParams(path)),
        ];
    }
    getListFromObjectValues(objects, key) {
        const newArray = this.toArray(objects);
        const results = [];
        for (let i = 0; i < newArray.length; i++) {
            const item = newArray[i];
            results.push(item[key]);
        }
        return results;
    }
    getListFromArrayIndex(rows, index) {
        const newArray = this.toArray(rows);
        const results = [];
        for (let i = 0; i < newArray.length; i++) {
            results.push(this.safeString(newArray[i], index, ''));
        }
        return results;
    }
    getSymbolsForMarketType(marketType = undefined, subType = undefined, symbolWithActiveStatus = true, symbolWithUnknownStatus = true) {
        let filteredMarkets = this.toArray(this.markets);
        if (marketType !== undefined) {
            filteredMarkets = this.filterBy(filteredMarkets, 'type', marketType);
        }
        if (subType !== undefined) {
            this.checkRequiredArgument('getSymbolsForMarketType', subType, 'subType', ['linear', 'inverse', 'quanto']);
            filteredMarkets = this.filterBy(filteredMarkets, 'subType', subType);
        }
        const results = [];
        for (let i = 0; i < filteredMarkets.length; i++) {
            const market = this.safeDict(filteredMarkets, i, {});
            const active = this.safeBool(market, 'active');
            if ((symbolWithActiveStatus && (active === true)) || (symbolWithUnknownStatus && (active === undefined))) {
                const symbol = this.safeString(market, 'symbol');
                if (symbol !== undefined) {
                    results.push(symbol);
                }
            }
        }
        return results;
    }
    filterByArray(objects, key, values = undefined, indexed = true) {
        const objectsValue = this.toArray(objects);
        // return all of them if no values were passed
        if (this.isEmptyString(values) || ((typeof values === 'boolean') && (values === false))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (indexed) {
                return this.indexBy(objectsValue, key);
            }
            else {
                return objectsValue;
            }
        }
        // Index large string filters once instead of scanning the values for every row.
        const rowsLength = objectsValue.length;
        let useLookup = false;
        const lookup = {};
        if ((rowsLength >= 64) && Array.isArray(values)) {
            const valuesLength = values.length;
            if (valuesLength >= 16) {
                useLookup = true;
                const filters = this.toArray(values);
                for (let j = 0; j < filters.length; j++) {
                    const candidate = filters[j];
                    if (typeof candidate !== 'string') {
                        useLookup = false;
                        break;
                    }
                    // Prefix keys to avoid special object properties and numeric key coercion.
                    lookup[':' + candidate] = true;
                }
            }
        }
        const results = [];
        for (let i = 0; i < objectsValue.length; i++) {
            const item = objectsValue[i];
            const fieldValue = item[key];
            if (useLookup && (typeof fieldValue === 'string')) {
                const lookupKey = ':' + fieldValue;
                if (lookupKey in lookup) {
                    results.push(item);
                }
            }
            else if (this.inArray(fieldValue, values)) {
                results.push(item);
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (indexed) {
            return this.indexBy(results, key);
        }
        return results;
    }
    filterOutByArray(objects, key, values = undefined, indexed = true) {
        const objectsValue = this.toArray(objects);
        // return all of them if no values were passed
        if (this.isEmptyString(values) || ((typeof values === 'boolean') && (values === false))) {
            // return indexed ? this.indexBy (objects, key) : objects;
            if (indexed) {
                return this.indexBy(objectsValue, key);
            }
            else {
                return objectsValue;
            }
        }
        const results = [];
        for (let i = 0; i < objectsValue.length; i++) {
            const item = objectsValue[i];
            if (!this.inArray(item[key], values)) {
                results.push(item);
            }
        }
        // return indexed ? this.indexBy (results, key) : results;
        if (indexed) {
            return this.indexBy(results, key);
        }
        return results;
    }
    async fetch2(path, api = ['public'], method = 'GET', params = {}, config = {}) {
        if (this.enableRateLimit) {
            const cost = this.calculateRateLimiterCost(api, method, path, params, config);
            await this.throttle(cost);
        }
        const retries = 0;
        // implicit endpoints may pass a list body as params: keep it an untyped box
        const requestParams = params;
        const [retriesMaxRetriesOnFailure, paramsMaxRetriesOnFailure] = this.handleOptionIntegerAndParams(requestParams, path, 'maxRetriesOnFailure', retries);
        const retryDelay = 0;
        const [retryDelayMaxRetriesOnFailureDelay, paramsMaxRetriesOnFailureDelay] = this.handleOptionIntegerAndParams(paramsMaxRetriesOnFailure, path, 'maxRetriesOnFailureDelay', retryDelay);
        const fetchDataCacheEnabled = this.fetchHistoryCacheSize > 0;
        for (let i = 0; i <= retriesMaxRetriesOnFailure; i++) {
            let fetchData = undefined;
            if (fetchDataCacheEnabled) {
                fetchData = { 'request': undefined, 'response': { 'body': undefined }, 'error': undefined };
            }
            try {
                this.setLastRestRequestTimestamp();
                const request = this.sign(path, api, method, paramsMaxRetriesOnFailureDelay);
                if (fetchData !== undefined) {
                    fetchData['request'] = request;
                }
                this.setLastRequest(request);
                const response = await this.fetch(request['url'], request['method'], request['headers'], request['body']);
                if (fetchData !== undefined) {
                    const responseData = { 'body': response };
                    fetchData['response'] = responseData;
                    this.addFetchCache(fetchData);
                }
                return response;
            }
            catch (e) {
                if (fetchData !== undefined) {
                    fetchData['error'] = e;
                    this.addFetchCache(fetchData);
                }
                if (e instanceof errors.OperationFailed) {
                    if (i < retriesMaxRetriesOnFailure) {
                        if (this.verbose) {
                            const index = i + 1;
                            this.log('Request failed with the error: ' + e.toString() + ', retrying ' + index.toString() + ' of ' + retriesMaxRetriesOnFailure.toString() + '...');
                        }
                        if ((retryDelayMaxRetriesOnFailureDelay !== undefined) && (retryDelayMaxRetriesOnFailureDelay !== 0)) {
                            await this.sleep(retryDelayMaxRetriesOnFailureDelay);
                        }
                    }
                    else {
                        throw e;
                    }
                }
                else {
                    throw e;
                }
            }
        }
        return undefined; // this line is never reached, but exists for c# value return requirement
    }
    async request(path, api = ['public'], method = 'GET', params = {}, config = {}) {
        return await this.fetch2(path, api, method, params, config);
    }
    async loadAccounts(reload = false, params = {}) {
        if (reload) {
            this.accounts = await this.fetchAccounts(params);
        }
        else {
            if (this.accounts !== undefined) {
                return this.accounts;
            }
            else {
                this.accounts = await this.fetchAccounts(params);
            }
        }
        this.accountsById = this.indexBy(this.accounts, 'id');
        return this.accounts;
    }
    buildOHLCVC(trades, timeframe = '1m', since = 0, limit = 2147483647) {
        // given a sorted arrays of trades (recent last) and a timeframe builds an array of OHLCV candles
        // note, default limit value (2147483647) is max int32 value
        const ms = this.parseTimeframe(timeframe) * 1000;
        const ohlcvs = [];
        const i_timestamp = 0;
        // const open = 1;
        const i_high = 2;
        const i_low = 3;
        const i_close = 4;
        const i_volume = 5;
        const i_count = 6;
        const tradesLength = trades.length;
        const oldest = Math.min(tradesLength, limit);
        const options = this.safeDict(this.options, 'buildOHLCVC', {});
        const skipZeroPrices = this.safeBool(options, 'skipZeroPrices', true);
        for (let i = 0; i < oldest; i++) {
            const trade = this.safeDict(trades, i, {});
            const ts = this.safeInteger(trade, 'timestamp');
            const price = this.safeNumber(trade, 'price');
            if ((ts === undefined) || (price === undefined)) {
                continue;
            }
            if (ts < since) {
                continue;
            }
            if (ts === undefined) {
                throw new errors.ExchangeError(this.id + ' buildOHLCVC() missing ts');
            }
            const openingTime = Math.floor(ts / ms) * ms; // shift to the edge of m/h/d (but not M)
            if (openingTime < since) { // we don't need bars, that have opening time earlier than requested
                continue;
            }
            const ohlcv_length = ohlcvs.length;
            const candle = ohlcv_length - 1;
            if (price === undefined) {
                throw new errors.ArgumentsRequired(this.id + ' buildOHLCVC() requires a price argument');
            }
            if ((skipZeroPrices) && !(price > 0) && !(price < 0)) {
                continue;
            }
            let isNewCandle = candle === -1;
            if (!isNewCandle) {
                const candleRow = this.safeList(ohlcvs, candle);
                const candleTimestamp = this.safeInteger(candleRow, i_timestamp);
                if (candleTimestamp === undefined) {
                    throw new errors.ExchangeError(this.id + ' buildOHLCVC() missing candle timestamp');
                }
                isNewCandle = openingTime >= candleTimestamp + ms;
            }
            if (isNewCandle) {
                // moved to a new timeframe -> create a new candle from opening trade
                ohlcvs.push([
                    openingTime, // timestamp
                    price, // O
                    price, // H
                    price, // L
                    price, // C
                    trade['amount'], // V
                    1, // count
                ]);
            }
            else {
                // still processing the same timeframe -> update opening trade
                const prevCandle = this.safeList(ohlcvs, candle, []);
                const prevHigh = this.safeNumber(prevCandle, i_high);
                const prevLow = this.safeNumber(prevCandle, i_low);
                const highCandidate = (prevHigh === undefined) ? price : prevHigh;
                const lowCandidate = (prevLow === undefined) ? price : prevLow;
                const high = (price > highCandidate) ? price : highCandidate;
                const low = (price > lowCandidate) ? lowCandidate : price;
                prevCandle[i_high] = high;
                prevCandle[i_low] = low;
                prevCandle[i_close] = price;
                prevCandle[i_volume] = this.sum(this.safeFloat(prevCandle, i_volume), trade['amount']);
                prevCandle[i_count] = this.sum(this.safeInteger(prevCandle, i_count), 1);
                ohlcvs[candle] = prevCandle;
            }
        }
        return ohlcvs;
    }
    parseTradingViewOHLCV(ohlcvs, market = undefined, timeframe = '1m', since = undefined, limit = undefined) {
        const result = this.convertTradingViewToOHLCV(ohlcvs);
        return this.parseOHLCVs(result, market, timeframe, since, limit);
    }
    async fetchBorrowInterest(code = undefined, symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchBorrowInterest() is not supported yet');
    }
    async fetchLedger(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLedger() is not supported yet');
    }
    async fetchLedgerEntry(id, code = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLedgerEntry() is not supported yet');
    }
    parseOrderBookBidAsk(bidask, priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const price = this.safeFloat(bidask, priceKey);
        const amount = this.safeFloat(bidask, amountKey);
        const countOrId = this.safeInteger(bidask, countOrIdKey);
        const bidAsk = [price, amount];
        if (countOrId !== undefined) {
            bidAsk.push(countOrId);
        }
        return bidAsk;
    }
    parseOrderBookBidAskL3(bidask, priceKey = 0, amountKey = 1, countOrIdKey = 2) {
        const price = this.safeFloat(bidask, priceKey);
        const amount = this.safeFloat(bidask, amountKey);
        const countOrId = this.safeString(bidask, countOrIdKey);
        const bidAsk = [price, amount];
        if (countOrId !== undefined) {
            bidAsk.push(countOrId);
        }
        return bidAsk;
    }
    safeCurrency(currencyId = undefined, currency = undefined) {
        if ((currencyId === undefined) && (currency !== undefined)) {
            return currency;
        }
        // Read a cached currency once instead of checking membership and indexing twice.
        if ((currencyId !== undefined) && (this.currencies_by_id !== undefined)) {
            const cached = this.safeDict(this.currencies_by_id, currencyId);
            if (cached !== undefined) {
                return cached;
            }
        }
        let code = currencyId;
        if (currencyId !== undefined) {
            const upperId = currencyId.toUpperCase();
            code = this.commonCurrencyCode(upperId);
        }
        return this.safeCurrencyStructure({
            'id': currencyId,
            'code': code,
            'precision': undefined,
        });
    }
    safeMarket(marketId = undefined, market = undefined, delimiter = undefined, marketType = undefined) {
        if (marketId !== undefined) {
            if ((this.markets_by_id !== undefined) && (marketId in this.markets_by_id)) {
                const markets = this.safeList(this.markets_by_id, marketId, []);
                const numMarkets = markets.length;
                if (numMarkets === 1) {
                    return markets[0];
                }
                else {
                    if ((marketType === undefined) && (market === undefined)) {
                        throw new errors.ArgumentsRequired(this.id + ' safeMarket() requires a fourth argument for ' + marketId + ' to disambiguate between different markets with the same market id');
                    }
                    const marketTypeResolved = (marketType === undefined) ? this.safeString(market, 'type', '') : marketType;
                    for (let i = 0; i < markets.length; i++) {
                        const currentMarket = markets[i];
                        if (this.safeBool(currentMarket, marketTypeResolved, false)) {
                            return currentMarket;
                        }
                    }
                }
            }
            else if (delimiter !== undefined && delimiter !== '') {
                const parts = marketId.split(delimiter);
                const partsLength = parts.length;
                const result = this.safeMarketStructure({
                    'symbol': marketId,
                    'marketId': marketId,
                });
                if (result === undefined) {
                    throw new errors.ExchangeError(this.id + ' safeMarket() failed to build market structure');
                }
                if (partsLength === 2) {
                    const baseId = this.safeString(parts, 0);
                    const quoteId = this.safeString(parts, 1);
                    const base = this.safeCurrencyCode(baseId);
                    const quote = this.safeCurrencyCode(quoteId);
                    result['baseId'] = baseId;
                    result['quoteId'] = quoteId;
                    if (base !== undefined) {
                        result['base'] = base;
                    }
                    if (quote !== undefined) {
                        result['quote'] = quote;
                    }
                    if ((base !== undefined) && (quote !== undefined)) {
                        result['symbol'] = base + '/' + quote;
                    }
                }
                return result;
            }
        }
        if (market !== undefined) {
            return market;
        }
        const emptyMarket = this.safeMarketStructure({ 'symbol': marketId, 'marketId': marketId });
        if (emptyMarket === undefined) {
            throw new errors.ExchangeError(this.id + ' safeMarket() failed to build market structure');
        }
        return emptyMarket;
    }
    marketOrNull(symbol = undefined) {
        if (symbol === undefined) {
            return undefined;
        }
        return this.market(symbol);
    }
    checkRequiredCredentials(error = true) {
        /**
         * @ignore
         * @method
         * @param {boolean} error throw an error that a credential is required if true
         * @returns {boolean} true if all required credentials have been set, otherwise false or an error is thrown is param error=true
         */
        const keys = Object.keys(this.requiredCredentials);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const credentialValue = this[key];
            const credentialMissing = this.isEmptyString(credentialValue) || ((typeof credentialValue === 'boolean') && (credentialValue === false));
            if ((this.requiredCredentials[key] === true) && credentialMissing) {
                if (error) {
                    throw new errors.AuthenticationError(this.id + ' requires "' + key + '" credential');
                }
                else {
                    return false;
                }
            }
        }
        return true;
    }
    oath() {
        if (this.twofa !== undefined) {
            return totp.totp(this.twofa);
        }
        else {
            throw new errors.ExchangeError(this.id + ' exchange.twofa has not been set for 2FA Two-Factor Authentication');
        }
    }
    async fetchBalance(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchBalance() is not supported yet');
    }
    async fetchBalanceWs(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchBalanceWs() is not supported yet');
    }
    parseBalance(response) {
        throw new errors.NotSupported(this.id + ' parseBalance() is not supported yet');
    }
    async watchBalance(params = {}) {
        throw new errors.NotSupported(this.id + ' watchBalance() is not supported yet');
    }
    async fetchPartialBalance(part, params = {}) {
        const balance = await this.fetchBalance(params);
        return balance[part];
    }
    async fetchFreeBalance(params = {}) {
        return await this.fetchPartialBalance('free', params);
    }
    async fetchUsedBalance(params = {}) {
        return await this.fetchPartialBalance('used', params);
    }
    async fetchTotalBalance(params = {}) {
        return await this.fetchPartialBalance('total', params);
    }
    async fetchStatus(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchStatus() is not supported yet');
    }
    async fetchTransactionFee(code, params = {}) {
        if (this.has['fetchTransactionFees'] === undefined || this.has['fetchTransactionFees'] === false) {
            throw new errors.NotSupported(this.id + ' fetchTransactionFee() is not supported yet');
        }
        return await this.fetchTransactionFees([code], params);
    }
    async fetchTransactionFees(codes = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTransactionFees() is not supported yet');
    }
    async fetchDepositWithdrawFees(codes = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchDepositWithdrawFees() is not supported yet');
    }
    async fetchDepositWithdrawFee(code, params = {}) {
        if (this.has['fetchDepositWithdrawFees'] === undefined || this.has['fetchDepositWithdrawFees'] === false) {
            throw new errors.NotSupported(this.id + ' fetchDepositWithdrawFee() is not supported yet');
        }
        const fees = await this.fetchDepositWithdrawFees([code], params);
        return this.safeDict(fees, code);
    }
    getSupportedMapping(key, mapping = {}) {
        if (key === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' getSupportedMapping() requires a key argument');
        }
        if (key in mapping) {
            return this.safeString(mapping, key, key);
        }
        else {
            const keys = Object.keys(mapping);
            // "mapping" must stay literal-final and the list must not be introduced with ": ":
            // the php transpiler rewrites a param name inside string literals ("$mapping",
            // "mapping->") and turns ": " after a non-space into " => ".
            throw new errors.NotSupported(this.id + ' ' + key + ' does not have a value in mapping' + ', must be one of ' + keys.join(', '));
        }
    }
    async fetchCrossBorrowRate(code, params = {}) {
        await this.loadMarkets();
        if (this.has['fetchBorrowRates'] === undefined || this.has['fetchBorrowRates'] === false) {
            throw new errors.NotSupported(this.id + ' fetchCrossBorrowRate() is not supported yet');
        }
        const borrowRates = await this.fetchCrossBorrowRates(params);
        const rate = this.safeDict(borrowRates, code);
        if (rate === undefined) {
            throw new errors.ExchangeError(this.id + ' fetchCrossBorrowRate() could not find the borrow rate for currency code ' + code);
        }
        return rate;
    }
    async fetchIsolatedBorrowRate(symbol, params = {}) {
        await this.loadMarkets();
        if (this.has['fetchBorrowRates'] === undefined || this.has['fetchBorrowRates'] === false) {
            throw new errors.NotSupported(this.id + ' fetchIsolatedBorrowRate() is not supported yet');
        }
        const borrowRates = await this.fetchIsolatedBorrowRates(params);
        const rate = this.safeDict(borrowRates, symbol);
        if (rate === undefined) {
            throw new errors.ExchangeError(this.id + ' fetchIsolatedBorrowRate() could not find the borrow rate for market symbol ' + symbol);
        }
        return rate;
    }
    /* eslint-enable no-unused-vars */
    requireValue(value, message = undefined) {
        if (value === undefined) {
            const errorMessage = (message !== undefined) ? message : 'value is required';
            throw new errors.ArgumentsRequired(this.id + ' ' + errorMessage);
        }
        return value;
    }
    /* eslint-enable no-unused-vars */
    handleOptionAndParams(params, methodName, optionName, defaultValue = undefined) {
        // This method can be used to obtain method specific properties, i.e: this.handleOptionAndParams (params, 'fetchPosition', 'marginMode', 'isolated')
        const defaultOptionName = 'default' + this.capitalize(optionName); // we also need to check the 'defaultXyzWhatever'
        // check if params contain the key
        let value = this.safeValue2(params, optionName, defaultOptionName);
        if (value !== undefined) {
            const paramsOmitted = this.omit(params, [optionName, defaultOptionName]);
            return [value, paramsOmitted];
        }
        else {
            // handle routed methods like "watchTrades > watchTradesForSymbols" (or "watchTicker > watchTickers")
            const [callerMethodName, paramsCallerMethodName] = this.handleParamString(params, 'callerMethodName', methodName);
            // check if exchange has properties for this method
            const exchangeWideMethodOptions = this.safeDict(this.options, callerMethodName);
            if (exchangeWideMethodOptions !== undefined) {
                // check if the option is defined inside this method's props
                value = this.safeValue2(exchangeWideMethodOptions, optionName, defaultOptionName);
            }
            if (value === undefined) {
                // if it's still undefined, check if global exchange-wide option exists
                value = this.safeValue2(this.options, optionName, defaultOptionName);
            }
            // if it's still undefined, use the default value
            if (value === undefined) {
                value = defaultValue;
            }
            return [value, paramsCallerMethodName];
        }
    }
    /* eslint-enable no-unused-vars */
    handleOptionAndParams2(params, methodName1, optionName1, optionName2, defaultValue = undefined) {
        const [value, paramsOption1] = this.handleOptionAndParams(params, methodName1, optionName1);
        if (value !== undefined) {
            // omit optionName2 too from params
            const paramsOmitted = this.omit(paramsOption1, optionName2);
            return [value, paramsOmitted];
        }
        // if still undefined, try optionName2
        return this.handleOptionAndParams(paramsOption1, methodName1, optionName2, defaultValue);
    }
    /* eslint-enable no-unused-vars */
    handleOptionStringAndParams(params, methodName, optionName, defaultValue = undefined) {
        // handleOptionAndParams read as a string; the statically typed ports throw on another type
        const [value, newParams] = this.handleOptionAndParams(params, methodName, optionName, defaultValue);
        return [this.checkOptionString(methodName, optionName, value), newParams];
    }
    /* eslint-enable no-unused-vars */
    handleOptionStringAndParams2(params, methodName, optionName1, optionName2, defaultValue = undefined) {
        const [value, newParams] = this.handleOptionAndParams2(params, methodName, optionName1, optionName2, defaultValue);
        return [this.checkOptionString(methodName, optionName1, value), newParams];
    }
    /* eslint-enable no-unused-vars */
    handleOptionBoolAndParams(params, methodName, optionName, defaultValue = undefined) {
        // handleOptionAndParams read as a boolean (see checkOptionBool)
        const [value, newParams] = this.handleOptionAndParams(params, methodName, optionName, defaultValue);
        return [this.checkOptionBool(methodName, optionName, value), newParams];
    }
    /* eslint-enable no-unused-vars */
    handleOptionBoolAndParams2(params, methodName, optionName1, optionName2, defaultValue = undefined) {
        const [value, newParams] = this.handleOptionAndParams2(params, methodName, optionName1, optionName2, defaultValue);
        return [this.checkOptionBool(methodName, optionName1, value), newParams];
    }
    /* eslint-enable no-unused-vars */
    handleOptionIntegerAndParams(params, methodName, optionName, defaultValue = undefined) {
        // handleOptionAndParams read as an integer; the statically typed ports throw on another type
        const [value, newParams] = this.handleOptionAndParams(params, methodName, optionName, defaultValue);
        return [this.checkOptionInteger(methodName, optionName, value), newParams];
    }
    /* eslint-enable no-unused-vars */
    handleOptionIntegerAndParams2(params, methodName, optionName1, optionName2, defaultValue = undefined) {
        const [value, newParams] = this.handleOptionAndParams2(params, methodName, optionName1, optionName2, defaultValue);
        return [this.checkOptionInteger(methodName, optionName1, value), newParams];
    }
    handleOption(methodName, optionName, defaultValue = undefined) {
        const [value] = this.handleOptionAndParams({}, methodName, optionName, defaultValue);
        return this.isEmptyString(value) ? undefined : value;
    }
    handleMarketTypeAndParams(methodName, market = undefined, params = {}, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @name exchange#handleMarketTypeAndParams
         * @param methodName the method calling handleMarketTypeAndParams
         * @param {Market} market
         * @param {object} params
         * @param {string} [params.type] type assigned by user
         * @param {string} [params.defaultType] same as params.type
         * @param {string} [defaultValue] assigned programatically in the method calling handleMarketTypeAndParams
         * @returns {[string, object]} the market type and params with type and defaultType omitted
         */
        // type from param
        const type = this.safeString2(params, 'defaultType', 'type');
        if (type !== undefined) {
            const paramsOmitted = this.omit(params, ['defaultType', 'type']);
            return [type, paramsOmitted];
        }
        // type from market
        if (market !== undefined) {
            return [market['type'], params];
        }
        // type from default-argument
        if (defaultValue !== undefined) {
            return [defaultValue, params];
        }
        const methodOptions = this.safeDict(this.options, methodName);
        const typeFromMethod = this.safeString2(methodOptions, 'defaultType', 'type');
        if (typeFromMethod !== undefined) {
            return [typeFromMethod, params];
        }
        const defaultType = this.safeString2(this.options, 'defaultType', 'type', 'spot');
        return [defaultType, params];
    }
    handleSubTypeAndParams(methodName, market = undefined, params = {}, defaultValue = undefined) {
        let subType = undefined;
        // if set in params, it takes precedence
        const subTypeInParams = this.safeString2(params, 'subType', 'defaultSubType');
        // avoid omitting if it's not present
        if (subTypeInParams !== undefined) {
            if ((subTypeInParams === 'linear') || (subTypeInParams === 'inverse')) {
                subType = subTypeInParams;
            }
            const paramsOmitted = this.omit(params, ['subType', 'defaultSubType']);
            return [subType, paramsOmitted];
        }
        else {
            // at first, check from market object
            if (market !== undefined) {
                if (market['linear']) {
                    subType = 'linear';
                }
                else if (market['inverse']) {
                    subType = 'inverse';
                }
            }
            // if it was not defined in market object
            if (subType === undefined) {
                const values = this.handleOptionAndParams({}, methodName, 'subType', defaultValue); // no need to re-test params here
                subType = values[0];
            }
        }
        return [subType, params];
    }
    handleMarginModeAndParams(methodName, params = {}, defaultValue = undefined) {
        /**
         * @ignore
         * @method
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {Array} the marginMode in lowercase as specified by params["marginMode"], params["defaultMarginMode"] this.options["marginMode"] or this.options["defaultMarginMode"]
         */
        return this.handleOptionStringAndParams(params, methodName, 'marginMode', defaultValue);
    }
    throwExactlyMatchedException(exact, string, message) {
        if (string === undefined) {
            return;
        }
        if (string in exact) {
            throw new exact[string](message);
        }
    }
    throwBroadlyMatchedException(broad, string, message) {
        const broadKey = this.findBroadlyMatchedKey(broad, string);
        if (broadKey !== undefined) {
            throw new broad[broadKey](message);
        }
    }
    findBroadlyMatchedKey(broad, errorString) {
        // a helper for matching error strings exactly vs broadly
        const broadDict = this.extend({}, broad);
        const keys = Object.keys(broadDict);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (errorString !== undefined) { // #issues/12698
                if (errorString.indexOf(key) >= 0) {
                    return key;
                }
            }
        }
        return undefined;
    }
    handleErrors(code, reason, url, method, headers, body, response, requestHeaders, requestBody) {
        // it is a stub method that must be overrided in the derived exchange classes
        // throw new NotSupported (this.id + ' handleErrors() not implemented yet');
        return undefined;
    }
    calculateRateLimiterCost(api, method, path, params, config = {}) {
        return this.safeValue(config, 'cost', 1);
    }
    async fetchSpotTickers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchSpotTickers() is not supported yet');
    }
    async fetchContractTickers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchContractTickers() is not supported yet');
    }
    async fetchOrderBooks(symbols = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrderBooks() is not supported yet');
    }
    async unWatchTickers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchTickers() is not supported yet');
    }
    async unWatchFundingRate(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' unWatchFundingRate() is not supported yet');
    }
    async createTwapOrder(symbol, side, amount, duration, params = {}) {
        throw new errors.NotSupported(this.id + ' createTwapOrder() is not supported yet');
    }
    async createConvertTrade(id, fromCode, toCode, amount = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' createConvertTrade() is not supported yet');
    }
    async fetchConvertTrade(id, code = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchConvertTrade() is not supported yet');
    }
    async fetchConvertTradeHistory(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchConvertTradeHistory() is not supported yet');
    }
    async fetchPositionMode(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositionMode() is not supported yet');
    }
    async fetchADLRank(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchADLRank() is not supported yet');
    }
    async fetchPositionsADLRank(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositionsADLRank() is not supported yet');
    }
    async fetchPositionADLRank(symbol, params = {}) {
        if (this.has['fetchPositionsADLRank'] !== undefined && this.has['fetchPositionsADLRank'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            const ranks = await this.fetchPositionsADLRank([symbolResolved], params);
            const rank = this.safeDict(ranks, 0);
            if (rank === undefined) {
                throw new errors.NullResponse(this.id + ' fetchPositionsADLRank() could not find a rank for ' + symbolResolved);
            }
            else {
                return rank;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchPositionsADLRank() is not supported yet');
        }
    }
    setTakeProfitAndStopLossParams(symbol, type, side, amount, price = undefined, takeProfit = undefined, stopLoss = undefined, params = {}) {
        if ((takeProfit === undefined) && (stopLoss === undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' createOrderWithTakeProfitAndStopLoss() requires either a takeProfit or stopLoss argument');
        }
        const takeProfitType = this.safeString(params, 'takeProfitType');
        const takeProfitPriceType = this.safeString(params, 'takeProfitPriceType');
        const takeProfitLimitPrice = this.safeString(params, 'takeProfitLimitPrice');
        const takeProfitAmount = this.safeString(params, 'takeProfitAmount');
        const stopLossType = this.safeString(params, 'stopLossType');
        const stopLossPriceType = this.safeString(params, 'stopLossPriceType');
        const stopLossLimitPrice = this.safeString(params, 'stopLossLimitPrice');
        const stopLossAmount = this.safeString(params, 'stopLossAmount');
        if (takeProfit !== undefined) {
            const takeProfitRequest = {
                'triggerPrice': takeProfit,
            };
            if (takeProfitType !== undefined) {
                takeProfitRequest['type'] = takeProfitType;
            }
            if (takeProfitPriceType !== undefined) {
                takeProfitRequest['priceType'] = takeProfitPriceType;
            }
            if (takeProfitLimitPrice !== undefined) {
                takeProfitRequest['price'] = this.parseToNumeric(takeProfitLimitPrice);
            }
            if (takeProfitAmount !== undefined) {
                takeProfitRequest['amount'] = this.parseToNumeric(takeProfitAmount);
            }
            params['takeProfit'] = takeProfitRequest;
        }
        if (stopLoss !== undefined) {
            const stopLossRequest = {
                'triggerPrice': stopLoss,
            };
            if (stopLossType !== undefined) {
                stopLossRequest['type'] = stopLossType;
            }
            if (stopLossPriceType !== undefined) {
                stopLossRequest['priceType'] = stopLossPriceType;
            }
            if (stopLossLimitPrice !== undefined) {
                stopLossRequest['price'] = this.parseToNumeric(stopLossLimitPrice);
            }
            if (stopLossAmount !== undefined) {
                stopLossRequest['amount'] = this.parseToNumeric(stopLossAmount);
            }
            params['stopLoss'] = stopLossRequest;
        }
        const paramsOmitted = this.omit(params, ['takeProfitType', 'takeProfitPriceType', 'takeProfitLimitPrice', 'takeProfitAmount', 'stopLossType', 'stopLossPriceType', 'stopLossLimitPrice', 'stopLossAmount']);
        return paramsOmitted;
    }
    async createSpotOrders(orders, params = {}) {
        throw new errors.NotSupported(this.id + ' createSpotOrders() is not supported yet');
    }
    async createContractOrders(orders, params = {}) {
        throw new errors.NotSupported(this.id + ' createContractOrders() is not supported yet');
    }
    async cancelSpotOrder(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelSpotOrder() is not supported yet');
    }
    async cancelContractOrder(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelContractOrder() is not supported yet');
    }
    async cancelAllSpotOrders(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelAllSpotOrders() is not supported yet');
    }
    async cancelAllContractOrders(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelAllContractOrders() is not supported yet');
    }
    async cancelAllOrdersAfter(timeout, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelAllOrdersAfter() is not supported yet');
    }
    async cancelOrdersForSymbols(orders, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelOrdersForSymbols() is not supported yet');
    }
    async fetchMyLiquidations(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchMyLiquidations() is not supported yet');
    }
    async fetchLiquidations(symbol, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLiquidations() is not supported yet');
    }
    async fetchGreeks(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchGreeks() is not supported yet');
    }
    async fetchAllGreeks(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchAllGreeks() is not supported yet');
    }
    async fetchOptionChain(code, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOptionChain() is not supported yet');
    }
    async fetchOption(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOption() is not supported yet');
    }
    async fetchConvertQuote(fromCode, toCode, amount = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchConvertQuote() is not supported yet');
    }
    async fetchDepositsWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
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
        throw new errors.NotSupported(this.id + ' fetchDepositsWithdrawals() is not supported yet');
    }
    async fetchDeposits(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchDeposits() is not supported yet');
    }
    async fetchWithdrawals(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchWithdrawals() is not supported yet');
    }
    async fetchDepositsWs(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchDepositsWs() is not supported yet');
    }
    async fetchWithdrawalsWs(code = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchWithdrawalsWs() is not supported yet');
    }
    async fetchFundingRateHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchFundingRateHistory() is not supported yet');
    }
    async fetchFundingHistory(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchFundingHistory() is not supported yet');
    }
    parseLastPrice(price, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseLastPrice() is not supported yet');
    }
    async fetchDepositAddress(code, params = {}) {
        if (this.has['fetchDepositAddresses'] !== undefined && this.has['fetchDepositAddresses'] !== false) {
            const depositAddressesList = await this.fetchDepositAddresses([code], params);
            const depositAddresses = this.indexBy(depositAddressesList, 'currency');
            if (this.safeDict(depositAddresses, code) === undefined) {
                throw new errors.InvalidAddress(this.id + ' fetchDepositAddress() could not find a deposit address for ' + code + ', make sure you have created a corresponding deposit address in your wallet on the exchange website');
            }
            return this.safeDict(depositAddresses, code);
        }
        else if (this.has['fetchDepositAddressesByNetwork'] !== undefined && this.has['fetchDepositAddressesByNetwork'] !== false) {
            const network = this.safeString(params, 'network');
            const paramsOmitted = this.omit(params, 'network');
            const addressStructures = await this.fetchDepositAddressesByNetwork(code, paramsOmitted);
            if (network !== undefined) {
                return this.safeDict(addressStructures, network);
            }
            else {
                const keys = Object.keys(addressStructures);
                const key = keys[0];
                return this.safeDict(addressStructures, key);
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchDepositAddress() is not supported yet');
        }
    }
    async fetchContractDepositAddress(code, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchContractDepositAddress() is not supported yet');
    }
    account() {
        return {
            'free': undefined,
            'used': undefined,
            'total': undefined,
        };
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
    mergeBalanceAccount(result, code, account) {
        if (!(code in result)) {
            result[code] = account;
            return result;
        }
        const fields = ['free', 'used', 'total', 'debt'];
        const merged = {};
        for (let i = 0; i < fields.length; i++) {
            const field = fields[i];
            const current = this.safeString(result[code], field);
            const incoming = this.safeString(account, field);
            if (current === undefined) {
                merged[field] = incoming;
            }
            else if (incoming !== undefined) {
                merged[field] = Precise["default"].stringAdd(current, incoming);
            }
        }
        const mergedAccount = this.extend(result[code], merged);
        result[code] = mergedAccount;
        return result;
    }
    commonCurrencyCode(code) {
        if (!this.substituteCommonCurrencyCodes) {
            return code;
        }
        return this.safeString(this.commonCurrencies, code, code);
    }
    currency(code) {
        if (code === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' currency() requires a code argument');
        }
        const keys = Object.keys(this.currencies);
        const numCurrencies = keys.length;
        if (numCurrencies === 0) {
            throw new errors.ExchangeError(this.id + ' currencies not loaded');
        }
        const currencies = this.currencies;
        const currenciesById = this.currencies_by_id;
        if (code in currencies) {
            return currencies[code];
        }
        else if ((currenciesById !== undefined) && (code in currenciesById)) {
            return currenciesById[code];
        }
        throw new errors.ExchangeError(this.id + ' does not have currency code ' + code);
    }
    market(symbol) {
        if (symbol === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' market() requires a symbol argument');
        }
        const markets = this.markets;
        if (markets === undefined) {
            throw new errors.ExchangeError(this.id + ' markets not loaded');
        }
        const marketsById = this.markets_by_id;
        if (symbol in markets) {
            return markets[symbol];
        }
        else if ((marketsById !== undefined) && (symbol in marketsById)) {
            const marketsList = marketsById[symbol];
            const defaultType = this.safeString2(this.options, 'defaultType', 'defaultSubType', 'spot');
            for (let i = 0; i < marketsList.length; i++) {
                const market = marketsList[i];
                if (this.safeBool(market, defaultType, false)) {
                    return market;
                }
            }
            return marketsList[0];
        }
        else if ((symbol.endsWith('-C')) || (symbol.endsWith('-P')) || (symbol.startsWith('C-')) || (symbol.startsWith('P-'))) {
            return this.createExpiredOptionMarket(symbol);
        }
        throw new errors.BadSymbol(this.id + ' does not have market symbol ' + symbol);
    }
    createExpiredOptionMarket(symbol) {
        throw new errors.NotSupported(this.id + ' createExpiredOptionMarket () is not supported yet');
    }
    isLeveragedCurrency(currencyCode, checkBaseCoin = false, existingCurrencies = undefined) {
        const leverageSuffixes = [
            '2L', '2S', '3L', '3S', '4L', '4S', '5L', '5S', // Leveraged Tokens (LT)
            'UP', 'DOWN', // exchange-specific (e.g. BLVT)
            'BULL', 'BEAR', // similar
        ];
        for (let i = 0; i < leverageSuffixes.length; i++) {
            const leverageSuffix = leverageSuffixes[i];
            const endsWithSuffix = currencyCode.endsWith(leverageSuffix);
            if (endsWithSuffix) {
                if (!checkBaseCoin) {
                    return true;
                }
                else {
                    // check if base currency is inside dict
                    const baseCurrencyCode = currencyCode.replace(leverageSuffix, '');
                    if ((existingCurrencies !== undefined) && (baseCurrencyCode in existingCurrencies)) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
    costToPrecision(symbol, cost) {
        if (cost === undefined) {
            return undefined;
        }
        const market = this.market(symbol);
        return this.decimalToPrecision(cost, TRUNCATE, this.safeString2(market['precision'], 'cost', 'price'), this.precisionMode, this.paddingMode);
    }
    priceToPrecision(symbol, price) {
        if (price === undefined) {
            return undefined;
        }
        const market = this.market(symbol);
        const marketSymbol = market['symbol'];
        const precision = this.safeDict(market, 'precision', {});
        const result = this.decimalToPrecision(price, ROUND, precision['price'], this.precisionMode, this.paddingMode);
        if (result === '0') {
            const pricePrecision = this.numberToString(precision['price']);
            if (pricePrecision === undefined) {
                throw new errors.BadSymbol(this.id + ' priceToPrecision() market ' + marketSymbol + ' has no price precision');
            }
            throw new errors.InvalidOrder(this.id + ' price of ' + marketSymbol + ' must be greater than minimum price precision of ' + pricePrecision);
        }
        return result;
    }
    amountToPrecision(symbol, amount) {
        if (amount === undefined) {
            return undefined;
        }
        const market = this.market(symbol);
        const marketSymbol = market['symbol'];
        const precision = this.safeDict(market, 'precision', {});
        const result = this.decimalToPrecision(amount, TRUNCATE, precision['amount'], this.precisionMode, this.paddingMode);
        if (result === '0') {
            const amountPrecision = this.numberToString(precision['amount']);
            if (amountPrecision === undefined) {
                throw new errors.BadSymbol(this.id + ' amountToPrecision() market ' + marketSymbol + ' has no amount precision');
            }
            throw new errors.InvalidOrder(this.id + ' amount of ' + marketSymbol + ' must be greater than minimum amount precision of ' + amountPrecision);
        }
        return result;
    }
    feeToPrecision(symbol, fee) {
        if (fee === undefined) {
            return undefined;
        }
        const market = this.market(symbol);
        const precision = this.safeDict(market, 'precision', {});
        return this.decimalToPrecision(fee, ROUND, precision['price'], this.precisionMode, this.paddingMode);
    }
    currencyToPrecision(code, fee, networkCode = undefined) {
        if (code === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' currencyToPrecision() requires a code argument');
        }
        const currency = this.currencies[code];
        let precision = this.safeValue(currency, 'precision');
        if (networkCode !== undefined) {
            const networks = this.safeDict(currency, 'networks', {});
            const networkItem = this.safeDict(networks, networkCode, {});
            precision = this.safeValue(networkItem, 'precision', precision);
        }
        if (precision === undefined) {
            return this.forceString(fee);
        }
        else {
            const roundingMode = this.safeInteger(this.options, 'currencyToPrecisionRoundingMode', ROUND);
            return this.decimalToPrecision(fee, roundingMode, precision, this.precisionMode, this.paddingMode);
        }
    }
    forceString(value) {
        if (typeof value !== 'string') {
            return this.numberToString(value);
        }
        return value;
    }
    isTickPrecision() {
        return this.precisionMode === TICK_SIZE;
    }
    isSignificantPrecision() {
        return this.precisionMode === SIGNIFICANT_DIGITS;
    }
    safeNumber(obj, key, defaultNumber = undefined) {
        const value = this.safeString(obj, key);
        return this.parseNumber(value, defaultNumber);
    }
    safeNumberN(obj, arr, defaultNumber = undefined) {
        const value = this.safeStringN(obj, arr);
        return this.parseNumber(value, defaultNumber);
    }
    parsePrecision(precision) {
        /**
         * @ignore
         * @method
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (precision === undefined) {
            return undefined;
        }
        const precisionNumber = parseInt(precision);
        if (precisionNumber === undefined) {
            return undefined;
        }
        if (precisionNumber === 0) {
            return '1';
        }
        if (precisionNumber > 0) {
            let parsedPrecision = '0.';
            for (let i = 0; i < precisionNumber - 1; i++) {
                parsedPrecision = parsedPrecision + '0';
            }
            return parsedPrecision + '1';
        }
        else {
            let parsedPrecision = '1';
            for (let i = 0; i < -1 - precisionNumber; i++) {
                parsedPrecision = parsedPrecision + '0';
            }
            return parsedPrecision + '0';
        }
    }
    integerPrecisionToAmount(precision) {
        /**
         * @ignore
         * @method
         * @description handles positive & negative numbers too. parsePrecision() does not handle negative numbers, but this method handles
         * @param {string} precision The number of digits to the right of the decimal
         * @returns {string} a string number equal to 1e-precision
         */
        if (precision === undefined) {
            return undefined;
        }
        if (Precise["default"].stringGe(precision, '0')) {
            return this.parsePrecision(precision);
        }
        else {
            const positivePrecisionString = Precise["default"].stringAbs(precision);
            if (positivePrecisionString === undefined) {
                return undefined;
            }
            const positivePrecision = parseInt(positivePrecisionString);
            if (positivePrecision === undefined) {
                return undefined;
            }
            let parsedPrecision = '1';
            for (let i = 0; i < positivePrecision - 1; i++) {
                parsedPrecision = parsedPrecision + '0';
            }
            return parsedPrecision + '0';
        }
    }
    async loadTimeDifference(params = {}) {
        const serverTime = await this.fetchTime(params);
        const after = this.milliseconds();
        if (serverTime === undefined) {
            throw new errors.ExchangeError(this.id + ' loadTimeDifference() missing serverTime');
        }
        this.options['timeDifference'] = after - serverTime;
        return this.parseToInt(this.options['timeDifference']);
    }
    implodeHostname(url) {
        return this.implodeParams(url, { 'hostname': this.hostname });
    }
    async fetchMarketLeverageTiers(symbol, params = {}) {
        if (this.has['fetchLeverageTiers'] !== undefined && this.has['fetchLeverageTiers'] !== false) {
            const market = this.market(symbol);
            if (!market['contract']) {
                throw new errors.BadSymbol(this.id + ' fetchMarketLeverageTiers() supports contract markets only');
            }
            const tiers = await this.fetchLeverageTiers([symbol]);
            const marketTiers = this.safeList(tiers, symbol);
            return marketTiers;
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchMarketLeverageTiers() is not supported yet');
        }
    }
    async createSubAccount(name, params = {}) {
        throw new errors.NotSupported(this.id + ' createSubAccount() is not supported yet');
    }
    safeCurrencyCode(currencyId, currency = undefined) {
        // Code-only lookups do not need a full currency structure on a cache miss.
        if (currencyId === undefined) {
            return this.safeString(currency, 'code');
        }
        if (this.currencies_by_id !== undefined) {
            const cached = this.safeDict(this.currencies_by_id, currencyId);
            if (cached !== undefined) {
                return this.safeString(cached, 'code');
            }
        }
        const code = this.commonCurrencyCode(currencyId.toUpperCase());
        return (code === '') ? undefined : code;
    }
    filterBySymbolSinceLimit(array, symbol = undefined, since = undefined, limit = undefined, tail = false) {
        return this.filterByValueSinceLimit(array, 'symbol', symbol, since, limit, 'timestamp', tail);
    }
    filterByCurrencySinceLimit(array, code = undefined, since = undefined, limit = undefined, tail = false) {
        return this.filterByValueSinceLimit(array, 'currency', code, since, limit, 'timestamp', tail);
    }
    filterBySymbolsSinceLimit(array, symbols = undefined, since = undefined, limit = undefined, tail = false) {
        const result = this.filterByArray(array, 'symbol', symbols, false);
        return this.filterBySinceLimit(result, since, limit, 'timestamp', tail);
    }
    parseLastPrices(pricesData, symbols = undefined, params = {}) {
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
        if (Array.isArray(pricesData)) {
            return this.parseLastPricesList(pricesData, symbols, params);
        }
        return this.parseLastPricesDict(pricesData, symbols, params);
    }
    parseLastPricesList(pricesData, symbols = undefined, params = {}) {
        const results = [];
        for (let i = 0; i < pricesData.length; i++) {
            results.push(this.extend(this.parseLastPrice(this.extend({}, pricesData[i])), params));
        }
        return this.indexBy(this.filterByArray(results, 'symbol', this.marketSymbols(symbols), false), 'symbol');
    }
    parseLastPricesDict(pricesData, symbols = undefined, params = {}) {
        const results = [];
        const pricesDict = this.extend({}, pricesData);
        const marketIds = Object.keys(pricesDict);
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const market = this.safeMarket(marketId);
            results.push(this.extend(this.parseLastPrice(this.extend({}, pricesDict[marketId]), market), params));
        }
        return this.indexBy(this.filterByArray(results, 'symbol', this.marketSymbols(symbols), false), 'symbol');
    }
    parseTickers(tickers, symbols = undefined, params = {}) {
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
        if (Array.isArray(tickers)) {
            return this.parseTickersList(tickers, symbols, params);
        }
        return this.parseTickersDict(tickers, symbols, params);
    }
    parseTickersList(tickers, symbols = undefined, params = {}) {
        const results = [];
        const tickersArray = this.toArray(tickers);
        for (let i = 0; i < tickersArray.length; i++) {
            const ticker = this.extend(this.parseTicker(this.safeDict(tickersArray, i, {})), params);
            results.push(ticker);
        }
        return this.filterByArrayTickers(results, 'symbol', this.marketSymbols(symbols));
    }
    parseTickersDict(tickers, symbols = undefined, params = {}) {
        const results = [];
        const tickersDict = this.extend({}, tickers);
        const marketIds = Object.keys(tickersDict);
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const market = this.safeMarket(marketId);
            const rawTicker = this.safeDict(tickersDict, marketId, {});
            const ticker = this.extend(this.parseTicker(rawTicker, market), params);
            results.push(ticker);
        }
        return this.filterByArrayTickers(results, 'symbol', this.marketSymbols(symbols));
    }
    parseDepositAddresses(addresses, codes = undefined, indexed = true, params = {}) {
        let result = [];
        for (let i = 0; i < addresses.length; i++) {
            const address = this.extend(this.parseDepositAddress(this.safeDict(addresses, i, {})), params);
            if ((codes === undefined) || (this.inArray(this.safeString(address, 'currency'), codes))) {
                result.push(address);
            }
        }
        if (indexed) {
            result = this.toArray(this.filterByArray(result, 'currency', undefined, indexed));
        }
        return result;
    }
    parseBorrowInterests(response, market = undefined) {
        const interests = [];
        for (let i = 0; i < response.length; i++) {
            const row = this.safeDict(response, i, {});
            interests.push(this.parseBorrowInterest(row, market));
        }
        return interests;
    }
    parseBorrowRate(info, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseBorrowRate() is not supported yet');
    }
    parseBorrowRateHistory(response, code, since, limit) {
        const result = [];
        for (let i = 0; i < response.length; i++) {
            result.push(this.parseBorrowRate(this.safeDict(response, i)));
        }
        const sorted = this.sortBy(result, 'timestamp');
        return this.filterByCurrencySinceLimit(sorted, code, since, limit);
    }
    parseIsolatedBorrowRates(info) {
        const result = {};
        for (let i = 0; i < info.length; i++) {
            const item = this.safeDict(info, i, {});
            const borrowRate = this.parseIsolatedBorrowRate(item);
            const symbol = this.safeString(borrowRate, 'symbol');
            result[symbol] = borrowRate;
        }
        return result;
    }
    parseFundingRateHistories(response, market = undefined, since = undefined, limit = undefined) {
        const rates = [];
        for (let i = 0; i < response.length; i++) {
            rates.push(this.parseFundingRateHistory(response[i], market));
        }
        const sorted = this.sortBy(rates, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit);
    }
    safeSymbol(marketId, market = undefined, delimiter = undefined, marketType = undefined) {
        const marketResolved = this.safeMarket(marketId, market, delimiter, marketType);
        return marketResolved['symbol'];
    }
    parseFundingRate(contract, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseFundingRate() is not supported yet');
    }
    parseFundingRates(response, symbols = undefined) {
        const fundingRates = {};
        for (let i = 0; i < response.length; i++) {
            const parsed = this.parseFundingRate(this.safeDict(response, i, {}));
            const symbol = parsed['symbol'];
            if (symbol !== undefined) {
                fundingRates[symbol] = parsed;
            }
        }
        return this.indexBy(this.filterByArray(fundingRates, 'symbol', symbols, false), 'symbol');
    }
    parseLongShortRatio(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseLongShortRatio() is not supported yet');
    }
    parseLongShortRatioHistory(response, market = undefined, since = undefined, limit = undefined) {
        const rates = [];
        for (let i = 0; i < response.length; i++) {
            rates.push(this.parseLongShortRatio(this.extend({}, response[i]), market));
        }
        const sorted = this.sortBy(rates, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit);
    }
    handleTriggerPricesAndParams(symbol, params, omitParams = true) {
        //
        const triggerPrice = this.safeNumber2(params, 'triggerPrice', 'stopPrice');
        let triggerPriceStr = undefined;
        const stopLossPrice = this.safeNumber(params, 'stopLossPrice');
        let stopLossPriceStr = undefined;
        const takeProfitPrice = this.safeNumber(params, 'takeProfitPrice');
        let takeProfitPriceStr = undefined;
        //
        const keysToOmit = [];
        if (triggerPrice !== undefined) {
            if (omitParams) {
                keysToOmit.push('triggerPrice');
                keysToOmit.push('stopPrice');
            }
            triggerPriceStr = this.priceToPrecision(symbol, triggerPrice);
        }
        if (stopLossPrice !== undefined) {
            if (omitParams) {
                keysToOmit.push('stopLossPrice');
            }
            stopLossPriceStr = this.priceToPrecision(symbol, stopLossPrice);
        }
        if (takeProfitPrice !== undefined) {
            if (omitParams) {
                keysToOmit.push('takeProfitPrice');
            }
            takeProfitPriceStr = this.priceToPrecision(symbol, takeProfitPrice);
        }
        const keysToOmitLength = keysToOmit.length;
        const paramsOmitted = (keysToOmitLength > 0) ? this.omit(params, keysToOmit) : params;
        return [triggerPriceStr, stopLossPriceStr, takeProfitPriceStr, paramsOmitted];
    }
    handleTriggerDirectionAndParams(params, exchangeSpecificKey = undefined, allowEmpty = false) {
        /**
         * @ignore
         * @method
         * @returns {[string, object]} the trigger-direction value and omited params
         */
        let triggerDirection = this.safeString(params, 'triggerDirection');
        const exchangeSpecificDefined = (exchangeSpecificKey !== undefined) && (exchangeSpecificKey in params);
        const paramsOmitted = (triggerDirection !== undefined) ? this.omit(params, 'triggerDirection') : params;
        // throw exception if:
        // A) if provided value is not unified (support old "up/down" strings too)
        // B) if exchange specific "trigger direction key" (eg. "stopPriceSide") was not provided
        if (!this.inArray(triggerDirection, ['ascending', 'descending', 'up', 'down', 'above', 'below']) && !exchangeSpecificDefined && !allowEmpty) {
            throw new errors.ArgumentsRequired(this.id + ' createOrder() : trigger orders require params["triggerDirection"] to be either "ascending" or "descending"');
        }
        // if old format was provided, overwrite to new
        if (triggerDirection === 'up' || triggerDirection === 'above') {
            triggerDirection = 'ascending';
        }
        else if (triggerDirection === 'down' || triggerDirection === 'below') {
            triggerDirection = 'descending';
        }
        return [triggerDirection, paramsOmitted];
    }
    handleTriggerAndParams(params) {
        const isTrigger = this.safeBool2(params, 'trigger', 'stop');
        const paramsOmitted = (isTrigger === true) ? this.omit(params, ['trigger', 'stop']) : params;
        return [isTrigger, paramsOmitted];
    }
    isTriggerOrder(params) {
        // for backwards compatibility
        return this.handleTriggerAndParams(params);
    }
    isPostOnly(isMarketOrder, exchangeSpecificParam, params = {}) {
        /**
         * @ignore
         * @method
         * @param {string} type Order type
         * @param {boolean} exchangeSpecificParam exchange specific postOnly
         * @param {object} [params] exchange specific params
         * @returns {boolean} true if a post only order, false otherwise
         */
        const timeInForce = this.safeStringUpper(params, 'timeInForce');
        // we assume timeInForce is uppercase from safeStringUpper (params, 'timeInForce')
        const ioc = timeInForce === 'IOC';
        const fok = timeInForce === 'FOK';
        const timeInForcePostOnly = timeInForce === 'PO';
        const postOnly = this.safeBool2(params, 'postOnly', 'post_only', false) || timeInForcePostOnly || exchangeSpecificParam;
        if (postOnly) {
            if (ioc || fok) {
                throw new errors.InvalidOrder(this.id + ' postOnly orders cannot have timeInForce equal to ' + timeInForce);
            }
            else if (isMarketOrder) {
                throw new errors.InvalidOrder(this.id + ' market orders cannot be postOnly');
            }
            else {
                return true;
            }
        }
        else {
            return false;
        }
    }
    handlePostOnly(isMarketOrder, exchangeSpecificPostOnlyOption, params = {}) {
        /**
         * @ignore
         * @method
         * @param {string} type Order type
         * @param {boolean} exchangeSpecificBoolean exchange specific postOnly
         * @param {object} [params] exchange specific params
         * @returns {Array}
         */
        const timeInForce = this.safeStringUpper(params, 'timeInForce');
        const ioc = timeInForce === 'IOC';
        const fok = timeInForce === 'FOK';
        const po = timeInForce === 'PO';
        const postOnly = this.safeBool(params, 'postOnly', false) || po || exchangeSpecificPostOnlyOption;
        if (postOnly) {
            if (ioc || fok) {
                throw new errors.InvalidOrder(this.id + ' postOnly orders cannot have timeInForce equal to ' + timeInForce);
            }
            else if (isMarketOrder) {
                throw new errors.InvalidOrder(this.id + ' market orders cannot be postOnly');
            }
            else {
                let keysToOmit = [];
                if (po) {
                    keysToOmit = ['timeInForce', 'postOnly'];
                }
                else {
                    keysToOmit = ['postOnly'];
                }
                const paramsOmitted = this.omit(params, keysToOmit);
                return [true, paramsOmitted];
            }
        }
        return [false, params];
    }
    async fetchLastPrices(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchLastPrices() is not supported yet');
    }
    async fetchTradingFees(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTradingFees() is not supported yet');
    }
    async fetchTradingFeesWs(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTradingFeesWs() is not supported yet');
    }
    async fetchConvertCurrencies(params = {}) {
        throw new errors.NotSupported(this.id + ' fetchConvertCurrencies() is not supported yet');
    }
    parseOpenInterest(interest, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseOpenInterest () is not supported yet');
    }
    parseOpenInterests(response, symbols = undefined) {
        const result = {};
        for (let i = 0; i < response.length; i++) {
            const parsed = this.parseOpenInterest(response[i]);
            const symbol = this.safeString(parsed, 'symbol');
            if (symbol !== undefined) {
                result[symbol] = parsed;
            }
        }
        return this.indexBy(this.filterByArray(result, 'symbol', symbols, false), 'symbol');
    }
    parseOpenInterestsHistory(response, market = undefined, since = undefined, limit = undefined) {
        const interests = [];
        for (let i = 0; i < response.length; i++) {
            interests.push(this.parseOpenInterest(response[i], market));
        }
        const sorted = this.sortBy(interests, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit);
    }
    async fetchFundingRate(symbol, params = {}) {
        if (this.has['fetchFundingRates'] !== undefined && this.has['fetchFundingRates'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            if (!market['contract']) {
                throw new errors.BadSymbol(this.id + ' fetchFundingRate() supports contract markets only');
            }
            const rates = await this.fetchFundingRates([symbolResolved], params);
            const rate = this.safeDict(rates, symbolResolved);
            if (rate === undefined) {
                throw new errors.NullResponse(this.id + ' fetchFundingRate () returned no data for ' + symbolResolved);
            }
            else {
                return rate;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchFundingRate () is not supported yet');
        }
    }
    async fetchFundingInterval(symbol, params = {}) {
        if (this.has['fetchFundingIntervals'] !== undefined && this.has['fetchFundingIntervals'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            if (!market['contract']) {
                throw new errors.BadSymbol(this.id + ' fetchFundingInterval() supports contract markets only');
            }
            const rates = await this.fetchFundingIntervals([symbolResolved], params);
            const rate = this.safeDict(rates, symbolResolved);
            if (rate === undefined) {
                throw new errors.NullResponse(this.id + ' fetchFundingInterval() returned no data for ' + symbolResolved);
            }
            else {
                return rate;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchFundingInterval() is not supported yet');
        }
    }
    async fetchMarkOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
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
        if (this.has['fetchMarkOHLCV'] !== undefined && this.has['fetchMarkOHLCV'] !== false) {
            const request = {
                'price': 'mark',
            };
            return await this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, params));
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchMarkOHLCV () is not supported yet');
        }
    }
    async fetchIndexOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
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
        if (this.has['fetchIndexOHLCV'] !== undefined && this.has['fetchIndexOHLCV'] !== false) {
            const request = {
                'price': 'index',
            };
            return await this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, params));
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchIndexOHLCV () is not supported yet');
        }
    }
    async fetchPremiumIndexOHLCV(symbol, timeframe = '1m', since = undefined, limit = undefined, params = {}) {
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
        if (this.has['fetchPremiumIndexOHLCV'] !== undefined && this.has['fetchPremiumIndexOHLCV'] !== false) {
            const request = {
                'price': 'premiumIndex',
            };
            return await this.fetchOHLCV(symbol, timeframe, since, limit, this.extend(request, params));
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchPremiumIndexOHLCV () is not supported yet');
        }
    }
    handleTimeInForce(params = {}) {
        /**
         * @ignore
         * @method
         * Must add timeInForce to this.options to use this method
         * @returns {string} returns the exchange specific value for timeInForce
         */
        const timeInForce = this.safeStringUpper(params, 'timeInForce'); // supported values GTC, IOC, PO
        if (timeInForce !== undefined) {
            const exchangeValue = this.safeString(this.options['timeInForce'], timeInForce);
            if (exchangeValue === undefined) {
                throw new errors.ExchangeError(this.id + ' does not support timeInForce "' + timeInForce + '"');
            }
            return exchangeValue;
        }
        return undefined;
    }
    convertTypeToAccount(account) {
        /**
         * @ignore
         * @method
         * Must add accountsByType to this.options to use this method
         * @param {string} account key for account name in this.options['accountsByType']
         * @returns the exchange specific account name or the isolated margin id for transfers
         */
        const accountsByType = this.safeDict(this.options, 'accountsByType', {});
        const lowercaseAccount = account.toLowerCase();
        if (lowercaseAccount in accountsByType) {
            return this.safeString(accountsByType, lowercaseAccount, account);
        }
        const markets = this.markets;
        const marketsById = this.markets_by_id;
        if (((markets !== undefined) && (account in markets)) || ((marketsById !== undefined) && (account in marketsById))) {
            const market = this.market(account);
            return this.safeString(market, 'id', account);
        }
        else {
            return account;
        }
    }
    checkRequiredArgument(methodName, argument, argumentName, options = []) {
        /**
         * @ignore
         * @method
         * @param {string} methodName the name of the method that the argument is being checked for
         * @param {string} argument the argument's actual value provided
         * @param {string} argumentName the name of the argument being checked (for logging purposes)
         * @param {string[]} options a list of options that the argument can be
         * @returns {undefined}
         */
        const optionsLength = options.length;
        if ((argument === undefined) || ((optionsLength > 0) && (!(this.inArray(argument, options))))) {
            const messageOptions = options.join(', ');
            let message = this.id + ' ' + methodName + '() requires a ' + argumentName + ' argument';
            if (messageOptions !== '') {
                message += ', one of ' + '(' + messageOptions + ')';
            }
            throw new errors.ArgumentsRequired(message);
        }
    }
    checkRequiredMarginArgument(methodName, symbol, marginMode) {
        /**
         * @ignore
         * @method
         * @param {string} symbol unified symbol of the market
         * @param {string} methodName name of the method that requires a symbol
         * @param {string} marginMode is either 'isolated' or 'cross'
         */
        if ((marginMode === 'isolated') && (symbol === undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' ' + methodName + '() requires a symbol argument for isolated margin');
        }
        else if ((marginMode === 'cross') && (symbol !== undefined)) {
            throw new errors.ArgumentsRequired(this.id + ' ' + methodName + '() cannot have a symbol argument for cross margin');
        }
    }
    parseDepositWithdrawFees(response, codes = undefined, currencyIdKey = undefined) {
        /**
         * @ignore
         * @method
         * @param {object[]|object} response unparsed response from the exchange
         * @param {string[]|undefined} codes the unified currency codes to fetch transactions fees for, returns all currencies when undefined
         * @param {str} currencyIdKey *should only be undefined when response is a dictionary* the object key that corresponds to the currency id
         * @returns {object} objects with withdraw and deposit fees, indexed by currency codes
         */
        const depositWithdrawFees = {};
        if (Array.isArray(response)) {
            const feeRows = response;
            for (let i = 0; i < feeRows.length; i++) {
                const dictionary = feeRows[i];
                let currencyId = undefined;
                if (currencyIdKey !== undefined) {
                    currencyId = this.safeString(dictionary, currencyIdKey);
                }
                const currency = this.safeCurrency(currencyId);
                const code = this.safeString(currency, 'code');
                if ((codes === undefined) || (this.inArray(code, codes))) {
                    depositWithdrawFees[code] = this.parseDepositWithdrawFee(dictionary, currency);
                }
            }
            return depositWithdrawFees;
        }
        const dictResponse = this.extend({}, response);
        const keys = Object.keys(dictResponse);
        for (let i = 0; i < keys.length; i++) {
            const currencyId = keys[i];
            const currency = this.safeCurrency(currencyId);
            const code = this.safeString(currency, 'code');
            if ((codes === undefined) || (this.inArray(code, codes))) {
                depositWithdrawFees[code] = this.parseDepositWithdrawFee(dictResponse[currencyId], currency);
            }
        }
        return depositWithdrawFees;
    }
    parseDepositWithdrawFee(fee, currency = undefined) {
        throw new errors.NotSupported(this.id + ' parseDepositWithdrawFee() is not supported yet');
    }
    depositWithdrawFee(info) {
        return {
            'info': info,
            'withdraw': {
                'fee': undefined,
                'percentage': undefined,
            },
            'deposit': {
                'fee': undefined,
                'percentage': undefined,
            },
            'networks': {},
        };
    }
    assignDefaultDepositWithdrawFees(fee, currency = undefined) {
        /**
         * @ignore
         * @method
         * @description Takes a depositWithdrawFee structure and assigns the default values for withdraw and deposit
         * @param {object} fee A deposit withdraw fee structure
         * @param {object} currency A currency structure, the response from this.currency ()
         * @returns {object} A deposit withdraw fee structure
         */
        const feeDict = this.extend({}, fee);
        const feeNetworks = this.extend({}, feeDict['networks']);
        const networkKeys = Object.keys(feeNetworks);
        const numNetworks = networkKeys.length;
        const currencyCode = this.safeString(currency, 'code');
        for (let i = 0; i < numNetworks; i++) {
            const network = networkKeys[i];
            if ((numNetworks === 1) || (network === currencyCode)) {
                const networkFee = this.safeDict(feeNetworks, network, {});
                fee['withdraw'] = networkFee['withdraw'];
                fee['deposit'] = networkFee['deposit'];
            }
        }
        return fee;
    }
    parseIncome(info, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseIncome () is not supported yet');
    }
    parseIncomes(incomes, market = undefined, since = undefined, limit = undefined) {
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
        const result = [];
        for (let i = 0; i < incomes.length; i++) {
            result.push(this.parseIncome(this.extend({}, incomes[i]), market));
        }
        const sorted = this.sortBy(result, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit);
    }
    getMarketFromSymbols(symbols = undefined) {
        /**
         * @param {string[]|undefined} symbols list of unified symbols (first element selects the market)
         * @returns {MarketInterface|undefined} market structure for the first symbol, or undefined if symbols is undefined
         * Overloads: non-null `string[]` input yields `MarketInterface`; optional input yields `Market`.
         */
        if (symbols === undefined) {
            return undefined;
        }
        const firstMarket = this.safeString(symbols, 0);
        if (firstMarket === undefined) {
            // an empty symbols list must behave like an undefined one,
            // this.market (undefined) would throw an unreadable error
            return undefined;
        }
        const market = this.market(firstMarket);
        return market;
    }
    parseWsOHLCVs(ohlcvs, market = undefined, timeframe = '1m', since = undefined, limit = undefined) {
        const results = [];
        for (let i = 0; i < ohlcvs.length; i++) {
            results.push(this.parseWsOHLCV(ohlcvs[i], market));
        }
        return results;
    }
    async fetchTransactions(code = undefined, since = undefined, limit = undefined, params = {}) {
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
        if (this.has['fetchDepositsWithdrawals'] !== undefined && this.has['fetchDepositsWithdrawals'] !== false) {
            return await this.fetchDepositsWithdrawals(code, since, limit, params);
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchTransactions () is not supported yet');
        }
    }
    filterByArrayPositions(objects, key, values = undefined) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of positions
         */
        return this.toArray(this.filterByArray(objects, key, values, false));
    }
    filterByArrayTickers(objects, key, values = undefined) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a dictionary of tickers
         */
        return this.indexBy(this.filterByArray(objects, key, values, false), key);
    }
    filterByArrayADLRanks(objects, key, values = undefined) {
        /**
         * @ignore
         * @method
         * @description Typed wrapper for filterByArray that returns a list of ADL Ranks
         */
        return this.toArray(this.filterByArray(objects, key, values, false));
    }
    createOHLCVObject(symbol, timeframe, data) {
        const res = {};
        const inner = {};
        inner[timeframe] = data;
        res[symbol] = inner;
        return res;
    }
    handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest = undefined, params = {}) {
        // the option wins, then the argument, then 1000; the default goes through the integer reader so every port gets an integer
        const maxEntriesPerRequestDefault = (maxEntriesPerRequest === undefined) ? 1000 : maxEntriesPerRequest;
        const [maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest] = this.handleOptionIntegerAndParams(params, method, 'maxEntriesPerRequest', maxEntriesPerRequestDefault);
        return [maxEntriesPerRequestResolved, paramsMaxEntriesPerRequest];
    }
    async fetchPaginatedCallDynamic(method, symbol = undefined, since = undefined, limit = undefined, params = {}, maxEntriesPerRequest = undefined, removeRepeated = true) {
        const [maxCallsPaginationCalls, paramsPaginationCalls] = this.handleOptionIntegerAndParams(params, method, 'paginationCalls', 10);
        const [maxRetriesOption, paramsMaxRetries] = this.handleOptionIntegerAndParams(paramsPaginationCalls, method, 'maxRetries', 3);
        const [removeRepeatedOption, paramsRemoveRepeated] = this.handleOptionBoolAndParams(paramsMaxRetries, method, 'removeRepeated', removeRepeated);
        const [paginationDirection, paramsPaginationDirection] = this.handleOptionStringAndParams(paramsRemoveRepeated, method, 'paginationDirection', 'backward');
        let paginationTimestamp = undefined;
        let result = [];
        let errors$1 = 0;
        const until = this.safeIntegerN(paramsPaginationDirection, ['until', 'untill', 'till']); // do not omit it from params here
        const [maxEntriesPerRequestOption, paramsMaxEntriesPerRequest] = this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationDirection);
        if ((paginationDirection === 'forward')) {
            if (since === undefined) {
                throw new errors.ArgumentsRequired(this.id + ' pagination requires a since argument when paginationDirection set to forward');
            }
            paginationTimestamp = since;
        }
        let shouldBreak = false;
        for (let i = 0; i < maxCallsPaginationCalls; i++) {
            try {
                if (paginationDirection === 'backward') {
                    // do it backwards, starting from the last
                    // UNTIL filtering is required in order to work
                    if (paginationTimestamp !== undefined) {
                        paramsMaxEntriesPerRequest['until'] = paginationTimestamp - 1;
                    }
                    const response = await this[method](symbol, undefined, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);
                    const responseLength = response.length;
                    if (this.verbose) {
                        let backwardMessage = 'Dynamic pagination call ' + (i + 1).toString() + ' method ' + method + ' response length ' + responseLength.toString();
                        if (paginationTimestamp !== undefined) {
                            backwardMessage += ' timestamp ' + this.numberToString(paginationTimestamp);
                        }
                        this.log(backwardMessage);
                    }
                    if (responseLength === 0) {
                        shouldBreak = true;
                        break;
                    }
                    errors$1 = 0;
                    result = this.arrayConcat(result, response);
                    const firstElement = this.safeDict(response, 0);
                    paginationTimestamp = this.safeInteger2(firstElement, 'timestamp', 0);
                    if (paginationTimestamp === undefined) {
                        shouldBreak = true;
                        break;
                    }
                    if ((since !== undefined) && (paginationTimestamp <= since)) {
                        shouldBreak = true;
                        break;
                    }
                }
                else {
                    // do it forwards, starting from the since
                    const forwardResponse = await this[method](symbol, paginationTimestamp, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);
                    const responseLength = forwardResponse.length;
                    if (this.verbose) {
                        let forwardMessage = 'Dynamic pagination call ' + (i + 1).toString() + ' method ' + method + ' response length ' + responseLength.toString();
                        if (paginationTimestamp !== undefined) {
                            forwardMessage += ' timestamp ' + this.numberToString(paginationTimestamp);
                        }
                        this.log(forwardMessage);
                    }
                    if (responseLength === 0) {
                        shouldBreak = true;
                        break;
                    }
                    errors$1 = 0;
                    result = this.arrayConcat(result, forwardResponse);
                    const last = this.safeDict(forwardResponse, responseLength - 1);
                    const lastTimestamp = this.safeInteger(last, 'timestamp', 0);
                    if (lastTimestamp === undefined) {
                        shouldBreak = true;
                        break;
                    }
                    const nextPaginationTimestamp = lastTimestamp + 1;
                    paginationTimestamp = nextPaginationTimestamp;
                    if ((until !== undefined) && (nextPaginationTimestamp >= until)) {
                        shouldBreak = true;
                        break;
                    }
                }
            }
            catch (e) {
                errors$1 += 1;
                if (errors$1 > maxRetriesOption) {
                    throw e;
                }
            }
            if (shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        let uniqueResults = result;
        if (removeRepeatedOption) {
            uniqueResults = this.removeRepeatedElementsFromArray(result);
        }
        const key = (method === 'fetchOHLCV') ? 0 : 'timestamp';
        const sortedRes = this.sortBy(uniqueResults, key);
        return this.filterBySinceLimit(sortedRes, since, limit, key);
    }
    async safeDeterministicCall(method, symbol = undefined, since = undefined, limit = undefined, timeframe = undefined, params = {}) {
        const maxRetries = 3;
        const [maxRetriesOption, paramsMaxRetries] = this.handleOptionIntegerAndParams(params, method, 'maxRetries', maxRetries);
        let errors$1 = 0;
        while (errors$1 <= maxRetriesOption) {
            try {
                if ((timeframe !== undefined && timeframe !== '') && method !== 'fetchFundingRateHistory') {
                    return await this[method](symbol, timeframe, since, limit, paramsMaxRetries);
                }
                else {
                    return await this[method](symbol, since, limit, paramsMaxRetries);
                }
            }
            catch (e) {
                if (e instanceof errors.RateLimitExceeded) {
                    throw e; // if we are rate limited, we should not retry and fail fast
                }
                errors$1 += 1;
                if (errors$1 > maxRetriesOption) {
                    throw e;
                }
            }
        }
        return [];
    }
    async fetchPaginatedCallDeterministic(method, symbol = undefined, since = undefined, limit = undefined, timeframe = undefined, params = {}, maxEntriesPerRequest = undefined) {
        const maxCalls = 10;
        const [maxCallsPaginationCalls, paramsPaginationCalls] = this.handleOptionIntegerAndParams(params, method, 'paginationCalls', maxCalls);
        const maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        const [maxEntriesPerRequestOption, paramsMaxEntriesPerRequest] = this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsPaginationCalls);
        // paginationDirection is only relevant to fetchPaginatedCallDynamic/Cursor; deterministic
        // pagination always walks forward internally, so strip it here to avoid leaking an
        // unrecognized param into the underlying exchange request (e.g. binance -1104 errors)
        const paramsOmitted = this.omit(paramsMaxEntriesPerRequest, 'paginationDirection');
        const current = this.milliseconds();
        const tasks = [];
        const time = this.parseTimeframe(timeframe) * 1000;
        const maxEntriesPerRequestValue = this.requireValue(maxEntriesPerRequestOption, 'fetchPaginatedCallDeterministic() maxEntriesPerRequest is required');
        const step = time * this.parseToInt(maxEntriesPerRequestValue);
        const until = this.safeInteger2(paramsOmitted, 'until', 'till'); // do not omit it here
        let firstSince = current - (maxCallsLimit * step) - 1;
        if (since !== undefined) {
            if (until !== undefined) {
                // the recent-window floor below would jump past a fully-historical [ since, until ]
                // range and return an empty result - requiredCalls is validated against maxCalls
                // further down, so anchoring at since directly is safe here,
                // see https://github.com/ccxt/ccxt/issues/26252
                firstSince = since;
            }
            else {
                firstSince = Math.max(firstSince, since);
            }
        }
        else {
            firstSince = Math.max(firstSince, 1241440531000); // avoid timestamps older than 2009
        }
        if (until !== undefined) {
            if (since === undefined) {
                throw new errors.ArgumentsRequired(this.id + ' fetchPaginatedCallDeterministic() requires a since argument when until is set');
            }
            const requiredCalls = this.parseToInt(Math.ceil((until - since) / step));
            if (requiredCalls > maxCallsLimit) {
                throw new errors.BadRequest(this.id + ' the number of required calls is greater than the max number of calls allowed, either increase the paginationCalls or decrease the since-until gap. Current paginationCalls limit is ' + maxCallsLimit.toString() + ' required calls is ' + requiredCalls.toString());
            }
        }
        // Measure each page from the same clock reading, overlapping adjacent pages by one millisecond.
        const windowSize = current - firstSince;
        for (let i = 0; i < maxCallsLimit; i++) {
            const pageOffset = (i * (step - 1)) - windowSize;
            const currentSince = pageOffset + current;
            if ((until !== undefined) && (currentSince >= until)) {
                break;
            }
            if (currentSince >= current) {
                break;
            }
            tasks.push(this.safeDeterministicCall(method, symbol, currentSince, maxEntriesPerRequestValue, timeframe, paramsOmitted));
        }
        const results = await Promise.all(tasks);
        let result = [];
        for (let i = 0; i < results.length; i++) {
            result = this.arrayConcat(result, results[i]);
        }
        const uniqueResults = this.removeRepeatedElementsFromArray(result);
        const key = (method === 'fetchOHLCV') ? 0 : 'timestamp';
        return this.filterBySinceLimit(uniqueResults, since, limit, key);
    }
    // the 'symbol' slot is forwarded to `this[method]` untouched and is only compared against
    // undefined here, so fetchPositions/fetchPositionsHistory legitimately pass a symbol list
    async fetchPaginatedCallCursor(method, symbol = undefined, since = undefined, limit = undefined, params = {}, cursorReceived = undefined, cursorSent = undefined, cursorIncrement = undefined, maxEntriesPerRequest = undefined) {
        const maxCalls = 10;
        const [maxCallsPaginationCalls, paramsPaginationCalls] = this.handleOptionIntegerAndParams(params, method, 'paginationCalls', maxCalls);
        const maxRetries = 3;
        const [maxRetriesOption, paramsMaxRetries] = this.handleOptionIntegerAndParams(paramsPaginationCalls, method, 'maxRetries', maxRetries);
        const [maxEntriesPerRequestOption, paramsMaxEntriesPerRequest] = this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries);
        let cursorValue = undefined;
        let errors$1 = 0;
        let result = [];
        const timeframe = this.safeString(paramsMaxEntriesPerRequest, 'timeframe');
        const paramsOmitted = this.omit(paramsMaxEntriesPerRequest, 'timeframe'); // reading the timeframe from the method arguments to avoid changing the signature
        let shouldBreak = false;
        for (let i = 0; i < maxCallsPaginationCalls; i++) {
            try {
                if (cursorValue !== undefined) {
                    if (cursorIncrement !== undefined) {
                        cursorValue = this.sum(this.parseToInt(cursorValue), cursorIncrement);
                    }
                    paramsOmitted[cursorSent] = cursorValue;
                }
                let response = undefined;
                if (method === 'fetchAccounts') {
                    response = await this.fetchAccounts(paramsOmitted);
                }
                else if (method === 'getLeverageTiersPaginated' || method === 'fetchPositions') {
                    response = await this[method](symbol, paramsOmitted);
                }
                else if (method === 'fetchOpenInterestHistory') {
                    if (typeof symbol !== 'string') {
                        // fetchOpenInterestHistory takes a single symbol, never a list
                        throw new errors.ArgumentsRequired(this.id + ' fetchPaginatedCallCursor() requires a symbol argument');
                    }
                    if (timeframe === undefined) {
                        throw new errors.ArgumentsRequired(this.id + ' fetchPaginatedCallCursor() requires a timeframe argument');
                    }
                    response = await this[method](symbol, timeframe, since, maxEntriesPerRequestOption, paramsOmitted);
                }
                else {
                    response = await this[method](symbol, since, maxEntriesPerRequestOption, paramsOmitted);
                }
                errors$1 = 0;
                if (response === undefined) {
                    throw new errors.NullResponse(this.id + ' fetchPaginatedCallCursor() returned empty response');
                }
                const responseLength = response.length;
                if (this.verbose) {
                    const cursorString = this.safeString(paramsOmitted, cursorSent, '');
                    const cursorMessage = 'Cursor pagination call ' + (i + 1).toString() + ' method ' + method + ' response length ' + responseLength.toString() + ' cursor ' + cursorString;
                    this.log(cursorMessage);
                }
                if (responseLength === 0) {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
                const last = this.safeDict(response, responseLength - 1);
                // cursorValue = this.safeValue (last['info'], cursorReceived);
                cursorValue = undefined; // search for the cursor
                // guard instead of break: inside a try block go turns break into a panic that ends the whole iteration
                for (let j = 0; j < responseLength; j++) {
                    if (cursorValue === undefined) {
                        const index = responseLength - j - 1;
                        const entry = this.safeDict(response, index);
                        const info = this.safeDict(entry, 'info');
                        if (cursorReceived !== undefined) {
                            cursorValue = this.safeValue(info, cursorReceived);
                        }
                    }
                }
                if (cursorValue === undefined) {
                    shouldBreak = true;
                    break;
                }
                const lastTimestamp = this.safeInteger(last, 'timestamp');
                if (since === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' fetchPaginatedCallCursor() requires a since argument');
                }
                if (lastTimestamp !== undefined && lastTimestamp < since) {
                    shouldBreak = true;
                    break;
                }
            }
            catch (e) {
                errors$1 += 1;
                if (errors$1 > maxRetriesOption) {
                    throw e;
                }
            }
            if (shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        const sorted = this.sortCursorPaginatedResult(result);
        const key = (method === 'fetchOHLCV') ? 0 : 'timestamp';
        return this.filterBySinceLimit(sorted, since, limit, key);
    }
    async fetchPaginatedCallIncremental(method, symbol = undefined, since = undefined, limit = undefined, params = {}, pageKey = undefined, maxEntriesPerRequest = undefined) {
        const maxCalls = 10;
        const [maxCallsPaginationCalls, paramsPaginationCalls] = this.handleOptionIntegerAndParams(params, method, 'paginationCalls', maxCalls);
        const maxCallsLimit = this.parseToInt(maxCallsPaginationCalls);
        const maxRetries = 3;
        const [maxRetriesOption, paramsMaxRetries] = this.handleOptionIntegerAndParams(paramsPaginationCalls, method, 'maxRetries', maxRetries);
        const [maxEntriesPerRequestOption, paramsMaxEntriesPerRequest] = this.handleMaxEntriesPerRequestAndParams(method, maxEntriesPerRequest, paramsMaxRetries);
        let errors = 0;
        let result = [];
        let shouldBreak = false;
        for (let i = 0; i < maxCallsLimit; i++) {
            try {
                paramsMaxEntriesPerRequest[pageKey] = i + 1;
                const response = await this[method](symbol, since, maxEntriesPerRequestOption, paramsMaxEntriesPerRequest);
                errors = 0;
                const responseLength = response.length;
                if (this.verbose) {
                    const incrementalMessage = 'Incremental pagination call ' + (i + 1).toString() + ' method ' + method + ' response length ' + responseLength.toString();
                    this.log(incrementalMessage);
                }
                if (responseLength === 0) {
                    shouldBreak = true;
                    break;
                }
                result = this.arrayConcat(result, response);
            }
            catch (e) {
                errors += 1;
                if (errors > maxRetriesOption) {
                    throw e;
                }
            }
            if (shouldBreak) {
                break; // go turns a break inside try into a panic that only ends the iteration
            }
        }
        const key = (method === 'fetchOHLCV') ? 0 : 'timestamp';
        return this.filterBySinceLimit(this.sortCursorPaginatedResult(result), since, limit, key);
    }
    sortCursorPaginatedResult(result) {
        const first = this.safeDict(result, 0);
        if (first !== undefined) {
            if ('timestamp' in first) {
                return this.sortBy(result, 'timestamp', true);
            }
            if ('id' in first) {
                return this.sortBy(result, 'id', true);
            }
        }
        return result;
    }
    removeRepeatedElementsFromArray(input, fallbackToTimestamp = true) {
        const uniqueDic = {};
        const uniqueResult = [];
        for (let i = 0; i < input.length; i++) {
            const entry = input[i];
            let uniqValue = this.safeString(entry, 'id');
            if (fallbackToTimestamp) {
                uniqValue = this.safeStringN(entry, ['id', 'timestamp', 0]);
            }
            if (uniqValue !== undefined && !(uniqValue in uniqueDic)) {
                uniqueDic[uniqValue] = 1;
                uniqueResult.push(entry);
            }
        }
        const valuesLength = uniqueResult.length;
        if (valuesLength > 0) {
            return uniqueResult;
        }
        return input;
    }
    removeRepeatedTradesFromArray(input) {
        const uniqueResult = {};
        for (let i = 0; i < input.length; i++) {
            const entry = input[i];
            // safeString treats an empty id as missing, so '' marks an absent id
            let id = this.safeString(entry, 'id', '');
            if (id === '') {
                const price = this.safeString(entry, 'price', '');
                const amount = this.safeString(entry, 'amount', '');
                const timestamp = this.safeString(entry, 'timestamp');
                const side = this.safeString(entry, 'side', '');
                // unique trade identifier
                if (timestamp === undefined) {
                    throw new errors.ExchangeError(this.id + ' removeRepeatedTradesFromArray() missing timestamp');
                }
                // optional parts are empty when absent, separators keep positions distinct
                id = 't_' + timestamp.toString() + '_' + side + '_';
                id = id + (price + '_' + amount);
            }
            if (!(id in uniqueResult)) {
                uniqueResult[id] = entry;
            }
        }
        const values = Object.values(uniqueResult);
        return values;
    }
    removeKeysFromDict(dict, removeKeys) {
        const keys = Object.keys(dict);
        const newDict = {};
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (!this.inArray(key, removeKeys)) {
                newDict[key] = dict[key];
            }
        }
        return newDict;
    }
    handleUntilOption(key, request, params, multiplier = 1) {
        const until = this.safeInteger2(params, 'until', 'till');
        if (until !== undefined) {
            request[key] = this.parseToInt(until * multiplier);
        }
        const paramsOmitted = (until !== undefined) ? this.omit(params, ['until', 'till']) : params;
        return [request, paramsOmitted];
    }
    safeOpenInterest(interest, market = undefined) {
        let symbol = this.safeString(interest, 'symbol');
        if (symbol === undefined) {
            symbol = this.safeString(market, 'symbol');
        }
        return this.extend(interest, {
            'symbol': symbol,
            'baseVolume': this.safeNumber(interest, 'baseVolume'), // deprecated
            'quoteVolume': this.safeNumber(interest, 'quoteVolume'), // deprecated
            'openInterestAmount': this.safeNumber(interest, 'openInterestAmount'),
            'openInterestValue': this.safeNumber(interest, 'openInterestValue'),
            'timestamp': this.safeInteger(interest, 'timestamp'),
            'datetime': this.safeString(interest, 'datetime'),
            'info': this.safeValue(interest, 'info'),
        });
    }
    parseLiquidation(liquidation, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseLiquidation () is not supported yet');
    }
    parseLiquidations(liquidations, market = undefined, since = undefined, limit = undefined) {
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
        const result = [];
        for (let i = 0; i < liquidations.length; i++) {
            const parsed = this.parseLiquidation(liquidations[i], market);
            result.push(parsed);
        }
        const sorted = this.sortBy(result, 'timestamp');
        const symbol = this.safeString(market, 'symbol');
        return this.filterBySymbolSinceLimit(sorted, symbol, since, limit);
    }
    parseGreeks(greeks, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseGreeks () is not supported yet');
    }
    parseAllGreeks(greeks, symbols = undefined, params = {}) {
        //
        // the value of greeks is either a dict or a list
        //
        if (Array.isArray(greeks)) {
            return this.parseAllGreeksList(greeks, symbols, params);
        }
        return this.parseAllGreeksDict(greeks, symbols, params);
    }
    parseAllGreeksList(greeks, symbols = undefined, params = {}) {
        const results = [];
        const greeksArray = this.toArray(greeks);
        for (let i = 0; i < greeksArray.length; i++) {
            results.push(this.extend(this.parseGreeks(this.safeDict(greeksArray, i, {})), params));
        }
        return this.indexBy(this.filterByArray(results, 'symbol', this.marketSymbols(symbols), false), 'symbol');
    }
    parseAllGreeksDict(greeks, symbols = undefined, params = {}) {
        const results = [];
        const greeksDict = this.extend({}, greeks);
        const marketIds = Object.keys(greeksDict);
        for (let i = 0; i < marketIds.length; i++) {
            const marketId = marketIds[i];
            const market = this.safeMarket(marketId);
            results.push(this.extend(this.parseGreeks(this.safeDict(greeksDict, marketId, {}), market), params));
        }
        return this.indexBy(this.filterByArray(results, 'symbol', this.marketSymbols(symbols), false), 'symbol');
    }
    parseOption(chain, currency = undefined, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseOption () is not supported yet');
    }
    parseOptionChain(response, currencyKey = undefined, symbolKey = undefined) {
        const optionStructures = {};
        for (let i = 0; i < response.length; i++) {
            const currencyId = (currencyKey === undefined) ? undefined : this.safeString(response[i], currencyKey);
            const currency = this.safeCurrency(currencyId);
            const marketId = (symbolKey === undefined) ? undefined : this.safeString(response[i], symbolKey);
            const market = this.safeMarket(marketId, undefined, undefined, 'option');
            const optionSymbol = this.safeString(market, 'symbol', '');
            optionStructures[optionSymbol] = this.parseOption(this.safeDict(response, i, {}), currency, market);
        }
        return optionStructures;
    }
    parseMarginModes(response, symbols = undefined, symbolKey = undefined, marketType = undefined) {
        const marginModeStructures = {};
        const marketTypeResolved = (marketType === undefined) ? 'swap' : marketType; // default to swap
        for (let i = 0; i < response.length; i++) {
            const info = response[i];
            const marketId = (symbolKey === undefined) ? undefined : this.safeString(info, symbolKey);
            const market = this.safeMarket(marketId, undefined, undefined, marketTypeResolved);
            if ((symbols === undefined) || this.inArray(market['symbol'], symbols)) {
                const marginModeSymbol = this.safeString(market, 'symbol', '');
                marginModeStructures[marginModeSymbol] = this.parseMarginMode(this.safeDict(response, i, {}), market);
            }
        }
        return marginModeStructures;
    }
    parseMarginMode(marginMode, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseMarginMode () is not supported yet');
    }
    parseLeverages(response, symbols = undefined, symbolKey = undefined, marketType = undefined) {
        const leverageStructures = {};
        const marketTypeResolved = (marketType === undefined) ? 'swap' : marketType; // default to swap
        for (let i = 0; i < response.length; i++) {
            const info = response[i];
            const marketId = (symbolKey === undefined) ? undefined : this.safeString(info, symbolKey);
            const market = this.safeMarket(marketId, undefined, undefined, marketTypeResolved);
            if ((symbols === undefined) || this.inArray(market['symbol'], symbols)) {
                const leverageSymbol = this.safeString(market, 'symbol', '');
                leverageStructures[leverageSymbol] = this.parseLeverage(this.extend({}, info), market);
            }
        }
        return leverageStructures;
    }
    parseLeverage(leverage, market = undefined) {
        throw new errors.NotSupported(this.id + ' parseLeverage () is not supported yet');
    }
    parseConversions(conversions, code = undefined, fromCurrencyKey = undefined, toCurrencyKey = undefined, since = undefined, limit = undefined, params = {}) {
        const conversionsArray = this.toArray(conversions);
        const result = [];
        let fromCurrency = undefined;
        let toCurrency = undefined;
        for (let i = 0; i < conversionsArray.length; i++) {
            const entry = conversionsArray[i];
            const fromId = (fromCurrencyKey === undefined) ? undefined : this.safeString(entry, fromCurrencyKey);
            const toId = (toCurrencyKey === undefined) ? undefined : this.safeString(entry, toCurrencyKey);
            if (fromId !== undefined) {
                fromCurrency = this.safeCurrency(fromId);
            }
            if (toId !== undefined) {
                toCurrency = this.safeCurrency(toId);
            }
            const conversion = this.extend(this.parseConversion(entry, fromCurrency, toCurrency), params);
            result.push(conversion);
        }
        const sorted = this.sortBy(result, 'timestamp');
        if (code === undefined) {
            return this.filterBySinceLimit(sorted, since, limit);
        }
        const currency = this.safeCurrency(code);
        if (currency === undefined) {
            throw new errors.ExchangeError(this.id + ' parseConversions() could not resolve currency');
        }
        const currencyCode = this.safeString(currency, 'code');
        const fromConversion = this.filterBy(sorted, 'fromCurrency', currencyCode);
        const toConversion = this.filterBy(sorted, 'toCurrency', currencyCode);
        const both = this.arrayConcat(fromConversion, toConversion);
        return this.filterBySinceLimit(both, since, limit);
    }
    parseConversion(conversion, fromCurrency = undefined, toCurrency = undefined) {
        throw new errors.NotSupported(this.id + ' parseConversion () is not supported yet');
    }
    convertExpireDate(date) {
        if (date === undefined) {
            return undefined;
        }
        // parse YYMMDD to datetime string
        const year = date.slice(0, 2);
        const month = date.slice(2, 4);
        const day = date.slice(4, 6);
        // the milliseconds are spelled out because every caller writes the result into
        // expiryDatetime, which types.ts documents in the ISO 8601 form with them
        const reconstructedDate = '20' + year + '-' + month + '-' + day + 'T00:00:00.000Z';
        return reconstructedDate;
    }
    convertExpireDateToMarketIdDate(date) {
        if (date === undefined) {
            return undefined;
        }
        // parse 240119 to 19JAN24
        const year = date.slice(0, 2);
        const monthRaw = date.slice(2, 4);
        let month = undefined;
        const day = date.slice(4, 6);
        if (monthRaw === '01') {
            month = 'JAN';
        }
        else if (monthRaw === '02') {
            month = 'FEB';
        }
        else if (monthRaw === '03') {
            month = 'MAR';
        }
        else if (monthRaw === '04') {
            month = 'APR';
        }
        else if (monthRaw === '05') {
            month = 'MAY';
        }
        else if (monthRaw === '06') {
            month = 'JUN';
        }
        else if (monthRaw === '07') {
            month = 'JUL';
        }
        else if (monthRaw === '08') {
            month = 'AUG';
        }
        else if (monthRaw === '09') {
            month = 'SEP';
        }
        else if (monthRaw === '10') {
            month = 'OCT';
        }
        else if (monthRaw === '11') {
            month = 'NOV';
        }
        else if (monthRaw === '12') {
            month = 'DEC';
        }
        if (month === undefined) {
            throw new errors.BadSymbol(this.id + ' invalid expiry date ' + date);
        }
        const reconstructedDate = day + month + year;
        return reconstructedDate;
    }
    convertMarketIdExpireDate(date) {
        if (date === undefined) {
            return undefined;
        }
        // parse 03JAN24 to 240103.
        const monthMappping = {
            'JAN': '01',
            'FEB': '02',
            'MAR': '03',
            'APR': '04',
            'MAY': '05',
            'JUN': '06',
            'JUL': '07',
            'AUG': '08',
            'SEP': '09',
            'OCT': '10',
            'NOV': '11',
            'DEC': '12',
        };
        // if exchange omits first zero and provides i.e. '3JAN24' instead of '03JAN24'
        let datePadded = date;
        if (date.length === 6) {
            datePadded = '0' + date;
        }
        const year = datePadded.slice(0, 2);
        const monthName = datePadded.slice(2, 5);
        const month = this.safeString(monthMappping, monthName);
        const day = datePadded.slice(5, 7);
        if (month === undefined) {
            throw new errors.BadSymbol(this.id + ' invalid expiry date ' + date);
        }
        const reconstructedDate = day + month + year;
        return reconstructedDate;
    }
    async loadMarketsAndSignIn() {
        await Promise.all([this.loadMarkets(), this.signIn()]);
    }
    parseMarginModification(data, market = undefined) {
        if (data === undefined) {
            throw new errors.NotSupported(this.id + ' parseMarginModification() is not supported yet');
        }
        throw new errors.NotSupported(this.id + ' parseMarginModification() is not supported yet');
    }
    parseMarginModifications(response, symbols = undefined, symbolKey = undefined, marketType = undefined) {
        const marginModifications = [];
        if (response === undefined) {
            return marginModifications;
        }
        for (let i = 0; i < response.length; i++) {
            const marketId = (symbolKey === undefined) ? undefined : this.safeString(response[i], symbolKey);
            const market = this.safeMarket(marketId, undefined, undefined, marketType);
            if ((symbols === undefined) || this.inArray(market['symbol'], symbols)) {
                marginModifications.push(this.parseMarginModification(this.safeDict(response, i, {}), market));
            }
        }
        return marginModifications;
    }
    async fetchTransfer(id, code = undefined, params = {}) {
        /**
         * @method
         * @name exchange#fetchTransfer
         * @description fetches a transfer
         * @param {string} id transfer id
         * @param {[string]} code unified currency code
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object} a [transfer structure]{@link https://docs.ccxt.com/?id=transfer-structure}
         */
        throw new errors.NotSupported(this.id + ' fetchTransfer () is not supported yet');
    }
    async fetchTransfers(code = undefined, since = undefined, limit = undefined, params = {}) {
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
        throw new errors.NotSupported(this.id + ' fetchTransfers () is not supported yet');
    }
    async unWatchOHLCV(symbol, timeframe = '1m', params = {}) {
        /**
         * @method
         * @name exchange#unWatchOHLCV
         * @description watches historical candlestick data containing the open, high, low, and close price, and the volume of a market
         * @param {string} symbol unified symbol of the market to fetch OHLCV data for
         * @param {string} timeframe the length of time each candle represents
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {int[][]} A list of candles ordered as timestamp, open, high, low, close, volume
         */
        throw new errors.NotSupported(this.id + ' unWatchOHLCV () is not supported yet');
    }
    async withdrawWs(code, amount, address, params = {}) {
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
        throw new errors.NotSupported(this.id + ' withdrawWs () is not supported yet');
    }
    async unWatchMyTrades(symbol = undefined, params = {}) {
        /**
         * @method
         * @name exchange#unWatchMyTrades
         * @description unWatches information on multiple trades made by the user
         * @param {string} symbol unified market symbol of the market orders were made in
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new errors.NotSupported(this.id + ' unWatchMyTrades () is not supported yet');
    }
    async fetchOrdersByStatusWs(status, symbol = undefined, since = undefined, limit = undefined, params = {}) {
        /**
         * @method
         * @name exchange#fetchOrdersByStatusWs
         * @description watches information on open orders with bid (buy) and ask (sell) prices, volumes and other data
         * @param {string} symbol unified symbol of the market to fetch the order book for
         * @param {int} [limit] the maximum amount of order book entries to return
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object[]} a list of [order structures]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new errors.NotSupported(this.id + ' fetchOrdersByStatusWs () is not supported yet');
    }
    async unWatchBidsAsks(symbols = undefined, params = {}) {
        /**
         * @method
         * @name exchange#unWatchBidsAsks
         * @description unWatches best bid & ask for symbols
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new errors.NotSupported(this.id + ' unWatchBidsAsks () is not supported yet');
    }
    cleanUnsubscription(client, subHash, unsubHash, subHashIsPrefix = false) {
        if ((unsubHash !== undefined) && (unsubHash in client.subscriptions)) {
            delete client.subscriptions[unsubHash];
        }
        if (subHash !== undefined) {
            if (!subHashIsPrefix) {
                if (subHash in client.subscriptions) {
                    delete client.subscriptions[subHash];
                }
                if (subHash in client.futures) {
                    const error = new errors.UnsubscribeError(this.id + ' ' + subHash);
                    client.reject(error, subHash);
                }
            }
            else {
                const clientSubscriptions = Object.keys(client.subscriptions);
                for (let i = 0; i < clientSubscriptions.length; i++) {
                    const sub = clientSubscriptions[i];
                    if (sub.startsWith(subHash)) {
                        delete client.subscriptions[sub];
                    }
                }
                const clientFutures = Object.keys(client.futures);
                for (let i = 0; i < clientFutures.length; i++) {
                    const future = clientFutures[i];
                    if (future.startsWith(subHash)) {
                        const error = new errors.UnsubscribeError(this.id + ' ' + future);
                        client.reject(error, future);
                    }
                }
            }
        }
        client.resolve(true, unsubHash);
    }
    cleanCache(subscription) {
        const topic = this.safeString(subscription, 'topic');
        const symbols = this.safeList(subscription, 'symbols', []);
        const symbolsLength = symbols.length;
        if (topic === 'ohlcv') {
            const symbolsAndTimeframes = this.safeList(subscription, 'symbolsAndTimeframes', []);
            for (let i = 0; i < symbolsAndTimeframes.length; i++) {
                const symbolAndTimeFrame = symbolsAndTimeframes[i];
                const symbol = this.safeString(symbolAndTimeFrame, 0);
                const timeframe = this.safeString(symbolAndTimeFrame, 1);
                if (symbol === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' cleanCache() requires a symbol argument');
                }
                if (timeframe === undefined) {
                    throw new errors.ArgumentsRequired(this.id + ' cleanCache() requires a timeframe argument');
                }
                if (symbol in this.ohlcvs) {
                    if (timeframe in this.ohlcvs[symbol]) {
                        delete this.ohlcvs[symbol][timeframe];
                    }
                }
            }
        }
        else if (symbolsLength > 0) {
            for (let i = 0; i < symbols.length; i++) {
                const symbol = this.safeString(symbols, i, '');
                if (topic === 'trades') {
                    if (symbol in this.trades) {
                        delete this.trades[symbol];
                    }
                }
                else if (topic === 'orderbook') {
                    if (symbol in this.orderbooks) {
                        delete this.orderbooks[symbol];
                    }
                }
                else if (topic === 'ticker') {
                    if (symbol in this.tickers) {
                        delete this.tickers[symbol];
                    }
                }
                else if (topic === 'bidsasks') {
                    if (symbol in this.bidsasks) {
                        delete this.bidsasks[symbol];
                    }
                }
            }
        }
        else {
            if (topic === 'myTrades') {
                this.myTrades = undefined;
            }
            else if (topic === 'orders') {
                this.orders = undefined;
            }
            else if (topic === 'positions' && (this.positions !== undefined)) {
                this.positions = undefined;
                const clients = Object.values(this.clients);
                for (let i = 0; i < clients.length; i++) {
                    const client = clients[i];
                    if ('fetchPositionsSnapshot' in client.futures) {
                        delete client.futures['fetchPositionsSnapshot'];
                    }
                }
            }
            else if ((topic === 'ticker' || topic === 'markPrice') && (this.tickers !== undefined)) {
                const tickerSymbols = Object.keys(this.tickers);
                for (let i = 0; i < tickerSymbols.length; i++) {
                    const tickerSymbol = tickerSymbols[i];
                    if (tickerSymbol in this.tickers) {
                        delete this.tickers[tickerSymbol];
                    }
                }
            }
            else if (topic === 'bidsasks' && (this.bidsasks !== undefined)) {
                const bidsasksSnapshot = this.extend({}, this.bidsasks);
                const bidsaskSymbols = Object.keys(bidsasksSnapshot);
                for (let i = 0; i < bidsaskSymbols.length; i++) {
                    const bidsaskSymbol = bidsaskSymbols[i];
                    if (bidsaskSymbol in this.bidsasks) {
                        delete this.bidsasks[bidsaskSymbol];
                    }
                }
            }
        }
    }
    timeframeFromMilliseconds(ms) {
        const msInt = this.parseToInt(ms);
        if (msInt <= 0) {
            return '';
        }
        const second = 1000;
        const minute = 60 * second;
        const hour = 60 * minute;
        const day = 24 * hour;
        const week = 7 * day;
        if (msInt % week === 0) {
            return this.parseToInt(msInt / week).toString() + 'w';
        }
        if (msInt % day === 0) {
            return this.parseToInt(msInt / day).toString() + 'd';
        }
        if (msInt % hour === 0) {
            return this.parseToInt(msInt / hour).toString() + 'h';
        }
        if (msInt % minute === 0) {
            return this.parseToInt(msInt / minute).toString() + 'm';
        }
        if (msInt % 1000 === 0) {
            return this.parseToInt(msInt / 1000).toString() + 's';
        }
        return '';
    }
    async isUTAEnabled(params = {}) {
        return false; // stub
    }
}
// Exchange is a thin concrete tier over BaseExchange (which holds all shared infra). Regular
// exchanges extend Exchange; the prediction tier (PredictionExchange) extends BaseExchange as an
// independent sibling — so a prediction instance is NOT `instanceof Exchange`, while still reusing
// every base helper via BaseExchange.
class Exchange extends BaseExchange {
    async closePosition(symbol, side = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' closePosition() is not supported yet');
    }
    async closeAllPositions(params = {}) {
        throw new errors.NotSupported(this.id + ' closeAllPositions() is not supported yet');
    }
    async editOrders(orders, params = {}) {
        throw new errors.NotSupported(this.id + ' editOrders() is not supported yet');
    }
    async fetchCanceledAndClosedOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchCanceledAndClosedOrders() is not supported yet');
    }
    async fetchPositionHistory(symbol, since = undefined, limit = undefined, params = {}) {
        /**
         * @method
         * @name exchange#fetchPositionHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        if (this.has['fetchPositionsHistory'] !== undefined && this.has['fetchPositionsHistory'] !== false) {
            return await this.fetchPositionsHistory([symbol], since, limit, params);
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchPositionHistory () is not supported yet');
        }
    }
    async fetchPositionsHistory(symbols = undefined, since = undefined, limit = undefined, params = {}) {
        /**
         * @method
         * @name exchange#fetchPositionsHistory
         * @description fetches the history of margin added or reduced from contract isolated positions
         * @param {string} [symbol] unified market symbol
         * @param {int} [since] timestamp in ms of the position
         * @param {int} [limit] the maximum amount of candles to fetch, default=1000
         * @param {object} params extra parameters specific to the exchange api endpoint
         * @returns {object[]} a list of [position structures]{@link https://docs.ccxt.com/?id=position-structure}
         */
        throw new errors.NotSupported(this.id + ' fetchPositionsHistory () is not supported yet');
    }
    async fetchPositionsRisk(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositionsRisk() is not supported yet');
    }
    async fetchPositionsForSymbol(symbol, params = {}) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        throw new errors.NotSupported(this.id + ' fetchPositionsForSymbol() is not supported yet');
    }
    async fetchPositionsForSymbolWs(symbol, params = {}) {
        /**
         * @method
         * @name exchange#fetchPositionsForSymbol
         * @description fetches all open positions for specific symbol, unlike fetchPositions (which is designed to work with multiple symbols) so this method might be preffered for one-market position, because of less rate-limit consumption and speed
         * @param {string} symbol unified market symbol
         * @param {object} params extra parameters specific to the endpoint
         * @returns {object[]} a list of [position structure]{@link https://docs.ccxt.com/?id=position-structure} with maximum 3 items - possible one position for "one-way" mode, and possible two positions (long & short) for "two-way" (a.k.a. hedge) mode
         */
        throw new errors.NotSupported(this.id + ' fetchPositionsForSymbol() is not supported yet');
    }
    async watchPosition(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchPosition() is not supported yet');
    }
    async watchMyTradesForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchMyTradesForSymbols() is not supported yet');
    }
    async watchTradesForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchTradesForSymbols() is not supported yet');
    }
    async fetchBidsAsks(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchBidsAsks() is not supported yet');
    }
    async fetchMarkPrice(symbol, params = {}) {
        if (this.has['fetchMarkPrices'] !== undefined && this.has['fetchMarkPrices'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            const tickers = await this.fetchMarkPrices([symbolResolved], params);
            const ticker = this.safeDict(tickers, symbolResolved);
            if (ticker === undefined) {
                throw new errors.NullResponse(this.id + ' fetchMarkPrices() could not find a ticker for ' + symbolResolved);
            }
            else {
                return ticker;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchMarkPrices() is not supported yet');
        }
    }
    async fetchMarkPrices(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchMarkPrices() is not supported yet');
    }
    async watchBidsAsks(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchBidsAsks() is not supported yet');
    }
    async watchMarkPrice(symbol, params = {}) {
        /**
         * @method
         * @name exchange#watchMarkPrice
         * @description watches a mark price for a specific market
         * @param {string} symbol unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new errors.NotSupported(this.id + ' watchMarkPrice () is not supported yet');
    }
    async watchMarkPrices(symbols = undefined, params = {}) {
        /**
         * @method
         * @name exchange#watchMarkPrices
         * @description watches the mark price for all markets
         * @param {string[]} symbols unified symbol of the market to fetch the ticker for
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} a [ticker structure]{@link https://docs.ccxt.com/?id=ticker-structure}
         */
        throw new errors.NotSupported(this.id + ' watchMarkPrices () is not supported yet');
    }
    async fetchL3OrderBook(symbol, limit = undefined, params = {}) {
        throw new errors.BadRequest(this.id + ' fetchL3OrderBook() is not supported yet');
    }
    async watchOrderBookForSymbols(symbols, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOrderBookForSymbols() is not supported yet');
    }
    async watchOrdersForSymbols(symbols, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOrdersForSymbols() is not supported yet');
    }
    async cancelAllOrdersWs(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelAllOrdersWs() is not supported yet');
    }
    async cancelOrderWs(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelOrderWs() is not supported yet');
    }
    async cancelOrdersWs(ids, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelOrdersWs() is not supported yet');
    }
    async createLimitBuyOrderWs(symbol, amount, price, params = {}) {
        return await this.createOrderWs(symbol, 'limit', 'buy', amount, price, params);
    }
    async createLimitOrderWs(symbol, side, amount, price, params = {}) {
        return await this.createOrderWs(symbol, 'limit', side, amount, price, params);
    }
    async createLimitSellOrderWs(symbol, amount, price, params = {}) {
        return await this.createOrderWs(symbol, 'limit', 'sell', amount, price, params);
    }
    async createMarketBuyOrderWs(symbol, amount, params = {}) {
        return await this.createOrderWs(symbol, 'market', 'buy', amount, undefined, params);
    }
    async createMarketOrderWithCostWs(symbol, side, cost, params = {}) {
        /**
         * @method
         * @name createMarketOrderWithCostWs
         * @description create a market order by providing the symbol, side and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} side 'buy' or 'sell'
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if ((this.has['createMarketOrderWithCostWs'] !== undefined && this.has['createMarketOrderWithCostWs'] !== false) || ((this.has['createMarketBuyOrderWithCostWs'] !== undefined && this.has['createMarketBuyOrderWithCostWs'] !== false) && (this.has['createMarketSellOrderWithCostWs'] !== undefined && this.has['createMarketSellOrderWithCostWs'] !== false))) {
            return await this.createOrderWs(symbol, 'market', side, cost, 1, params);
        }
        throw new errors.NotSupported(this.id + ' createMarketOrderWithCostWs() is not supported yet');
    }
    async createMarketOrderWs(symbol, side, amount, price = undefined, params = {}) {
        return await this.createOrderWs(symbol, 'market', side, amount, price, params);
    }
    async createMarketSellOrderWs(symbol, amount, params = {}) {
        return await this.createOrderWs(symbol, 'market', 'sell', amount, undefined, params);
    }
    async createOrderWithTakeProfitAndStopLossWs(symbol, type, side, amount, price = undefined, takeProfit = undefined, stopLoss = undefined, params = {}) {
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLossWs
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        const paramsValue = this.setTakeProfitAndStopLossParams(symbol, type, side, amount, price, takeProfit, stopLoss, params);
        if (this.has['createOrderWithTakeProfitAndStopLossWs'] !== undefined && this.has['createOrderWithTakeProfitAndStopLossWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, paramsValue);
        }
        throw new errors.NotSupported(this.id + ' createOrderWithTakeProfitAndStopLossWs() is not supported yet');
    }
    async createOrderWs(symbol, type, side, amount, price = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' createOrderWs() is not supported yet');
    }
    async createOrdersWs(orders, params = {}) {
        /**
         * @method
         * @name exchange#createOrdersWs
         * @description create a list of trade orders
         * @param {Array} orders list of orders to create, each object should contain the parameters required by createOrder, namely symbol, type, side, amount, price and params
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        throw new errors.NotSupported(this.id + ' createOrdersWs () is not supported yet');
    }
    async createPostOnlyOrderWs(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.has['createPostOnlyOrderWs'] === undefined || this.has['createPostOnlyOrderWs'] === false) {
            throw new errors.NotSupported(this.id + ' createPostOnlyOrderWs() is not supported yet');
        }
        const query = this.extend(params, { 'postOnly': true });
        return await this.createOrderWs(symbol, type, side, amount, price, query);
    }
    async createReduceOnlyOrderWs(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.has['createReduceOnlyOrderWs'] === undefined || this.has['createReduceOnlyOrderWs'] === false) {
            throw new errors.NotSupported(this.id + ' createReduceOnlyOrderWs() is not supported yet');
        }
        const query = this.extend(params, { 'reduceOnly': true });
        return await this.createOrderWs(symbol, type, side, amount, price, query);
    }
    async createStopLimitOrderWs(symbol, side, amount, price, triggerPrice, params = {}) {
        if (this.has['createStopLimitOrderWs'] === undefined || this.has['createStopLimitOrderWs'] === false) {
            throw new errors.NotSupported(this.id + ' createStopLimitOrderWs() is not supported yet');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrderWs(symbol, 'limit', side, amount, price, query);
    }
    async createStopLossOrderWs(symbol, type, side, amount, price = undefined, stopLossPrice = undefined, params = {}) {
        /**
         * @method
         * @name createStopLossOrderWs
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (stopLossPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createStopLossOrderWs() requires a stopLossPrice argument');
        }
        const paramsExtended = this.extend(params, { 'stopLossPrice': stopLossPrice });
        if (this.has['createStopLossOrderWs'] !== undefined && this.has['createStopLossOrderWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createStopLossOrderWs() is not supported yet');
    }
    async createStopMarketOrderWs(symbol, side, amount, triggerPrice, params = {}) {
        if (this.has['createStopMarketOrderWs'] === undefined || this.has['createStopMarketOrderWs'] === false) {
            throw new errors.NotSupported(this.id + ' createStopMarketOrderWs() is not supported yet');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrderWs(symbol, 'market', side, amount, undefined, query);
    }
    async createStopOrderWs(symbol, type, side, amount, price = undefined, triggerPrice = undefined, params = {}) {
        if (this.has['createStopOrderWs'] === undefined || this.has['createStopOrderWs'] === false) {
            throw new errors.NotSupported(this.id + ' createStopOrderWs() is not supported yet');
        }
        if (triggerPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createStopOrderWs() requires a stopPrice argument');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrderWs(symbol, type, side, amount, price, query);
    }
    async createTakeProfitOrderWs(symbol, type, side, amount, price = undefined, takeProfitPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTakeProfitOrderWs
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (takeProfitPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTakeProfitOrderWs() requires a takeProfitPrice argument');
        }
        const paramsExtended = this.extend(params, { 'takeProfitPrice': takeProfitPrice });
        if (this.has['createTakeProfitOrderWs'] !== undefined && this.has['createTakeProfitOrderWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createTakeProfitOrderWs() is not supported yet');
    }
    async createTrailingAmountOrderWs(symbol, type, side, amount, price = undefined, trailingAmount = undefined, trailingTriggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTrailingAmountOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (trailingAmount === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTrailingAmountOrderWs() requires a trailingAmount argument');
        }
        params['trailingAmount'] = trailingAmount;
        if (trailingTriggerPrice !== undefined) {
            params['trailingTriggerPrice'] = trailingTriggerPrice;
        }
        if (this.has['createTrailingAmountOrderWs'] !== undefined && this.has['createTrailingAmountOrderWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, params);
        }
        throw new errors.NotSupported(this.id + ' createTrailingAmountOrderWs() is not supported yet');
    }
    async createTrailingPercentOrderWs(symbol, type, side, amount, price = undefined, trailingPercent = undefined, trailingTriggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTrailingPercentOrderWs
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (trailingPercent === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTrailingPercentOrderWs() requires a trailingPercent argument');
        }
        params['trailingPercent'] = trailingPercent;
        if (trailingTriggerPrice !== undefined) {
            params['trailingTriggerPrice'] = trailingTriggerPrice;
        }
        if (this.has['createTrailingPercentOrderWs'] !== undefined && this.has['createTrailingPercentOrderWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, params);
        }
        throw new errors.NotSupported(this.id + ' createTrailingPercentOrderWs() is not supported yet');
    }
    async createTriggerOrderWs(symbol, type, side, amount, price = undefined, triggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTriggerOrderWs
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (triggerPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTriggerOrderWs() requires a triggerPrice argument');
        }
        const paramsExtended = this.extend(params, { 'triggerPrice': triggerPrice });
        if (this.has['createTriggerOrderWs'] !== undefined && this.has['createTriggerOrderWs'] !== false) {
            return await this.createOrderWs(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createTriggerOrderWs() is not supported yet');
    }
    async editOrderWs(id, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        if (amount === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' editOrderWs() requires an amount argument');
        }
        await this.cancelOrderWs(id, symbol);
        return await this.createOrderWs(symbol, type, side, amount, price, params);
    }
    async fetchClosedOrdersWs(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.has['fetchOrdersWs'] !== undefined && this.has['fetchOrdersWs'] !== false) {
            const orders = await this.fetchOrdersWs(symbol, since, limit, params);
            return this.filterBy(orders, 'status', 'closed');
        }
        throw new errors.NotSupported(this.id + ' fetchClosedOrdersWs() is not supported yet');
    }
    async fetchMyTradesWs(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchMyTradesWs() is not supported yet');
    }
    async fetchOpenOrdersWs(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.has['fetchOrdersWs'] !== undefined && this.has['fetchOrdersWs'] !== false) {
            const orders = await this.fetchOrdersWs(symbol, since, limit, params);
            return this.filterBy(orders, 'status', 'open');
        }
        throw new errors.NotSupported(this.id + ' fetchOpenOrdersWs() is not supported yet');
    }
    async fetchOrderBookWs(symbol, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrderBookWs() is not supported yet');
    }
    async fetchOrderWs(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrderWs() is not supported yet');
    }
    async fetchOrdersWs(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrdersWs() is not supported yet');
    }
    async fetchPositionWs(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositionWs() is not supported yet');
    }
    async fetchPositionsWs(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositions() is not supported yet');
    }
    async fetchTickerWs(symbol, params = {}) {
        if (this.has['fetchTickersWs'] !== undefined && this.has['fetchTickersWs'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            const tickers = await this.fetchTickersWs([symbolResolved], params);
            const ticker = this.safeDict(tickers, symbolResolved);
            if (ticker === undefined) {
                throw new errors.NullResponse(this.id + ' fetchTickerWs() could not find a ticker for ' + symbolResolved);
            }
            else {
                return ticker;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchTickerWs() is not supported yet');
        }
    }
    async fetchTickersWs(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTickersWs() is not supported yet');
    }
    async fetchTradesWs(symbol, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTradesWs() is not supported yet');
    }
    async loadOrderBook(client, messageHash, symbol, limit = undefined, params = {}) {
        if (!(symbol in this.orderbooks)) {
            client.reject(new errors.ExchangeError(this.id + ' loadOrderBook() orderbook is not initiated'), messageHash);
            return;
        }
        const maxRetries = this.parseToInt(this.handleOption('watchOrderBook', 'snapshotMaxRetries', 3));
        let tries = 0;
        let error = undefined;
        try {
            const stored = this.orderbooks[symbol];
            while (tries < maxRetries) {
                const cache = stored.cache;
                const orderBook = await this.fetchRestOrderBookSafe(symbol, limit, params);
                const index = this.getCacheIndex(orderBook, cache);
                if (index >= 0) {
                    stored.reset(orderBook);
                    this.handleBookDeltas(stored, cache.slice(index));
                    stored.cache.length = 0;
                    client.resolve(stored, messageHash);
                    return;
                }
                tries++;
            }
            error = new errors.ExchangeError(this.id + ' nonce is behind the cache after ' + maxRetries.toString() + ' tries.');
        }
        catch (e) {
            error = e;
        }
        // a failed synchronization must not recurse into another attempt with the
        // same broken state - previously the catch invoked loadOrderBook again,
        // recursing endlessly when the snapshot request kept failing, see
        // https://github.com/ccxt/ccxt/pull/24224 and https://github.com/ccxt/ccxt/issues/14567
        // instead, reject the watcher, close and drop the connection and the cached
        // orderbook, so the next watchOrderBook () call resubscribes cleanly
        client.reject(error, messageHash);
        if (client.error === undefined) {
            client.error = error; // onClose must not treat this as a server disconnect
        }
        client.close();
        if (this.clients[client.url] === client) {
            delete this.clients[client.url];
        }
        this.orderbooks[symbol] = this.orderBook(); // clear the orderbook and its cache - issue https://github.com/ccxt/ccxt/issues/26753
    }
    async fetchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTrades() is not supported yet');
    }
    async watchTrades(symbol, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchTrades() is not supported yet');
    }
    async fetchOrderBook(symbol, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrderBook() is not supported yet');
    }
    async fetchRestOrderBookSafe(symbol, limit = undefined, params = {}) {
        const [fetchSnapshotMaxRetries, fetchParams] = this.handleOptionIntegerAndParams(params, 'watchOrderBook', 'maxRetries', 3);
        for (let i = 0; i < fetchSnapshotMaxRetries; i++) {
            try {
                const orderBook = await this.fetchOrderBook(symbol, limit, fetchParams);
                return orderBook;
            }
            catch (e) {
                if ((i + 1) === fetchSnapshotMaxRetries) {
                    throw e;
                }
            }
        }
        return undefined;
    }
    async watchOrderBook(symbol, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOrderBook() is not supported yet');
    }
    async fetchOpenInterest(symbol, params = {}) {
        if (this.has['fetchOpenInterests'] !== undefined && this.has['fetchOpenInterests'] !== false) {
            const openInterests = await this.fetchOpenInterests([symbol], params);
            const openInterest = this.safeDict(openInterests, symbol);
            return openInterest;
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchOpenInterest() is not supported yet');
        }
    }
    async fetchL2OrderBook(symbol, limit = undefined, params = {}) {
        const orderbook = await this.fetchOrderBook(symbol, limit, params);
        return this.extend(orderbook, {
            'asks': this.sortBy(this.aggregate(orderbook['asks']), 0),
            'bids': this.sortBy(this.aggregate(orderbook['bids']), 0, true),
        });
    }
    async editLimitBuyOrder(id, symbol, amount, price = undefined, params = {}) {
        return await this.editLimitOrder(id, symbol, 'buy', amount, price, params);
    }
    async editLimitSellOrder(id, symbol, amount, price = undefined, params = {}) {
        return await this.editLimitOrder(id, symbol, 'sell', amount, price, params);
    }
    async editLimitOrder(id, symbol, side, amount, price = undefined, params = {}) {
        return await this.editOrder(id, symbol, 'limit', side, amount, price, params);
    }
    async editOrder(id, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        if (amount === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' editOrder() requires an amount argument');
        }
        await this.cancelOrder(id, symbol);
        return await this.createOrder(symbol, type, side, amount, price, params);
    }
    async editOrderWithClientOrderId(clientOrderId, symbol, type, side, amount = undefined, price = undefined, params = {}) {
        const extendedParams = this.extend(params, { 'clientOrderId': clientOrderId });
        return await this.editOrder('', symbol, type, side, amount, price, extendedParams);
    }
    async fetchPosition(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPosition() is not supported yet');
    }
    async watchPositions(symbols = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchPositions() is not supported yet');
    }
    async watchPositionForSymbols(symbols = undefined, since = undefined, limit = undefined, params = {}) {
        return await this.watchPositions(symbols, since, limit, params);
    }
    async fetchPositions(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchPositions() is not supported yet');
    }
    async fetchTicker(symbol, params = {}) {
        if (this.has['fetchTickers'] !== undefined && this.has['fetchTickers'] !== false) {
            await this.loadMarkets();
            const market = this.market(symbol);
            const symbolResolved = market['symbol'];
            const tickers = await this.fetchTickers([symbolResolved], params);
            const ticker = this.safeDict(tickers, symbolResolved);
            if (ticker === undefined) {
                throw new errors.NullResponse(this.id + ' fetchTickers() could not find a ticker for ' + symbolResolved);
            }
            else {
                return ticker;
            }
        }
        else {
            throw new errors.NotSupported(this.id + ' fetchTicker() is not supported yet');
        }
    }
    async watchTicker(symbol, params = {}) {
        throw new errors.NotSupported(this.id + ' watchTicker() is not supported yet');
    }
    async fetchTickers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchTickers() is not supported yet');
    }
    async watchTickers(symbols = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchTickers() is not supported yet');
    }
    async fetchOrder(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrder() is not supported yet');
    }
    /**
     * @method
     * @name fetchOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async fetchOrderWithClientOrderId(clientOrderId, symbol = undefined, params = {}) {
        const extendedParams = this.extend(params, { 'clientOrderId': clientOrderId });
        return await this.fetchOrder('', symbol, extendedParams);
    }
    async fetchOrderStatus(id, symbol = undefined, params = {}) {
        // TODO: TypeScript: change method signature by replacing
        // Promise<string> with Promise<Order['status']>.
        const order = await this.fetchOrder(id, symbol, params);
        return this.safeString(order, 'status');
    }
    async fetchUnifiedOrder(order, params = {}) {
        return await this.fetchOrder(this.safeString(order, 'id', ''), this.safeString(order, 'symbol'), params);
    }
    async createOrder(symbol, type, side, amount, price = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' createOrder() is not supported yet');
    }
    async createTrailingAmountOrder(symbol, type, side, amount, price = undefined, trailingAmount = undefined, trailingTriggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTrailingAmountOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingAmount
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingAmount the quote amount to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (trailingAmount === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTrailingAmountOrder() requires a trailingAmount argument');
        }
        params['trailingAmount'] = trailingAmount;
        if (trailingTriggerPrice !== undefined) {
            params['trailingTriggerPrice'] = trailingTriggerPrice;
        }
        if (this.has['createTrailingAmountOrder'] !== undefined && this.has['createTrailingAmountOrder'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, params);
        }
        throw new errors.NotSupported(this.id + ' createTrailingAmountOrder() is not supported yet');
    }
    async createTrailingPercentOrder(symbol, type, side, amount, price = undefined, trailingPercent = undefined, trailingTriggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTrailingPercentOrder
         * @description create a trailing order by providing the symbol, type, side, amount, price and trailingPercent
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency, or number of contracts
         * @param {float} [price] the price for the order to be filled at, in units of the quote currency, ignored in market orders
         * @param {float} trailingPercent the percent to trail away from the current market price
         * @param {float} [trailingTriggerPrice] the price to activate a trailing order, default uses the price argument
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (trailingPercent === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTrailingPercentOrder() requires a trailingPercent argument');
        }
        params['trailingPercent'] = trailingPercent;
        if (trailingTriggerPrice !== undefined) {
            params['trailingTriggerPrice'] = trailingTriggerPrice;
        }
        if (this.has['createTrailingPercentOrder'] !== undefined && this.has['createTrailingPercentOrder'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, params);
        }
        throw new errors.NotSupported(this.id + ' createTrailingPercentOrder() is not supported yet');
    }
    async createMarketOrderWithCost(symbol, side, cost, params = {}) {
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
        if ((this.has['createMarketOrderWithCost'] !== undefined && this.has['createMarketOrderWithCost'] !== false) || ((this.has['createMarketBuyOrderWithCost'] !== undefined && this.has['createMarketBuyOrderWithCost'] !== false) && (this.has['createMarketSellOrderWithCost'] !== undefined && this.has['createMarketSellOrderWithCost'] !== false))) {
            return await this.createOrder(symbol, 'market', side, cost, 1, params);
        }
        throw new errors.NotSupported(this.id + ' createMarketOrderWithCost() is not supported yet');
    }
    async createMarketBuyOrderWithCost(symbol, cost, params = {}) {
        /**
         * @method
         * @name createMarketBuyOrderWithCost
         * @description create a market buy order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (this.safeBool(this.options, 'createMarketBuyOrderRequiresPrice', false) || (this.has['createMarketBuyOrderWithCost'] !== undefined && this.has['createMarketBuyOrderWithCost'] !== false)) {
            return await this.createOrder(symbol, 'market', 'buy', cost, 1, params);
        }
        throw new errors.NotSupported(this.id + ' createMarketBuyOrderWithCost() is not supported yet');
    }
    async createMarketSellOrderWithCost(symbol, cost, params = {}) {
        /**
         * @method
         * @name createMarketSellOrderWithCost
         * @description create a market sell order by providing the symbol and cost
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {float} cost how much you want to trade in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (this.safeBool(this.options, 'createMarketSellOrderRequiresPrice', false) || (this.has['createMarketSellOrderWithCost'] !== undefined && this.has['createMarketSellOrderWithCost'] !== false)) {
            return await this.createOrder(symbol, 'market', 'sell', cost, 1, params);
        }
        throw new errors.NotSupported(this.id + ' createMarketSellOrderWithCost() is not supported yet');
    }
    async createTriggerOrder(symbol, type, side, amount, price = undefined, triggerPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTriggerOrder
         * @description create a trigger stop order (type 1)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} triggerPrice the price to trigger the stop order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (triggerPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTriggerOrder() requires a triggerPrice argument');
        }
        const paramsExtended = this.extend(params, { 'triggerPrice': triggerPrice });
        if (this.has['createTriggerOrder'] !== undefined && this.has['createTriggerOrder'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createTriggerOrder() is not supported yet');
    }
    async createStopLossOrder(symbol, type, side, amount, price = undefined, stopLossPrice = undefined, params = {}) {
        /**
         * @method
         * @name createStopLossOrder
         * @description create a trigger stop loss order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} stopLossPrice the price to trigger the stop loss order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (stopLossPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createStopLossOrder() requires a stopLossPrice argument');
        }
        const paramsExtended = this.extend(params, { 'stopLossPrice': stopLossPrice });
        if (this.has['createStopLossOrder'] !== undefined && this.has['createStopLossOrder'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createStopLossOrder() is not supported yet');
    }
    async createTakeProfitOrder(symbol, type, side, amount, price = undefined, takeProfitPrice = undefined, params = {}) {
        /**
         * @method
         * @name createTakeProfitOrder
         * @description create a trigger take profit order (type 2)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} takeProfitPrice the price to trigger the take profit order, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        if (takeProfitPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' createTakeProfitOrder() requires a takeProfitPrice argument');
        }
        const paramsExtended = this.extend(params, { 'takeProfitPrice': takeProfitPrice });
        if (this.has['createTakeProfitOrder'] !== undefined && this.has['createTakeProfitOrder'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, paramsExtended);
        }
        throw new errors.NotSupported(this.id + ' createTakeProfitOrder() is not supported yet');
    }
    async createOrderWithTakeProfitAndStopLoss(symbol, type, side, amount, price = undefined, takeProfit = undefined, stopLoss = undefined, params = {}) {
        /**
         * @method
         * @name createOrderWithTakeProfitAndStopLoss
         * @description create an order with a stop loss or take profit attached (type 3)
         * @param {string} symbol unified symbol of the market to create an order in
         * @param {string} type 'market' or 'limit'
         * @param {string} side 'buy' or 'sell'
         * @param {float} amount how much you want to trade in units of the base currency or the number of contracts
         * @param {float} [price] the price to fulfill the order, in units of the quote currency, ignored in market orders
         * @param {float} [takeProfit] the take profit price, in units of the quote currency
         * @param {float} [stopLoss] the stop loss price, in units of the quote currency
         * @param {object} [params] extra parameters specific to the exchange API endpoint
         * @param {string} [params.takeProfitType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.stopLossType] *not available on all exchanges* 'limit' or 'market'
         * @param {string} [params.takeProfitPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {string} [params.stopLossPriceType] *not available on all exchanges* 'last', 'mark' or 'index'
         * @param {float} [params.takeProfitLimitPrice] *not available on all exchanges* limit price for a limit take profit order
         * @param {float} [params.stopLossLimitPrice] *not available on all exchanges* stop loss for a limit stop loss order
         * @param {float} [params.takeProfitAmount] *not available on all exchanges* the amount for a take profit
         * @param {float} [params.stopLossAmount] *not available on all exchanges* the amount for a stop loss
         * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
         */
        const paramsValue = this.setTakeProfitAndStopLossParams(symbol, type, side, amount, price, takeProfit, stopLoss, params);
        if (this.has['createOrderWithTakeProfitAndStopLoss'] !== undefined && this.has['createOrderWithTakeProfitAndStopLoss'] !== false) {
            return await this.createOrder(symbol, type, side, amount, price, paramsValue);
        }
        throw new errors.NotSupported(this.id + ' createOrderWithTakeProfitAndStopLoss() is not supported yet');
    }
    async createOrders(orders, params = {}) {
        throw new errors.NotSupported(this.id + ' createOrders() is not supported yet');
    }
    async cancelOrder(id, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelOrder() is not supported yet');
    }
    /**
     * @method
     * @name cancelOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrderWithClientOrderId(clientOrderId, symbol = undefined, params = {}) {
        const extendedParams = this.extend(params, { 'clientOrderId': clientOrderId });
        return await this.cancelOrder('', symbol, extendedParams);
    }
    async cancelOrders(ids, symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelOrders() is not supported yet');
    }
    /**
     * @method
     * @name cancelOrdersWithClientOrderIds
     * @description create a market order by providing the symbol, side and cost
     * @param {string[]} clientOrderIds client order Ids
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    async cancelOrdersWithClientOrderIds(clientOrderIds, symbol = undefined, params = {}) {
        const extendedParams = this.extend(params, { 'clientOrderIds': clientOrderIds });
        return await this.cancelOrders([], symbol, extendedParams);
    }
    async cancelAllOrders(symbol = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' cancelAllOrders() is not supported yet');
    }
    async cancelUnifiedOrder(order, params = {}) {
        return await this.cancelOrder(this.safeString(order, 'id', ''), this.safeString(order, 'symbol'), params);
    }
    async fetchOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if ((this.has['fetchOpenOrders'] !== undefined && this.has['fetchOpenOrders'] !== false) && (this.has['fetchClosedOrders'] !== undefined && this.has['fetchClosedOrders'] !== false)) {
            throw new errors.NotSupported(this.id + ' fetchOrders() is not supported yet, consider using fetchOpenOrders() and fetchClosedOrders() instead');
        }
        throw new errors.NotSupported(this.id + ' fetchOrders() is not supported yet');
    }
    async fetchOrderTrades(id, symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchOrderTrades() is not supported yet');
    }
    async watchOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchOrders() is not supported yet');
    }
    async fetchOpenOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.has['fetchOrders'] !== undefined && this.has['fetchOrders'] !== false) {
            const orders = await this.fetchOrders(symbol, since, limit, params);
            return this.filterBy(orders, 'status', 'open');
        }
        throw new errors.NotSupported(this.id + ' fetchOpenOrders() is not supported yet');
    }
    async fetchClosedOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        if (this.has['fetchOrders'] !== undefined && this.has['fetchOrders'] !== false) {
            const orders = await this.fetchOrders(symbol, since, limit, params);
            return this.filterBy(orders, 'status', 'closed');
        }
        throw new errors.NotSupported(this.id + ' fetchClosedOrders() is not supported yet');
    }
    async fetchCanceledOrders(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchCanceledOrders() is not supported yet');
    }
    async fetchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' fetchMyTrades() is not supported yet');
    }
    async watchMyTrades(symbol = undefined, since = undefined, limit = undefined, params = {}) {
        throw new errors.NotSupported(this.id + ' watchMyTrades() is not supported yet');
    }
    async createLimitOrder(symbol, side, amount, price, params = {}) {
        return await this.createOrder(symbol, 'limit', side, amount, price, params);
    }
    async createMarketOrder(symbol, side, amount, price = undefined, params = {}) {
        return await this.createOrder(symbol, 'market', side, amount, price, params);
    }
    async createLimitBuyOrder(symbol, amount, price, params = {}) {
        return await this.createOrder(symbol, 'limit', 'buy', amount, price, params);
    }
    async createLimitSellOrder(symbol, amount, price, params = {}) {
        return await this.createOrder(symbol, 'limit', 'sell', amount, price, params);
    }
    async createMarketBuyOrder(symbol, amount, params = {}) {
        return await this.createOrder(symbol, 'market', 'buy', amount, undefined, params);
    }
    async createMarketSellOrder(symbol, amount, params = {}) {
        return await this.createOrder(symbol, 'market', 'sell', amount, undefined, params);
    }
    async createPostOnlyOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.has['createPostOnlyOrder'] === undefined || this.has['createPostOnlyOrder'] === false) {
            throw new errors.NotSupported(this.id + ' createPostOnlyOrder() is not supported yet');
        }
        const query = this.extend(params, { 'postOnly': true });
        return await this.createOrder(symbol, type, side, amount, price, query);
    }
    async createReduceOnlyOrder(symbol, type, side, amount, price = undefined, params = {}) {
        if (this.has['createReduceOnlyOrder'] === undefined || this.has['createReduceOnlyOrder'] === false) {
            throw new errors.NotSupported(this.id + ' createReduceOnlyOrder() is not supported yet');
        }
        const query = this.extend(params, { 'reduceOnly': true });
        return await this.createOrder(symbol, type, side, amount, price, query);
    }
    async createStopOrder(symbol, type, side, amount, price = undefined, triggerPrice = undefined, params = {}) {
        if (this.has['createStopOrder'] === undefined || this.has['createStopOrder'] === false) {
            throw new errors.NotSupported(this.id + ' createStopOrder() is not supported yet');
        }
        if (triggerPrice === undefined) {
            throw new errors.ArgumentsRequired(this.id + ' create_stop_order() requires a stopPrice argument');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrder(symbol, type, side, amount, price, query);
    }
    async createStopLimitOrder(symbol, side, amount, price, triggerPrice, params = {}) {
        if (this.has['createStopLimitOrder'] === undefined || this.has['createStopLimitOrder'] === false) {
            throw new errors.NotSupported(this.id + ' createStopLimitOrder() is not supported yet');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrder(symbol, 'limit', side, amount, price, query);
    }
    async createStopMarketOrder(symbol, side, amount, triggerPrice, params = {}) {
        if (this.has['createStopMarketOrder'] === undefined || this.has['createStopMarketOrder'] === false) {
            throw new errors.NotSupported(this.id + ' createStopMarketOrder() is not supported yet');
        }
        const query = this.extend(params, { 'stopPrice': triggerPrice });
        return await this.createOrder(symbol, 'market', side, amount, undefined, query);
    }
    async fetchTradingFee(symbol, params = {}) {
        if (this.has['fetchTradingFees'] === undefined || this.has['fetchTradingFees'] === false) {
            throw new errors.NotSupported(this.id + ' fetchTradingFee() is not supported yet');
        }
        const fees = await this.fetchTradingFees(params);
        const fee = this.safeDict(fees, symbol);
        return fee;
    }
}

exports.BaseExchange = BaseExchange;
exports.Exchange = Exchange;
exports["default"] = Exchange;
