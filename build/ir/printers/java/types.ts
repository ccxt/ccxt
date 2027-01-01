// Java type mapping, reserved identifiers, string escaping, and BaseExchange/Exchange
// signature tables for the pure exhaustive-switch Java Typed IR printer.

import { assertNever, unwrapNullable, type IRType } from '../../types.js';
import type { MethodInfo } from '../../../generateJavaWrappers.js';

export const JAVA_RESERVED_MAP: Record<string, string> = {
    abstract: 'abstract_',
    assert: 'assert_',
    boolean: 'boolean_',
    break: 'break_',
    byte: 'byte_',
    case: 'case_',
    catch: 'catch_',
    char: 'char_',
    class: 'class_',
    const: 'const_',
    continue: 'continue_',
    default: 'default_',
    do: 'do_',
    double: 'double_',
    else: 'else_',
    enum: 'enum_',
    extends: 'extends_',
    final: 'final_',
    finally: 'finally_',
    float: 'float_',
    for: 'for_',
    goto: 'goto_',
    if: 'if_',
    implements: 'implements_',
    import: 'import_',
    instanceof: 'instanceof_',
    int: 'int_',
    interface: 'interface_',
    long: 'long_',
    native: 'native_',
    new: 'new_',
    package: 'package_',
    private: 'private_',
    protected: 'protected_',
    public: 'public_',
    return: 'return_',
    short: 'short_',
    static: 'static_',
    strictfp: 'strictfp_',
    super: 'super_',
    switch: 'switch_',
    synchronized: 'synchronized_',
    this: 'this_',
    throw: 'throw_',
    throws: 'throws_',
    transient: 'transient_',
    try: 'try_',
    void: 'void_',
    volatile: 'volatile_',
    while: 'while_',
    var: 'var_',
};

export function javaIdent(name: string): string {
    return JAVA_RESERVED_MAP[name] ?? name;
}

export function capitalizeJava(name: string): string {
    if (name.length === 0) return name;
    return name.charAt(0).toUpperCase() + name.slice(1);
}

export function escapeJavaString(value: string): string {
    let out = '';
    for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        const code = value.charCodeAt(i);
        if (ch === '\\') out += '\\\\';
        else if (ch === '"') out += '\\"';
        else if (ch === '\n') out += '\\n';
        else if (ch === '\r') out += '\\r';
        else if (ch === '\t') out += '\\t';
        else if (ch === '\b') out += '\\b';
        else if (ch === '\f') out += '\\f';
        else if (code < 0x20 || code === 0x7f) out += '\\u' + code.toString(16).padStart(4, '0');
        else out += ch;
    }
    return `"${out}"`;
}

export const JAVA_CRYPTO_ALGOS = new Set([
    'sha1', 'sha256', 'sha384', 'sha512', 'md5', 'ed25519', 'keccak', 'secp256k1', 'p256',
]);

export const JAVA_WS_CACHE_CLASSES = new Set([
    'ArrayCache', 'ArrayCacheByTimestamp', 'ArrayCacheBySymbolById',
    'ArrayCacheBySymbolBySide', 'ArrayCacheByOutcomeById',
]);

export const JAVA_WS_ORDERBOOK_CLASSES = new Set([
    'OrderBook', 'IndexedOrderBook', 'CountedOrderBook', 'WsOrderBook',
]);

export const JAVA_WS_SIDE_CLASSES = new Set([
    'OrderBookSide', 'Asks', 'Bids', 'IndexedAsks', 'IndexedBids', 'CountedAsks', 'CountedBids',
]);

/** Hand-written Java base classes (shared tiers + exchange-specific subclasses under io.github.ccxt.base.exchanges). */
export const JAVA_BASE_CLASSES = new Set([
    'BaseExchange',
    'Exchange',
    'PredictionExchange',
    'DydxExchange',
    'LighterExchange',
    'MexcExchange',
    'StarknetExchange',
    'ZklinkExchange',
]);

export function isJavaBaseClass(name: string | undefined): boolean {
    return name !== undefined && JAVA_BASE_CLASSES.has(name);
}

/**
 * Exact Java parameter & return types for overridden sync methods on BaseExchange.
 * Ensures generated subclasses always satisfy Java's invariant override rules.
 */
export interface JavaMethodSig {
    params: string[];
    returnType: string;
}

