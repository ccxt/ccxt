import * as functions from './functions.js';
import WsClient from './ws/WsClient.js';
import type Client from './ws/Client.js';
import { type FutureInterface } from './ws/Future.js';
import { WsOrderBook, IndexedOrderBook, CountedOrderBook } from './ws/OrderBook.js';
import type { Market, Trade, Ticker, OHLCV, OHLCVC, Order, OrderBook, Balance, Balances, Dictionary, Transaction, Currency, MinMax, IndexType, NullableIndexType, Int, OrderType, OrderSide, Position, FundingRate, DepositWithdrawFee, DepositWithdrawFees, LedgerEntry, BorrowInterest, OpenInterest, LeverageTier, TransferEntry, FundingRateHistory, Liquidation, FundingHistory, OrderRequest, MarginMode, Tickers, Greeks, Option, OptionChain, Str, Num, MarketInterface, CurrencyInterface, BalanceAccount, MarginModes, MarketType, Leverage, Leverages, LastPrice, LastPrices, Account, Strings, MarginModification, TradingFeeInterface, Currencies, TradingFees, Conversion, CancellationRequest, IsolatedBorrowRate, IsolatedBorrowRates, CrossBorrowRates, CrossBorrowRate, Dict, FundingRates, LeverageTiers, Bool, int, DepositAddress, LongShortRatio, OrderBooks, OpenInterests, ConstructorArgs, ADL, NullableDict, SubType, NestedDictionary, List, NullableList, Status, PositionModeInfo, MarginLoan, AllGreeks, DepositAddresses, OrderBookL3 } from './types.js';
import { ArrayCache, ArrayCacheByTimestamp } from './ws/Cache.js';
import { decryptPrivateKey } from './functions/crypto-decrypt.js';
export type { Market, Trade, Fee, Ticker, OHLCV, OHLCVC, Order, OrderBook, Balance, Balances, Dictionary, Transaction, Currency, MinMax, IndexType, NullableIndexType, Int, Bool, OrderType, OrderSide, Position, LedgerEntry, BorrowInterest, OpenInterest, LeverageTier, TransferEntry, CrossBorrowRate, FundingRateHistory, Liquidation, FundingHistory, OrderRequest, MarginMode, Tickers, Greeks, Option, OptionChain, Str, Num, MarketInterface, CurrencyInterface, BalanceAccount, MarginModes, MarketType, Leverage, Leverages, LastPrice, LastPrices, Account, Strings, Conversion, DepositAddress, LongShortRatio, ADL } from './types.js';
/**
 * @class Exchange
 */