export const BASE_OVERRIDE_SIGS: Record<string, JavaMethodSig> = {
    describe: { params: [], returnType: 'Map<String, Object>' },
    nonce: { params: [], returnType: 'Long' },
    setSandboxMode: { params: ['Boolean'], returnType: 'void' },
    sign: { params: ['String', 'List<String>', 'String', 'Object'], returnType: 'Map<String, Object>' },
    handleErrors: {
        params: ['Long', 'String', 'String', 'String', 'Map<String, Object>', 'String', 'Object', 'Map<String, Object>', 'String'],
        returnType: 'Boolean',
    },
    handleMessage: { params: ['Client', 'Map<String, Object>'], returnType: 'void' },
    handleDelta: { params: ['io.github.ccxt.ws.OrderBookSide', 'Object'], returnType: 'void' },
    handleDeltas: { params: ['io.github.ccxt.ws.OrderBookSide', 'List<Object>'], returnType: 'void' },
    parseMarket: { params: ['Object'], returnType: 'MarketInterface' },
    parseCurrency: { params: ['Object'], returnType: 'io.github.ccxt.types.CurrencyInterface' },
    parseTrade: { params: ['Object', 'Map<String, Object>'], returnType: 'Trade' },
    parseWsTrade: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Trade' },
    parseOrder: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Order' },
    parseWsOrder: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Order' },
    parseTicker: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Ticker' },
    parseBalance: { params: ['Map<String, Object>'], returnType: 'Balances' },
    parseOHLCV: { params: ['Object', 'Map<String, Object>'], returnType: 'List<Object>' },
    parseWsOHLCV: { params: ['Object', 'Map<String, Object>'], returnType: 'List<Object>' },
    parsePosition: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseTransaction: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseTransfer: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseLedgerEntry: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseFundingRate: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseOpenInterest: { params: ['Object', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseConversion: { params: ['Map<String, Object>', 'Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseADLRank: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseMarketLeverageTiers: { params: ['Object', 'Map<String, Object>'], returnType: 'List<Object>' },
    parseLastPrice: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseMarginMode: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseLeverage: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseMarginModification: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseLiquidation: { params: ['Object', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseGreeks: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseOption: { params: ['Map<String, Object>', 'Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseLongShortRatio: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseIncome: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    ping: { params: ['Client'], returnType: 'Object' },
    parseDepositWithdrawFee: { params: ['Object', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parseDepositWithdrawFees: { params: ['Object', 'List<String>', 'String'], returnType: 'Map<String, Object>' },
    safeMarket: { params: ['String', 'Map<String, Object>', 'String', 'String'], returnType: 'Map<String, Object>' },
    createExpiredOptionMarket: { params: ['Object'], returnType: 'MarketInterface' },
    calculateRateLimiterCost: { params: ['List<String>', 'String', 'String', 'Object', 'Map<String, Object>'], returnType: 'Object' },
    amountToPrecision: { params: ['Object', 'Object'], returnType: 'String' },
    priceToPrecision: { params: ['Object', 'Object'], returnType: 'String' },
    costToPrecision: { params: ['Object', 'Object'], returnType: 'String' },
    getCacheIndex: { params: ['Object', 'Object'], returnType: 'Long' },
    handleMarginModeAndParams: { params: ['String', 'Map<String, Object>', 'String'], returnType: 'Pair<String, Map<String, Object>>' },
    handleMarketTypeAndParams: { params: ['Object', 'Map<String, Object>', 'Map<String, Object>', 'String'], returnType: 'Pair<String, Map<String, Object>>' },
    calculateFee: { params: ['String', 'Object', 'Object', 'Object', 'Object', 'Object', 'Map<String, Object>'], returnType: 'Object' },
    market: { params: ['Object'], returnType: 'Map<String, Object>' },
    parseOHLCVs: { params: ['Object', 'Map<String, Object>', 'String', 'Long', 'Long', 'Object'], returnType: 'List<Object>' },
    parseOrderBook: { params: ['Object', 'Object', 'Long', 'Object', 'Object', 'Object', 'Object', 'Object'], returnType: 'OrderBook' },
    parseOrderBookBidAsk: { params: ['Object', 'Object', 'Object', 'Object'], returnType: 'Object' },
    parseOrderBookBidsAsks: { params: ['Object', 'Object', 'Object', 'Object'], returnType: 'Object' },
    parseCurrencies: { params: ['Object'], returnType: 'Map<String, Object>' },
    parseTrades: { params: ['Object', 'Map<String, Object>', 'Long', 'Long', 'Map<String, Object>'], returnType: 'List<Object>' },
    parseWsTrades: { params: ['Object', 'Map<String, Object>', 'Long', 'Long', 'Map<String, Object>'], returnType: 'List<Object>' },
    parseWsOrderTrade: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Trade' },
    parseIsolatedBorrowRate: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Object' },
    parseLeverageTiers: { params: ['Object', 'List<String>', 'String'], returnType: 'Object' },
    parsePredictionOpenInterest: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Object' },
    parsePredictionTicker: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parsePredictionOrder: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parsePredictionTrade: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
    parsePredictionPosition: { params: ['Map<String, Object>', 'Map<String, Object>'], returnType: 'Map<String, Object>' },
};

/**
 * Exact Java parameter types for overridden async methods on BaseExchange / Exchange / PredictionExchange
 * where the base declaration uses List<?> or Object parameters.
 */
export const BASE_ASYNC_PARAM_OVERRIDES: Record<string, string[]> = {
    createOrders: ['List<?>', 'Map<String, Object>'],
    editOrders: ['List<?>', 'Map<String, Object>'],
    createOrdersWs: ['List<?>', 'Map<String, Object>'],
    createSpotOrders: ['List<?>', 'Map<String, Object>'],
    createContractOrders: ['List<?>', 'Map<String, Object>'],
    cancelOrdersForSymbols: ['List<?>', 'Map<String, Object>'],
    watchOHLCVForSymbols: ['List<?>', 'Long', 'Long', 'Map<String, Object>'],
    unWatchOHLCVForSymbols: ['List<?>', 'Map<String, Object>'],
    loadMarkets: ['Object', 'Map<String, Object>'],
    request: ['String', 'List<String>', 'Object', 'Object', 'Map<String, Object>'],
    fetchOutcome: ['Object'],
    createTwapOrder: ['String', 'String', 'Object', 'Object', 'Map<String, Object>'],
    fetchL3OrderBook: ['Object', 'Long', 'Map<String, Object>'],
    ethRpc: ['String', 'Object', 'Object'],
    createTrailingAmountOrder: ['String', 'String', 'String', 'Double', 'Double', 'Object', 'Object', 'Map<String, Object>'],
    cancelUnifiedOrder: ['Object', 'Map<String, Object>'],
    fetchOrdersByStatusWs: ['Object', 'String', 'Long', 'Long', 'Map<String, Object>'],
    withdrawWs: ['String', 'Object', 'Object', 'Map<String, Object>'],
};

/**
 * Known BaseExchange methods that return io.github.ccxt.types.Pair<A, B>.
 * Tuple destructuring reads .first() / .second() directly when calling these.
 */
export const BASE_PAIR_METHODS = new Set([
    'handleOptionStringAndParams',
    'handleOptionStringAndParams2',
    'handleOptionBoolAndParams',
    'handleOptionBoolAndParams2',
    'handleMarginModeAndParams',
    'handleMarketTypeAndParams',
    'handleSubTypeAndParams',
    'handleUntilOption',
    'handlePostOnly',
]);

/**
 * Exact BaseExchange call signatures (arity + default arg expressions) for fixed-arity
 * Java methods that TS calls with fewer arguments than Java declares.
 */
export interface BaseCallPadSpec {
    /** Fixed arity required by Java (omit if varargs/overloaded accepts the call as-is). */
    arity: number;
    /** Default Java expressions for trailing omitted args, indexed by parameter position. */
    defaults: Record<number, string>;
    /** Optional parameter Java types for coercing passed arguments (e.g. Map<String, Object>, String, Long, Double, Boolean). */
    paramTypes?: Record<number, string>;
}

export const BASE_CALL_PADS: Record<string, BaseCallPadSpec> = {
    loadMarkets: { arity: 2, defaults: { 0: 'false', 1: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>' } },
    safeMarket: { arity: 4, defaults: { 0: '(String) null', 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>', 2: 'String', 3: 'String' } },
    safeSymbol: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'String', 3: 'String' } },
    safeCurrency: { arity: 2, defaults: { 0: '(String) null', 1: 'null' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    safeCurrencyCode: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    safeCurrencyStructure: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    safeOrder: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    safeTrade: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    safeTicker: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    safePosition: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    safeOpenInterest: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    safeLedgerEntry: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    safeDict: { arity: 3, defaults: { 2: 'null' } },
    safeDict2: { arity: 4, defaults: { 3: 'null' } },
    safeList: { arity: 3, defaults: { 2: 'null' } },
    safeList2: { arity: 4, defaults: { 3: 'null' } },
    safeListN: { arity: 3, defaults: { 2: 'null' } },
    safeBool: { arity: 3, defaults: { 2: 'null' } },
    safeBool2: { arity: 4, defaults: { 3: 'null' } },
    safeNumber: { arity: 3, defaults: { 2: 'null' } },
    safeNumber2: { arity: 4, defaults: { 3: 'null' } },
    parseTrades: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parseOrders: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parsePositions: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'List<String>', 2: 'Map<String, Object>' } },
    parseTransactions: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parseTransfers: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parseLedger: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parseOHLCVs: { arity: 6, defaults: { 1: 'null', 2: '"1m"', 3: 'null', 4: 'null', 5: 'false' }, paramTypes: { 1: 'Map<String, Object>', 2: 'String', 3: 'Long', 4: 'Long' } },
    parseTickers: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'List<String>', 2: 'Map<String, Object>' } },
    parseMarkets: { arity: 1, defaults: {}, paramTypes: { 0: 'List<Object>' } },
    parseMarket: { arity: 1, defaults: {} },
    parseCurrency: { arity: 1, defaults: {} },
    parseTrade: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseWsTrade: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseOrder: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseWsOrder: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseTicker: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseBalance: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    parseOHLCV: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseWsOHLCV: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parsePosition: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseTransaction: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseTransfer: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseLedgerEntry: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseFundingRate: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseOpenInterest: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseConversion: { arity: 3, defaults: { 1: 'null', 2: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>', 2: 'Map<String, Object>' } },
    parseADLRank: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    parseMarketLeverageTiers: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseConversions: { arity: 7, defaults: { 1: 'null', 2: '"fromCurrency"', 3: '"toCurrency"', 4: 'null', 5: 'null', 6: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'String', 2: 'String', 3: 'String', 4: 'Long', 5: 'Long', 6: 'Map<String, Object>' } },
    parseOrderBook: { arity: 8, defaults: { 2: 'null', 3: 'null', 4: 'null', 5: 'null', 6: 'null', 7: 'null' }, paramTypes: { 2: 'Long' } },
    parseOrderBookBidAsk: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' } },
    parseLeverageTiers: { arity: 3, defaults: { 1: 'null', 2: '"symbol"' }, paramTypes: { 1: 'List<String>', 2: 'String' } },
    parseFundingRateHistories: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long' } },
    filterBySinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: '"timestamp"', 4: 'false' }, paramTypes: { 1: 'Long', 2: 'Long' } },
    filterBySymbolSinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'false' }, paramTypes: { 1: 'String', 2: 'Long', 3: 'Long', 4: 'Boolean' } },
    filterByArray: { arity: 4, defaults: { 2: 'null', 3: 'true' }, paramTypes: { 1: 'String', 3: 'Boolean' } },
    filterByArrayPositions: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 1: 'String' } },
    filterByArrayADLRanks: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 1: 'String' } },
    handleMarketTypeAndParams: { arity: 4, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Map<String, Object>', 3: 'String' } },
    handleSubTypeAndParams: { arity: 4, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Map<String, Object>' } },
    handleOptionStringAndParams: { arity: 4, defaults: { 3: 'null' }, paramTypes: { 0: 'Map<String, Object>', 3: 'String' } },
    handleOptionBoolAndParams: { arity: 4, defaults: { 3: 'null' }, paramTypes: { 0: 'Map<String, Object>' } },
    handleOptionIntegerAndParams: { arity: 4, defaults: { 3: 'null' }, paramTypes: { 1: 'String', 3: 'Long' } },
    handleParamString: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 2: 'String' } },
    handleNetworkCodeAndParams: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    handleUntilOption: { arity: 4, defaults: { 3: '1.0' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Map<String, Object>', 3: 'double' } },
    handleTimeInForce: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    isPostOnly: { arity: 3, defaults: { 2: 'new HashMap<String, Object>()' }, paramTypes: { 2: 'Map<String, Object>' } },
    checkRequiredCredentials: { arity: 1, defaults: { 0: 'true' }, paramTypes: { 0: 'Boolean' } },
    checkRequiredArgument: { arity: 4, defaults: { 3: 'new ArrayList<Object>()' } },
    checkAddress: { arity: 3, defaults: { 1: 'null', 2: 'null' }, paramTypes: { 0: 'String', 1: 'String', 2: 'String' } },
    findTimeframe: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String' } },
    cleanUnsubscription: { arity: 4, defaults: { 3: 'false' }, paramTypes: { 0: 'Client', 1: 'String', 2: 'String' } },
    marketSymbols: { arity: 5, defaults: { 1: 'null', 2: 'true', 3: 'false', 4: 'false' }, paramTypes: { 2: 'Boolean', 3: 'Boolean', 4: 'Boolean' } },
    watch: { arity: 5, defaults: { 2: 'null', 3: 'null', 4: 'null' } },
    watchMultiple: { arity: 5, defaults: { 2: 'null', 3: 'null', 4: 'null' } },
    ecdsa: { arity: 4, defaults: { 3: 'null' } },
    currency: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    networkCodeToId: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String', 1: 'String' } },
    networkIdToCode: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String', 1: 'String' } },
    findBroadlyMatchedKey: { arity: 2, defaults: {}, paramTypes: { 0: 'Map<String, Object>', 1: 'String' } },
    throwExactlyMatchedException: { arity: 3, defaults: {}, paramTypes: { 0: 'Map<String, Object>', 1: 'String', 2: 'String' } },
    throwBroadlyMatchedException: { arity: 3, defaults: {}, paramTypes: { 0: 'Map<String, Object>', 1: 'String', 2: 'String' } },
    handleDeltas: { arity: 2, defaults: {}, paramTypes: { 0: 'io.github.ccxt.ws.OrderBookSide', 1: 'List<Object>' } },
    handleDelta: { arity: 2, defaults: {}, paramTypes: { 0: 'io.github.ccxt.ws.OrderBookSide' } },
    randNumber: { arity: 1, defaults: {}, paramTypes: { 0: 'int' } },
    randomBytes: { arity: 1, defaults: {}, paramTypes: { 0: 'int' } },
    nextCounter: { arity: 2, defaults: { 1: '1L' }, paramTypes: { 0: 'String', 1: 'long' } },
    nextCounterAbove: { arity: 3, defaults: {}, paramTypes: { 0: 'String', 1: 'long', 2: 'Long' } },
    setMarkets: { arity: 2, defaults: { 1: 'null' } },
    fetchDepositAddress: { arity: 2, defaults: { 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    loadOutcome: { arity: 2, defaults: { 1: 'false' }, paramTypes: { 0: 'String', 1: 'Boolean' } },
    loadOutcomes: { arity: 3, defaults: { 0: 'null', 1: 'false', 2: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'List<String>', 1: 'Boolean', 2: 'Map<String, Object>' } },
    loadEvents: { arity: 2, defaults: { 0: 'false', 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Boolean', 1: 'Map<String, Object>' } },
    safeOutcome: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    safeOutcomeSymbol: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'String' } },
    safePredictionOrder: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    safePredictionTrade: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>' } },
    safePredictionTicker: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>' } },
    safePredictionOrderBook: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>' } },
    parsePredictionTrades: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parsePredictionOrders: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    parsePredictionPositions: { arity: 2, defaults: { 1: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>' } },
    filterByOutcomeSinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'false' }, paramTypes: { 1: 'String', 2: 'Long', 3: 'Long', 4: 'Boolean' } },
    filterByOutcomesSinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'false' }, paramTypes: { 2: 'Long', 3: 'Long', 4: 'Boolean' } },
    applyEventFetchParams: { arity: 3, defaults: { 1: 'new HashMap<String, Object>()', 2: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseSearchQueries: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    requireEventQuery: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    filterEventsByStatus: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'String' } },
    filterEventsBySearchIn: { arity: 3, defaults: { 1: 'null', 2: 'null' }, paramTypes: { 2: 'String' } },
    filterEventsByTags: { arity: 2, defaults: { 1: 'null' } },
    addKeyInArrayItems: { arity: 2, defaults: {}, paramTypes: { 0: 'Map<String, Object>', 1: 'String' } },
    amountToPredictionPrecision: { arity: 2, defaults: {}, paramTypes: { 0: 'String' } },
    assignDefaultDepositWithdrawFees: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    buildOHLCVC: { arity: 4, defaults: { 1: '"1m"', 2: '0L', 3: '2147483647L' }, paramTypes: { 1: 'String', 2: 'Long', 3: 'Long' } },
    convertExpireDate: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    convertExpireDateToMarketIdDate: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    convertMarketIdExpireDate: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    convertTradingViewToOHLCV: { arity: 8, defaults: { 1: '"t"', 2: '"o"', 3: '"h"', 4: '"l"', 5: '"c"', 6: '"v"', 7: 'false' }, paramTypes: { 7: 'Boolean' } },
    costToPredictionPrecision: { arity: 2, defaults: {}, paramTypes: { 0: 'String' } },
    crc32: { arity: 2, defaults: { 1: 'false' }, paramTypes: { 0: 'String', 1: 'boolean' } },
    createCcxtTradeId: { arity: 5, defaults: { 0: 'null', 1: 'null', 2: 'null', 3: 'null', 4: 'null' }, paramTypes: { 0: 'Long', 1: 'String', 2: 'String', 3: 'String', 4: 'String' } },
    currencyId: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    currencyIds: { arity: 1, defaults: {}, paramTypes: { 0: 'List<String>' } },
    currencyToPrecision: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 0: 'String', 2: 'String' } },
    ethRpc: { arity: 3, defaults: {}, paramTypes: { 0: 'String' } },
    exceptionMessage: { arity: 2, defaults: { 1: 'true' } },
    feeToPrecision: { arity: 2, defaults: {}, paramTypes: { 0: 'String' } },
    fetch2: { arity: 5, defaults: { 1: 'new ArrayList<String>(Arrays.asList("public"))', 2: '"GET"', 3: 'new HashMap<String, Object>()', 4: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'List<String>', 2: 'String', 4: 'Map<String, Object>' } },
    fetchBalance: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    fetchOrderBook: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'Long', 2: 'Map<String, Object>' } },
    fetchPosition: { arity: 2, defaults: { 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    fetchPositions: { arity: 2, defaults: { 0: '(List<String>) null', 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'List<String>', 1: 'Map<String, Object>' } },
    fetchRestOrderBookSafe: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'Long', 2: 'Map<String, Object>' } },
    fetchTickers: { arity: 2, defaults: { 0: '(List<String>) null', 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'List<String>', 1: 'Map<String, Object>' } },
    filterByArrayTickers: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 1: 'String' } },
    filterByCurrencySinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'false' }, paramTypes: { 1: 'String', 2: 'Long', 3: 'Long', 4: 'Boolean' } },
    filterByKey: { arity: 3, defaults: {}, paramTypes: { 0: 'List<Object>', 2: 'String' } },
    filterByLimit: { arity: 4, defaults: { 1: 'null', 2: '"timestamp"', 3: 'false' }, paramTypes: { 0: 'List<Object>', 1: 'Long' } },
    filterBySymbol: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'List<Object>', 1: 'String' } },
    filterBySymbolsSinceLimit: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'false' }, paramTypes: { 1: 'List<String>', 2: 'Long', 3: 'Long', 4: 'Boolean' } },
    filterByValueSinceLimit: { arity: 7, defaults: { 2: 'null', 3: 'null', 4: 'null', 5: '"timestamp"', 6: 'false' }, paramTypes: { 2: 'String', 3: 'Long', 4: 'Long', 6: 'Boolean' } },
    filterOutByArray: { arity: 4, defaults: { 2: 'null', 3: 'true' }, paramTypes: { 1: 'String', 3: 'Boolean' } },
    findMessageHashes: { arity: 2, defaults: {}, paramTypes: { 0: 'Client' } },
    findNearestCeiling: { arity: 2, defaults: {}, paramTypes: { 0: 'List<Object>' } },
    getListFromArrayIndex: { arity: 2, defaults: {}, paramTypes: { 1: 'Long' } },
    getListFromObjectValues: { arity: 2, defaults: {}, paramTypes: { 1: 'String' } },
    getSupportedMapping: { arity: 2, defaults: { 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>' } },
    handleBookDeltas: { arity: 2, defaults: {}, paramTypes: { 0: 'io.github.ccxt.ws.WsOrderBook', 1: 'List<Object>' } },
    handleDeltasWithKeys: { arity: 5, defaults: { 2: '0', 3: '1', 4: '2' } },
    handleErrors: { arity: 9, defaults: {}, paramTypes: { 0: 'Long', 1: 'String', 2: 'String', 3: 'String', 4: 'Map<String, Object>', 5: 'String', 7: 'Map<String, Object>', 8: 'String' } },
    handleListMessage: { arity: 2, defaults: {}, paramTypes: { 0: 'Client', 1: 'List<Object>' } },
    handleMarginModeAndParams: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 0: 'String', 1: 'Map<String, Object>', 2: 'String' } },
    handleOption: { arity: 3, defaults: { 2: 'null' } },
    handleOptionAndParams: { arity: 4, defaults: { 3: 'null' } },
    handleOptionAndParams2: { arity: 5, defaults: { 4: 'null' } },
    handleOptionBoolAndParams2: { arity: 5, defaults: { 4: 'null' }, paramTypes: { 0: 'Map<String, Object>' } },
    handleOptionIntegerAndParams2: { arity: 5, defaults: { 4: 'null' }, paramTypes: { 4: 'Long' } },
    handleOptionStringAndParams2: { arity: 5, defaults: { 4: 'null' }, paramTypes: { 0: 'Map<String, Object>', 4: 'String' } },
    handleParamBool: { arity: 3, defaults: { 2: 'null' } },
    handleParamBool2: { arity: 4, defaults: { 3: 'null' } },
    handleParamInteger: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 2: 'Long' } },
    handleParamInteger2: { arity: 4, defaults: { 3: 'null' }, paramTypes: { 3: 'Long' } },
    handleParamString2: { arity: 4, defaults: { 3: 'null' }, paramTypes: { 3: 'String' } },
    handlePostOnly: { arity: 3, defaults: { 2: 'new HashMap<String, Object>()' }, paramTypes: { 2: 'Map<String, Object>' } },
    handleTriggerDirectionAndParams: { arity: 3, defaults: { 1: 'null', 2: 'false' }, paramTypes: { 0: 'Map<String, Object>', 1: 'String', 2: 'Boolean' } },
    handleTriggerPricesAndParams: { arity: 3, defaults: { 2: 'true' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Boolean' } },
    hasOutcome: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    hexToRlpBytes: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    integerPrecisionToAmount: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    intToRlpHex: { arity: 1, defaults: {}, paramTypes: { 0: 'Long' } },
    isLeveragedCurrency: { arity: 3, defaults: { 1: 'false', 2: 'null' }, paramTypes: { 0: 'String', 1: 'Boolean' } },
    isTriggerOrder: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    isUTAEnabled: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    loadAccounts: { arity: 2, defaults: { 0: 'false', 1: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Boolean', 1: 'Map<String, Object>' } },
    loadTimeDifference: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    marketId: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    marketOrNull: { arity: 1, defaults: { 0: 'null' }, paramTypes: { 0: 'String' } },
    mergeBalanceAccount: { arity: 3, defaults: {}, paramTypes: { 0: 'Map<String, Object>', 1: 'String', 2: 'Map<String, Object>' } },
    onClose: { arity: 2, defaults: {}, paramTypes: { 0: 'Client' } },
    onError: { arity: 2, defaults: {}, paramTypes: { 0: 'Client' } },
    orderbookChecksumMessage: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    outcome: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    padHexAddress: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    padHexToEven: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    parseAccounts: { arity: 2, defaults: { 1: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseADLRanks: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'List<String>', 2: 'Map<String, Object>' } },
    parseAllGreeks: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'List<String>', 2: 'Map<String, Object>' } },
    parseBorrowInterests: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseBorrowRateHistory: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 0: 'List<Object>', 1: 'String', 2: 'Long', 3: 'Long' } },
    parseDepositAddresses: { arity: 4, defaults: { 1: 'null', 2: 'true', 3: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'List<Object>', 1: 'List<String>', 2: 'Boolean', 3: 'Map<String, Object>' } },
    parseDepositWithdrawFees: { arity: 3, defaults: { 1: 'null', 2: 'null' }, paramTypes: { 1: 'List<String>', 2: 'String' } },
    parseFundingRates: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'List<String>' } },
    parseIncomes: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long' } },
    parseLastPrices: { arity: 3, defaults: { 1: 'null', 2: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'List<String>', 2: 'Map<String, Object>' } },
    parseLeverages: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'List<String>', 2: 'String', 3: 'String' } },
    parseLiquidation: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'Map<String, Object>' } },
    parseLiquidations: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long' } },
    parseLongShortRatioHistory: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long' } },
    parseMarginModes: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'List<String>', 2: 'String', 3: 'String' } },
    parseMarginModifications: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 1: 'List<String>', 2: 'String', 3: 'String' } },
    parseOpenInterests: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'List<Object>', 1: 'List<String>' } },
    parseOpenInterestsHistory: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' }, paramTypes: { 0: 'List<Object>', 1: 'Map<String, Object>', 2: 'Long', 3: 'Long' } },
    parseOptionChain: { arity: 3, defaults: { 1: 'null', 2: 'null' }, paramTypes: { 1: 'String', 2: 'String' } },
    parseOrderBookBidsAsks: { arity: 4, defaults: { 1: 'null', 2: 'null', 3: 'null' } },
    parseOrderBookL3: { arity: 8, defaults: { 2: 'null', 3: 'null', 4: 'null', 5: 'null', 6: 'null', 7: 'null' }, paramTypes: { 1: 'String', 2: 'Long' } },
    parseTradingViewOHLCV: { arity: 5, defaults: { 1: 'null', 2: '"1m"', 3: 'null', 4: 'null' }, paramTypes: { 1: 'Map<String, Object>', 2: 'String', 3: 'Long', 4: 'Long' } },
    parseWsTrades: { arity: 5, defaults: { 1: 'null', 2: 'null', 3: 'null', 4: 'new HashMap<String, Object>()' }, paramTypes: { 1: 'Map<String, Object>', 2: 'Long', 3: 'Long', 4: 'Map<String, Object>' } },
    reduceFeesByCurrency: { arity: 1, defaults: {}, paramTypes: { 0: 'List<Object>' } },
    removeKeysFromDict: { arity: 2, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    removeRepeatedElementsFromArray: { arity: 2, defaults: { 1: 'false' }, paramTypes: { 0: 'List<Object>', 1: 'Boolean' } },
    request: { arity: 5, defaults: { 1: 'new ArrayList<String>(Arrays.asList("public"))', 2: '"GET"', 3: 'new HashMap<String, Object>()', 4: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'String', 1: 'List<String>', 4: 'Map<String, Object>' } },
    requireValue: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 1: 'String' } },
    rlpEncodeBytes: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    safeBoolN: { arity: 3, defaults: { 2: 'null' } },
    safeDictN: { arity: 3, defaults: { 2: 'null' } },
    safeIntegerOmitZero: { arity: 3, defaults: { 2: 'null' }, paramTypes: { 2: 'Long' } },
    safeLiquidation: { arity: 2, defaults: { 1: 'null' }, paramTypes: { 0: 'Map<String, Object>', 1: 'Map<String, Object>' } },
    safeNetwork: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    safeNumberN: { arity: 3, defaults: { 2: 'null' } },
    safeNumberOmitZero: { arity: 3, defaults: { 2: 'null' } },
    safePredictionPosition: { arity: 1, defaults: {}, paramTypes: { 0: 'Map<String, Object>' } },
    selectNetworkKeyFromNetworks: { arity: 4, defaults: { 3: 'false' }, paramTypes: { 1: 'String', 2: 'Map<String, Object>', 3: 'Boolean' } },
    sendEvmTransaction: { arity: 7, defaults: {}, paramTypes: { 0: 'String', 2: 'String', 3: 'String', 4: 'String', 5: 'String', 6: 'String' } },
    setSandboxMode: { arity: 1, defaults: {}, paramTypes: { 0: 'Boolean' } },
    setValidateServerSsl: { arity: 1, defaults: {}, paramTypes: { 0: 'boolean' } },
    shortenSlug: { arity: 1, defaults: {}, paramTypes: { 0: 'String' } },
    signIn: { arity: 1, defaults: { 0: 'new HashMap<String, Object>()' }, paramTypes: { 0: 'Map<String, Object>' } },
    slugToMarketSymbol: { arity: 2, defaults: {}, paramTypes: { 0: 'String', 1: 'String' } },
    slugToOutcomeSymbol: { arity: 3, defaults: {}, paramTypes: { 0: 'String', 1: 'String', 2: 'String' } },
    sortCursorPaginatedResult: { arity: 1, defaults: {}, paramTypes: { 0: 'List<Object>' } },
    waitForTransactionReceipt: { arity: 3, defaults: { 2: '60000L' }, paramTypes: { 0: 'String', 1: 'String', 2: 'Long' } },
};

/** Exact static Java return types of known BaseExchange/Exchange methods. */
export const BASE_METHOD_RETURNS: Record<string, string> = {
    handleOptionStringAndParams: 'Pair<String, Map<String, Object>>',
    handleOptionStringAndParams2: 'Pair<String, Map<String, Object>>',
    handleOptionBoolAndParams: 'Pair<Boolean, Map<String, Object>>',
    handleOptionBoolAndParams2: 'Pair<Boolean, Map<String, Object>>',
    handleMarginModeAndParams: 'Pair<String, Map<String, Object>>',
    handleMarketTypeAndParams: 'Pair<String, Map<String, Object>>',
    handleSubTypeAndParams: 'Pair<Object, Map<String, Object>>',
    handleUntilOption: 'Pair<Map<String, Object>, Map<String, Object>>',
    handlePostOnly: 'Pair<Boolean, Map<String, Object>>',
    safeOrder: 'Order',
    parseOrder: 'Order',
    parseWsOrder: 'Order',
    safeTrade: 'Trade',
    parseTrade: 'Trade',
    parseWsTrade: 'Trade',
    safeTicker: 'Ticker',
    parseTicker: 'Ticker',
    safeBalance: 'Balances',
    parseBalance: 'Balances',
    safeMarketStructure: 'MarketInterface',
    parseMarket: 'MarketInterface',
    safeCurrencyStructure: 'io.github.ccxt.types.CurrencyInterface',
    parseCurrency: 'io.github.ccxt.types.CurrencyInterface',
    parseOrderBook: 'OrderBook',
    orderBook: 'io.github.ccxt.ws.WsOrderBook',
    indexedOrderBook: 'io.github.ccxt.ws.WsOrderBook.IndexedOrderBook',
    countedOrderBook: 'io.github.ccxt.ws.WsOrderBook.CountedOrderBook',
    client: 'Client',
    safeString: 'String', safeString2: 'String', safeStringN: 'String',
    safeStringLower: 'String', safeStringLower2: 'String', safeStringLowerN: 'String',
    safeStringUpper: 'String', safeStringUpper2: 'String', safeStringUpperN: 'String',
    safeSymbol: 'String', safeCurrencyCode: 'String',
    safeInteger: 'Long', safeInteger2: 'Long', safeIntegerN: 'Long',
    safeIntegerProduct: 'Long', safeIntegerProduct2: 'Long', safeIntegerProductN: 'Long',
    safeTimestamp: 'Long', safeTimestamp2: 'Long', safeTimestampN: 'Long',
    safeFloat: 'Double', safeFloat2: 'Double', safeFloatN: 'Double',
    safeNumber: 'Double', safeNumber2: 'Double', safeNumberN: 'Double',
    safeBool: 'Boolean', safeBool2: 'Boolean', safeBoolN: 'Boolean',
    safeMarket: 'Map<String, Object>', safeCurrency: 'Map<String, Object>',
    safePosition: 'Map<String, Object>', safeOpenInterest: 'Map<String, Object>',
    safeLedgerEntry: 'Map<String, Object>',
    account: 'Map<String, Object>', currency: 'Map<String, Object>', market: 'Map<String, Object>',
    extend: 'Map<String, Object>', deepExtend: 'Map<String, Object>',
    keysort: 'Map<String, Object>', indexBy: 'Map<String, Object>', groupBy: 'Map<String, Object>',
    ecdsa: 'Map<String, Object>',
    parseCurrencies: 'Map<String, Object>', parseTickers: 'Map<String, Object>',
    parsePosition: 'Map<String, Object>', parseTransaction: 'Map<String, Object>',
    parseTransfer: 'Map<String, Object>', parseLedgerEntry: 'Map<String, Object>',
    parseFundingRate: 'Map<String, Object>', parseOpenInterest: 'Map<String, Object>',
    parseConversion: 'Map<String, Object>', parseADLRank: 'Map<String, Object>',
    parseMarginModification: 'Map<String, Object>',
    parseMarkets: 'List<Object>', parseOHLCV: 'List<Object>', parseOHLCVs: 'List<Object>',
    parseTrades: 'List<Object>', parseOrders: 'List<Object>', parsePositions: 'List<Object>',
    parseTransactions: 'List<Object>', parseTransfers: 'List<Object>', parseLedger: 'List<Object>',
    parseConversions: 'List<Object>', parseFundingRateHistories: 'List<Object>',
    parseMarketLeverageTiers: 'List<Object>',
    filterBySinceLimit: 'List<Object>', filterBySymbolSinceLimit: 'List<Object>',
    filterByArrayPositions: 'List<Object>',
    arrayConcat: 'List<Object>', extractParams: 'List<Object>',
    marketSymbols: 'List<String>',
    hmac: 'String', binaryToBase16: 'String', binaryToBase58: 'String', binaryToBase64: 'String',
    binaryToString: 'String', stringToBase16: 'String', stringToBase64: 'String',
    decode: 'String', json: 'String', urlencode: 'String', urlencodeWithArrayRepeat: 'String',
    capitalize: 'String', iso8601: 'String', ymd: 'String', ymdhms: 'String',
    uuid: 'String', uuid16: 'String', uuid22: 'String', uuid5: 'String',
    implodeParams: 'String', implodeHostname: 'String', numberToString: 'String',
    decimalToPrecision: 'String', amountToPrecision: 'String', priceToPrecision: 'String',
    costToPrecision: 'String', feeToPrecision: 'String', parsePrecision: 'String',
    symbol: 'String', marketId: 'String', findTimeframe: 'String', findBroadlyMatchedKey: 'String',
    networkCodeToId: 'String', networkIdToCode: 'String', handleTimeInForce: 'String',
    encodeDydxTxForSimulation: 'String', encodeDydxTxRaw: 'String',
    encode: 'byte[]', base16ToBinary: 'byte[]', base58ToBinary: 'byte[]', base64ToBinary: 'byte[]',
    binaryConcat: 'byte[]', binaryConcatArray: 'byte[]', ethEncodeStructuredData: 'byte[]',
    milliseconds: 'Long', seconds: 'Long', parse8601: 'Long', parseDate: 'Long',
    parseToInt: 'Long', nextCounter: 'Long', nextCounterAbove: 'Long', toDydxLong: 'Long', nonce: 'Long',
    parseNumber: 'Double', parseToNumeric: 'Number',
    parseTimeframe: 'int', precisionFromString: 'int', randNumber: 'int', binaryLength: 'int',
    inArray: 'boolean', isEmpty: 'boolean',
    isPostOnly: 'Boolean', checkRequiredCredentials: 'Boolean', handleErrors: 'Boolean',
    loadMarkets: 'CompletableFuture<Object>',
    loadDydxProtos: 'CompletableFuture<Void>',
    fetchPaginatedCallDynamic: 'CompletableFuture<Object>',
    fetchPaginatedCallDeterministic: 'CompletableFuture<Object>',
    fetchPaginatedCallCursor: 'CompletableFuture<Object>',
    fetchPaginatedCallIncremental: 'CompletableFuture<Object>',
    safeDeterministicCall: 'CompletableFuture<Object>',
    fetchWebEndpoint: 'CompletableFuture<Object>',
    fetchOutcome: 'CompletableFuture<Object>',
    fetchOutcomes: 'CompletableFuture<Object>',
    loadOutcome: 'CompletableFuture<Map<String, Object>>',
    loadOutcomes: 'CompletableFuture<Object>',
    loadEvents: 'CompletableFuture<Object>',
    fetchDepositAddress: 'CompletableFuture<DepositAddress>',
    setMarkets: 'Map<String, Object>',
    safeOutcome: 'Map<String, Object>',
    outcome: 'Map<String, Object>',
    hasOutcome: 'Boolean',
    safeOutcomeSymbol: 'String',
    shortenSlug: 'String',
    slugToMarketSymbol: 'String',
    slugToOutcomeSymbol: 'String',
    safePredictionOrder: 'Map<String, Object>',
    safePredictionTrade: 'Map<String, Object>',
    safePredictionTicker: 'Map<String, Object>',
    safePredictionPosition: 'Map<String, Object>',
    parsePredictionTrades: 'List<Object>',
    parsePredictionOrders: 'List<Object>',
    parsePredictionPositions: 'List<Object>',
    filterByOutcomeSinceLimit: 'List<Object>',
    parseSearchQueries: 'List<Object>',
    amountToPredictionPrecision: 'String',
    priceToPredictionPrecision: 'String',
    costToPredictionPrecision: 'String',
    padHexToEven: 'String',
    padHexAddress: 'String',
    rlpEncodeBytes: 'String',
    rlpEncodeList: 'String',
    intToRlpHex: 'String',
    hexToRlpBytes: 'String',
    signEvmTransaction: 'String',
    ethRpc: 'CompletableFuture<Object>',
    sendEvmTransaction: 'CompletableFuture<String>',
    waitForTransactionReceipt: 'CompletableFuture<Map<String, Object>>',
    sleep: 'CompletableFuture<Object>',
    loadTimeDifference: 'CompletableFuture<Object>',
    loadAccounts: 'CompletableFuture<?>',
    signIn: 'CompletableFuture<Object>',
    request: 'CompletableFuture<Object>',
    fetch2: 'CompletableFuture<Object>',
    isUTAEnabled: 'CompletableFuture<Boolean>',
    fetchRestOrderBookSafe: 'CompletableFuture<Object>',
    aggregate: 'List<Object>',
    arraySlice: 'List<Object>',
    arraysConcat: 'List<Object>',
    assignDefaultDepositWithdrawFees: 'Map<String, Object>',
    bigToBytes: 'byte[]',
    buildOHLCVC: 'List<List<Object>>',
    commonCurrencyCode: 'String',
    convertExpireDateToMarketIdDate: 'String',
    convertMarketIdExpireDate: 'String',
    convertTypeToAccount: 'String',
    crc32: 'Long',
    createCcxtTradeId: 'String',
    createExpiredOptionMarket: 'MarketInterface',
    createOHLCVObject: 'Map<String, Object>',
    decryptPrivateKey: 'byte[]',
    eddsa: 'String',
    encodeURIComponent: 'String',
    ethAbiEncode: 'byte[]',
    ethGetAddressFromPrivateKey: 'String',
    exceptionMessage: 'String',
    extendedStarknetComputePoseidonHashOnElements: 'String',
    extendedStarknetGetSelectorFromName: 'String',
    extendedStarknetSign: 'String',
    filterByArrayTickers: 'Map<String, Object>',
    filterByCurrencySinceLimit: 'List<Object>',
    filterByLimit: 'List<Object>',
    filterBySymbolsSinceLimit: 'List<Object>',
    filterByValueSinceLimit: 'List<Object>',
    findMessageHashes: 'List<Object>',
    fixStringifiedJsonMembers: 'String',
    getCcxtVersion: 'String',
    getListFromArrayIndex: 'List<Object>',
    getListFromObjectValues: 'List<Object>',
    getMarketFromSymbols: 'Map<String, Object>',
    getSupportedMapping: 'String',
    incrementingNonce: 'Long',
    intToBase16: 'String',
    integerPrecisionToAmount: 'String',
    isDictionary: 'boolean',
    isEmptyString: 'Boolean',
    isJsonEncodedObject: 'boolean',
    isLeveragedCurrency: 'Boolean',
    isRoundNumber: 'Boolean',
    jwt: 'String',
    lighterCreateAuthToken: 'String',
    mapToSafeMap: 'Map<String, Object>',
    marketCodes: 'List<Object>',
    marketIds: 'List<String>',
    microseconds: 'long',
    modPow: 'BigInteger',
    orderbookChecksumMessage: 'String',
    outcomeSearchQuery: 'String',
    parseAccount: 'Map<String, Object>',
    parseAccounts: 'List<Object>',
    parseBorrowInterests: 'List<Object>',
    parseBorrowRate: 'Map<String, Object>',
    parseDepositAddress: 'Map<String, Object>',
    parseDepositAddresses: 'List<Object>',
    parseDepositWithdrawFee: 'Map<String, Object>',
    parseDepositWithdrawFees: 'Map<String, Object>',
    parseFundingRateHistory: 'Map<String, Object>',
    parseGreeks: 'Map<String, Object>',
    parseIncomes: 'List<Object>',
    parseIsolatedBorrowRates: 'Map<String, Object>',
    parseLastPrice: 'Map<String, Object>',
    parseLeverage: 'Map<String, Object>',
    parseLeverages: 'Map<String, Object>',
    parseLiquidation: 'Map<String, Object>',
    parseLiquidations: 'List<Object>',
    parseLongShortRatioHistory: 'List<Object>',
    parseMarginMode: 'Map<String, Object>',
    parseMarginModes: 'Map<String, Object>',
    parseMarginModifications: 'List<Object>',
    parseOpenInterestsHistory: 'List<Object>',
    parseOption: 'Map<String, Object>',
    parseOptionChain: 'Map<String, Object>',
    parseOrderBookL3: 'Map<String, Object>',
    parsePredictionOrder: 'Map<String, Object>',
    parsePredictionPosition: 'Map<String, Object>',
    parsePredictionTicker: 'Map<String, Object>',
    parsePredictionTrade: 'Map<String, Object>',
    parseWsOHLCV: 'List<Object>',
    parseWsOrderTrade: 'Trade',
    parseWsTrades: 'List<Object>',
    randomBytes: 'String',
    rawencode: 'String',
    readDhParam: 'String',
    readFile: 'String',
    remove0xPrefix: 'String',
    removeKeysFromDict: 'Map<String, Object>',
    rsa: 'String',
    safeLiquidation: 'Map<String, Object>',
    safeStringList: 'List<Object>',
    sort: 'List<String>',
    starknetEncodeStructuredData: 'String',
    starknetSign: 'String',
    stringToCharsArray: 'List<String>',
    strip: 'String',
    totp: 'String',
    urlencodeBase64: 'String',
    urlencodeNested: 'String',
    yymmdd: 'String',
    yyyymmdd: 'String',
};