export declare class BaseExchange {
    [key: string]: any;
    static ccxtVersion: string;
    options: Dict;
    isSandboxModeEnabled: boolean;
    api: Dictionary<Dict>;
    certified: boolean;
    pro: boolean;
    countries: Strings;
    proxy: any;
    proxyUrl: Str;
    proxy_url: Str;
    proxyUrlCallback: any;
    proxy_url_callback: any;
    httpProxy: Str;
    http_proxy: Str;
    httpProxyCallback: any;
    http_proxy_callback: any;
    httpsProxy: Str;
    https_proxy: Str;
    httpsProxyCallback: any;
    https_proxy_callback: any;
    socksProxy: Str;
    socks_proxy: Str;
    socksProxyCallback: any;
    socks_proxy_callback: any;
    userAgent: {
        'User-Agent': string;
    } | false | undefined;
    user_agent: {
        'User-Agent': string;
    } | false | undefined;
    wsProxy: Str;
    ws_proxy: Str;
    wssProxy: Str;
    wss_proxy: Str;
    wsSocksProxy: Str;
    ws_socks_proxy: Str;
    userAgents: Dictionary<string>;
    headers: Dictionary<string>;
    returnResponseHeaders: boolean;
    origin: string;
    MAX_VALUE: number;
    agent: any;
    httpAgent: any;
    httpsAgent: any;
    minFundingAddressLength: number;
    networkAliases: Dictionary<string>;
    substituteCommonCurrencyCodes: boolean;
    quoteJsonNumbers: boolean;
    number: (numberString: string) => number;
    handleContentTypeApplicationZip: boolean;
    reduceFees: boolean;
    fetchImplementation: any;
    AbortError: any;
    FetchError: any;
    fetchImplementationLoading?: Promise<any>;
    fetchIsNative: boolean;
    undiciModule: any;
    zlibModule: any;
    httpStatusTexts: Dict;
    fetchDispatcher: any;
    validateServerSsl: boolean;
    validateClientSsl: boolean;
    timeout: number;
    verbose: boolean;
    apiKey: string;
    secret: string;
    uid: string;
    login: string;
    password: string;
    privateKey: string;
    walletAddress: string;
    token: string;
    twofa: string;
    accountId: string;
    balance: Dict;
    liquidations: ArrayCache | undefined;
    orderbooks: Dictionary<WsOrderBook>;
    tickers: Dictionary<Ticker>;
    fundingRates: Dictionary<FundingRate>;
    bidsasks: Dictionary<Ticker>;
    orders: ArrayCache | undefined;
    triggerOrders: ArrayCache;
    trades: Dictionary<ArrayCache>;
    transactions: Dictionary<Transaction>;
    ohlcvs: Dictionary<Dictionary<ArrayCacheByTimestamp>>;
    myLiquidations: ArrayCache | undefined;
    myTrades: ArrayCache | undefined;
    positions: ArrayCache | undefined;
    positionsByType: Dictionary<ArrayCache>;
    urls: {
        logo?: string;
        api: Dict;
        test: NestedDictionary;
        www?: string;
        doc?: string[];
        api_management?: string;
        fees?: string;
        referral?: string;
        [key: string]: any;
    };
    requiresWeb3: boolean;
    precision: {
        amount: Num;
        price: Num;
        cost?: Num;
        base?: Num;
        quote?: Num;
    };
    enableLastJsonResponse: boolean;
    enableLastHttpResponse: boolean;
    enableLastResponseHeaders: boolean;
    last_http_response: string | undefined;
    last_json_response: Dict | undefined;
    last_response_headers: Dictionary<string> | undefined;
    last_request_headers: Dictionary<string> | undefined;
    last_request_body: any;
    last_request_url: Str;
    last_request_path: Str;
    fetchHistoryCache: Dictionary<any>[];
    fetchHistoryCacheSize: number;
    id: string;
    markets: Dictionary<any> | undefined;
    has: Dictionary<boolean | 'emulated' | undefined>;
    features: Dictionary<NullableDict>;
    status: {
        status: Str;
        updated: Num;
        eta: Num;
        url: Str;
        info: any;
    };
    requiredCredentials: {
        apiKey: Bool;
        secret: Bool;
        uid: Bool;
        login: Bool;
        password: Bool;
        twofa: Bool;
        privateKey: Bool;
        walletAddress: Bool;
        token: Bool;
        [key: string]: Bool;
    };
    rateLimit: Num;
    tokenBucket: Dictionary<number>;
    throttler: any;
    enableRateLimit: boolean;
    rollingWindowSize: number;
    rateLimiterAlgorithm: string;
    httpExceptions: Dictionary<any>;
    limits: {
        amount?: MinMax;
        cost?: MinMax;
        leverage?: MinMax;
        price?: MinMax;
    };
    fees: {
        trading: {
            tierBased: Bool;
            percentage: Bool;
            taker: Num;
            maker: Num;
        };
        funding: {
            tierBased: Bool;
            percentage: Bool;
            withdraw: {};
            deposit: {};
        };
    };
    markets_by_id: Dictionary<any[]> | undefined;
    symbols: string[];
    ids: Strings;
    currencies: Currencies;
    baseCurrencies: Dictionary<CurrencyInterface> | undefined;
    quoteCurrencies: Dictionary<CurrencyInterface> | undefined;
    currencies_by_id: Dictionary<CurrencyInterface> | undefined;
    codes: Strings;
    reloadingMarkets: Bool;
    marketsLoading: Promise<Dictionary<Market>>;
    accounts: Account[];
    accountsById: Dictionary<Account>;
    commonCurrencies: Dictionary<string>;
    hostname: Str;
    precisionMode: Int;
    paddingMode: Int;
    exceptions: Dictionary<Dict>;
    timeframes: Dictionary<number | string>;
    version: Str;
    name: Str;
    lastRestRequestTimestamp: int;
    targetAccount: string;
    httpProxyAgentModule: any;
    httpsProxyAgentModule: any;
    socksProxyAgentModule: any;
    socksProxyAgentModuleChecked: boolean;
    proxyDictionaries: Dictionary<any>;
    proxyDictionariesMaxSize: number;
    proxiesModulesLoading?: Promise<any>;
    alias: boolean;
    clients: Dictionary<WsClient>;
    newUpdates: boolean;
    streaming: Dictionary<Dict>;
    sleep: typeof functions.sleep;
    deepExtend: typeof functions.deepExtend;
    deepExtendSafe: typeof functions.deepExtend;
    isNode: boolean;
    extend: typeof functions.extend;
    clone: typeof functions.clone;
    unique: typeof functions.unique;
    indexBy: typeof functions.indexBy;
    indexBySafe: typeof functions.indexBy;
    roundTimeframe: typeof functions.roundTimeframe;
    sortBy: typeof functions.sortBy;
    sortBy2: typeof functions.sortBy2;
    groupBy: typeof functions.groupBy;
    aggregate: typeof functions.aggregate;
    uuid: typeof functions.uuid;
    unCamelCase: typeof functions.unCamelCase;
    precisionFromString: typeof functions.precisionFromString;
    capitalize: typeof functions.capitalize;
    now: () => number;
    decimalToPrecision: typeof functions.decimalToPrecision;
    safeValue: typeof functions.safeValue;
    safeValue2: typeof functions.safeValue2;
    safeString: typeof functions.safeString;
    safeString2: typeof functions.safeString2;
    safeFloat: typeof functions.safeFloat;
    safeFloat2: typeof functions.safeFloat2;
    seconds: typeof functions.seconds;
    milliseconds: () => number;
    binaryToBase16: (data: Uint8Array) => string;
    numberToBE: typeof functions.numberToBE;
    base16ToBinary: (str: string) => Uint8Array;
    decryptPrivateKey: typeof decryptPrivateKey;
    iso8601: typeof functions.iso8601;
    omit: typeof functions.omit;
    isJsonEncodedObject: typeof functions.isJsonEncodedObject;
    safeInteger: typeof functions.safeInteger;
    sum: typeof functions.sum;
    omitZero: typeof functions.omitZero;
    implodeParams: typeof functions.implodeParams;
    extractParams: typeof functions.extractParams;
    json: typeof functions.json;
    binaryConcat: (...arrays: import("@noble/curves/utils.js").TArg<Uint8Array[]>) => import("@noble/curves/utils.js").TRet<Uint8Array>;
    hash: typeof functions.hash;
    arrayConcat: typeof functions.arrayConcat;
    encode: (str: string) => Uint8Array;
    urlencode: typeof functions.urlencode;
    hmac: typeof functions.hmac;
    numberToString: typeof functions.numberToString;
    parseTimeframe: typeof functions.parseTimeframe;
    safeInteger2: typeof functions.safeInteger2;
    safeStringLower: typeof functions.safeStringLower;
    parse8601: typeof functions.parse8601;
    yyyymmdd: typeof functions.yyyymmdd;
    safeStringUpper: typeof functions.safeStringUpper;
    safeTimestamp: typeof functions.safeTimestamp;
    binaryConcatArray: typeof functions.binaryConcatArray;
    ymdhms: typeof functions.ymdhms;
    yymmdd: typeof functions.yymmdd;
    stringToBase64: typeof functions.stringToBase64;
    decode: (data: Uint8Array) => string;
    uuid22: typeof functions.uuid22;
    safeIntegerProduct2: typeof functions.safeIntegerProduct2;
    safeIntegerProduct: typeof functions.safeIntegerProduct;
    binaryToBase58: (data: Uint8Array) => string;
    base58ToBinary: (str: string) => Uint8Array;
    base64ToBinary: (str: string) => Uint8Array;
    safeTimestamp2: typeof functions.safeTimestamp2;
    rawencode: typeof functions.rawencode;
    keysort: typeof functions.keysort;
    sort: typeof functions.sort;
    inArray: typeof functions.inArray;
    safeStringLower2: typeof functions.safeStringLower2;
    safeStringUpper2: typeof functions.safeStringUpper2;
    isEmpty: typeof functions.isEmpty;
    filterBy: typeof functions.filterBy;
    uuid16: typeof functions.uuid16;
    urlencodeWithArrayRepeat: typeof functions.urlencodeWithArrayRepeat;
    microseconds: typeof functions.microseconds;
    binaryToBase64: (data: Uint8Array) => string;
    strip: typeof functions.strip;
    toArray: typeof functions.toArray;
    safeFloatN: typeof functions.safeFloatN;
    safeIntegerN: typeof functions.safeIntegerN;
    safeIntegerProductN: typeof functions.safeIntegerProductN;
    safeTimestampN: typeof functions.safeTimestampN;
    safeValueN: typeof functions.safeValueN;
    safeStringN: typeof functions.safeStringN;
    safeStringLowerN: typeof functions.safeStringLowerN;
    safeStringUpperN: typeof functions.safeStringUpperN;
    urlencodeNested: typeof functions.urlencodeNested;
    parseDate: typeof functions.parseDate;
    ymd: typeof functions.ymd;
    base64ToString: typeof functions.base64ToString;
    crc32: typeof functions.crc32;
    packb: typeof functions.packb;
    urlencodeBase64: typeof functions.urlencodeBase64;
    readFile: typeof functions.readFile;
    writeFile: typeof functions.writeFile;
    existsFile: typeof functions.existsFile;
    getTempDir: typeof functions.getTempDir;
    constructor(userConfig?: ConstructorArgs);
    /**
     * @method
     * @name Exchange#setValidateServerSsl
     * @description enables or disables server ssl certificate validation for REST and WS connections, disable only for servers with self-signed certificates such as a local IBKR client portal gateway
     * @param {boolean} validate false skips certificate and hostname verification
     */
    setValidateServerSsl(validate: boolean): void;
    loadExchangeSpecificFiles(): Promise<void>;
    uuid5(namespace: string, name: string): string;
    encodeURIComponent(...args: any[]): string;
    /**
     * @method
     * @name Exchange#getCcxtVersion
     * @description returns the version of the ccxt library, e.g. "4.5.54", or "unknown" when the version constant is not initialized (e.g. when an exchange module is imported directly, bypassing the ccxt entry point)
     * @returns {string} the semver version of the ccxt library, or "unknown" when unavailable
     */
    getCcxtVersion(): string;
    throttle(cost?: Num): any;
    initThrottler(): void;
    log(...args: any[]): void;
    loadProxyModules(): Promise<any>;
    setProxyAgents(httpProxy: any, httpsProxy: any, socksProxy: any): any;
    loadHttpProxyAgent(): Promise<any>;
    getHttpAgentIfNeeded(url: any): any;
    addFetchCache(data: any): void;
    getFetchCache(): Dict[];
    isBinaryMessage(msg: any): boolean;
    stringToBinary(content: any): Uint8Array;
    binaryToString(binary: any): string;
    decodeProtoMsg(data: any): Dict;
    /**
     * @ignore
     * @method
     * @name Exchange#loadFetchImplementation
     * @description resolves the fetch implementation once per instance - the platform-native fetch is used everywhere (undici in node, native fetch in bun / browsers / deno), a user-supplied this.fetchImplementation always takes precedence
     * @returns {Promise<any>} a promise that resolves when the fetch client is ready
     */
    loadFetchImplementation(): Promise<any>;
    /**
     * @ignore
     * @method
     * @name Exchange#getDispatcherOptions
     * @description builds keep-alive-tuned undici dispatcher options - every in-flight request gets its own socket (no pipelining, no h2 multiplexing), idle sockets are kept alive for reuse because exchanges are polled on the same origins repeatedly - dual-stack is explicit: autoSelectFamily enables the happy eyeballs (rfc 8305) address-family racing so ipv6 and ipv4 are both attempted (off by default on node 18), without forcing either family
     * @param {boolean} [isPlainAgent] true for undici.Agent options ('connect' tls shape), false for undici.ProxyAgent options ('requestTls' shape)
     * @returns {object} undici dispatcher options
     */
    getDispatcherOptions(isPlainAgent?: boolean): Dict;
    /**
     * @ignore
     * @method
     * @name Exchange#shouldValidateServerSsl
     * @description whether server certificates should be validated, honoring both this.validateServerSsl and legacy agents constructed with rejectUnauthorized false
     * @returns {boolean} true when server ssl certificates must be validated
     */
    shouldValidateServerSsl(): boolean;
    /**
     * @ignore
     * @method
     * @name Exchange#extractProxyFromAgent
     * @description backwards compatibility helper - http-proxy-agent, https-proxy-agent and socks-proxy-agent instances all carry their target on a `proxy` property (URL object or string), extract it so it can be passed to the native fetch
     * @param {object} [agent] a legacy proxy-carrying agent object
     * @returns {string|undefined} the proxy url, or undefined when the agent does not carry one
     */
    extractProxyFromAgent(agent: any): any;
    /**
     * @ignore
     * @method
     * @name Exchange#cacheProxyDictionary
     * @description stores a per-proxy-url transport handle (undici dispatcher or legacy node-style agent) in this.proxyDictionaries, evicting the oldest entry beyond proxyDictionariesMaxSize so rotating-proxy setups cannot grow the cache without bound - evicted or replaced undici dispatchers are closed gracefully (in-flight requests finish first), legacy agents are just dropped because live ws connections may still hold them
     * @param {string} proxyUrl the proxy url the handle serves
     * @param {any} value an undici dispatcher or a node-style agent
     * @returns {any} the cached value
     */
    cacheProxyDictionary(proxyUrl: any, value: any): any;
    /**
     * @ignore
     * @method
     * @name Exchange#releaseProxyDictionaryEntry
     * @description closes an undici dispatcher that left this.proxyDictionaries - close () drains in-flight requests before releasing sockets, and any close failure is irrelevant because the dispatcher is already unreferenced; legacy node-style agents are left untouched (never destroyed, matching the long-standing behavior, because live ws connections may still use them)
     * @param {any} entry the evicted or replaced proxyDictionaries value
     */
    releaseProxyDictionaryEntry(entry: any): void;
    /**
     * @ignore
     * @method
     * @name Exchange#getFetchProxyDispatcher
     * @description returns a cached undici ProxyAgent dispatcher for the given proxy url - undici handles http, https, socks5 and socks schemes natively; dispatchers share this.proxyDictionaries with the legacy node-style agents (entries are distinguished by the 'dispatch' method) and the cache is FIFO-capped at proxyDictionariesMaxSize entries so rotating-proxy setups cannot grow it without bound
     * @param {string} proxyUrl the proxy url, e.g. http://user:pass@host:port or socks5://host:port
     * @returns {any} an undici dispatcher
     */
    getFetchProxyDispatcher(proxyUrl: any): any;
    /**
     * @ignore
     * @method
     * @name Exchange#undiciRequest
     * @description dispatches through the low-level undici.request api and adapts the result to the minimal fetch-Response surface that handleRestResponse consumes - profiled ~2x faster end-to-end than undici.fetch (node streams instead of the WHATWG Response/Headers/web-streams machinery)
     * @param {string} url the request url
     * @param {object} params fetch-style request params ('method', 'headers', 'body', 'signal', 'dispatcher')
     * @returns {Promise<object>} an object with 'status', 'statusText', 'headers' (plain object), 'text' and 'arrayBuffer' methods
     */
    undiciRequest(url: any, params: any): Promise<{
        status: any;
        statusText: any;
        headers: any;
        text: () => Promise<any>;
        arrayBuffer: () => Promise<any>;
    }>;
    /**
     * @ignore
     * @method
     * @name Exchange#undiciBody
     * @description reads an undici.request response body, transparently decompressing gzip/br/deflate content-encodings via node:zlib (undici.request performs no decompression, unlike fetch)
     * @param {object} res an undici.request response
     * @param {boolean} [binary] true to return a Buffer, false to return a utf8 string
     * @returns {Promise<any>} the response body
     */
    undiciBody(res: any, binary?: boolean): Promise<any>;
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
    setFetchProxyOptions(params: any, httpProxy: any, httpsProxy: any, socksProxy: any): void;
    fetch(url: any, method?: string, headers?: any, body?: any): Promise<any>;
    jsonStringifyWithNull(obj: any): string;
    hasUnsafeInteger(value: any): boolean;
    parseJson(jsonString: any): any;
    getResponseHeaders(response: any): Dict;
    handleRestResponse(response: any, url: any, method?: string, requestHeaders?: NullableDict, requestBody?: any): any;
    onRestResponse(statusCode: any, statusText: any, url: any, method: any, responseHeaders: any, responseBody: any, requestHeaders: any, requestBody: any): any;
    onJsonResponse(responseBody: any): any;
    loadMarketsHelper(reload?: boolean, params?: Dict): Promise<Dictionary<Market>>;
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
    loadMarkets(reload?: boolean, params?: Dict): Promise<Dictionary<Market>>;
    fetchCurrencies(params?: Dict): Promise<Currencies>;
    fetchCurrenciesWs(params?: Dict): Promise<Currencies>;
    fetchMarkets(params?: Dict): Promise<Market[]>;
    fetchMarketsWs(params?: Dict): Promise<Market[]>;
    checkRequiredDependencies(): void;
    parseNumber(value: any, d?: Num): number;
    checkOrderArguments(market: any, type: any, side: any, amount: any, price: any, params: any): void;
    handleHttpStatusCode(code: any, reason: any, url: any, method: any, body: any): void;
    remove0xPrefix(hexData: any): string;
    mapToSafeMap(dict: any): any;
    safeMapToMap(dict: any): any;
    spawn(method: any, ...args: any[]): FutureInterface;
    delay(timeout: any, method: any, ...args: any[]): void;
    orderBook(snapshot?: {}, depth?: number): WsOrderBook;
    indexedOrderBook(snapshot?: {}, depth?: number): IndexedOrderBook;
    countedOrderBook(snapshot?: {}, depth?: number): CountedOrderBook;
    handleMessage(client: Client, message: Dict): void;
    handleTextMessage(client: Client, message: string): void;
    handleListMessage(client: Client, message: List): void;
    handleBinaryMessage(client: Client, message: unknown): void;
    routeMessage(client: Client, message: Dict | List | string | Uint8Array): void;
    ping(client: Client): Dict | Str;
    client(url: Str): WsClient;
    calculateWsBackoffDelay(url: string): number;
    watchMultiple(url: Str, messageHashes: string[], message?: any, subscribeHashes?: Strings, subscription?: any): FutureInterface;
    watch(url: Str, messageHash: Str, message?: any, subscribeHash?: any, subscription?: any): any;
    onConnected(client: any, message?: any): void;
    onError(client: Client, error: any): void;
    onClose(client: Client, error: any): void;
    close(cleanInstanceCache?: boolean): Promise<void>;
    convertToBigInt(value: string): bigint;
    stringToCharsArray(value: string): string[];
    valueIsDefined<T>(value: T): value is NonNullable<T>;
    arraySlice(array: any, first: any, second?: Int): any;
    getProperty(obj: any, property: any, defaultValue?: any): any;
    setProperty(obj: any, property: any, defaultValue?: any): void;
    isDictionary(value: any): boolean;
    exceptionMessage(exc: any, includeStack?: boolean): string;
    fixStringifiedJsonMembers(content: string): string;
    ethAbiEncode(types: any, args: any): Uint8Array;
    ethEncodeStructuredData(domain: any, messageTypes: any, messageData: any): Uint8Array;
    ethGetAddressFromPrivateKey(privateKey: string): string;
    retrieveStarkAccount(signature: any, accountClassHash: any, accountProxyClassHash: any): {
        privateKey: string;
        publicKey: string;
        address: string;
    };
    starknetEncodeStructuredData(domain: any, messageTypes: any, messageData: any, address: any): string;
    starknetSign(msgHash: any, pri: any): string;
    extendedStarknetSign(msgHash: any, pri: any): string;
    extendedStarknetGetSelectorFromName(name: any): string;
    extendedStarknetComputePoseidonHashOnElements(data: any): string;
    getZKContractSignatureObj(seed: any, params?: Dict): Promise<any>;
    getZKTransferSignatureObj(seed: any, params?: Dict): Promise<any>;
    loadDydxProtos(): Promise<void>;
    toDydxLong(numStr: Str): object;
    retrieveDydxCredentials(privateKey: Str): object;
    encodeDydxTxForSimulation(message: any, memo: any, sequence: any, publicKey: any): string;
    encodeDydxTxForSigning(message: any, memo: any, chainId: any, account: any, authenticators: any, fee?: any): [string, Dict];
    encodeDydxTxRaw(signDoc: Dict, signature: string): string;
    initFileSystem(): Promise<any>;
    intToBase16(elem: any): string;
    extendExchangeOptions(newOptions: Dict): void;
    createSafeDictionary(isWs?: boolean): {};
    convertToSafeDictionary(dict: any): any;
    readDhParam(path: string): string;
    modPow(base: bigint, exponent: bigint, modulus: bigint): bigint;
    bigToBytes(value: bigint): Uint8Array;
    checkOptionString(methodName: Str, optionName: string, value: any): Str;
    checkOptionBool(methodName: Str, optionName: string, value: any): Bool;
    checkOptionInteger(methodName: Str, optionName: string, value: any): Int;
    randomBytes(length: number): string;
    randNumber(size: number): number;
    binaryLength(binary: Uint8Array): number;
    lockId(): undefined;
    unlockId(): undefined;
    lockLastNonce(): undefined;
    unlockLastNonce(): undefined;
    loadLighterLibrary(libraryPath: any, chainId: any, privateKey: any, apiKeyIndex: any, accountIndex: any, createClient?: boolean): Promise<{}>;
    lighterCreateClient(signer: any, chainId: any, privateKey: any, apiKeyIndex: any, accountIndex: any): any;
    lighterSignCreateGroupedOrders(signer: any, request: any): any[];
    lighterSignCreateOrder(signer: any, request: any): any[];
    checkLighterSignedError(method: string, result: any, request?: any): void;
    raiseLighterSignerError(method: string, error: any, request?: any): void;
    lighterSignCancelOrder(signer: any, request: any): any[];
    lighterSignWithdraw(signer: any, request: any): any[];
    lighterSignCreateSubAccount(signer: any, request: any): any[];
    lighterSignCancelAllOrders(signer: any, request: any): any[];
    lighterSignModifyOrder(signer: any, request: any): any[];
    lighterSignTransfer(signer: any, request: any): any[];
    lighterSignUpdateLeverage(signer: any, request: any): any[];
    lighterCreateAuthToken(signer: any, request: any): string;
    lighterSignUpdateMargin(signer: any, request: any): any[];
    lighterSignApproveIntegrator(signer: any, request: any): any[];
    lighterGenerateApiKey(signer: any): any[];
    lighterSignChangePubkey(signer: any, request: any): any[];
    setLastRestRequestTimestamp(): void;
    setLastRequest(request: Dict): void;
    describe(): Dict;
    cleanRestData(): void;
    cleanWsData(): void;
    beforeClose(): any;
    safeBoolN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue: boolean): boolean;
    safeBoolN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue?: Bool): boolean | undefined;
    safeBool2(dictionaryOrList: any, key1: NullableIndexType, key2: NullableIndexType, defaultValue: boolean): boolean;
    safeBool2(dictionaryOrList: any, key1: NullableIndexType, key2: NullableIndexType, defaultValue?: Bool): boolean | undefined;
    safeBool(dictionaryOrList: any, key: NullableIndexType, defaultValue: boolean): boolean;
    safeBool(dictionaryOrList: any, key: NullableIndexType, defaultValue?: Bool): boolean | undefined;
    safeDictN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue: Dictionary<any>): Dictionary<any>;
    safeDictN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue?: Dictionary<any>): Dictionary<any> | undefined;
    safeDict(dictionaryOrList: any, key: NullableIndexType, defaultValue: Dictionary<any>): Dictionary<any>;
    safeDict(dictionaryOrList: any, key: NullableIndexType, defaultValue?: Dictionary<any>): Dictionary<any> | undefined;
    safeDict2(dictionaryOrList: any, key1: NullableIndexType, key2: string, defaultValue: Dictionary<any>): Dictionary<any>;
    safeDict2(dictionaryOrList: any, key1: NullableIndexType, key2: string, defaultValue?: Dictionary<any>): Dictionary<any> | undefined;
    safeListN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue: any[]): any[];
    safeListN(dictionaryOrList: any, keys: NullableIndexType[], defaultValue?: any[]): any[] | undefined;
    safeList2(dictionaryOrList: any, key1: NullableIndexType, key2: string, defaultValue: any[]): any[];
    safeList2(dictionaryOrList: any, key1: NullableIndexType, key2: string, defaultValue?: any[]): any[] | undefined;
    safeStringList(dictionaryOrList: any, keys: NullableIndexType[]): Strings;
    safeList(dictionaryOrList: any, key: NullableIndexType, defaultValue: any[]): any[];
    safeList(dictionaryOrList: any, key: NullableIndexType, defaultValue?: any[]): any[] | undefined;
    storeByKey(dict: Dict, key: NullableIndexType, value: any): void;
    handleDeltas(bookside: any, deltas: any[]): void;
    handleDelta(bookside: any, delta: any): void;
    handleBookDeltas(orderbook: WsOrderBook, deltas: any[]): void;
    handleBookDelta(orderbook: WsOrderBook, delta: any): void;
    handleDeltasWithKeys(bookSide: any, deltas: any[], priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): void;
    getCacheIndex(orderbook: NullableDict, deltas: any[]): number;
    arraysConcat(arraysOfArrays: any[]): any[];
    findTimeframe(timeframe: Str, timeframes?: NullableDict): Str;
    checkProxyUrlSettings(url?: Str, method?: Str, headers?: any, body?: any): Str;
    urlEncoderForProxyUrl(targetUrl: string): string;
    checkProxySettings(url?: Str, method?: Str, headers?: any, body?: any): Str[];
    checkWsProxySettings(): Str[];
    checkConflictingProxies(proxyAgentSet: Str, proxyUrlSet: Str): void;
    checkAddress(address?: Str, code?: Str, tag?: Str): Str;
    findMessageHashes(client: any, element: string): string[];
    filterByLimit(array: any[], limit?: Int, key?: IndexType, fromStart?: boolean): any[];
    filterBySinceLimit(array: object[] | undefined, since?: Int, limit?: Int, key?: IndexType, tail?: boolean): any[];
    filterByValueSinceLimit(array: object[] | undefined, field: IndexType, value?: Str, since?: Int, limit?: Int, key?: string, tail?: boolean): any[];
    /**
     * @method
     * @name Exchange#setSandboxMode
     * @description set the sandbox mode for the exchange
     * @param {boolean} enabled true to enable sandbox mode, false to disable it
     */
    setSandboxMode(enabled: boolean): void;
    /**
     * @method
     * @name Exchange#enableDemoTrading
     * @description enables or disables demo trading mode
     * @param {boolean} [enable] true if demo trading should be enabled, false otherwise
     */
    enableDemoTrading(enable: boolean): void;
    sign(path: string, api?: string[], method?: string, params?: Dict): Dict;
    fetchAccounts(params?: Dict): Promise<Account[]>;
    watchLiquidations(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    watchLiquidationsForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    watchMyLiquidations(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    watchMyLiquidationsForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    unWatchOrders(symbol?: Str, params?: Dict): Promise<any>;
    unWatchTrades(symbol: string, params?: Dict): Promise<any>;
    unWatchTradesForSymbols(symbols: string[], params?: Dict): Promise<any>;
    watchOHLCVForSymbols(symbolsAndTimeframes: string[][], since?: Int, limit?: Int, params?: Dict): Promise<Dictionary<Dictionary<OHLCV[]>>>;
    unWatchOHLCVForSymbols(symbolsAndTimeframes: string[][], params?: Dict): Promise<any>;
    unWatchOrderBookForSymbols(symbols: string[], params?: Dict): Promise<any>;
    unWatchPositions(symbols?: Strings, params?: Dict): Promise<any>;
    unWatchTicker(symbol: string, params?: Dict): Promise<any>;
    unWatchMarkPrice(symbol: string, params?: Dict): Promise<any>;
    unWatchMarkPrices(symbols?: Strings, params?: Dict): Promise<any>;
    fetchDepositAddresses(codes?: Strings, params?: Dict): Promise<DepositAddress[]>;
    fetchMarginMode(symbol: string, params?: Dict): Promise<MarginMode>;
    fetchMarginModes(symbols?: Strings, params?: Dict): Promise<MarginModes>;
    unWatchOrderBook(symbol: string, params?: Dict): Promise<any>;
    fetchTime(params?: Dict): Promise<Int>;
    fetchTradingLimits(symbols?: Strings, params?: Dict): Promise<Dict>;
    parseCurrency(rawCurrency: Dict): Currency;
    parseCurrencies(rawCurrencies: List): Currencies;
    parseMarket(market: Dict): Market;
    parseMarkets(markets: List): Market[];
    parseTicker(ticker: Dict, market?: Market): Ticker;
    parseDepositAddress(depositAddress: Dict, currency?: Currency): DepositAddress;
    parseTrade(trade: Dict, market?: Market): Trade;
    parseTransaction(transaction: Dict, currency?: Currency): Transaction;
    parseTransfer(transfer: Dict, currency?: Currency): TransferEntry;
    parseAccount(account: Dict): Account;
    parseLedgerEntry(item: Dict, currency?: Currency): LedgerEntry;
    parseOrder(order: Dict, market?: Market): Order;
    fetchCrossBorrowRates(params?: Dict): Promise<CrossBorrowRates>;
    fetchIsolatedBorrowRates(params?: Dict): Promise<IsolatedBorrowRates>;
    parseMarketLeverageTiers(info: any, market?: Market): LeverageTier[];
    fetchLeverageTiers(symbols?: Strings, params?: Dict): Promise<LeverageTiers>;
    parsePosition(position: Dict, market?: Market): Position;
    parseFundingRateHistory(info: Dict, market?: Market): FundingRateHistory;
    parseBorrowInterest(info: Dict, market?: Market): BorrowInterest;
    parseIsolatedBorrowRate(info: Dict, market?: Market): IsolatedBorrowRate;
    parseWsTrade(trade: Dict, market?: Market): Trade;
    parseWsOrder(order: Dict, market?: Market): Order;
    parseWsOrderTrade(trade: Dict, market?: Market): Trade;
    parseWsOHLCV(ohlcv: any, market?: Market): OHLCV;
    fetchFundingRates(symbols?: Strings, params?: Dict): Promise<FundingRates>;
    fetchFundingIntervals(symbols?: Strings, params?: Dict): Promise<FundingRates>;
    watchFundingRate(symbol: string, params?: Dict): Promise<FundingRate>;
    watchFundingRates(symbols?: Strings, params?: Dict): Promise<FundingRates>;
    unWatchFundingRates(symbols?: Strings, params?: Dict): Promise<any>;
    watchFundingRatesForSymbols(symbols: string[], params?: Dict): Promise<FundingRates>;
    transfer(code: string, amount: number, fromAccount: string, toAccount: string, params?: Dict): Promise<TransferEntry>;
    withdraw(code: string, amount: number, address: string, params?: Dict): Promise<Transaction>;
    createDepositAddress(code: string, params?: Dict): Promise<DepositAddress>;
    setLeverage(leverage: int, symbol?: Str, params?: Dict): Promise<{}>;
    fetchLeverage(symbol: string, params?: Dict): Promise<Leverage>;
    fetchLeverages(symbols?: Strings, params?: Dict): Promise<Leverages>;
    setPositionMode(hedged: boolean, symbol?: Str, params?: Dict): Promise<{}>;
    addMargin(symbol: string, amount: number, params?: Dict): Promise<MarginModification>;
    reduceMargin(symbol: string, amount: number, params?: Dict): Promise<MarginModification>;
    setMargin(symbol: string, amount: number, params?: Dict): Promise<MarginModification>;
    fetchLongShortRatio(symbol: string, timeframe?: Str, params?: Dict): Promise<LongShortRatio>;
    fetchLongShortRatioHistory(symbol?: Str, timeframe?: Str, since?: Int, limit?: Int, params?: Dict): Promise<LongShortRatio[]>;
    fetchMarginAdjustmentHistory(symbol?: Str, type?: Str, since?: Int, limit?: Int, params?: Dict): Promise<MarginModification[]>;
    setMarginMode(marginMode: string, symbol?: Str, params?: Dict): Promise<{}>;
    fetchDepositAddressesByNetwork(code: string, params?: Dict): Promise<DepositAddresses>;
    fetchOpenInterestHistory(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OpenInterest[]>;
    fetchOpenInterests(symbols?: Strings, params?: Dict): Promise<OpenInterests>;
    signIn(params?: Dict): Promise<{}>;
    fetchPaymentMethods(params?: Dict): Promise<Dict[]>;
    parseToInt(number: any): number;
    parseToNumeric(number: any): number;
    isRoundNumber(value: number): boolean;
    isEmptyString(value: any): boolean;
    safeNumberOmitZero(obj: any, key: NullableIndexType, defaultValue?: Num): Num;
    safeIntegerOmitZero(obj: any, key: NullableIndexType, defaultValue?: Int): Int;
    afterConstruct(userConfig?: Dict): void;
    hasAutocorrect(): void;
    initRestRateLimiter(): void;
    featuresGenerator(): void;
    featuresMapper(initialFeatures: Dict, marketType: string, subType?: Str): NullableDict;
    featureValue(symbol: string, methodName?: Str, paramName?: Str, defaultValue?: any): any;
    featureValueByType(marketType: string, subType: Str, methodName?: Str, paramName?: Str, defaultValue?: any): any;
    orderbookChecksumMessage(symbol: Str): string;
    getDefaultOptions(): {
        withdrawTagRequiredCurrencies: string[];
    };
    safeLedgerEntry(entry: object, currency?: Currency): LedgerEntry;
    safeCurrencyStructure(currency: Dict): CurrencyInterface;
    safeMarketStructure(market?: NullableDict): Market;
    setMarkets(markets: any, currencies?: any): Dictionary<Market>;
    setMarketsFromExchange(sourceExchange: BaseExchange): this;
    getDescribeForExtendedWsExchange(currentRestInstance: any, parentRestInstance: any, wsBaseDescribe: Dictionary<any>): any;
    safeBalance(balance: Dict): Balances;
    safeOrder(order: Dict, market?: Market): Order;
    parseOrders(orders: NullableList, market?: Market, since?: Int, limit?: Int, params?: Dict): Order[];
    calculateFeeWithRate(symbol: string, type: string, side: string, amount: number, price: number, takerOrMaker?: string, feeRate?: Num, params?: Dict): {
        type: string;
        currency: any;
        rate: number;
        cost: number;
    };
    calculateFee(symbol: string, type: string, side: string, amount: number, price: number, takerOrMaker?: string, params?: Dict): {
        type: string;
        currency: any;
        rate: number;
        cost: number;
    };
    safeLiquidation(liquidation: Dict, market?: Market): Liquidation;
    safeTrade(trade: Dict, market?: Market): Trade;
    createCcxtTradeId(timestamp?: Int, side?: Str, amount?: Str, price?: Str, takerOrMaker?: Str): Str;
    parsedFeeAndFees(container: any): (any[] | Dictionary<any>)[];
    parseFeeNumeric(fee: any): Dict;
    findNearestCeiling(arr: number[], providedValue: number): number;
    addKeyInArrayItems(obj: any, keyName: any): Dict[];
    invertFlatStringDictionary(dict: Dict): Dict;
    stringToBase16(str: any): string;
    reduceFeesByCurrency(fees: any): Dict[];
    safeTicker(ticker: Dict, market?: Market): Ticker;
    fetchBorrowRate(code: string, amount: number, params?: Dict): Promise<{}>;
    repayCrossMargin(code: string, amount: number, params?: Dict): Promise<MarginLoan>;
    repayIsolatedMargin(symbol: string, code: string, amount: number, params?: Dict): Promise<MarginLoan>;
    borrowCrossMargin(code: string, amount: number, params?: Dict): Promise<MarginLoan>;
    borrowIsolatedMargin(symbol: string, code: string, amount: number, params?: Dict): Promise<MarginLoan>;
    borrowMargin(code: string, amount: number, symbol?: Str, params?: Dict): Promise<MarginLoan>;
    repayMargin(code: string, amount: number, symbol?: Str, params?: Dict): Promise<MarginLoan>;
    fetchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    fetchSpotOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    fetchContractOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    fetchOHLCVWs(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    watchOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    convertTradingViewToOHLCV(ohlcvs: NullableDict, timestamp?: string, open?: string, high?: string, low?: string, close?: string, volume?: string, ms?: boolean): OHLCV[];
    convertOHLCVToTradingView(ohlcvs: number[][], timestamp?: string, open?: string, high?: string, low?: string, close?: string, volume?: string, ms?: boolean): Dict;
    fetchWebEndpoint(method: string, endpointMethod: any, returnAsJson: boolean, startRegex?: Str, endRegex?: Str): Promise<any>;
    marketIds(symbols: string[]): string[];
    marketIds(symbols?: Strings): Strings;
    currencyIds(codes: string[]): string[];
    currencyIds(codes?: Strings): Strings;
    marketsForSymbols(symbols?: Strings): Market[] | undefined;
    marketSymbols(symbols: Strings, type: Str | undefined, allowEmpty: false, sameTypeOnly?: boolean, sameSubTypeOnly?: boolean): string[];
    marketSymbols(symbols: string[], type?: Str, allowEmpty?: boolean, sameTypeOnly?: boolean, sameSubTypeOnly?: boolean): string[];
    marketSymbols(symbols?: Strings, type?: Str, allowEmpty?: boolean, sameTypeOnly?: boolean, sameSubTypeOnly?: boolean): Strings;
    marketCodes(codes?: Strings): Strings;
    parseOrderBookBidsAsks(bidasks: any, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): Num[][];
    parseOrderBookBidsAsksL3(bidasks: any, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): any[][];
    filterByKey(objects: any[], key: IndexType, value?: Str): Dict[];
    filterBySymbol(objects: any[], symbol?: Str): Dict[];
    parseOHLCV(ohlcv: any, market?: Market): OHLCV;
    safeNetwork(network: Dict): {
        info: any;
        id: Str;
        name: Str;
        network: Str;
        active: boolean | undefined;
        deposit: boolean | undefined;
        withdraw: boolean | undefined;
        fee: Num;
        precision: Num;
        limits: {
            withdraw: {
                min: Num;
                max: Num;
            };
            deposit: {
                min: Num;
                max: Num;
            };
        };
    };
    networkCodeToId(networkCode: Str, currencyCode?: Str): Str;
    networkIdToCode(networkId?: Str, currencyCode?: Str): Str;
    handleNetworkCodeAndParams(params: Dict): [Str, Dict];
    selectNetworkKeyFromNetworks(currencyCode: string, networkCode: Str, indexedNetworkEntries: Dict, isIndexedByUnifiedNetworkCode?: boolean): Str;
    safeNumber2(dictionary: object | undefined, key1: NullableIndexType, key2: NullableIndexType, d?: Num): number;
    parseOrderBook(orderbook: object | undefined, symbol: Str, timestamp?: Int, bidsKey?: string, asksKey?: string, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): OrderBook;
    parseOrderBookL3(orderbook: object | undefined, symbol: Str, timestamp?: Int, bidsKey?: string, asksKey?: string, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): OrderBookL3;
    parseOHLCVs(ohlcvs: NullableList, market?: Market, timeframe?: string, since?: Int, limit?: Int, tail?: Bool): OHLCV[];
    parseLeverageTiers(response: any, symbols?: Strings, marketIdKey?: Str): LeverageTiers;
    loadTradingLimits(symbols?: Strings, reload?: boolean, params?: Dict): Promise<Dict | undefined>;
    safePosition(position: Dict): Position;
    parsePositions(positions: List, symbols?: Strings, params?: Dict): Position[];
    parseADLRank(info: Dict, market?: Market): ADL;
    parseADLRanks(ranks: List, symbols?: Strings, params?: Dict): ADL[];
    parseAccounts(accounts: NullableList, params?: Dict): Account[];
    parseTradesHelper(isWs: boolean, trades: List, market?: Market, since?: Int, limit?: Int, params?: Dict): Trade[];
    parseTrades(trades: List, market?: Market, since?: Int, limit?: Int, params?: Dict): Trade[];
    parseWsTrades(trades: List, market?: Market, since?: Int, limit?: Int, params?: Dict): Trade[];
    parseTransactions(transactions: List, currency?: Currency, since?: Int, limit?: Int, params?: Dict): Transaction[];
    parseTransfers(transfers: List, currency?: Currency, since?: Int, limit?: Int, params?: Dict): TransferEntry[];
    parseLedger(data: any, currency?: Currency, since?: Int, limit?: Int, params?: Dict): LedgerEntry[];
    nonce(): int;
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
    incrementingNonce(): int;
    setHeaders(headers: any): any;
    currencyId(code: Str): Str;
    marketId(symbol: Str): Str;
    symbol(symbol: Str): string;
    handleParamString(params: object, paramName: string, defaultValue: string): [string, Dict];
    handleParamString(params: object, paramName: string, defaultValue?: string): [Str, Dict];
    handleParamString2(params: object, paramName1: string, paramName2: string, defaultValue: string): [string, Dict];
    handleParamString2(params: object, paramName1: string, paramName2: string, defaultValue?: string): [Str, Dict];
    handleParamInteger(params: object, paramName: string, defaultValue?: Int): [Int, Dict];
    handleParamInteger2(params: object, paramName1: string, paramName2: string, defaultValue?: Int): [Int, Dict];
    handleParamBool(params: object, paramName: string, defaultValue?: Bool): [Bool, object];
    handleParamBool2(params: object, paramName1: string, paramName2: string, defaultValue?: Bool): [Bool, object];
    resolvePath(path: any, params: any): any[];
    getListFromObjectValues(objects: any, key: IndexType): string[];
    getSymbolsForMarketType(marketType?: Str, subType?: Str, symbolWithActiveStatus?: boolean, symbolWithUnknownStatus?: boolean): string[];
    filterByArray(objects: Dictionary<any> | object[] | undefined, key: IndexType, values?: any, indexed?: boolean): any;
    filterOutByArray(objects: any, key: IndexType, values?: any, indexed?: boolean): any;
    fetch2(path: string, api?: string[], method?: string, params?: Dict, config?: Dict): Promise<any>;
    request(path: string, api?: string[], method?: string, params?: Dict, config?: Dict): Promise<any>;
    loadAccounts(reload?: boolean, params?: Dict): Promise<Account[]>;
    buildOHLCVC(trades: Trade[], timeframe?: string, since?: number, limit?: number): OHLCVC[];
    parseTradingViewOHLCV(ohlcvs: any, market?: Market, timeframe?: string, since?: Int, limit?: Int): OHLCV[];
    fetchBorrowInterest(code?: Str, symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<BorrowInterest[]>;
    fetchLedger(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<LedgerEntry[]>;
    fetchLedgerEntry(id: string, code?: Str, params?: Dict): Promise<LedgerEntry>;
    parseOrderBookBidAsk(bidask: any, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): Num[];
    parseOrderBookBidAskL3(bidask: any, priceKey?: IndexType, amountKey?: IndexType, countOrIdKey?: IndexType): any[];
    safeCurrency(currencyId?: Str, currency?: Currency): CurrencyInterface;
    safeMarket(marketId?: Str, market?: Market, delimiter?: Str, marketType?: Str): MarketInterface;
    marketOrNull(symbol?: Str): Market;
    checkRequiredCredentials(error?: boolean): boolean;
    oath(): string;
    fetchBalance(params?: Dict): Promise<Balances>;
    fetchBalanceWs(params?: Dict): Promise<Balances>;
    parseBalance(response: Dict): Balances;
    watchBalance(params?: Dict): Promise<Balances>;
    fetchPartialBalance(part: string, params?: Dict): Promise<Balance>;
    fetchFreeBalance(params?: Dict): Promise<Balance>;
    fetchUsedBalance(params?: Dict): Promise<Balance>;
    fetchTotalBalance(params?: Dict): Promise<Balance>;
    fetchStatus(params?: Dict): Promise<Status>;
    fetchTransactionFee(code: string, params?: Dict): Promise<{}>;
    fetchTransactionFees(codes?: Strings, params?: Dict): Promise<{}>;
    fetchDepositWithdrawFees(codes?: Strings, params?: Dict): Promise<DepositWithdrawFees>;
    fetchDepositWithdrawFee(code: string, params?: Dict): Promise<DepositWithdrawFee>;
    getSupportedMapping(key: Str, mapping?: Dict): string;
    fetchCrossBorrowRate(code: string, params?: Dict): Promise<CrossBorrowRate>;
    fetchIsolatedBorrowRate(symbol: string, params?: Dict): Promise<IsolatedBorrowRate>;
    requireValue<T>(value: T | undefined, message?: Str): T;
    handleOptionAndParams<T>(params: object, methodName: string, optionName: string, defaultValue: T): [T, Dict];
    handleOptionAndParams(params: object, methodName: Str, optionName: string, defaultValue?: any): [any, Dict];
    handleOptionAndParams2<T>(params: object, methodName1: string, optionName1: string, optionName2: string, defaultValue: T): [T, Dict];
    handleOptionAndParams2(params: object, methodName1: string, optionName1: string, optionName2: string, defaultValue?: any): [any, Dict];
    handleOptionStringAndParams(params: Dict, methodName: Str, optionName: string, defaultValue: string): [string, Dict];
    handleOptionStringAndParams(params: Dict, methodName: Str, optionName: string, defaultValue?: Str): [Str, Dict];
    handleOptionStringAndParams2(params: Dict, methodName: string, optionName1: string, optionName2: string, defaultValue: string): [string, Dict];
    handleOptionStringAndParams2(params: Dict, methodName: string, optionName1: string, optionName2: string, defaultValue?: Str): [Str, Dict];
    handleOptionBoolAndParams(params: Dict, methodName: Str, optionName: string, defaultValue: boolean): [boolean, Dict];
    handleOptionBoolAndParams(params: Dict, methodName: Str, optionName: string, defaultValue?: Bool): [Bool, Dict];
    handleOptionBoolAndParams2(params: Dict, methodName: string, optionName1: string, optionName2: string, defaultValue: boolean): [boolean, Dict];
    handleOptionBoolAndParams2(params: Dict, methodName: string, optionName1: string, optionName2: string, defaultValue?: Bool): [Bool, Dict];
    handleOptionIntegerAndParams(params: object, methodName: Str, optionName: string, defaultValue: number): [number, Dict];
    handleOptionIntegerAndParams(params: object, methodName: Str, optionName: string, defaultValue?: Int): [Int, Dict];
    handleOptionIntegerAndParams2(params: object, methodName: string, optionName1: string, optionName2: string, defaultValue: number): [number, Dict];
    handleOptionIntegerAndParams2(params: object, methodName: string, optionName1: string, optionName2: string, defaultValue?: Int): [Int, Dict];
    handleOption(methodName: string, optionName: string, defaultValue?: any): any;
    handleMarketTypeAndParams(methodName: string, market?: Market, params?: Dict, defaultValue?: Str): [string, Dict];
    handleSubTypeAndParams(methodName: string, market?: Market, params?: Dict, defaultValue?: any): [SubType, Dict];
    handleMarginModeAndParams(methodName: string, params: Dict, defaultValue: string): [string, Dict];
    handleMarginModeAndParams(methodName: string, params?: Dict, defaultValue?: Str): [Str, Dict];
    throwExactlyMatchedException(exact: Dict, string: Str, message: Str): void;
    throwBroadlyMatchedException(broad: Dict, string: Str, message: Str): void;
    findBroadlyMatchedKey(broad: Dict, errorString: Str): Str;
    handleErrors(code: int, reason: string, url: string, method: string, headers: Dict, body: string, response: any, requestHeaders: NullableDict, requestBody: Str): Bool;
    calculateRateLimiterCost(api: string[], method: string, path: string, params: any, config?: Dict): any;
    fetchSpotTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchContractTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchOrderBooks(symbols?: Strings, limit?: Int, params?: Dict): Promise<OrderBooks>;
    unWatchTickers(symbols?: Strings, params?: Dict): Promise<any>;
    unWatchFundingRate(symbol: string, params?: Dict): Promise<any>;
    createTwapOrder(symbol: string, side: OrderSide, amount: number, duration: number, params?: Dict): Promise<Order>;
    createConvertTrade(id: string, fromCode: string, toCode: string, amount?: Num, params?: Dict): Promise<Conversion>;
    fetchConvertTrade(id: string, code?: Str, params?: Dict): Promise<Conversion>;
    fetchConvertTradeHistory(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Conversion[]>;
    fetchPositionMode(symbol?: Str, params?: Dict): Promise<PositionModeInfo>;
    fetchADLRank(symbol: string, params?: Dict): Promise<ADL>;
    fetchPositionsADLRank(symbols?: Strings, params?: Dict): Promise<ADL[]>;
    fetchPositionADLRank(symbol: string, params?: Dict): Promise<ADL>;
    setTakeProfitAndStopLossParams(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, takeProfit?: Num, stopLoss?: Num, params?: Dict): Dict;
    createSpotOrders(orders: OrderRequest[], params?: Dict): Promise<Order[]>;
    createContractOrders(orders: OrderRequest[], params?: Dict): Promise<Order[]>;
    cancelSpotOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    cancelContractOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    cancelAllSpotOrders(symbol?: Str, params?: Dict): Promise<Order[]>;
    cancelAllContractOrders(symbol?: Str, params?: Dict): Promise<Order[]>;
    cancelAllOrdersAfter(timeout: Int, params?: Dict): Promise<{}>;
    cancelOrdersForSymbols(orders: CancellationRequest[], params?: Dict): Promise<Order[]>;
    fetchMyLiquidations(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    fetchLiquidations(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Liquidation[]>;
    fetchGreeks(symbol: string, params?: Dict): Promise<Greeks>;
    fetchAllGreeks(symbols?: Strings, params?: Dict): Promise<AllGreeks>;
    fetchOptionChain(code: string, params?: Dict): Promise<OptionChain>;
    fetchOption(symbol: string, params?: Dict): Promise<Option>;
    fetchConvertQuote(fromCode: string, toCode: string, amount?: Num, params?: Dict): Promise<Conversion>;
    fetchDepositsWithdrawals(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    fetchDeposits(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    fetchWithdrawals(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    fetchDepositsWs(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    fetchWithdrawalsWs(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    fetchFundingRateHistory(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<FundingRateHistory[]>;
    fetchFundingHistory(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<FundingHistory[]>;
    parseLastPrice(price: Dict, market?: Market): LastPrice;
    fetchDepositAddress(code: string, params?: Dict): Promise<DepositAddress>;
    fetchContractDepositAddress(code: string, params?: Dict): Promise<DepositAddress>;
    account(): BalanceAccount;
    /**
     * @ignore
     * @method
     * @description merges a per-market (isolated margin) account into a flat code-keyed balance dict, summing string fields when the code recurs across markets
     * @param {object} result the code-keyed balance dict being built
     * @param {string} code unified currency code
     * @param {object} account a balance account with string free/used/total/debt
     * @returns {object} result — callers MUST reassign the return value to their own result: PHP arrays are passed by value, so the mutation is not visible through the argument
     */
    mergeBalanceAccount(result: Dict, code: string, account: Dict): Dict;
    commonCurrencyCode(code: string): string;
    currency(code: Str): CurrencyInterface;
    market(symbol: Str): MarketInterface;
    createExpiredOptionMarket(symbol: string): MarketInterface;
    isLeveragedCurrency(currencyCode: string, checkBaseCoin?: Bool, existingCurrencies?: NullableDict): boolean;
    costToPrecision(symbol: Str, cost: any): Str;
    priceToPrecision(symbol: Str, price: any): Str;
    amountToPrecision(symbol: Str, amount: any): Str;
    feeToPrecision(symbol: Str, fee: any): Str;
    currencyToPrecision(code: Str, fee: any, networkCode?: Str): Str;
    forceString(value: any): Str;
    isTickPrecision(): boolean;
    isSignificantPrecision(): boolean;
    safeNumber(obj: any, key: NullableIndexType, defaultNumber?: Num): Num;
    safeNumberN(obj: object, arr: NullableIndexType[], defaultNumber?: Num): Num;
    parsePrecision(precision?: string): Str;
    integerPrecisionToAmount(precision: Str): Str;
    loadTimeDifference(params?: Dict): Promise<any>;
    implodeHostname(url: string): string;
    fetchMarketLeverageTiers(symbol: string, params?: Dict): Promise<LeverageTier[]>;
    createSubAccount(name: string, params?: Dict): Promise<{}>;
    safeCurrencyCode(currencyId: Str, currency?: Currency): Str;
    filterBySymbolSinceLimit(array: object[] | undefined, symbol?: Str, since?: Int, limit?: Int, tail?: boolean): any[];
    filterByCurrencySinceLimit(array: object[] | undefined, code?: Str, since?: Int, limit?: Int, tail?: boolean): any[];
    filterBySymbolsSinceLimit(array: object[] | undefined, symbols?: Strings, since?: Int, limit?: Int, tail?: boolean): any[];
    parseLastPrices(pricesData: any, symbols?: Strings, params?: Dict): LastPrices;
    parseLastPricesList(pricesData: Dict[], symbols?: Strings, params?: Dict): LastPrices;
    parseLastPricesDict(pricesData: Dict, symbols?: Strings, params?: Dict): LastPrices;
    parseTickers(tickers: any, symbols?: Strings, params?: Dict): Tickers;
    parseTickersList(tickers: Dict[], symbols?: Strings, params?: Dict): Tickers;
    parseTickersDict(tickers: Dict, symbols?: Strings, params?: Dict): Tickers;
    parseDepositAddresses(addresses: List, codes?: Strings, indexed?: boolean, params?: Dict): DepositAddress[];
    parseBorrowInterests(response: List, market?: Market): BorrowInterest[];
    parseBorrowRate(info: any, currency?: Currency): Dict;
    parseBorrowRateHistory(response: object[], code: Str, since: Int, limit: Int): any[];
    parseIsolatedBorrowRates(info: List): IsolatedBorrowRates;
    parseFundingRateHistories(response: Dict[], market?: Market, since?: Int, limit?: Int): FundingRateHistory[];
    safeSymbol(marketId: Str, market?: Market, delimiter?: Str, marketType?: Str): string;
    parseFundingRate(contract: NullableDict, market?: Market): FundingRate;
    parseFundingRates(response: Dict[], symbols?: Strings): FundingRates;
    parseLongShortRatio(info: Dict, market?: Market): LongShortRatio;
    parseLongShortRatioHistory(response: Dict[], market?: Market, since?: Int, limit?: Int): LongShortRatio[];
    handleTriggerPricesAndParams(symbol: any, params: Dict, omitParams?: boolean): [Str, Str, Str, Dict];
    handleTriggerDirectionAndParams(params: Dict, exchangeSpecificKey?: Str, allowEmpty?: Bool): [Str, Dict];
    handleTriggerAndParams(params: Dict): [Bool, Dict];
    isTriggerOrder(params: Dict): [Bool, Dict];
    isPostOnly(isMarketOrder: boolean, exchangeSpecificParam: boolean, params?: Dict): boolean;
    handlePostOnly(isMarketOrder: boolean, exchangeSpecificPostOnlyOption: boolean, params?: Dict): [boolean, Dict];
    fetchLastPrices(symbols?: Strings, params?: Dict): Promise<LastPrices>;
    fetchTradingFees(params?: Dict): Promise<TradingFees>;
    fetchTradingFeesWs(params?: Dict): Promise<TradingFees>;
    fetchConvertCurrencies(params?: Dict): Promise<Currencies>;
    parseOpenInterest(interest: NullableDict, market?: Market): OpenInterest;
    parseOpenInterests(response: List, symbols?: Strings): OpenInterests;
    parseOpenInterestsHistory(response: object[], market?: Market, since?: Int, limit?: Int): OpenInterest[];
    fetchFundingRate(symbol: string, params?: Dict): Promise<FundingRate>;
    fetchFundingInterval(symbol: string, params?: Dict): Promise<FundingRate>;
    fetchMarkOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    fetchIndexOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    fetchPremiumIndexOHLCV(symbol: string, timeframe?: string, since?: Int, limit?: Int, params?: Dict): Promise<OHLCV[]>;
    handleTimeInForce(params?: Dict): Str;
    convertTypeToAccount(account: string): string;
    checkRequiredArgument(methodName: string, argument: any, argumentName: string, options?: string[]): void;
    checkRequiredMarginArgument(methodName: string, symbol: Str, marginMode: string): void;
    parseDepositWithdrawFees(response: any, codes?: Strings, currencyIdKey?: Str): Dict;
    parseDepositWithdrawFee(fee: NullableDict, currency?: Currency): any;
    depositWithdrawFee(info: NullableDict): Dict;
    assignDefaultDepositWithdrawFees(fee: Dict, currency?: Currency): Dict;
    parseIncome(info: Dict, market?: Market): object;
    parseIncomes(incomes: Dict[], market?: Market, since?: Int, limit?: Int): FundingHistory[];
    getMarketFromSymbols(symbols: string[]): MarketInterface;
    getMarketFromSymbols(symbols?: Strings): Market;
    parseWsOHLCVs(ohlcvs: object[], market?: Market, timeframe?: string, since?: Int, limit?: Int): OHLCV[];
    fetchTransactions(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Transaction[]>;
    filterByArrayPositions(objects: Dictionary<any> | object[] | undefined, key: IndexType, values?: any): Position[];
    filterByArrayTickers(objects: Dictionary<any> | object[] | undefined, key: IndexType, values?: any): Dictionary<Ticker>;
    filterByArrayADLRanks(objects: Dictionary<any> | object[] | undefined, key: IndexType, values?: any, indexed?: boolean): ADL[];
    createOHLCVObject(symbol: string, timeframe: string, data: OHLCV[]): Dictionary<Dictionary<OHLCV[]>>;
    handleMaxEntriesPerRequestAndParams(method: string, maxEntriesPerRequest?: Int, params?: Dict): [Int, any];
    fetchPaginatedCallDynamic(method: string, symbol?: Str, since?: Int, limit?: Int, params?: Dict, maxEntriesPerRequest?: Int, removeRepeated?: boolean): Promise<any[]>;
    safeDeterministicCall(method: string, symbol?: Str, since?: Int, limit?: Int, timeframe?: Str, params?: Dict): Promise<any>;
    fetchPaginatedCallDeterministic(method: string, symbol?: Str, since?: Int, limit?: Int, timeframe?: Str, params?: Dict, maxEntriesPerRequest?: Int): Promise<any[]>;
    fetchPaginatedCallCursor(method: string, symbol?: Str | Strings, since?: Int, limit?: Int, params?: Dict, cursorReceived?: Str, cursorSent?: Str, cursorIncrement?: Int, maxEntriesPerRequest?: Int): Promise<any[]>;
    fetchPaginatedCallIncremental(method: string, symbol?: Str, since?: Int, limit?: Int, params?: Dict, pageKey?: Str, maxEntriesPerRequest?: Int): Promise<any[]>;
    sortCursorPaginatedResult(result: any[]): any[];
    removeRepeatedElementsFromArray(input: any[], fallbackToTimestamp?: boolean): any[];
    removeRepeatedTradesFromArray(input: Dict[]): any;
    removeKeysFromDict(dict: Dict, removeKeys: string[]): Dict;
    handleUntilOption(key: string, request: Dict, params: Dict, multiplier?: number): [Dict, Dict];
    safeOpenInterest(interest: Dict, market?: Market): OpenInterest;
    parseLiquidation(liquidation: any, market?: Market): Liquidation;
    parseLiquidations(liquidations: Dict[], market?: Market, since?: Int, limit?: Int): Liquidation[];
    parseGreeks(greeks: Dict, market?: Market): Greeks;
    parseAllGreeks(greeks: any, symbols?: Strings, params?: Dict): AllGreeks;
    parseAllGreeksList(greeks: Dict[], symbols?: Strings, params?: Dict): AllGreeks;
    parseAllGreeksDict(greeks: Dict, symbols?: Strings, params?: Dict): AllGreeks;
    parseOption(chain: Dict, currency?: Currency, market?: Market): Option;
    parseOptionChain(response: Dict[], currencyKey?: Str, symbolKey?: Str): OptionChain;
    parseMarginModes(response: object[], symbols?: Strings, symbolKey?: Str, marketType?: MarketType | undefined): MarginModes;
    parseMarginMode(marginMode: Dict, market?: Market): MarginMode;
    parseLeverages(response: object[], symbols?: Strings, symbolKey?: Str, marketType?: MarketType | undefined): Leverages;
    parseLeverage(leverage: Dict, market?: Market): Leverage;
    parseConversions(conversions: List, code?: Str, fromCurrencyKey?: Str, toCurrencyKey?: Str, since?: Int, limit?: Int, params?: Dict): Conversion[];
    parseConversion(conversion: Dict, fromCurrency?: Currency, toCurrency?: Currency): Conversion;
    convertExpireDate(date: Str): Str;
    convertExpireDateToMarketIdDate(date: Str): Str;
    convertMarketIdExpireDate(date: Str): Str;
    loadMarketsAndSignIn(): Promise<void>;
    parseMarginModification(data: Dict, market?: Market): MarginModification;
    parseMarginModifications(response: Dict[], symbols?: Strings, symbolKey?: Str, marketType?: MarketType | undefined): MarginModification[];
    fetchTransfer(id: string, code?: Str, params?: Dict): Promise<TransferEntry>;
    fetchTransfers(code?: Str, since?: Int, limit?: Int, params?: Dict): Promise<TransferEntry[]>;
    unWatchOHLCV(symbol: string, timeframe?: string, params?: Dict): Promise<any>;
    withdrawWs(code: string, amount: number, address: string, params?: Dict): Promise<Transaction>;
    unWatchMyTrades(symbol?: Str, params?: Dict): Promise<any>;
    fetchOrdersByStatusWs(status: string, symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    unWatchBidsAsks(symbols?: Strings, params?: Dict): Promise<any>;
    cleanUnsubscription(client: any, subHash: Str, unsubHash: Str, subHashIsPrefix?: boolean): void;
    cleanCache(subscription: Dict | undefined): void;
    timeframeFromMilliseconds(ms: number): string;
    isUTAEnabled(params?: Dict): Promise<boolean>;
}
export default class Exchange extends BaseExchange {
    closePosition(symbol: string, side?: Str, params?: Dict): Promise<Order>;
    closeAllPositions(params?: Dict): Promise<Position[]>;
    editOrders(orders: OrderRequest[], params?: Dict): Promise<Order[]>;
    fetchCanceledAndClosedOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchPositionHistory(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    fetchPositionsHistory(symbols?: Strings, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    fetchPositionsRisk(symbols?: Strings, params?: Dict): Promise<Position[]>;
    fetchPositionsForSymbol(symbol: string, params?: Dict): Promise<Position[]>;
    fetchPositionsForSymbolWs(symbol: string, params?: Dict): Promise<Position[]>;
    watchPosition(symbol?: Str, params?: Dict): Promise<Position>;
    watchMyTradesForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    watchTradesForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    fetchBidsAsks(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchMarkPrice(symbol: string, params?: Dict): Promise<Ticker>;
    fetchMarkPrices(symbols?: Strings, params?: Dict): Promise<Tickers>;
    watchBidsAsks(symbols?: Strings, params?: Dict): Promise<Tickers>;
    watchMarkPrice(symbol: string, params?: Dict): Promise<Ticker>;
    watchMarkPrices(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchL3OrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBookL3>;
    watchOrderBookForSymbols(symbols: string[], limit?: Int, params?: Dict): Promise<OrderBook>;
    watchOrdersForSymbols(symbols: string[], since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    cancelAllOrdersWs(symbol?: Str, params?: Dict): Promise<Order[]>;
    cancelOrderWs(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    cancelOrdersWs(ids: string[], symbol?: Str, params?: Dict): Promise<Order[]>;
    createLimitBuyOrderWs(symbol: string, amount: number, price: number, params?: Dict): Promise<Order>;
    createLimitOrderWs(symbol: string, side: OrderSide, amount: number, price: number, params?: Dict): Promise<Order>;
    createLimitSellOrderWs(symbol: string, amount: number, price: number, params?: Dict): Promise<Order>;
    createMarketBuyOrderWs(symbol: string, amount: number, params?: Dict): Promise<Order>;
    createMarketOrderWithCostWs(symbol: string, side: OrderSide, cost: number, params?: Dict): Promise<Order>;
    createMarketOrderWs(symbol: string, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createMarketSellOrderWs(symbol: string, amount: number, params?: Dict): Promise<Order>;
    createOrderWithTakeProfitAndStopLossWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, takeProfit?: Num, stopLoss?: Num, params?: Dict): Promise<Order>;
    createOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createOrdersWs(orders: OrderRequest[], params?: Dict): Promise<Order[]>;
    createPostOnlyOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createReduceOnlyOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createStopLimitOrderWs(symbol: string, side: OrderSide, amount: number, price: number, triggerPrice: number, params?: Dict): Promise<Order>;
    createStopLossOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, stopLossPrice?: Num, params?: Dict): Promise<Order>;
    createStopMarketOrderWs(symbol: string, side: OrderSide, amount: number, triggerPrice: number, params?: Dict): Promise<Order>;
    createStopOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, triggerPrice?: Num, params?: Dict): Promise<Order>;
    createTakeProfitOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, takeProfitPrice?: Num, params?: Dict): Promise<Order>;
    createTrailingAmountOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, trailingAmount?: Num, trailingTriggerPrice?: Num, params?: Dict): Promise<Order>;
    createTrailingPercentOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, trailingPercent?: Num, trailingTriggerPrice?: Num, params?: Dict): Promise<Order>;
    createTriggerOrderWs(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, triggerPrice?: Num, params?: Dict): Promise<Order>;
    editOrderWs(id: string, symbol: string, type: OrderType, side: OrderSide, amount?: Num, price?: Num, params?: Dict): Promise<Order>;
    fetchClosedOrdersWs(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchMyTradesWs(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    fetchOpenOrdersWs(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchOrderBookWs(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    fetchOrderWs(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    fetchOrdersWs(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchPositionWs(symbol: string, params?: Dict): Promise<Position[]>;
    fetchPositionsWs(symbols?: Strings, params?: Dict): Promise<Position[]>;
    fetchTickerWs(symbol: string, params?: Dict): Promise<Ticker>;
    fetchTickersWs(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchTradesWs(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    loadOrderBook(client: any, messageHash: string, symbol: string, limit?: Int, params?: Dict): Promise<void>;
    fetchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    watchTrades(symbol: string, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    fetchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    fetchRestOrderBookSafe(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook | undefined>;
    watchOrderBook(symbol: string, limit?: Int, params?: Dict): Promise<OrderBook>;
    fetchOpenInterest(symbol: string, params?: Dict): Promise<OpenInterest>;
    fetchL2OrderBook(symbol: string, limit?: Int, params?: Dict): Promise<any>;
    editLimitBuyOrder(id: string, symbol: string, amount: number, price?: Num, params?: Dict): Promise<Order>;
    editLimitSellOrder(id: string, symbol: string, amount: number, price?: Num, params?: Dict): Promise<Order>;
    editLimitOrder(id: string, symbol: string, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    editOrder(id: string, symbol: string, type: OrderType, side: OrderSide, amount?: Num, price?: Num, params?: Dict): Promise<Order>;
    editOrderWithClientOrderId(clientOrderId: string, symbol: string, type: OrderType, side: OrderSide, amount?: Num, price?: Num, params?: Dict): Promise<Order>;
    fetchPosition(symbol: string, params?: Dict): Promise<Position>;
    watchPositions(symbols?: Strings, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    watchPositionForSymbols(symbols?: Strings, since?: Int, limit?: Int, params?: Dict): Promise<Position[]>;
    fetchPositions(symbols?: Strings, params?: Dict): Promise<Position[]>;
    fetchTicker(symbol: string, params?: Dict): Promise<Ticker>;
    watchTicker(symbol: string, params?: Dict): Promise<Ticker>;
    fetchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    watchTickers(symbols?: Strings, params?: Dict): Promise<Tickers>;
    fetchOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    /**
     * @method
     * @name fetchOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    fetchOrderWithClientOrderId(clientOrderId: string, symbol?: Str, params?: Dict): Promise<Order>;
    fetchOrderStatus(id: string, symbol?: Str, params?: Dict): Promise<Str>;
    fetchUnifiedOrder(order: Order, params?: Dict): Promise<Order>;
    createOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createTrailingAmountOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, trailingAmount?: Num, trailingTriggerPrice?: Num, params?: Dict): Promise<Order>;
    createTrailingPercentOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, trailingPercent?: Num, trailingTriggerPrice?: Num, params?: Dict): Promise<Order>;
    createMarketOrderWithCost(symbol: string, side: OrderSide, cost: number, params?: Dict): Promise<Order>;
    createMarketBuyOrderWithCost(symbol: string, cost: number, params?: Dict): Promise<Order>;
    createMarketSellOrderWithCost(symbol: string, cost: number, params?: Dict): Promise<Order>;
    createTriggerOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, triggerPrice?: Num, params?: Dict): Promise<Order>;
    createStopLossOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, stopLossPrice?: Num, params?: Dict): Promise<Order>;
    createTakeProfitOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, takeProfitPrice?: Num, params?: Dict): Promise<Order>;
    createOrderWithTakeProfitAndStopLoss(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, takeProfit?: Num, stopLoss?: Num, params?: Dict): Promise<Order>;
    createOrders(orders: OrderRequest[], params?: Dict): Promise<Order[]>;
    cancelOrder(id: string, symbol?: Str, params?: Dict): Promise<Order>;
    /**
     * @method
     * @name cancelOrderWithClientOrderId
     * @description create a market order by providing the symbol, side and cost
     * @param {string} clientOrderId client order Id
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    cancelOrderWithClientOrderId(clientOrderId: string, symbol?: Str, params?: Dict): Promise<Order>;
    cancelOrders(ids: string[], symbol?: Str, params?: Dict): Promise<Order[]>;
    /**
     * @method
     * @name cancelOrdersWithClientOrderIds
     * @description create a market order by providing the symbol, side and cost
     * @param {string[]} clientOrderIds client order Ids
     * @param {string} symbol unified symbol of the market to create an order in
     * @param {object} [params] extra parameters specific to the exchange API endpoint
     * @returns {object} an [order structure]{@link https://docs.ccxt.com/?id=order-structure}
     */
    cancelOrdersWithClientOrderIds(clientOrderIds: string[], symbol?: Str, params?: Dict): Promise<Order[]>;
    cancelAllOrders(symbol?: Str, params?: Dict): Promise<Order[]>;
    cancelUnifiedOrder(order: Order, params?: Dict): Promise<Order>;
    fetchOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchOrderTrades(id: string, symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    watchOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchOpenOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchClosedOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchCanceledOrders(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Order[]>;
    fetchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    watchMyTrades(symbol?: Str, since?: Int, limit?: Int, params?: Dict): Promise<Trade[]>;
    createLimitOrder(symbol: string, side: OrderSide, amount: number, price: number, params?: Dict): Promise<Order>;
    createMarketOrder(symbol: string, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createLimitBuyOrder(symbol: string, amount: number, price: number, params?: Dict): Promise<Order>;
    createLimitSellOrder(symbol: string, amount: number, price: number, params?: Dict): Promise<Order>;
    createMarketBuyOrder(symbol: string, amount: number, params?: Dict): Promise<Order>;
    createMarketSellOrder(symbol: string, amount: number, params?: Dict): Promise<Order>;
    createPostOnlyOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createReduceOnlyOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, params?: Dict): Promise<Order>;
    createStopOrder(symbol: string, type: OrderType, side: OrderSide, amount: number, price?: Num, triggerPrice?: Num, params?: Dict): Promise<Order>;
    createStopLimitOrder(symbol: string, side: OrderSide, amount: number, price: number, triggerPrice: number, params?: Dict): Promise<Order>;
    createStopMarketOrder(symbol: string, side: OrderSide, amount: number, triggerPrice: number, params?: Dict): Promise<Order>;
    fetchTradingFee(symbol: string, params?: Dict): Promise<TradingFeeInterface>;
}
export { Exchange, };