/** BaseExchange fields whose Java runtime type is known. */
export const BASE_FIELD_TYPES: Record<string, string> = {
    id: 'String',
    name: 'String',
    version: 'String',
    hostname: 'String',
    url: 'String',
    apiKey: 'String',
    secret: 'String',
    password: 'String',
    uid: 'String',
    accountId: 'String',
    twofa: 'String',
    privateKey: 'String',
    walletAddress: 'String',
    login: 'String',
    markets: 'Map<String, Object>',
    markets_by_id: 'Map<String, Object>',
    outcomes: 'Map<String, Object>',
    outcomes_by_id: 'Map<String, Object>',
    events: 'Map<String, Object>',
    events_by_slug: 'Map<String, Object>',
    currencies: 'Map<String, Object>',
    currencies_by_id: 'Map<String, Object>',
    options: 'Map<String, Object>',
    urls: 'Map<String, Object>',
    exceptions: 'Map<String, Object>',
    timeframes: 'Map<String, Object>',
    networkAliases: 'Map<String, Object>',
    fees: 'Map<String, Object>',
    has: 'Map<String, Object>',
    features: 'Map<String, Object>',
    commonCurrencies: 'Map<String, Object>',
    baseCurrencies: 'Map<String, Object>',
    quoteCurrencies: 'Map<String, Object>',
    api: 'Map<String, Object>',
    transformedApi: 'Map<String, Object>',
    requiredCredentials: 'Map<String, Object>',
    userAgents: 'Map<String, Object>',
    headers: 'Map<String, Object>',
    tokenBucket: 'Map<String, Object>',
    tickers: 'Map<String, Object>',
    fundingRates: 'Map<String, Object>',
    bidsasks: 'Map<String, Object>',
    balance: 'Map<String, Object>',
    trades: 'Map<String, Object>',
    orderbooks: 'Map<String, io.github.ccxt.ws.WsOrderBook>',
    ohlcvs: 'Map<String, Map<String, Object>>',
    clients: 'Map<String, Client>',
    positionsByType: 'Map<String, io.github.ccxt.ws.ArrayCache>',
    myTrades: 'Object',
    orders: 'Object',
    symbols: 'List<String>',
    codes: 'List<Object>',
    countries: 'List<Object>',
    newUpdates: 'boolean',
    isSandboxModeEnabled: 'boolean',
    verbose: 'boolean',
    enableRateLimit: 'boolean',
    precisionMode: 'int',
    paddingMode: 'long',
    rateLimit: 'double',
    rollingWindowSize: 'double',
};

/** Map an IRType + optional rawTypeName to a Java reference type. */
export function javaTypeOf(t: IRType, rawTypeName?: string): string {
    if (rawTypeName === 'any' || rawTypeName === 'unknown') return 'Object';
    if (rawTypeName === 'Strings' || rawTypeName === 'string[]') return 'List<String>';
    if (rawTypeName === 'OrderBookSide') return 'io.github.ccxt.ws.OrderBookSide';
    if (rawTypeName === 'WsOrderBook') return 'io.github.ccxt.ws.WsOrderBook';
    if (rawTypeName === 'Client') return 'Client';
    if (rawTypeName === 'Future' || rawTypeName === 'FutureInterface') return 'io.github.ccxt.ws.Future';
    if (rawTypeName === 'Precise') return 'Precise';
    if (rawTypeName === 'ArrayCache') return 'io.github.ccxt.ws.ArrayCache';
    if (rawTypeName === 'ArrayCacheByTimestamp') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheByTimestamp';
    if (rawTypeName === 'ArrayCacheBySymbolById') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheBySymbolById';
    if (rawTypeName === 'ArrayCacheBySymbolBySide') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheBySymbolBySide';
    if (rawTypeName === 'ArrayCacheByOutcomeById') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheByOutcomeById';
    switch (t.kind) {
    case 'string': return 'String';
    case 'int': return 'Long';
    case 'float': return 'Double';
    case 'bool': return 'Boolean';
    case 'bytes': return 'byte[]';
    case 'void': return 'void';
    case 'never': return 'void';
    case 'null': return 'Object';
    case 'nullable': return javaTypeOf(t.inner);
    case 'array': {
        const elem = unwrapNullable(t.elem);
        if (elem.kind === 'string') return 'List<String>';
        return 'List<Object>';
    }
    case 'tuple': return 'List<Object>';
    case 'dict': return 'Map<String, Object>';
    case 'struct':
        if (t.name === 'FutureInterface' || t.name === 'Future') return 'io.github.ccxt.ws.Future';
        return 'Map<String, Object>';
    case 'class': {
        if (t.name === 'Client') return 'Client';
        if (t.name === 'Precise') return 'Precise';
        if (t.name === 'OrderBookSide') return 'io.github.ccxt.ws.OrderBookSide';
        if (t.name === 'WsOrderBook' || t.name === 'IndexedOrderBook' || t.name === 'CountedOrderBook') {
            return 'io.github.ccxt.ws.WsOrderBook';
        }
        if (t.name === 'OrderBook') {
            return 'Map<String, Object>';
        }
        if (t.name === 'ArrayCache') return 'io.github.ccxt.ws.ArrayCache';
        if (t.name === 'ArrayCacheByTimestamp') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheByTimestamp';
        if (t.name === 'ArrayCacheBySymbolById') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheBySymbolById';
        if (t.name === 'ArrayCacheBySymbolBySide') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheBySymbolBySide';
        if (t.name === 'ArrayCacheByOutcomeById') return 'io.github.ccxt.ws.ArrayCache.ArrayCacheByOutcomeById';
        if (t.name === 'Future') return 'io.github.ccxt.ws.Future';
        return 'Object';
    }
    case 'promise': {
        const inner = javaTypeOf(t.inner);
        return `CompletableFuture<${inner === 'void' ? 'Void' : inner}>`;
    }
    case 'union': {
        const nonNull = t.members.filter((m) => m.kind !== 'null');
        if (nonNull.length === 1) return javaTypeOf(nonNull[0]);
        if (nonNull.every((m) => m.kind === 'int' || m.kind === 'float')) return 'Double';
        return 'Object';
    }
    case 'any': return 'Object';
    default: return assertNever(t, 'javaTypeOf');
    }
}

/** Map an IR method return type to a Java type, emitting Pair<A, B> for 2-element tuples. */
export function javaReturnTypeOf(t: IRType, rawTypeName?: string): string {
    if (rawTypeName === 'any' || rawTypeName === 'unknown') return 'Object';
    const u = unwrapNullable(t);
    if (u.kind === 'tuple' && u.elems.length === 2) {
        const a = javaTypeOf(u.elems[0]);
        const b = javaTypeOf(u.elems[1]);
        if (a !== 'void' && b !== 'void') {
            return `Pair<${a}, ${b}>`;
        }
    }
    return javaTypeOf(t, rawTypeName);
}

/** Unified TypedMap subclasses returned by sync parse* methods. */
export const UNIFIED_TYPED_MAP_RETURNS: Record<string, string> = {
    Order: 'Order',
    Trade: 'Trade',
    Ticker: 'Ticker',
    Balances: 'Balances',
    Market: 'MarketInterface',
    MarketInterface: 'MarketInterface',
    Currency: 'io.github.ccxt.types.CurrencyInterface',
    CurrencyInterface: 'io.github.ccxt.types.CurrencyInterface',
};

/** Complete map of all 82 TypedMap subclasses (+ TS aliases) for non-TypedSurface async DTO returns. */
export const ASYNC_TYPED_MAP_RETURNS: Record<string, string> = {
    ADL: 'ADL',
    Account: 'Account',
    AllGreeks: 'AllGreeks',
    Balance: 'Balance',
    BalanceAccount: 'io.github.ccxt.types.BalanceAccount',
    Balances: 'Balances',
    BorrowInterest: 'BorrowInterest',
    CancellationRequest: 'io.github.ccxt.types.CancellationRequest',
    Conversion: 'Conversion',
    CrossBorrowRate: 'CrossBorrowRate',
    CrossBorrowRates: 'CrossBorrowRates',
    Currencies: 'Currencies',
    Currency: 'io.github.ccxt.types.CurrencyInterface',
    CurrencyInterface: 'io.github.ccxt.types.CurrencyInterface',
    CurrencyLimits: 'io.github.ccxt.types.CurrencyLimits',
    DepositAddress: 'DepositAddress',
    DepositAddresses: 'io.github.ccxt.types.DepositAddresses',
    DepositWithdrawFee: 'DepositWithdrawFee',
    DepositWithdrawFeeNetwork: 'io.github.ccxt.types.DepositWithdrawFeeNetwork',
    DepositWithdrawFeeNetworkEntry: 'io.github.ccxt.types.DepositWithdrawFeeNetworkEntry',
    DepositWithdrawFees: 'DepositWithdrawFees',
    Fee: 'io.github.ccxt.types.Fee',
    FundingHistory: 'FundingHistory',
    FundingRate: 'FundingRate',
    FundingRateHistory: 'FundingRateHistory',
    FundingRates: 'FundingRates',
    Greeks: 'Greeks',
    IsolatedBorrowRate: 'IsolatedBorrowRate',
    IsolatedBorrowRates: 'IsolatedBorrowRates',
    LastPrice: 'io.github.ccxt.types.LastPrice',
    LastPrices: 'LastPrices',
    LedgerEntry: 'LedgerEntry',
    Leverage: 'Leverage',
    LeverageTier: 'LeverageTier',
    LeverageTiers: 'LeverageTiers',
    Leverages: 'Leverages',
    Limits: 'io.github.ccxt.types.Limits',
    Liquidation: 'Liquidation',
    LongShortRatio: 'LongShortRatio',
    MarginLoan: 'MarginLoan',
    MarginMode: 'MarginMode',
    MarginModes: 'MarginModes',
    MarginModification: 'MarginModification',
    Market: 'MarketInterface',
    MarketInterface: 'MarketInterface',
    MarketMarginModes: 'io.github.ccxt.types.MarketMarginModes',
    MinMax: 'io.github.ccxt.types.MinMax',
    Network: 'io.github.ccxt.types.Network',
    NetworkLimits: 'io.github.ccxt.types.NetworkLimits',
    OpenInterest: 'OpenInterest',
    OpenInterests: 'OpenInterests',
    Option: 'Option',
    OptionChain: 'OptionChain',
    Order: 'Order',
    OrderBook: 'OrderBook',
    OrderBookL3: 'OrderBookL3',
    OrderBooks: 'OrderBooks',
    OrderRequest: 'io.github.ccxt.types.OrderRequest',
    Position: 'Position',
    PositionModeInfo: 'PositionModeInfo',
    Precision: 'io.github.ccxt.types.Precision',
    PredictionEvent: 'PredictionEvent',
    PredictionFees: 'io.github.ccxt.types.PredictionFees',
    PredictionMarket: 'io.github.ccxt.types.PredictionMarket',
    PredictionOpenInterest: 'PredictionOpenInterest',
    PredictionOrder: 'PredictionOrder',
    PredictionOrderBook: 'PredictionOrderBook',
    PredictionOrderRequest: 'io.github.ccxt.types.PredictionOrderRequest',
    PredictionOutcome: 'io.github.ccxt.types.PredictionOutcome',
    PredictionPosition: 'PredictionPosition',
    PredictionSettlement: 'PredictionSettlement',
    PredictionTicker: 'PredictionTicker',
    PredictionTickers: 'PredictionTickers',
    PredictionTrade: 'PredictionTrade',
    PredictionTradingFee: 'PredictionTradingFee',
    Status: 'Status',
    Ticker: 'Ticker',
    Tickers: 'Tickers',
    Trade: 'Trade',
    TradingFee: 'TradingFeeInterface',
    TradingFeeInterface: 'TradingFeeInterface',
    TradingFees: 'TradingFees',
    Transaction: 'Transaction',
    TransferEntry: 'TransferEntry',
    WithdrawalResponse: 'io.github.ccxt.types.WithdrawalResponse',
};

export const UNIFIED_TYPED_MAP_CLASSES = new Set([
    'Order',
    'Trade',
    'Ticker',
    'Balances',
    'MarketInterface',
    'OrderBook',
    'io.github.ccxt.types.CurrencyInterface',
]);

export const ALL_TYPED_MAP_CLASSES: ReadonlySet<string> = new Set(Object.values(ASYNC_TYPED_MAP_RETURNS));

/** Parse `Pair<A, B>` into `[A, B]` respecting nested generic brackets. */
export function parsePairTypeArgs(javaType: string): [string, string] | null {
    if (!javaType.startsWith('Pair<') || !javaType.endsWith('>')) return null;
    const inner = javaType.slice('Pair<'.length, -1);
    let depth = 0;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === '<') depth++;
        else if (ch === '>') depth--;
        else if (ch === ',' && depth === 0) {
            return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()];
        }
    }
    return null;
}

/** Format the TypedSurface return type for a unified async method (using simple names). */
export function formatTypedFutureType(info: MethodInfo): string {
    return `CompletableFuture<${info.javaReturnType}>`;
}

/** Format the `.thenApply(...)` converter for a unified async method, or empty string if none needed. */
export function formatTypedConverter(info: MethodInfo): string {
    if (info.isArray && info.elementType) {
        const et = info.elementType;
        return `.thenApply(res -> ((List<?>) res).stream().map(_el -> _el instanceof ${et} ? (${et}) _el : new ${et}(_el)).collect(Collectors.toList()))`;
    }
    if (info.javaReturnType === 'Long') return '.thenApply(res -> (res instanceof Number n) ? n.longValue() : null)';
    if (info.javaReturnType === 'Double') return '.thenApply(res -> (res instanceof Number n) ? n.doubleValue() : null)';
    if (info.javaReturnType === 'String') return '.thenApply(res -> (String) res)';
    if (info.javaReturnType === 'Boolean') return '.thenApply(res -> (Boolean) res)';
    if (info.javaReturnType === 'Map<String, Object>') return '.thenApply(res -> (Map<String, Object>) res)';
    if (info.javaReturnType === 'List<Object>') return '.thenApply(res -> (List<Object>) res)';
    return `.thenApply(${info.javaReturnType}::new)`;
}
