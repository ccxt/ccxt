// Thin C# IR printer — pure exhaustive switches over the shared TS6 Typed IR.
// Zero regex post-passes, zero ast-transpiler calls, zero forbidden deleted helpers.

import fs from 'fs';
import path from 'path';
import {
    assertNever,
    isArrayIRType,
    isDictIRType,
    isNullableType,
    isNumericType,
    isStringIRType,
    unwrapNullable,
    type IRClass,
    type IRComment,
    type IRComments,
    type IRExpr,
    type IRMethod,
    type IRModule,
    type IRParam,
    type IRStmt,
    type IRType,
} from '../types.js';
import {
    indentOf,
    type IRPrintOptions,
    type IRPrinter,
} from '../printer.js';

// ---------------------------------------------------------------------------
// C# reserved words, identifier & string escaping
// ---------------------------------------------------------------------------

const CSHARP_RESERVED = new Set<string>([
    'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char',
    'checked', 'class', 'const', 'continue', 'decimal', 'default', 'delegate',
    'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern', 'false',
    'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if', 'implicit',
    'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace',
    'new', 'null', 'object', 'operator', 'out', 'override', 'params', 'private',
    'protected', 'public', 'readonly', 'ref', 'return', 'sbyte', 'sealed',
    'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch',
    'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked',
    'unsafe', 'ushort', 'using', 'virtual', 'void', 'volatile', 'while',
]);

function csharpIdent(name: string): string {
    if (name === 'params') {
        return 'parameters';
    }
    if (CSHARP_RESERVED.has(name)) {
        return name + 'Var';
    }
    return name;
}

function escapeCSharpString(value: string): string {
    let out = '';
    for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        const code = value.charCodeAt(i);
        if (ch === '\\') {
            out += '\\\\';
        } else if (ch === '"') {
            out += '\\"';
        } else if (ch === '\n') {
            out += '\\n';
        } else if (ch === '\r') {
            out += '\\r';
        } else if (ch === '\t') {
            out += '\\t';
        } else if (ch === '\0') {
            out += '\\0';
        } else if (code < 0x20 || code === 0x7f) {
            out += '\\u' + code.toString(16).padStart(4, '0');
        } else {
            out += ch;
        }
    }
    return `"${out}"`;
}

// ---------------------------------------------------------------------------
// Base virtual & instance method contracts loaded directly from C# base files
// ---------------------------------------------------------------------------

interface CSharpParamContract {
    readonly name: string;
    readonly type: string;
    readonly defaultVal?: string;
}

interface CSharpMethodContract {
    readonly csName: string;
    readonly typeParams?: string;
    readonly returnType: string;
    readonly isAsync: boolean;
    readonly params: readonly CSharpParamContract[];
}

interface LoadedBaseContracts {
    readonly exchangeVirtuals: Map<string, CSharpMethodContract[]>;
    readonly predictionVirtuals: Map<string, CSharpMethodContract[]>;
    readonly exchangeReturns: Map<string, string>;
    readonly predictionReturns: Map<string, string>;
}

function lcFirst(s: string): string {
    return s.length > 0 ? s[0].toLowerCase() + s.slice(1) : s;
}

function splitCSharpParamList(paramStr: string): string[] {
    const trimmed = paramStr.trim();
    if (trimmed.length === 0) return [];
    const parts: string[] = [];
    let depth = 0;
    let cur = '';
    for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (ch === '<' || ch === '(' || ch === '[') depth++;
        else if (ch === '>' || ch === ')' || ch === ']') depth--;
        else if (ch === ',' && depth === 0) {
            parts.push(cur.trim());
            cur = '';
            continue;
        }
        cur += ch;
    }
    if (cur.trim().length > 0) parts.push(cur.trim());
    return parts;
}

function parseCSharpParam(rawParam: string): CSharpParamContract {
    let s = rawParam.trim();
    if (s.startsWith('params ')) s = s.slice('params '.length).trim();
    let defaultVal: string | undefined;
    const eqIdx = s.indexOf('=');
    if (eqIdx >= 0) {
        defaultVal = s.slice(eqIdx + 1).trim();
        s = s.slice(0, eqIdx).trim();
    }
    // Split off the trailing identifier name (everything before the last space is the type)
    const lastSpace = s.lastIndexOf(' ');
    const type = lastSpace >= 0 ? s.slice(0, lastSpace).trim() : s;
    const name = lastSpace >= 0 ? s.slice(lastSpace + 1).trim() : 'arg';
    return defaultVal !== undefined ? { name, type, defaultVal } : { name, type };
}

let cachedBaseContracts: LoadedBaseContracts | null = null;

function getBaseContracts(cwd: string): LoadedBaseContracts {
    if (cachedBaseContracts !== null) return cachedBaseContracts;

    const baseExchangeVirtuals = new Map<string, CSharpMethodContract[]>();
    const exchangeOnlyVirtuals = new Map<string, CSharpMethodContract[]>();
    const predictionOnlyVirtuals = new Map<string, CSharpMethodContract[]>();
    const baseExchangeReturns = new Map<string, string>();
    const exchangeOnlyReturns = new Map<string, string>();
    const predictionOnlyReturns = new Map<string, string>();

    const baseFiles = [
        'cs/ccxt/base/Exchange.cs',
        'cs/ccxt/base/Exchange.BaseMethods.cs',
        'cs/ccxt/base/Exchange.TradingMethods.cs',
        'cs/ccxt/base/Exchange.Options.cs',
        'cs/ccxt/base/Exchange.Misc.cs',
        'cs/ccxt/base/Exchange.Number.cs',
        'cs/ccxt/base/Exchange.Time.cs',
        'cs/ccxt/base/Exchange.Crypto.cs',
        'cs/ccxt/base/Exchange.Encode.cs',
        'cs/ccxt/base/Exchange.ETH.cs',
        'cs/ccxt/base/Exchange.Functions.cs',
        'cs/ccxt/base/Exchange.SafeMethods.cs',
        'cs/ccxt/base/Exchange.Generic.cs',
        'cs/ccxt/base/Exchange.Lighter.cs',
        'cs/ccxt/ws/Exchange.WsBridge.cs',
        'cs/ccxt/base/PredictionExchange.cs',
    ];

    const classRe = /^public\s+(?:partial\s+)?class\s+(\w+)/;
    const methodRe = /^\s+public\s+((?:(?:async|virtual|override|new)\s+)*)(.+?)\s+(\w+)\s*(<[^>]+>)?\s*\(([^)]*)\)(?:\s*=>|\s*$)/;

    for (const rel of baseFiles) {
        const abs = path.resolve(cwd, rel);
        if (!fs.existsSync(abs)) continue;
        const src = fs.readFileSync(abs, 'utf8');
        let curClass = '';
        for (const line of src.split('\n')) {
            // Match only top-level class declarations so nested helper classes (e.g. DynamicInvoker inside BaseExchange) do not clobber curClass
            const cm = classRe.exec(line);
            if (cm) {
                curClass = cm[1];
                continue;
            }
            if (curClass !== 'BaseExchange' && curClass !== 'Exchange' && curClass !== 'PredictionExchange') {
                continue;
            }
            if (!/^\s+public\s+/.test(line) || /\b(?:class|struct|interface|delegate|static|const)\b/.test(line)) {
                continue;
            }
            const m = methodRe.exec(line);
            if (!m) continue;
            const mods = m[1];
            const returnType = m[2].trim();
            const csName = m[3];
            const typeParams = m[4];
            const paramsRaw = m[5];
            if (returnType === curClass || csName === curClass) continue;
            const isAsync = mods.includes('async') || returnType === 'Task' || returnType.startsWith('Task<');
            const isVirtualOrOverride = /\b(?:virtual|override)\b/.test(mods);
            const key = lcFirst(csName);
            const retMap = curClass === 'PredictionExchange'
                ? predictionOnlyReturns
                : (curClass === 'Exchange' ? exchangeOnlyReturns : baseExchangeReturns);
            if (!retMap.has(key)) {
                retMap.set(key, returnType);
            }
            if (!isVirtualOrOverride) continue;
            const contract: CSharpMethodContract = {
                csName,
                ...(typeParams ? { typeParams } : {}),
                returnType,
                isAsync,
                params: splitCSharpParamList(paramsRaw).map(parseCSharpParam),
            };
            const vMap = curClass === 'PredictionExchange'
                ? predictionOnlyVirtuals
                : (curClass === 'Exchange' ? exchangeOnlyVirtuals : baseExchangeVirtuals);
            let arr = vMap.get(key);
            if (!arr) {
                arr = [];
                vMap.set(key, arr);
            }
            arr.push(contract);
        }
    }

    // Merge BaseExchange + Exchange (Exchange overrides BaseExchange on same key)
    const exchangeVirtuals = new Map<string, CSharpMethodContract[]>();
    for (const [k, v] of baseExchangeVirtuals) exchangeVirtuals.set(k, [...v]);
    for (const [k, v] of exchangeOnlyVirtuals) exchangeVirtuals.set(k, [...v]);

    // Merge BaseExchange + PredictionExchange (PredictionExchange overrides BaseExchange on same key)
    const predictionVirtuals = new Map<string, CSharpMethodContract[]>();
    for (const [k, v] of baseExchangeVirtuals) predictionVirtuals.set(k, [...v]);
    for (const [k, v] of predictionOnlyVirtuals) predictionVirtuals.set(k, [...v]);

    const exchangeReturns = new Map<string, string>(baseExchangeReturns);
    for (const [k, v] of exchangeOnlyReturns) exchangeReturns.set(k, v);

    const predictionReturns = new Map<string, string>(baseExchangeReturns);
    for (const [k, v] of predictionOnlyReturns) predictionReturns.set(k, v);

    cachedBaseContracts = { exchangeVirtuals, predictionVirtuals, exchangeReturns, predictionReturns };
    return cachedBaseContracts;
}

// ---------------------------------------------------------------------------
// Base helper return types & typed-core conversion helpers
// ---------------------------------------------------------------------------

// C# return types of base Exchange methods where the runtime C# type differs
// from a naive dict/list mapping (struct or typed List<ccxt.*> or tuple).
const BASE_METHOD_CS_RETURN: Record<string, string> = {
    safeOrder: 'ccxt.Order',
    safeTrade: 'ccxt.Trade',
    safeTicker: 'ccxt.Ticker',
    parseOrder: 'ccxt.Order',
    parseTrade: 'ccxt.Trade',
    parseTicker: 'ccxt.Ticker',
    parseWsOrder: 'ccxt.Order',
    parseWsTrade: 'ccxt.Trade',
    parseOrders: 'List<ccxt.Order>',
    parseTrades: 'List<ccxt.Trade>',
    parsePositions: 'IList<object>',
    parseOHLCVs: 'IList<object>',
    parseTransactions: 'IList<object>',
    parseLedger: 'List<ccxt.LedgerEntry>',
    parseTransfers: 'List<ccxt.TransferEntry>',
    parseConversions: 'List<ccxt.Conversion>',
    parseMarketLeverageTiers: 'List<ccxt.LeverageTier>',
    parseDepositAddresses: 'List<ccxt.DepositAddress>',
    parseFundingRateHistories: 'List<ccxt.FundingRateHistory>',
    parseIncomes: 'List<ccxt.FundingHistory>',
    parseLiquidations: 'List<ccxt.Liquidation>',
    parseMarginModifications: 'List<ccxt.MarginModification>',
    parseOpenInterestsHistory: 'List<ccxt.OpenInterest>',
    parseBorrowInterests: 'List<ccxt.BorrowInterest>',
    parseLongShortRatioHistory: 'List<ccxt.LongShortRatio>',
    filterByArrayADLRanks: 'List<ccxt.ADL>',
    orderBook: 'ccxt.pro.IOrderBook',
    indexedOrderBook: 'ccxt.pro.IOrderBook',
    countedOrderBook: 'ccxt.pro.IOrderBook',
    client: 'WebSocketClient',
    handleMarketTypeAndParams: 'List<object>',
    handleSubTypeAndParams: 'List<object>',
    handleParamString: 'List<object>',
    handleParamString2: 'List<object>',
    handleParamInteger: 'List<object>',
    handleParamInteger2: 'List<object>',
    handleParamBool: 'List<object>',
    handleParamBool2: 'List<object>',
    handleParamDict: 'List<object>',
    handleUntilOption: 'List<object>',
    handleNetworkCodeAndParams: '(string, IDictionary<string, object>)',
    handleOptionAndParams: 'List<object>',
    handleOptionAndParams2: 'List<object>',
    handleOptionStringAndParams: '(string, IDictionary<string, object>)',
    handleOptionStringAndParams2: '(string, IDictionary<string, object>)',
    handleOptionIntegerAndParams: '(Int64?, object)',
    handleOptionIntegerAndParams2: '(Int64?, object)',
    handleOptionBoolAndParams: '(bool?, IDictionary<string, object>)',
    handleOptionBoolAndParams2: '(bool?, IDictionary<string, object>)',
    handleMarginModeAndParams: '(string, IDictionary<string, object>)',
    handleDirectionAndParams: 'List<object>',
    handleTriggerPricesAndParams: '(string, string, string, IDictionary<string, object>)',
    handleTriggerDirectionAndParams: 'List<object>',
    handleTimeInForce: 'string',
    handleTriggerAndParams: 'List<object>',
    handlePostOnly: 'List<object>',
    safeDict: 'IDictionary<string, object>',
    safeDict2: 'IDictionary<string, object>',
    safeDictN: 'IDictionary<string, object>',
    safeList: 'List<object>',
    safeList2: 'List<object>',
    safeListN: 'List<object>',
    safeString: 'string',
    safeString2: 'string',
    safeStringN: 'string',
    safeStringLower: 'string',
    safeStringLower2: 'string',
    safeStringUpper: 'string',
    safeStringUpper2: 'string',
    safeInteger: 'Int64?',
    safeInteger2: 'Int64?',
    safeIntegerN: 'Int64?',
    safeIntegerProduct: 'Int64?',
    safeIntegerProduct2: 'Int64?',
    safeTimestamp: 'Int64?',
    safeTimestamp2: 'Int64?',
    safeNumber: 'double?',
    safeNumber2: 'double?',
    safeNumberN: 'double?',
    safeNumberOmitZero: 'double?',
    safeFloat: 'double?',
    safeFloat2: 'double?',
    safeBool: 'bool?',
    safeBool2: 'bool?',
    safeBoolN: 'bool?',
    safeValue: 'object',
    safeValue2: 'object',
    safeValueN: 'object',
    market: 'Dictionary<string, object>',
    safeMarket: 'Dictionary<string, object>',
    currency: 'Dictionary<string, object>',
    safeCurrency: 'Dictionary<string, object>',
    safeCurrencyCode: 'string',
    safeSymbol: 'string',
    marketId: 'string',
    symbol: 'string',
    marketSymbols: 'IList<object>',
    account: 'Dictionary<string, object>',
    extend: 'Dictionary<string, object>',
    deepExtend: 'Dictionary<string, object>',
    omit: 'Dictionary<string, object>',
    keysort: 'Dictionary<string, object>',
    indexBy: 'Dictionary<string, object>',
    groupBy: 'Dictionary<string, object>',
    parseNumber: 'double?',
    parseToInt: 'Int64?',
    parseToNumeric: 'object',
    parseTimeframe: 'Int64',
    milliseconds: 'Int64',
    seconds: 'Int64',
    parse8601: 'Int64?',
    iso8601: 'string',
    ymdhms: 'string',
    json: 'string',
    urlencode: 'string',
    urlencodeWithArrayRepeat: 'string',
    implodeParams: 'string',
    implodeHostname: 'string',
    extractParams: 'IList<object>',
    uuid16: 'string',
    uuid5: 'string',
    uuid: 'string',
    numberToString: 'string',
    amountToPrecision: 'string',
    priceToPrecision: 'string',
    costToPrecision: 'string',
    currencyToPrecision: 'string',
    decimalToPrecision: 'string',
    precisionFromString: 'double?',
    parsePrecision: 'string',
    omitZero: 'string',
    inArray: 'bool',
    isEmpty: 'bool',
    arrayConcat: 'List<object>',
    arraysConcat: 'List<object>',
    createSafeDictionary: 'IDictionary<string, object>',
    stringToBase64: 'string',
    base64ToBinary: 'byte[]',
    binaryToBase64: 'string',
    binaryToBase16: 'string',
    base16ToBinary: 'byte[]',
    binaryConcat: 'byte[]',
    binaryConcatArray: 'byte[]',
    stringToBinary: 'byte[]',
    utf16ToBase64: 'string',
    encode: 'byte[]',
    decode: 'string',
    intToBase16: 'string',
    hmac: 'string',
    hash: 'object',
    ecdsa: 'Dictionary<string, object>',
    ethEncodeStructuredData: 'byte[]',
    encodeDydxTxForSigning: 'object',
    encodeDydxTxRaw: 'object',
    encodeDydxTxForSimulation: 'object',
    safeMarketStructure: 'Dictionary<string, object>',
    safeCurrencyStructure: 'Dictionary<string, object>',
    safeBalance: 'Dictionary<string, object>',
    safePosition: 'Dictionary<string, object>',
    safeLedgerEntry: 'Dictionary<string, object>',
    safeOpenInterest: 'Dictionary<string, object>',
    parseOrderBook: 'ccxt.OrderBook',
    parseMarkets: 'IList<object>',
    parseCurrencies: 'Dictionary<string, object>',
    parseTickers: 'Dictionary<string, ccxt.Ticker>',
    parseLeverageTiers: 'Dictionary<string, object>',
    loadMarkets: 'Dictionary<string, object>',
    watch: 'Task<object>',
    watchMultiple: 'Task<object>',
    unWatch: 'Task<object>',
};

// BaseExchange.To* helpers that ACTUALLY exist in cs/ccxt/base/Exchange.TypedCores.cs & Exchange.TranspileHelpers.cs
const BASE_TO_HELPERS: Record<string, string> = {
    'ccxt.Balances': 'ccxt.BaseExchange.ToBalances',
    'List<MarketInterface>': 'ccxt.BaseExchange.ToMarketInterfaceList',
    'List<ccxt.MarketInterface>': 'ccxt.BaseExchange.ToMarketInterfaceList',
    'List<ccxt.OHLCV>': 'ccxt.BaseExchange.ToOHLCVList',
    'ccxt.Order': 'ccxt.BaseExchange.ToOrder',
    'List<ccxt.Order>': 'ccxt.BaseExchange.ToOrderList',
    'List<ccxt.Position>': 'ccxt.BaseExchange.ToPositionList',
    'ccxt.Ticker': 'ccxt.BaseExchange.ToTicker',
    'ccxt.Tickers': 'ccxt.BaseExchange.ToTickers',
    'List<ccxt.Trade>': 'ccxt.BaseExchange.ToTradeList',
    'ccxt.Transaction': 'ccxt.BaseExchange.ToTransaction',
    'List<ccxt.Transaction>': 'ccxt.BaseExchange.ToTransactionList',
    'List<Dictionary<string, object>>': 'ccxt.BaseExchange.ToDictList',
};

// Wrapper structs backed by an inner typed Dictionary<string, T> field
const WRAPPER_STRUCT_DICT_FIELD: Record<string, { field: string; valType: string }> = {
    'ccxt.DepositAddresses': { field: 'depositAddresses', valType: 'ccxt.DepositAddress' },
    'ccxt.Tickers': { field: 'tickers', valType: 'ccxt.Ticker' },
    'ccxt.FundingRates': { field: 'fundingRates', valType: 'ccxt.FundingRate' },
    'ccxt.Balances': { field: 'balances', valType: 'ccxt.Balance' },
    'ccxt.LeverageTiers': { field: 'tiers', valType: 'List<ccxt.LeverageTier>' },
    'ccxt.MarginModes': { field: 'marginModes', valType: 'ccxt.MarginMode' },
    'ccxt.OpenInterests': { field: 'openInterests', valType: 'ccxt.OpenInterest' },
    'ccxt.TradingFees': { field: 'tradingFees', valType: 'ccxt.TradingFeeInterface' },
};

// Writable fields of the value types in Exchange.Types.cs. A dictionary view of
// one of these values is a copy, so writes must go to the original local.
const STRUCT_WRITE_TYPES: Record<string, Record<string, string>> = {
    'ccxt.LedgerEntry': { info: 'Dictionary<string, object>' },
    'ccxt.Order': {
        id: 'string', clientOrderId: 'string', timestamp: 'Int64?', datetime: 'string',
        lastTradeTimestamp: 'Int64?', lastUpdateTimestamp: 'Int64?', symbol: 'string',
        type: 'string', timeInForce: 'string', side: 'string', status: 'string', marginMode: 'string',
        price: 'double?', cost: 'double?', average: 'double?', amount: 'double?', filled: 'double?',
        triggerPrice: 'double?', stopPrice: 'double?', stopLossPrice: 'double?', takeProfitPrice: 'double?',
        remaining: 'double?', leverage: 'double?', reduceOnly: 'bool?', postOnly: 'bool?', hedged: 'bool?',
        fee: 'ccxt.Fee?', fees: 'List<ccxt.Fee>', trades: 'IEnumerable<ccxt.Trade>', info: 'Dictionary<string, object>',
    },
    'ccxt.OrderBook': {
        bids: 'List<List<double>>', asks: 'List<List<double>>', symbol: 'string',
        timestamp: 'Int64?', datetime: 'string', nonce: 'Int64?', info: 'Dictionary<string, object>',
    },
    'ccxt.Ticker': {
        symbol: 'string', timestamp: 'Int64?', datetime: 'string', info: 'Dictionary<string, object>',
        high: 'double?', low: 'double?', bid: 'double?', bidVolume: 'double?', ask: 'double?', askVolume: 'double?',
        vwap: 'double?', open: 'double?', close: 'double?', last: 'double?', previousClose: 'double?',
        change: 'double?', percentage: 'double?', average: 'double?', baseVolume: 'double?', quoteVolume: 'double?',
        indexPrice: 'double?', markPrice: 'double?',
    },
    'ccxt.Trade': {
        amount: 'double?', price: 'double?', cost: 'double?', id: 'string', order: 'string',
        timestamp: 'Int64?', datetime: 'string', symbol: 'string', type: 'string', side: 'string',
        takerOrMaker: 'string', fee: 'ccxt.Fee?', fees: 'List<ccxt.Fee>', info: 'Dictionary<string, object>',
    },
};

// BaseExchange.From* helpers that exist in cs/ccxt/base/Exchange.TypedCores.cs
const BASE_FROM_HELPERS: Record<string, string> = {
    'List<ccxt.Account>': 'ccxt.BaseExchange.FromAccountList',
    'ccxt.Balances': 'ccxt.BaseExchange.FromBalances',
    'ccxt.Currencies': 'ccxt.BaseExchange.FromCurrencies',
    'List<ccxt.FundingRateHistory>': 'ccxt.BaseExchange.FromFundingRateHistoryList',
    'ccxt.MarginModification': 'ccxt.BaseExchange.FromMarginModification',
    'List<MarketInterface>': 'ccxt.BaseExchange.FromMarketInterfaceList',
    'List<ccxt.MarketInterface>': 'ccxt.BaseExchange.FromMarketInterfaceList',
    'ccxt.Order': 'ccxt.BaseExchange.FromOrder',
    'List<ccxt.Order>': 'ccxt.BaseExchange.FromOrderList',
    'ccxt.OrderBook': 'ccxt.BaseExchange.FromOrderBook',
    'ccxt.Position': 'ccxt.BaseExchange.FromPosition',
    'List<ccxt.Position>': 'ccxt.BaseExchange.FromPositionList',
    'List<ccxt.PredictionEvent>': 'ccxt.BaseExchange.FromPredictionEventList',
    'ccxt.Ticker': 'ccxt.BaseExchange.FromTicker',
    'ccxt.Tickers': 'ccxt.BaseExchange.FromTickers',
    'ccxt.Trade': 'ccxt.BaseExchange.FromTrade',
    'List<ccxt.Trade>': 'ccxt.BaseExchange.FromTradeList',
};

// Exception classes known to CCXT C# (emitted as typeof(X) when referenced as values in describe())
const CCXT_ERROR_CLASSES = new Set<string>([
    'BaseError', 'ExchangeError', 'AuthenticationError', 'PermissionDenied',
    'AccountNotEnabled', 'AccountSuspended', 'ArgumentsRequired', 'BadRequest',
    'BadSymbol', 'OperationRejected', 'NoChange', 'MarginModeAlreadySet',
    'MarketClosed', 'ManualInteractionNeeded', 'RestrictedLocation',
    'InsufficientFunds', 'InvalidAddress', 'AddressPending', 'InvalidOrder',
    'OrderNotFound', 'OrderNotCached', 'CancelPending', 'OrderImmediatelyFillable',
    'OrderNotFillable', 'DuplicateOrderId', 'ContractUnavailable', 'NotSupported',
    'InvalidProxySettings', 'ExchangeClosedByUser', 'OperationFailed',
    'NetworkError', 'DDoSProtection', 'RateLimitExceeded', 'ExchangeNotAvailable',
    'OnMaintenance', 'InvalidNonce', 'ChecksumError', 'RequestTimeout',
    'BadResponse', 'NullResponse', 'UnsubscribeError', 'ProxyError',
]);

// Precision/rounding mode constants defined on Exchange
const PRECISION_CONSTANTS = new Set<string>([
    'TICK_SIZE', 'DECIMAL_PLACES', 'SIGNIFICANT_DIGITS',
    'TRUNCATE', 'ROUND', 'ROUND_UP', 'ROUND_DOWN',
    'NO_PADDING', 'PAD_WITH_ZERO',
]);

// Base Exchange & PredictionExchange fields with specific C# types (matching Exchange.Options.cs & PredictionExchange.cs)
const THIS_FIELD_CS_TYPES: Record<string, string> = {
    id: 'string',
    name: 'object',
    hostname: 'string',
    version: 'string',
    url: 'string',
    proxy: 'string',
    apiKey: 'string',
    secret: 'string',
    password: 'string',
    uid: 'string',
    login: 'string',
    accountId: 'string',
    twofa: 'string',
    walletAddress: 'string',
    privateKey: 'string',
    token: 'object',
    timeout: 'object',
    markets: 'IDictionary<string, object>',
    markets_by_id: 'IDictionary<string, List<object>>',
    currencies: 'object',
    currencies_by_id: 'IDictionary<string, object>',
    baseCurrencies: 'IDictionary<string, object>',
    quoteCurrencies: 'IDictionary<string, object>',
    symbols: 'List<object>',
    codes: 'List<object>',
    ids: 'List<object>',
    accounts: 'List<object>',
    accountsById: 'object',
    timeframes: 'Dictionary<string, object>',
    has: 'Dictionary<string, object>',
    features: 'Dictionary<string, object>',
    api: 'Dictionary<string, object>',
    transformedApi: 'Dictionary<string, object>',
    commonCurrencies: 'Dictionary<string, object>',
    options: 'System.Collections.Concurrent.ConcurrentDictionary<string, object>',
    urls: 'IDictionary<string, object>',
    exceptions: 'IDictionary<string, object>',
    headers: 'IDictionary<string, object>',
    requiredCredentials: 'IDictionary<string, object>',
    networkAliases: 'Dictionary<string, object>',
    fees: 'IDictionary<string, object>',
    streaming: 'Dictionary<string, object>',
    precisionMode: 'Int64?',
    paddingMode: 'int',
    rateLimit: 'double',
    enableRateLimit: 'bool',
    verbose: 'bool',
    isSandboxModeEnabled: 'bool',
    reduceFees: 'bool',
    returnResponseHeaders: 'bool',
    last_http_response: 'string',
    last_response_headers: 'object',
    last_json_response: 'object',
    last_request_headers: 'IDictionary<string, object>',
    last_request_url: 'object',
    // WS fields
    orderbooks: 'IDictionary<string, object>',
    trades: 'IDictionary<string, object>',
    ohlcvs: 'IDictionary<string, IDictionary<string, object>>',
    tickers: 'IDictionary<string, object>',
    fundingRates: 'IDictionary<string, object>',
    bidsasks: 'IDictionary<string, object>',
    orders: 'ccxt.pro.ArrayCache',
    myTrades: 'ccxt.pro.ArrayCache',
    balance: 'IDictionary<string, object>',
    positions: 'ccxt.pro.ArrayCache',
    positionsByType: 'IDictionary<string, ccxt.pro.ArrayCache>',
    liquidations: 'ccxt.pro.ArrayCache<ccxt.Liquidation>',
    myLiquidations: 'ccxt.pro.ArrayCache<ccxt.Liquidation>',
    liquidationsBySymbol: 'IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>',
    clients: 'IDictionary<string, WebSocketClient>',
    newUpdates: 'bool',
    transactions: 'object',
    triggerOrders: 'object',
    // PredictionExchange fields
    outcomes: 'Dictionary<string, object>',
    outcomes_by_id: 'IDictionary<string, object>',
    events: 'IDictionary<string, object>',
    events_by_slug: 'IDictionary<string, object>',
    reloadingEvents: 'bool',
    eventsLoading: 'Task<object>',
};

// ---------------------------------------------------------------------------
// Type conversion utilities
// ---------------------------------------------------------------------------

const NON_STRUCT_CS_TYPES = new Set<string>([
    'Int64', 'Int32', 'Double', 'Boolean', 'String', 'Object', 'Task', 'Exception',
    'Type', 'Byte', 'Precise', 'WebSocketClient', 'Delegate', 'Action', 'Func', 'T',
]);

function isStructCsType(csType: string): boolean {
    if (csType === 'MarketInterface') return true;
    return csType.startsWith('ccxt.') && !csType.startsWith('ccxt.pro.') && !csType.startsWith('ccxt.BaseExchange');
}

function isStructListCsType(csType: string): string | null {
    const m = /^List<((?:ccxt\.)?[A-Z][A-Za-z0-9_]*)>$/.exec(csType);
    if (!m) return null;
    const elem = m[1];
    if (NON_STRUCT_CS_TYPES.has(elem)) return null;
    return elem;
}

function isDictCsType(csType: string): boolean {
    return csType === 'Dictionary<string, object>' || csType === 'IDictionary<string, object>' || csType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>';
}

function isListCsType(csType: string): boolean {
    return csType === 'IList<object>' || csType === 'List<object>' || csType.startsWith('List<') || csType.startsWith('IList<');
}

function isNullableValueCsType(csType: string): boolean {
    return csType === 'Int64?' || csType === 'double?' || csType === 'bool?';
}

function isValueCsType(csType: string): boolean {
    return csType === 'Int64' || csType === 'double' || csType === 'bool' || csType === 'int';
}

function unwrapTaskType(csType: string): string {
    const m = /^Task<(.+)>$/.exec(csType);
    return m ? m[1] : csType;
}

function irTypeToCSharp(t: IRType, opts?: { nullableValue?: boolean; asParam?: boolean; rawTypeName?: string; isWs?: boolean }): string {
    const nullableValue = opts?.nullableValue ?? false;
    switch (t.kind) {
    case 'string':
        return 'string';
    case 'int':
        return nullableValue ? 'Int64?' : 'Int64';
    case 'float':
        return nullableValue ? 'double?' : 'double';
    case 'bool':
        return nullableValue ? 'bool?' : 'bool';
    case 'bytes':
        return 'byte[]';
    case 'void':
    case 'never':
        return 'void';
    case 'null':
        return 'object';
    case 'nullable': {
        const inner = t.inner;
        if (inner.kind === 'int') return 'Int64?';
        if (inner.kind === 'float') return 'double?';
        if (inner.kind === 'bool') return 'bool?';
        if (inner.kind === 'string') return 'string';
        return irTypeToCSharp(inner, opts);
    }
    case 'array': {
        const elem = unwrapNullable(t.elem);
        if (elem.kind === 'struct') {
            if (elem.name === 'Order') return 'List<ccxt.Order>';
            if (elem.name === 'Trade') return 'List<ccxt.Trade>';
            if (elem.name === 'Position') return 'List<ccxt.Position>';
            if (elem.name === 'OHLCV') return 'List<ccxt.OHLCV>';
            if (elem.name === 'ADL') return 'List<ccxt.ADL>';
        }
        return opts?.asParam ? 'IList<object>' : 'List<object>';
    }
    case 'tuple':
        return 'IList<object>';
    case 'dict':
        return 'IDictionary<string, object>';
    case 'struct': {
        if (t.name === 'Order') return 'ccxt.Order';
        if (t.name === 'Trade') return 'ccxt.Trade';
        if (t.name === 'Ticker') return 'ccxt.Ticker';
        if (t.name === 'OrderBook') return 'IDictionary<string, object>';
        return 'IDictionary<string, object>';
    }
    case 'class': {
        if (t.name === 'Client') return 'WebSocketClient';
        if (t.name === 'OrderBook') {
            return opts?.isWs ? 'ccxt.pro.IOrderBook' : 'ccxt.OrderBook';
        }
        if (t.name === 'IOrderBook' || t.name === 'IndexedOrderBook' || t.name === 'CountedOrderBook') {
            return 'ccxt.pro.IOrderBook';
        }
        if (t.name === 'OrderBookSide' || t.name === 'IOrderBookSide') {
            return 'ccxt.pro.IOrderBookSide';
        }
        if (t.name === 'ArrayCache') return 'ccxt.pro.ArrayCache';
        if (t.name === 'ArrayCacheByTimestamp') return 'ccxt.pro.ArrayCacheByTimestamp';
        if (t.name === 'ArrayCacheBySymbolById') return 'ccxt.pro.ArrayCacheBySymbolById';
        if (t.name === 'ArrayCacheByOutcomeById') return 'ccxt.pro.ArrayCacheByOutcomeById';
        if (t.name === 'ArrayCacheBySymbolBySide') return 'ccxt.pro.ArrayCacheBySymbolBySide';
        if (t.name === 'WsOrderBook') return 'ccxt.pro.IOrderBook';
        if (t.name === 'Precise') return 'Precise';
        return 'object';
    }
    case 'promise': {
        const innerCs = irTypeToCSharp(t.inner, { nullableValue: true, isWs: opts?.isWs });
        return innerCs === 'void' ? 'Task' : `Task<${innerCs}>`;
    }
    case 'union': {
        const nonNull = t.members.filter((m) => m.kind !== 'null');
        const hasNull = nonNull.length < t.members.length;
        if (nonNull.length === 1) {
            return irTypeToCSharp(hasNull ? { kind: 'nullable', inner: nonNull[0] } : nonNull[0], opts);
        }
        if (nonNull.every((m) => m.kind === 'int' || m.kind === 'float')) {
            return hasNull || nullableValue ? 'double?' : 'double';
        }
        if (nonNull.every((m) => m.kind === 'string')) {
            return 'string';
        }
        if (nonNull.every((m) => m.kind === 'bool')) {
            return hasNull || nullableValue ? 'bool?' : 'bool';
        }
        return 'object';
    }
    case 'any':
        return 'object';
    default:
        return assertNever(t, 'irTypeToCSharp');
    }
}

// ---------------------------------------------------------------------------
// CSharpPrinter: Class & Method Emission
// ---------------------------------------------------------------------------

interface LocalFlow {
    reads: Array<{ ref: IRExpr; parent: IRExpr | IRStmt }>;
    writes: IRExpr[];
    slots: Array<{ expr: IRExpr; index: number }>;
    declarations: number;
}

interface VarScope {
    readonly vars: Map<string, string>; // csVarName -> csType
}

export class CSharpPrinter implements IRPrinter {
    readonly lang = 'csharp' as const;

    private indentUnit = '    ';
    private isWs = false;
    private isPrediction = false;
    private baseContracts: LoadedBaseContracts | null = null;
    private className = '';
    private scopes: VarScope[] = [];
    private currentMethod: IRMethod | null = null;
    private currentMethodReturnCs = 'object';
    private currentMethodIsAsync = false;
    private classMethodSignatures = new Map<string, { csName: string; returnCs: string; isAsync: boolean; paramTypes: string[] }>();
    private implicitApiReturns = new Map<string, string>();
    private hasBatchBodies = false;
    private restImports = new Map<string, string>();
    private tempCounter = 0;
    private paramShadowMap = new Map<string, string>(); // original param name -> shadowed local name when param has non-null default
    private promiseListVars = new Set<string>(); // local vars in current method passed to Promise.all(var)
    private localUses?: Map<string, LocalFlow>;
    private presenceReads = new WeakSet<IRExpr>();
    private paginatedCursorMethods = new Set<string>(); // own methods passed to fetchPaginatedCallCursor

    printModule(mod: IRModule, opts?: IRPrintOptions): string {
        this.indentUnit = opts?.indentUnit ?? '    ';
        this.isWs = mod.isWs;
        this.restImports.clear();
        for (const imp of mod.imports) {
            const rest = /^\.\.\/(\w+)\.js$/.exec(imp.moduleSpecifier);
            if (mod.isWs && imp.defaultImport?.endsWith('Rest') && rest) {
                this.restImports.set(imp.defaultImport, `ccxt.${rest[1]}`);
            }
        }
        this.isPrediction = mod.isPrediction;
        this.baseContracts = getBaseContracts(process.cwd());
        this.tempCounter = 0;

        const lines: string[] = [];
        const ns = opts?.namespace ?? (mod.isPrediction ? 'ccxt.prediction' : (mod.isWs ? 'ccxt.pro' : 'ccxt'));
        lines.push(`namespace ${ns};`);
        if (mod.isPrediction) {
            lines.push('using ccxt.pro;');
        }
        lines.push('');
        if (opts?.includeHeader !== false) {
            lines.push('// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:');
            lines.push('// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code');
            lines.push('');
        }

        for (const cls of mod.classes) {
            this.printClass(cls, mod, lines);
        }

        return lines.join('\n') + '\n';
    }

    private getBaseVirtuals(): Map<string, CSharpMethodContract[]> {
        const bc = this.baseContracts ?? getBaseContracts(process.cwd());
        return this.isPrediction ? bc.predictionVirtuals : bc.exchangeVirtuals;
    }

    private getBaseReturns(): Map<string, string> {
        const bc = this.baseContracts ?? getBaseContracts(process.cwd());
        return this.isPrediction ? bc.predictionReturns : bc.exchangeReturns;
    }

    private methodUsesParamAsArray(stmts: readonly IRStmt[], paramName?: string): boolean {
        let found = false;
        const walk = (n: unknown): void => {
            if (found || !n || typeof n !== 'object') return;
            if (Array.isArray(n)) {
                for (const item of n) walk(item);
                return;
            }
            const rec = n as Record<string, unknown>;
            if (paramName === undefined && rec.kind === 'methodCall' && rec.isImplicitApi) {
                const arg = (rec.args as IRExpr[])[0];
                if (arg && (arg.kind === 'arrayLit' || isArrayIRType(arg.type))) {
                    found = true;
                    return;
                }
            }
            if (rec.kind === 'typeCheck' && rec.check === 'isArray') {
                const tgt = rec.target as Record<string, unknown> | undefined;
                if (tgt?.kind === 'varRef' && tgt.name === paramName) {
                    found = true;
                    return;
                }
            }
            if (rec.kind === 'arrGet' || rec.kind === 'arrLen') {
                const tgt = rec.target as Record<string, unknown> | undefined;
                if (tgt?.kind === 'varRef' && tgt.name === paramName) {
                    found = true;
                    return;
                }
            }
            for (const [k, v] of Object.entries(rec)) {
                if (k !== 'span' && k !== 'comments' && k !== 'type') walk(v);
            }
        };
        walk(stmts);
        return found;
    }

    private selectBaseContract(methodName: string, method?: IRMethod): CSharpMethodContract | undefined {
        const list = this.getBaseVirtuals().get(methodName);
        if (!list || list.length === 0) return undefined;
        if (list.length === 1) return list[0];
        if (methodName === 'sign') {
            const pName = method?.params[3]?.name;
            const wantsObj = this.hasBatchBodies || (pName !== undefined && method !== undefined && this.methodUsesParamAsArray(method.body, pName));
            if (wantsObj) {
                const objMatch = list.find((c) => c.params.length === 4 && c.params[3].type === 'object');
                if (objMatch) return objMatch;
            } else {
                const dictMatch = list.find((c) => c.params.length === 4 && c.params[3].type === 'Dictionary<string, object>');
                if (dictMatch) return dictMatch;
            }
        }
        // For overloaded virtuals (e.g. parseMarketLeverageTiers, parseDepositWithdrawFees, parseLeverageTiers, parseOrderBook),
        // prefer the `object`-first-param base virtual (the IList<object> overload in Exchange.Options.cs forwards to it).
        const paramCount = method?.params.length;
        const byCount = paramCount !== undefined ? list.filter((c) => c.params.length === paramCount) : list;
        const pool = byCount.length > 0 ? byCount : list;
        const objFirst = pool.find((c) => c.params[0]?.type === 'object');
        return objFirst ?? pool[0];
    }

    private collectPromiseListVars(stmts: readonly IRStmt[]): Set<string> {
        const vars = new Set<string>();
        const walk = (n: unknown): void => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) {
                for (const item of n) walk(item);
                return;
            }
            const rec = n as Record<string, unknown>;
            if (rec.kind === 'promiseAll') {
                const arg = rec.arg as Record<string, unknown> | undefined;
                if (arg?.kind === 'varRef' && typeof arg.name === 'string') {
                    vars.add(csharpIdent(arg.name));
                }
            }
            for (const [k, v] of Object.entries(rec)) {
                if (k !== 'span' && k !== 'comments' && k !== 'type') walk(v);
            }
        };
        walk(stmts);
        return vars;
    }

    private collectPaginatedCursorMethods(cls: IRClass): Set<string> {
        const targets = new Set<string>();
        const walk = (n: unknown): void => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) {
                for (const item of n) walk(item);
                return;
            }
            const rec = n as Record<string, unknown>;
            if (rec.kind === 'methodCall' && (rec.receiver as Record<string, unknown> | undefined)?.kind === 'thisRef'
                && rec.method === 'fetchPaginatedCallCursor' && Array.isArray(rec.args) && rec.args.length >= 1) {
                const a0 = rec.args[0] as Record<string, unknown>;
                if (a0?.kind === 'strLit' && typeof a0.value === 'string') {
                    targets.add(a0.value);
                }
            }
            for (const [k, v] of Object.entries(rec)) {
                if (k !== 'span' && k !== 'comments' && k !== 'type') walk(v);
            }
        };
        for (const m of cls.methods) walk(m.body);
        return targets;
    }

    private pushScope(): void {
        this.scopes.push({ vars: new Map() });
    }

    private popScope(): void {
        this.scopes.pop();
    }

    private defineVar(csName: string, csType: string): void {
        if (this.scopes.length > 0) {
            this.scopes[this.scopes.length - 1].vars.set(csName, csType);
        }
    }

    private lookupVar(csName: string): string | undefined {
        for (let i = this.scopes.length - 1; i >= 0; i--) {
            const found = this.scopes[i].vars.get(csName);
            if (found !== undefined) {
                return found;
            }
        }
        return undefined;
    }

    private hasVarInScope(csName: string): boolean {
        return this.lookupVar(csName) !== undefined;
    }

    private nextTemp(prefix: string): string {
        this.tempCounter += 1;
        return `${prefix}${this.tempCounter}`;
    }

    private irType(t: IRType, opts?: { nullableValue?: boolean; asParam?: boolean; rawTypeName?: string }): string {
        return irTypeToCSharp(t, { ...opts, isWs: this.isWs });
    }

    private resolveMethodSignature(m: IRMethod): {
        csName: string;
        typeParams?: string;
        returnCs: string;
        isAsync: boolean;
        isOverride: boolean;
        paramTypes: string[];
        paramDefaults: Array<string | undefined>;
        resolvedParams: Array<{ name: string; type: string; defaultVal?: string; irParam?: IRMethod['params'][number] }>;
    } {
        const baseContract = this.selectBaseContract(m.name, m);
        if (m.isOverride && baseContract !== undefined) {
            const paramTypes: string[] = [];
            const paramDefaults: Array<string | undefined> = [];
            const resolvedParams: Array<{ name: string; type: string; defaultVal?: string; irParam?: IRMethod['params'][number] }> = [];
            const hasInjectedDelegates = baseContract.params.length > m.params.length
                && baseContract.params.some((pc) => /^(?:Paged|Timeframe|Symbols|SymbolsPaged|Accounts|WebApi)Endpoint</.test(pc.type));
            if (hasInjectedDelegates) {
                let tsIdx = 0;
                for (const pc of baseContract.params) {
                    if (/^(?:Paged|Timeframe|Symbols|SymbolsPaged|Accounts|WebApi)Endpoint</.test(pc.type)) {
                        paramTypes.push(pc.type);
                        paramDefaults.push(pc.defaultVal);
                        resolvedParams.push({ name: pc.name, type: pc.type, defaultVal: pc.defaultVal });
                    } else if (tsIdx < m.params.length) {
                        const p = m.params[tsIdx++];
                        paramTypes.push(pc.type);
                        paramDefaults.push(pc.defaultVal);
                        resolvedParams.push({ name: csharpIdent(p.name), type: pc.type, defaultVal: pc.defaultVal, irParam: p });
                    } else {
                        paramTypes.push(pc.type);
                        paramDefaults.push(pc.defaultVal);
                        resolvedParams.push({ name: pc.name, type: pc.type, defaultVal: pc.defaultVal });
                    }
                }
            } else {
                for (let i = 0; i < m.params.length; i++) {
                    const p = m.params[i];
                    const pc = baseContract.params[i];
                    if (pc !== undefined) {
                        paramTypes.push(pc.type);
                        paramDefaults.push(pc.defaultVal);
                        resolvedParams.push({ name: csharpIdent(p.name), type: pc.type, defaultVal: pc.defaultVal, irParam: p });
                    } else {
                        const pt = this.irType(p.type, { asParam: true, nullableValue: p.isOptional || p.defaultValue !== undefined, rawTypeName: p.rawTypeName });
                        const defVal = p.isOptional || p.defaultValue !== undefined ? 'null' : undefined;
                        paramTypes.push(pt);
                        paramDefaults.push(defVal);
                        resolvedParams.push({ name: csharpIdent(p.name), type: pt, defaultVal: defVal, irParam: p });
                    }
                }
            }
            return {
                csName: baseContract.csName,
                typeParams: baseContract.typeParams,
                returnCs: baseContract.returnType,
                isAsync: baseContract.isAsync,
                isOverride: true,
                paramTypes,
                paramDefaults,
                resolvedParams,
            };
        }

        const isAsync = m.isAsync;
        const paramTypes: string[] = [];
        const paramDefaults: Array<string | undefined> = [];
        const resolvedParams: Array<{ name: string; type: string; defaultVal?: string; irParam?: IRMethod['params'][number] }> = [];
        for (const p of m.params) {
            const isOpt = p.isOptional || p.defaultValue !== undefined;
            let pt = this.irType(p.type, { asParam: true, nullableValue: isOpt, rawTypeName: p.rawTypeName });
            // These private conversion helpers receive parsed rows, not their wire dictionaries.
            if (this.isPrediction && m.name === 'orderToTrade' && p.name === 'order') pt = 'ccxt.PredictionOrder';
            if (m.name === 'filterTransfersByType' && p.name === 'transfers') pt = 'List<ccxt.TransferEntry>';
            // C# CS1763: compile-time default parameter values for reference types other than string can ONLY be null.
            // For any non-matching literal default (e.g. `object priceKey = "price"` or `object thirdKey = 2`), emit `= null` and initialize in body with `??=`.
            let defVal: string | undefined;
            if (isOpt) {
                if (p.defaultValue === undefined || p.defaultValue.kind === 'nullLit') {
                    defVal = 'null';
                    if (pt === 'Int64') pt = 'Int64?';
                    if (pt === 'double') pt = 'double?';
                    if (pt === 'bool') pt = 'bool?';
                } else if (p.defaultValue.kind === 'boolLit' && (pt === 'bool' || pt === 'bool?')) {
                    defVal = p.defaultValue.value ? 'true' : 'false';
                } else if (p.defaultValue.kind === 'intLit' && (pt === 'Int64' || pt === 'Int64?' || pt === 'int' || pt === 'double' || pt === 'double?')) {
                    defVal = String(p.defaultValue.value);
                } else if (p.defaultValue.kind === 'floatLit' && (pt === 'double' || pt === 'double?')) {
                    defVal = String(p.defaultValue.value);
                } else if (p.defaultValue.kind === 'strLit' && (pt === 'string' || pt === 'string?')) {
                    defVal = escapeCSharpString(p.defaultValue.value);
                } else {
                    // Non-constant or type-mismatched default (e.g. {}, [], object = "asks", object = 2): pass = null and initialize inside body
                    defVal = 'null';
                    if (pt === 'Int64') pt = 'Int64?';
                    if (pt === 'double') pt = 'double?';
                    if (pt === 'bool') pt = 'bool?';
                }
            }
            paramTypes.push(pt);
            paramDefaults.push(defVal);
            resolvedParams.push({ name: csharpIdent(p.name), type: pt, defaultVal: defVal, irParam: p });
        }

        // Own method return type
        let retType = m.returnType;
        if (isAsync && retType.kind === 'promise') {
            retType = retType.inner;
        }
        let innerCs = this.irType(retType, { nullableValue: true, rawTypeName: m.rawReturnTypeName });
        if (retType.kind === 'array' && retType.elem.kind === 'struct' && ['TransferEntry', 'PredictionOrder'].includes(retType.elem.name)) {
            innerCs = `List<ccxt.${retType.elem.name}>`;
        }
        if (m.name === 'filterTransfersByType') innerCs = '(List<ccxt.TransferEntry>, List<ccxt.TransferEntry>)';
        if (this.className === 'bitget' && (m.name === 'fetchDeposit' || m.name === 'fetchWithdrawal')) innerCs = 'ccxt.Transaction';
        // Felt values exceed 64 bits. Do not send an inferred bigint through parseToInt.
        if (retType.kind === 'int' && m.body.some(s => s.kind === 'returnStmt' && s.value?.kind === 'methodCall' && s.value.method === 'convertToBigInt')) {
            innerCs = 'System.Numerics.BigInteger';
        }
        // Own methods passed to fetchPaginatedCallCursor with untyped list return must match SymbolObjectEndpoint (`Task<IList<object>>`)
        if (isAsync && this.paginatedCursorMethods.has(m.name) && innerCs === 'List<object>') {
            innerCs = 'IList<object>';
        }
        // Preserve exact struct returns for own helpers returning Ticker / Order / Trade / Balances
        if (m.rawReturnTypeName === 'Balances' || (retType.kind === 'struct' && retType.name === 'Balances')) {
            innerCs = 'Dictionary<string, object>';
        }
        // Preserve object return when an own non-override method directly returns parseToNumeric (Int64? or double?)
        if (!m.isOverride && this.methodReturnsParseToNumeric(m.body)) {
            innerCs = 'object';
        }
        const returnCs = isAsync
            ? (innerCs === 'void' ? 'Task' : `Task<${innerCs}>`)
            : innerCs;

        return {
            csName: csharpIdent(m.name),
            returnCs,
            isAsync,
            isOverride: m.isOverride,
            paramTypes,
            paramDefaults,
            resolvedParams,
        };
    }

    private methodReturnsParseToNumeric(stmts: IRStmt[]): boolean {
        for (const s of stmts) {
            if (s.kind === 'returnStmt' && s.value?.kind === 'methodCall' && s.value.receiver.kind === 'thisRef' && s.value.method === 'parseToNumeric') {
                return true;
            }
        }
        return false;
    }

    private loadImplicitApiReturns(exchangeId: string, superClass?: string): void {
        this.implicitApiReturns.clear();
        const idsToLoad: string[] = [];
        if (superClass && superClass !== 'Exchange' && superClass !== 'PredictionExchange') {
            const supId = superClass.endsWith('Rest') ? superClass.slice(0, -4) : superClass;
            if (supId !== exchangeId) idsToLoad.push(supId);
        }
        idsToLoad.push(exchangeId);
        const re = /public\s+async\s+(Task<(?:Dictionary<string, object>|List<object>|string|object)>)\s+(\w+)\s*\(/g;
        for (const id of idsToLoad) {
            const apiPath = this.isPrediction
                ? path.resolve(process.cwd(), 'cs', 'ccxt', 'api', 'prediction', `${id}.cs`)
                : path.resolve(process.cwd(), 'cs', 'ccxt', 'api', `${id}.cs`);
            if (!fs.existsSync(apiPath)) continue;
            const src = fs.readFileSync(apiPath, 'utf8');
            let match: RegExpExecArray | null;
            while ((match = re.exec(src)) !== null) {
                this.implicitApiReturns.set(match[2], match[1]);
            }
        }
    }

    private printClass(cls: IRClass, mod: IRModule, lines: string[]): void {
        this.className = cls.name;
        this.classMethodSignatures.clear();
        this.paginatedCursorMethods = this.collectPaginatedCursorMethods(cls);
        // A batch endpoint can pass an array through fetch2 even when sign itself
        // only serializes the payload and never explicitly indexes the parameter.
        this.hasBatchBodies = cls.methods.some(m => m.name === 'sign') && cls.methods.some(m => this.methodUsesParamAsArray(m.body));
        const apiExchangeId = mod.isWs && cls.superClass?.endsWith('Rest') ? cls.superClass.slice(0, -4) : cls.name;
        this.loadImplicitApiReturns(apiExchangeId, cls.superClass);

        // Pre-pass: register all method signatures in this class so intra-class calls know exact C# types
        for (const m of cls.methods) {
            const sig = this.resolveMethodSignature(m);
            this.classMethodSignatures.set(m.name, {
                csName: sig.csName,
                returnCs: sig.returnCs,
                isAsync: sig.isAsync,
                paramTypes: sig.paramTypes,
            });
        }

        // Class header
        if (mod.isWs) {
            const parentRaw = cls.superClass ?? 'Exchange';
            const parentCs = parentRaw.endsWith('Rest')
                ? `ccxt.${parentRaw.slice(0, -4)}`
                : parentRaw;
            lines.push(`public partial class ${cls.name} { public ${cls.name}(object args = null) : base(args) { } }`);
            lines.push(`public partial class ${cls.name} : ${parentCs}`);
        } else if (mod.isPrediction) {
            const parentRaw = cls.superClass ?? 'Exchange';
            const parentCs = parentRaw === 'Exchange' ? 'PredictionExchange' : parentRaw;
            lines.push(`public partial class ${cls.name} : ${parentCs}`);
        } else {
            const parentCs = cls.superClass ?? 'Exchange';
            lines.push(`public partial class ${cls.name} : ${parentCs}`);
        }
        lines.push('{');

        // Class properties (if any)
        for (const prop of cls.properties) {
            const propType = this.irType(prop.type, { nullableValue: true, rawTypeName: prop.rawTypeName });
            const init = prop.initializer ? ` = ${this.printExpr(prop.initializer, propType)}` : '';
            lines.push(`${this.indentUnit}public ${propType} ${csharpIdent(prop.name)}${init};`);
        }

        // Class methods
        for (let i = 0; i < cls.methods.length; i++) {
            if (i > 0) {
                lines.push('');
            }
            this.printMethod(cls.methods[i], lines);
        }

        lines.push('}');
    }

    private printMethod(m: IRMethod, lines: string[]): void {
        const ind = this.indentUnit;
        const bodyInd = indentOf(2, this.indentUnit);

        this.printLeadingComments(m.comments, ind, lines);

        const sig = this.resolveMethodSignature(m);
        this.currentMethod = m;
        this.localUses = undefined;
        this.currentMethodReturnCs = sig.returnCs;
        this.currentMethodIsAsync = sig.isAsync;
        this.paramShadowMap.clear();
        this.promiseListVars = this.collectPromiseListVars(m.body);
        this.scopes = [];
        this.pushScope();

        // Build parameter list and track default initializations needed in body
        const paramStrs: string[] = [];
        const defaultInitLines: string[] = [];

        for (const rp of sig.resolvedParams) {
            const csParamName = rp.name;
            const csParamType = rp.type;
            const csDef = rp.defaultVal;
            const delegateParam = this.paginatedCursorMethods.has(m.name) && sig.returnCs === 'Task<IList<object>>'
                && (csParamType === 'string' || csParamType === 'IDictionary<string, object>');
            const annotation = delegateParam ? `${csParamType}?` : csParamType;
            paramStrs.push(csDef !== undefined ? `${annotation} ${csParamName} = ${csDef}` : `${annotation} ${csParamName}`);
            this.defineVar(csParamName, csParamType);

            const p = rp.irParam;
            // Check if TS default differs from C# compile-time default (or base override has no default but callers pass null)
            if (p !== undefined && p.defaultValue !== undefined) {
                const dv = p.defaultValue;
                // Dynamic callers pad omitted arguments with null. A signature default
                // alone only works at statically compiled call sites.
                const needsNullFallback = csDef === 'null' || csDef === undefined || isNullableValueCsType(csParamType)
                    || csParamType === 'string' || csParamType === 'string?';
                if (dv.kind === 'dictLit' && dv.entries.length === 0 && needsNullFallback) {
                    defaultInitLines.push(`${bodyInd}${csParamName} ??= new Dictionary<string, object>();`);
                } else if (dv.kind === 'arrayLit' && needsNullFallback) {
                    const arrCode = this.printExpr(dv, 'IList<object>');
                    defaultInitLines.push(`${bodyInd}${csParamName} ??= ${arrCode};`);
                } else if (needsNullFallback && dv.kind !== 'nullLit') {
                    // Non-null default (e.g. timeframe = '1m' on FetchOHLCV where base default is null, or method = 'GET' on sign)
                    const valCode = this.printExpr(dv, csParamType);
                    if (csParamType === 'string' || csParamType === 'string?' || csParamType === 'object' || csParamType === 'Int64?' || csParamType === 'double?' || csParamType === 'bool?' || isDictCsType(csParamType) || isListCsType(csParamType)) {
                        defaultInitLines.push(`${bodyInd}${csParamName} ??= ${valCode};`);
                    }
                }
            }
        }

        // Async modifier: avoid CS1998 (async method lacks await) only when not async in TS; base async overrides use Task.FromResult or async.
        // Note: in C# an `override` of a `virtual Task<T>` method does NOT have to be `async` if it has no await, OR if it's `async` it needs `await`.
        // Check whether body contains any awaitExpr.
        const hasAwait = this.stmtsContainAwait(m.body);
        const useAsyncKw = sig.isAsync && hasAwait;
        this.currentMethodUsesAsyncKw = useAsyncKw;
        const mods: string[] = ['public'];
        if (useAsyncKw) {
            mods.push('async');
        }
        mods.push(sig.isOverride ? 'override' : 'virtual');

        lines.push(`${ind}${mods.join(' ')} ${sig.returnCs} ${sig.csName}${sig.typeParams ?? ''}(${paramStrs.join(', ')})`);
        lines.push(`${ind}{`);

        for (const dl of defaultInitLines) {
            lines.push(dl);
        }

        for (const stmt of m.body) {
            this.printStmt(stmt, 2, lines);
        }

        // If method is void/Task and non-async Task (no await), ensure Task.CompletedTask if needed
        if (sig.isAsync && !useAsyncKw && sig.returnCs === 'Task' && !this.endsWithReturnOrThrow(m.body)) {
            lines.push(`${bodyInd}return Task.CompletedTask;`);
        }

        lines.push(`${ind}}`);
        this.popScope();
        this.currentMethod = null;
    }

    private stmtsContainAwait(stmts: readonly IRStmt[]): boolean {
        for (const s of stmts) {
            if (this.nodeContainsAwait(s)) return true;
        }
        return false;
    }

    private nodeContainsAwait(node: unknown): boolean {
        if (!node || typeof node !== 'object') return false;
        const rec = node as Record<string, unknown>;
        if (rec.kind === 'awaitExpr') return true;
        if (rec.kind === 'returnStmt' && rec.value) {
            const returned = rec.value as IRExpr;
            if (returned.kind === 'methodCall' && returned.receiver.kind === 'thisRef' && this.inferExprCsType(returned).startsWith('Task<')) return true;
        }
        if (rec.kind === 'lambda') return false; // await inside nested lambda doesn't count for outer method
        for (const val of Object.values(rec)) {
            if (Array.isArray(val)) {
                for (const item of val) {
                    if (this.nodeContainsAwait(item)) return true;
                }
            } else if (val && typeof val === 'object') {
                if (this.nodeContainsAwait(val)) return true;
            }
        }
        return false;
    }

    private endsWithReturnOrThrow(stmts: readonly IRStmt[]): boolean {
        if (stmts.length === 0) return false;
        const last = stmts[stmts.length - 1];
        return last.kind === 'returnStmt' || last.kind === 'throwStmt';
    }

    private printLeadingComments(comments: IRComments | undefined, ind: string, lines: string[]): void {
        if (!comments?.leading) return;
        for (const c of comments.leading) {
            this.printComment(c, ind, lines);
        }
    }

    private printComment(c: IRComment, ind: string, lines: string[]): void {
        if (c.kind === 'line') {
            lines.push(`${ind}//${c.text}`);
        } else if (c.kind === 'jsdoc' || c.kind === 'block') {
            const raw = c.text.split('\n');
            for (const line of raw) {
                lines.push(`${ind}${line.trimStart()}`);
            }
        }
    }

    private currentMethodUsesAsyncKw = false;

    // -----------------------------------------------------------------------
    // Statement emission (exhaustive switch with assertNever)
    // -----------------------------------------------------------------------

    private printStmt(stmt: IRStmt, level: number, lines: string[]): void {
        const ind = indentOf(level, this.indentUnit);
        this.printLeadingComments(stmt.comments, ind, lines);

        switch (stmt.kind) {
        case 'varDecl': {
            const csName = csharpIdent(stmt.name);
            // Promise list variable later passed to Promise.all(var): type as List<Task<object>>
            if (this.promiseListVars.has(csName)) {
                this.defineVar(csName, 'List<Task<object>>');
                if (stmt.init === undefined || stmt.init.kind === 'nullLit') {
                    lines.push(`${ind}List<Task<object>> ${csName} = null;`);
                } else if (stmt.init.kind === 'arrayLit') {
                    const elems = stmt.init.elements.map((el) => `ccxt.BaseExchange.AsTaskOfObject(${this.printExpr(el.expr)})`);
                    const lit = elems.length === 0 ? 'new List<Task<object>>() {}' : `new List<Task<object>>() { ${elems.join(', ')} }`;
                    lines.push(`${ind}List<Task<object>> ${csName} = ${lit};`);
                } else {
                    const rhs = this.printExpr(stmt.init);
                    lines.push(`${ind}List<Task<object>> ${csName} = ${rhs};`);
                }
                return;
            }
            // Native Task.WhenAll hoisting for `const results = await Promise.all(...)` (zero Func<> lambda)
            if (stmt.init !== undefined && stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll') {
                const paArg = stmt.init.expr.arg;
                if (paArg.kind === 'arrayLit') {
                    const elems = paArg.elements;
                    const taskNames: string[] = [];
                    const taskResultExprs: string[] = [];
                    for (let i = 0; i < elems.length; i++) {
                        const elExpr = elems[i].expr;
                        const et = this.inferExprCsType(elExpr);
                        let tn: string;
                        if (elExpr.kind === 'varRef') {
                            tn = csharpIdent(elExpr.name);
                        } else {
                            tn = this.nextTemp('_pt');
                            lines.push(`${ind}var ${tn} = ${this.printExpr(elExpr)};`);
                        }
                        taskNames.push(tn);
                        if (et === 'Task') {
                            taskResultExprs.push('null');
                        } else {
                            const innerT = unwrapTaskType(et);
                            if (isStructCsType(innerT) || isStructListCsType(innerT) !== null) {
                                const fh = BASE_FROM_HELPERS[innerT];
                                taskResultExprs.push(fh ? `${fh}(${tn}.Result)` : `ccxt.BaseExchange.FromTyped(${tn}.Result)`);
                            } else {
                                taskResultExprs.push(`${tn}.Result`);
                            }
                        }
                    }
                    lines.push(`${ind}await Task.WhenAll(${taskNames.join(', ')});`);
                    this.defineVar(csName, 'List<object>');
                    lines.push(`${ind}List<object> ${csName} = new List<object>() { ${taskResultExprs.join(', ')} };`);
                    return;
                }
                const paArgT = this.inferExprCsType(paArg);
                const paCode = this.printExpr(paArg);
                const awaited = paArgT === 'List<Task<object>>'
                    ? `new List<object>(await Task.WhenAll(${paCode}))`
                    : `new List<object>(await Task.WhenAll(((IList<object>)${paCode}).Select(ccxt.BaseExchange.AsTaskOfObject)))`;
                this.defineVar(csName, 'List<object>');
                lines.push(`${ind}List<object> ${csName} = ${awaited};`);
                return;
            }
            if (stmt.init === undefined || stmt.init.kind === 'nullLit') {
                let declType = this.irType(stmt.varType, { nullableValue: true, asParam: true, rawTypeName: stmt.rawTypeName });
                if (isStructCsType(declType)) {
                    declType = 'object';
                }
                if (declType === 'object' || declType === 'ccxt.pro.IOrderBook' || stmt.name === 'txType' || stmt.name === 'txInfo') {
                    declType = this.seedType(stmt.name, declType);
                }
                if (this.currentMethod?.name === 'sign' && stmt.name === 'bodyRequest' && this.lookupVar('parameters') === 'object') declType = 'object';
                if (stmt.name === 'response' && isDictCsType(declType)) {
                    const flow = this.localFlow(stmt.name);
                    // Several NullableDict declarations actually carry array-shaped endpoint data.
                    if ((flow?.writes.length && flow.writes.every(w => w.kind === 'awaitExpr' && this.inferExprCsType(w) === 'List<object>'))
                        || (this.className === 'aster' && this.currentMethod?.name === 'fetchTickers')) declType = 'List<object>';
                }
                // A TS assertion does not parse a wire row. Retain the raw list until parseTrades.
                if (declType === 'List<ccxt.Trade>' && this.localFlow(stmt.name)?.reads.some(({ parent }) => parent.kind === 'methodCall' && parent.method === 'parseTrades')) declType = 'List<object>';
                if (stmt.name === 'response' && this.localFlow(stmt.name)?.reads.some(({ parent }) =>
                    (parent.kind === 'typeCheck' && parent.check === 'isArray') || (parent.kind === 'methodCall' && parent.method === 'safeDict' && parent.args[1]?.kind === 'intLit' && isDictCsType(declType)))) declType = 'object';
                this.defineVar(csName, declType);
                lines.push(`${ind}${declType} ${csName} = null;`);
                return;
            }
            const initCsType = this.inferExprCsType(stmt.init);
            const isRestImport = stmt.init.kind === 'newExpr' && this.restImports.has(stmt.init.className);
            if (stmt.isConst && (isRestImport || initCsType === 'Task' || initCsType.startsWith('Task<'))) {
                const rhs = this.printExpr(stmt.init);
                this.defineVar(csName, initCsType);
                lines.push(`${ind}var ${csName} = ${rhs};`);
                return;
            }
            let declType = this.wsLocalType(stmt.name, stmt.init) ?? this.chooseLocalVarType(stmt.varType, initCsType, stmt.isConst, stmt.rawTypeName);
            if (declType === 'object' && initCsType === 'object') {
                declType = this.erasedLocalType(stmt.name, stmt.init) ?? declType;
                if (declType === 'presence') {
                    this.defineVar(csName, 'bool');
                    lines.push(`${ind}bool ${csName} = (${this.printExpr(stmt.init)}) != null;`);
                    return;
                }
            }
            if (CCXT_ERROR_CLASSES.has(initCsType) || initCsType === 'System.Numerics.BigInteger') declType = initCsType;
            if (stmt.isConst && stmt.init.kind === 'methodCall' && ['seconds', 'milliseconds', 'microseconds'].includes(stmt.init.method) && initCsType === 'Int64') declType = initCsType;
            // Nanosecond expiration values must stay integral through serialization.
            if (stmt.isConst && (stmt.name === 'expirationSeconds' || stmt.name === 'expiration') && (initCsType === 'Int64' || initCsType === 'Int64?')) declType = initCsType;
            if (this.currentMethod?.name === 'filterTransfersByType' && stmt.init.kind === 'arrayLit' && !stmt.init.elements.length) declType = 'List<ccxt.TransferEntry>';
            if (stmt.init.kind === 'arrayLit' && !stmt.init.elements.length && this.localFlow(stmt.name)?.reads.some(({ parent, ref }) =>
                parent.kind === 'methodCall' && parent.method === 'filterByArrayADLRanks' && parent.args[0] === ref)) declType = 'List<ccxt.ADL>';
            // A mutable TS any may replace a grouping string with a priority-fee
            // object. Stringifying the later dictionary loses the wire shape.
            if (!stmt.isConst && declType === 'string' && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'dictLit' || w.kind === 'arrayLit')) declType = 'object';
            if (!stmt.isConst && stmt.init.kind === 'intLit' && declType === 'Int64?') {
                // Lowering narrows an integer seed before it sees later fractional writes.
                for (const write of this.localFlow(stmt.name)?.writes ?? []) {
                    if (write.kind !== 'methodCall') continue;
                    if (write.method === 'sum' && write.args.some(a => a.kind === 'methodCall' && a.method.startsWith('safeNumber'))) declType = 'double';
                    if (write.method === 'parseNumber' || write.method.startsWith('safeNumber')) declType = 'double?';
                }
            }
            if (!stmt.isConst && isDictCsType(declType) && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'arrayLit')) declType = 'object';
            if (!stmt.isConst && initCsType.startsWith('ccxt.pro.ArrayCache') && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'arrayLit')) declType = 'IList<object>';
            if (this.currentMethod?.name === 'sign' && initCsType === 'object' && stmt.init.kind === 'methodCall' && stmt.init.method === 'omit') declType = 'object';
            if (initCsType === 'object' && (isDictCsType(declType) || isListCsType(declType) || declType === 'string')) {
                const method = this.currentMethod?.name;
                // A guarded safe* read in just one branch cannot prove the shape
                // of a payload shared between spot, swap or acknowledgement paths.
                if ((stmt.init.kind === 'methodCall' && stmt.init.method === 'safeValue' && this.localFlow(stmt.name)?.reads.some(({ parent, ref }) => parent.kind === 'methodCall' && parent.method.startsWith('safe') && parent.args[0] === ref && parent.args.slice(2).some(a => a.kind === 'varRef' && a.name === stmt.name)))
                    || (stmt.varType.kind === 'union' && stmt.init.kind === 'awaitExpr' && stmt.varType.members.some(isArrayIRType) && stmt.varType.members.some(isDictIRType)
                    && (this.className === 'btse' || this.localFlow(stmt.name)?.reads.some(({ parent }) => parent.kind === 'typeCheck')))
                    || (stmt.name === 'url' && stmt.init.kind === 'dictGet' && stmt.init.key.kind === 'strLit' && stmt.init.key.value === 'ws' && !stmt.isConst)
                    || (method === 'watchMultiTickerHelper' && stmt.name === 'result')
                    || (stmt.init.kind === 'methodCall' && stmt.init.method === 'safeValue' && ((stmt.name === 'data' && ['fetchOpenOrders', 'fetchOrder', 'fetchFundingRateHistory'].includes(method ?? '')) || stmt.name === 'feeDetail'))) declType = 'object';
            }
            if (stmt.init.kind === 'methodCall' && stmt.init.method === 'encode') {
                const flow = this.localFlow(stmt.name);
                if (flow && !flow.writes.length && flow.reads.length && flow.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.method === 'hash' && parent.args[0] === ref)) {
                    this.defineVar(csName, 'string');
                    lines.push(`${ind}string ${csName} = ${this.coerceExpr(stmt.init.args[0], 'string')};`);
                    return;
                }
            }
            const rhs = this.coerceExpr(stmt.init, declType, initCsType);
            this.defineVar(csName, declType);
            lines.push(`${ind}${declType} ${csName} = ${rhs};`);
            return;
        }
        case 'arrayDestructure': {
            // Native Task.WhenAll lowering for `const [a, b] = await Promise.all(...)` (zero Func<> lambda)
            if (stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll') {
                const paArg = stmt.init.expr.arg;
                if (paArg.kind === 'arrayLit') {
                    const elems = paArg.elements;
                    const taskNames: string[] = [];
                    const taskElemTypes: string[] = [];
                    for (let i = 0; i < elems.length; i++) {
                        const elExpr = elems[i].expr;
                        const et = this.inferExprCsType(elExpr);
                        taskElemTypes.push(et === 'Task' ? 'object' : unwrapTaskType(et));
                        if (elExpr.kind === 'varRef') {
                            taskNames.push(csharpIdent(elExpr.name));
                        } else {
                            const tn = this.nextTemp('_pt');
                            lines.push(`${ind}var ${tn} = ${this.printExpr(elExpr)};`);
                            taskNames.push(tn);
                        }
                    }
                    lines.push(`${ind}await Task.WhenAll(${taskNames.join(', ')});`);
                    for (let i = 0; i < stmt.targets.length; i++) {
                        const tgt = stmt.targets[i];
                        if (tgt === null) continue;
                        const csName = csharpIdent(tgt.name);
                        const elemSrcType = taskElemTypes[i] ?? 'object';
                        const rawItem = i < taskNames.length && elemSrcType !== 'void' ? `${taskNames[i]}.Result` : 'null';
                        if (this.hasVarInScope(csName)) {
                            const existingType = this.lookupVar(csName)!;
                            const coerced = this.coerceRaw(rawItem, elemSrcType, existingType);
                            lines.push(`${ind}${csName} = ${coerced};`);
                        } else {
                            const declType = this.chooseLocalVarType(tgt.type, elemSrcType, stmt.isConst);
                            const coerced = this.coerceRaw(rawItem, elemSrcType, declType);
                            this.defineVar(csName, declType);
                            lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                        }
                    }
                    return;
                }
                const paArgT = this.inferExprCsType(paArg);
                const paCode = this.printExpr(paArg);
                const tmpName = this.nextTemp('_whenAll');
                const awaited = paArgT === 'List<Task<object>>'
                    ? `await Task.WhenAll(${paCode})`
                    : `await Task.WhenAll(((IList<object>)${paCode}).Select(ccxt.BaseExchange.AsTaskOfObject))`;
                lines.push(`${ind}object[] ${tmpName} = ${awaited};`);
                for (let i = 0; i < stmt.targets.length; i++) {
                    const tgt = stmt.targets[i];
                    if (tgt === null) continue;
                    const csName = csharpIdent(tgt.name);
                    const itemExpr = `${tmpName}[${i}]`;
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, 'object', existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        let declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
                        if (declType === 'object') declType = this.slotType(stmt.init, i, tgt.name) ?? declType;
                        const coerced = this.coerceRaw(itemExpr, 'object', declType);
                        this.defineVar(csName, declType);
                        lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                    }
                }
                return;
            }
            const initCsType = this.inferExprCsType(stmt.init);
            const tmpName = this.nextTemp('_tuple');
            const tupleElems = this.parseCsTupleType(initCsType);
            if (tupleElems !== null) {
                const initCode = this.printExpr(stmt.init);
                lines.push(`${ind}${initCsType} ${tmpName} = ${initCode};`);
                for (let i = 0; i < stmt.targets.length; i++) {
                    const tgt = stmt.targets[i];
                    if (tgt === null) continue;
                    const csName = csharpIdent(tgt.name);
                    const elemSrcType = tupleElems[i] ?? 'object';
                    const itemExpr = `${tmpName}.Item${i + 1}`;
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, elemSrcType, existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        let declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
                        if (elemSrcType !== 'object' && declType === 'object') {
                            declType = elemSrcType;
                        }
                        const coerced = this.coerceRaw(itemExpr, elemSrcType, declType);
                        this.defineVar(csName, declType);
                        lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                    }
                }
            } else {
                const initCode = this.coerceExpr(stmt.init, 'IList<object>', initCsType);
                lines.push(`${ind}IList<object> ${tmpName} = ${initCode};`);
                for (let i = 0; i < stmt.targets.length; i++) {
                    const tgt = stmt.targets[i];
                    if (tgt === null) continue;
                    const csName = csharpIdent(tgt.name);
                    const itemExpr = `${tmpName}[${i}]`;
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, 'object', existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        let declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
                        if (declType === 'object') declType = this.slotType(stmt.init, i, tgt.name) ?? declType;
                        const coerced = this.coerceRaw(itemExpr, 'object', declType);
                        this.defineVar(csName, declType);
                        lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                    }
                }
            }
            return;
        }
        case 'objectDestructure': {
            const initCsType = this.inferExprCsType(stmt.init);
            const tmpName = this.nextTemp('_obj');
            const initCode = this.coerceExpr(stmt.init, 'IDictionary<string, object>', initCsType);
            lines.push(`${ind}IDictionary<string, object> ${tmpName} = ${initCode};`);
            for (const tgt of stmt.targets) {
                const csName = csharpIdent(tgt.name);
                const itemExpr = `this.safeValue(${tmpName}, ${escapeCSharpString(tgt.key)})`;
                if (this.hasVarInScope(csName)) {
                    const existingType = this.lookupVar(csName)!;
                    const coerced = this.coerceRaw(itemExpr, 'object', existingType);
                    lines.push(`${ind}${csName} = ${coerced};`);
                } else {
                    const declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
                    const coerced = this.coerceRaw(itemExpr, 'object', declType);
                    this.defineVar(csName, declType);
                    lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                }
            }
            return;
        }
        case 'assign': {
            this.printAssignStmt(stmt.target, stmt.value, ind, lines);
            return;
        }
        case 'compoundAssign': {
            const lhs = this.printExpr(stmt.target);
            const lhsType = this.inferExprCsType(stmt.target);
            const rhsType = this.inferExprCsType(stmt.value);
            if (stmt.op === 'strConcat') {
                const rhs = this.coerceExpr(stmt.value, 'string', rhsType);
                lines.push(`${ind}${lhs} += ${rhs};`);
            } else {
                const opMap: Record<'numAdd' | 'sub' | 'mul' | 'div' | 'mod', string> = {
                    numAdd: '+=',
                    sub: '-=',
                    mul: '*=',
                    div: '/=',
                    mod: '%=',
                };
                const targetNumType = (lhsType === 'double' || lhsType === 'double?') ? 'double' : (lhsType === 'int' ? 'int' : 'Int64');
                const rhs = this.coerceExpr(stmt.value, targetNumType, rhsType);
                lines.push(`${ind}${lhs} ${opMap[stmt.op]} ${rhs};`);
            }
            return;
        }
        case 'exprStmt': {
            if (stmt.expr.kind === 'awaitExpr' && stmt.expr.expr.kind === 'promiseAll') {
                const paArg = stmt.expr.expr.arg;
                if (paArg.kind === 'arrayLit') {
                    const tasks = paArg.elements.map((el) => this.printExpr(el.expr));
                    lines.push(`${ind}await Task.WhenAll(new Task[] { ${tasks.join(', ')} });`);
                    return;
                }
                const paArgT = this.inferExprCsType(paArg);
                const paCode = this.printExpr(paArg);
                if (paArgT === 'List<Task<object>>') {
                    lines.push(`${ind}await Task.WhenAll(${paCode});`);
                } else {
                    lines.push(`${ind}await Task.WhenAll(((IList<object>)${paCode}).Select(ccxt.BaseExchange.AsTaskOfObject));`);
                }
                return;
            }
            if (stmt.expr.kind === 'dictSet') {
                this.printAssignStmt({ kind: 'dictGet', target: stmt.expr.target, key: stmt.expr.key, type: stmt.expr.type }, stmt.expr.value, ind, lines);
                return;
            }
            if (stmt.expr.kind === 'arrSet') {
                this.printAssignStmt({ kind: 'arrGet', target: stmt.expr.target, index: stmt.expr.index, type: stmt.expr.type }, stmt.expr.value, ind, lines);
                return;
            }
            if (stmt.expr.kind === 'propSet') {
                this.printAssignStmt({ kind: 'propGet', target: stmt.expr.target, prop: stmt.expr.prop, type: stmt.expr.type }, stmt.expr.value, ind, lines);
                return;
            }
            const code = this.printExpr(stmt.expr);
            lines.push(`${ind}${code};`);
            return;
        }
        case 'returnStmt': {
            const rawRet = unwrapTaskType(this.currentMethodReturnCs);
            const wrapTask = this.currentMethodIsAsync && !this.currentMethodUsesAsyncKw;
            if (rawRet === 'void' || rawRet === 'Task') {
                if (wrapTask) {
                    lines.push(`${ind}return Task.CompletedTask;`);
                } else {
                    lines.push(`${ind}return;`);
                }
                return;
            }
            if (stmt.value === undefined) {
                const zero = isValueCsType(rawRet) || isStructCsType(rawRet) ? `default(${rawRet})` : 'null';
                lines.push(wrapTask ? `${ind}return Task.FromResult<${rawRet}>(${zero});` : `${ind}return ${zero};`);
                return;
            }
            const valType = this.inferExprCsType(stmt.value);
            const element = isStructListCsType(rawRet);
            if (element && !BASE_TO_HELPERS[rawRet] && (valType === 'List<object>' || valType === 'IList<object>' || valType === 'object')
                && stmt.value.kind !== 'arrayLit' && stmt.value.kind !== 'nullLit') {
                // Materialize the typed rows in the return statement. No synthetic
                // conversion method, delegate or lambda; evaluate the source once.
                const list = this.nextTemp('_rows');
                const row = this.nextTemp('_row');
                const typed = this.nextTemp('_typed');
                const source = this.coerceExpr(stmt.value, 'IList<object>', valType);
                lines.push(`${ind}${rawRet} ${list} = new ${rawRet}();`);
                lines.push(`${ind}foreach (object ${row} in ${source})`);
                lines.push(`${ind}{`);
                lines.push(`${ind}${this.indentUnit}${list}.Add(${row} is ${element} ${typed} ? ${typed} : new ${element}(${row}));`);
                lines.push(`${ind}}`);
                lines.push(wrapTask ? `${ind}return Task.FromResult<${rawRet}>(${list});` : `${ind}return ${list};`);
                return;
            }
            // Returning a promise in JS implicitly waits for its result. Apply
            // conversions to the value, never to the Task or state machine.
            if (this.currentMethodUsesAsyncKw && stmt.value.kind === 'methodCall' && stmt.value.receiver.kind === 'thisRef' && valType.startsWith('Task<')) {
                lines.push(`${ind}return ${this.coerceRaw(`(await ${this.printExpr(stmt.value)})`, unwrapTaskType(valType), rawRet)};`);
                return;
            }
            if (rawRet === 'ccxt.pro.IOrderBook' && stmt.value.kind === 'methodCall' && stmt.value.method === 'limit' && this.currentMethod?.name.startsWith('watchOrderBook')) {
                lines.push(`${ind}return ${this.printExpr(stmt.value)}.Copy();`);
                return;
            }
            const coerced = this.coerceExpr(stmt.value, rawRet, valType);
            lines.push(wrapTask ? `${ind}return Task.FromResult<${rawRet}>(${coerced});` : `${ind}return ${coerced};`);
            return;
        }
        case 'throwStmt': {
            const exprCode = this.printExpr(stmt.expr);
            lines.push(`${ind}throw ${exprCode};`);
            return;
        }
        case 'ifStmt': {
            this.printIfStmt(stmt, level, false, lines);
            return;
        }
        case 'forRange': {
            const v = csharpIdent(stmt.varName);
            this.pushScope();
            this.defineVar(v, 'int');
            const startCode = this.coerceExpr(stmt.start, 'int');
            const endCode = this.coerceExpr(stmt.end, 'int');
            const cmpOp = stmt.direction === 'up'
                ? (stmt.inclusive ? '<=' : '<')
                : (stmt.inclusive ? '>=' : '>');
            let stepPart: string;
            if (stmt.step.kind === 'intLit' && stmt.step.value === 1) {
                stepPart = stmt.direction === 'up' ? `${v}++` : `${v}--`;
            } else {
                const stepCode = this.coerceExpr(stmt.step, 'int');
                stepPart = stmt.direction === 'up' ? `${v} += ${stepCode}` : `${v} -= ${stepCode}`;
            }
            lines.push(`${ind}for (int ${v} = ${startCode}; ${v} ${cmpOp} ${endCode}; ${stepPart})`);
            lines.push(`${ind}{`);
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            lines.push(`${ind}}`);
            this.popScope();
            return;
        }
        case 'forLoop': {
            this.pushScope();
            let initStr = '';
            if (stmt.init !== undefined) {
                const tmp: string[] = [];
                this.printStmt(stmt.init, 0, tmp);
                initStr = tmp.join(' ').replace(/;\s*$/, '');
            }
            const condStr = stmt.cond !== undefined ? this.printBoolExpr(stmt.cond) : '';
            const updStr = stmt.update !== undefined ? this.printExpr(stmt.update) : '';
            lines.push(`${ind}for (${initStr}; ${condStr}; ${updStr})`);
            lines.push(`${ind}{`);
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            lines.push(`${ind}}`);
            this.popScope();
            return;
        }
        case 'forOf': {
            const v = csharpIdent(stmt.varName);
            const vType = this.irType(stmt.varType, { nullableValue: true });
            const iterCode = this.coerceExpr(stmt.iterable, 'IList<object>');
            this.pushScope();
            this.defineVar(v, vType === 'object' ? 'object' : vType);
            lines.push(`${ind}foreach (var ${v} in ${iterCode})`);
            lines.push(`${ind}{`);
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            lines.push(`${ind}}`);
            this.popScope();
            return;
        }
        case 'forIn': {
            const v = csharpIdent(stmt.varName);
            const dictCode = this.coerceExpr(stmt.object, 'IDictionary<string, object>');
            this.pushScope();
            this.defineVar(v, 'string');
            lines.push(`${ind}foreach (string ${v} in ${dictCode}.Keys)`);
            lines.push(`${ind}{`);
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            lines.push(`${ind}}`);
            this.popScope();
            return;
        }
        case 'whileStmt': {
            const condCode = this.printBoolExpr(stmt.cond);
            lines.push(`${ind}while (${condCode})`);
            lines.push(`${ind}{`);
            this.pushScope();
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            this.popScope();
            lines.push(`${ind}}`);
            return;
        }
        case 'switchStmt': {
            const discrCode = this.printExpr(stmt.discr);
            lines.push(`${ind}switch (${discrCode})`);
            lines.push(`${ind}{`);
            for (const c of stmt.cases) {
                const cInd = indentOf(level + 1, this.indentUnit);
                if (c.test !== undefined) {
                    lines.push(`${cInd}case ${this.printExpr(c.test)}:`);
                } else {
                    lines.push(`${cInd}default:`);
                }
                this.pushScope();
                for (const s of c.body) {
                    this.printStmt(s, level + 2, lines);
                }
                this.popScope();
            }
            lines.push(`${ind}}`);
            return;
        }
        case 'tryStmt': {
            lines.push(`${ind}try`);
            lines.push(`${ind}{`);
            this.pushScope();
            for (const s of stmt.tryBody) {
                this.printStmt(s, level + 1, lines);
            }
            this.popScope();
            lines.push(`${ind}}`);
            if (stmt.catchBody !== undefined) {
                const catchHeader = stmt.catchVar
                    ? `catch (Exception ${csharpIdent(stmt.catchVar)})`
                    : 'catch (Exception)';
                lines.push(`${ind}${catchHeader}`);
                lines.push(`${ind}{`);
                this.pushScope();
                if (stmt.catchVar) {
                    this.defineVar(csharpIdent(stmt.catchVar), 'Exception');
                }
                for (const s of stmt.catchBody) {
                    this.printStmt(s, level + 1, lines);
                }
                this.popScope();
                lines.push(`${ind}}`);
            }
            if (stmt.finallyBody !== undefined) {
                lines.push(`${ind}finally`);
                lines.push(`${ind}{`);
                this.pushScope();
                for (const s of stmt.finallyBody) {
                    this.printStmt(s, level + 1, lines);
                }
                this.popScope();
                lines.push(`${ind}}`);
            }
            return;
        }
        case 'breakStmt':
            lines.push(`${ind}break;`);
            return;
        case 'continueStmt':
            lines.push(`${ind}continue;`);
            return;
        case 'blockStmt': {
            lines.push(`${ind}{`);
            this.pushScope();
            for (const s of stmt.body) {
                this.printStmt(s, level + 1, lines);
            }
            this.popScope();
            lines.push(`${ind}}`);
            return;
        }
        case 'commentStmt':
            return;
        default:
            return assertNever(stmt, 'printStmt');
        }
    }

    private printIfStmt(stmt: Extract<IRStmt, { kind: 'ifStmt' }>, level: number, isElseIf: boolean, lines: string[]): void {
        const ind = indentOf(level, this.indentUnit);
        const condCode = this.printBoolExpr(stmt.cond);
        const prefix = isElseIf ? `${ind}else if` : `${ind}if`;
        lines.push(`${prefix} (${condCode})`);
        lines.push(`${ind}{`);
        this.pushScope();
        for (const s of stmt.thenBody) {
            this.printStmt(s, level + 1, lines);
        }
        this.popScope();
        lines.push(`${ind}}`);
        if (stmt.elseBody !== undefined && stmt.elseBody.length > 0) {
            if (stmt.elseBody.length === 1 && stmt.elseBody[0].kind === 'ifStmt' && !stmt.elseBody[0].comments?.leading?.length) {
                this.printIfStmt(stmt.elseBody[0], level, true, lines);
            } else {
                lines.push(`${ind}else`);
                lines.push(`${ind}{`);
                this.pushScope();
                for (const s of stmt.elseBody) {
                    this.printStmt(s, level + 1, lines);
                }
                this.popScope();
                lines.push(`${ind}}`);
            }
        }
    }

    private printStructWrite(target: IRExpr, key: IRExpr, value: IRExpr, valueType?: string): string | undefined {
        if (key.kind !== 'strLit') return undefined;
        // `(parsed as Dict)['fees']` has the same storage as `parsed['fees']`.
        while (target.kind === 'paren' || (target.kind === 'cast' && target.targetType.kind === 'dict')) {
            target = target.expr;
        }
        if (target.kind !== 'varRef') return undefined;
        const fields = STRUCT_WRITE_TYPES[this.inferExprCsType(target)];
        if (!fields || !Object.prototype.hasOwnProperty.call(fields, key.value)) return undefined;
        const fieldType = fields[key.value];
        const lhs = `${this.printExpr(target)}.${key.value}`;
        const src = valueType ?? this.inferExprCsType(value);
        if (src === 'null') return `${lhs} = null`;
        if (fieldType === 'List<List<double>>' && value.kind === 'methodCall'
            && value.receiver.kind === 'thisRef' && value.method === 'arraySlice' && value.args.length === 3) {
            const [side, start, end] = value.args;
            if (side.kind === 'dictGet' && side.target.kind === 'varRef' && side.target.name === target.name
                && side.key.kind === 'strLit' && side.key.value === key.value && start.kind === 'intLit' && start.value === 0) {
                return `${lhs} = ${lhs}?.Take(${this.coerceExpr(end, 'int')}).ToList()`;
            }
        }
        if (fieldType === 'IEnumerable<ccxt.Trade>' && src !== fieldType) {
            return `${lhs} = ${this.coerceExpr(value, 'List<ccxt.Trade>', src)}`;
        }
        if (fieldType === 'ccxt.Fee?' && src !== fieldType && src !== 'ccxt.Fee' && value.kind !== 'dictLit') {
            const fee = this.nextTemp('_fee');
            return `${lhs} = ((${this.printExpr(value)}) is object ${fee} ? ${this.coerceRaw(fee, 'object', 'ccxt.Fee')} : (ccxt.Fee?)null)`;
        }
        // Reuse the struct constructors' existing readers for boxed fee rows
        // and for raw info that may be a list rather than a dictionary.
        if (fieldType === 'List<ccxt.Fee>' && src !== fieldType) {
            return `${lhs} = ccxt.Helper.GetFees(new Dictionary<string, object>() { { "fees", ${this.printExpr(value)} } })`;
        }
        if (key.value === 'info' && (src === 'object' || isListCsType(src))) {
            return `${lhs} = ccxt.Helper.GetInfo(new Dictionary<string, object>() { { "info", ${this.printExpr(value)} } })`;
        }
        return `${lhs} = ${this.coerceExpr(value, fieldType, src)}`;
    }

    private printAssignStmt(target: IRExpr, value: IRExpr, ind: string, lines: string[]): void {
        const valType = this.inferExprCsType(value);
        if (target.kind === 'varRef') {
            const csName = csharpIdent(target.name);
            const varType = this.lookupVar(csName) ?? 'object';
            if (varType === 'List<Task<object>>' && value.kind === 'arrayLit') {
                const elems = value.elements.map((el) => `ccxt.BaseExchange.AsTaskOfObject(${this.printExpr(el.expr)})`);
                const lit = elems.length === 0 ? 'new List<Task<object>>() {}' : `new List<Task<object>>() { ${elems.join(', ')} }`;
                lines.push(`${ind}${csName} = ${lit};`);
                return;
            }
            if (value.kind === 'awaitExpr' && value.expr.kind === 'promiseAll') {
                const paArg = value.expr.arg;
                if (paArg.kind === 'arrayLit') {
                    const elems = paArg.elements;
                    const taskNames: string[] = [];
                    const taskResultExprs: string[] = [];
                    for (let i = 0; i < elems.length; i++) {
                        const elExpr = elems[i].expr;
                        const et = this.inferExprCsType(elExpr);
                        const tn = elExpr.kind === 'varRef' ? csharpIdent(elExpr.name) : this.nextTemp('_pt');
                        if (elExpr.kind !== 'varRef') {
                            lines.push(`${ind}var ${tn} = ${this.printExpr(elExpr)};`);
                        }
                        taskNames.push(tn);
                        taskResultExprs.push(et === 'Task' ? 'null' : `${tn}.Result`);
                    }
                    lines.push(`${ind}await Task.WhenAll(${taskNames.join(', ')});`);
                    const rhsList = `new List<object>() { ${taskResultExprs.join(', ')} }`;
                    lines.push(`${ind}${csName} = ${this.coerceRaw(rhsList, 'List<object>', varType)};`);
                    return;
                }
                const paArgT = this.inferExprCsType(paArg);
                const paCode = this.printExpr(paArg);
                const awaited = paArgT === 'List<Task<object>>'
                    ? `new List<object>(await Task.WhenAll(${paCode}))`
                    : `new List<object>(await Task.WhenAll(((IList<object>)${paCode}).Select(ccxt.BaseExchange.AsTaskOfObject)))`;
                lines.push(`${ind}${csName} = ${this.coerceRaw(awaited, 'List<object>', varType)};`);
                return;
            }
            const rhs = this.coerceExpr(value, varType, valType);
            lines.push(`${ind}${csName} = ${rhs};`);
            return;
        }
        if (target.kind === 'propGet') {
            const tgtCsType = this.inferExprCsType(target.target);
            // WebSocketClient.subscriptions is OwnedTable<object> (implements IDictionary<string, object> but not assignable from Dictionary)
            if (tgtCsType === 'WebSocketClient' && target.prop === 'subscriptions') {
                const clientCode = this.printExpr(target.target);
                if (value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && value.method === 'omit' && value.args.length >= 2) {
                    const keyArg = value.args[1];
                    const keyArgT = this.inferExprCsType(keyArg);
                    if (isListCsType(keyArgT)) {
                        const ksCode = this.printExpr(keyArg);
                        lines.push(`${ind}foreach (var _rk in ${ksCode}) { ((IDictionary<string, object>)${clientCode}.subscriptions).Remove(Convert.ToString(_rk)); }`);
                    } else {
                        const kCode = this.coerceExpr(keyArg, 'string');
                        lines.push(`${ind}((IDictionary<string, object>)${clientCode}.subscriptions).Remove(${kCode});`);
                    }
                    return;
                }
                const rhsDict = this.coerceExpr(value, 'IDictionary<string, object>', valType);
                const tmpSubs = this.nextTemp('_subs');
                lines.push(`${ind}IDictionary<string, object> ${tmpSubs} = ${rhsDict};`);
                lines.push(`${ind}if (!Object.ReferenceEquals(${clientCode}.subscriptions, ${tmpSubs})) { ${clientCode}.subscriptions.Clear(); if (${tmpSubs} != null) { foreach (var _kv in ${tmpSubs}) { ${clientCode}.subscriptions[_kv.Key] = _kv.Value; } } }`);
                return;
            }
            const lhs = this.printExpr(target);
            const propType = this.inferExprCsType(target);
            const rhs = this.coerceExpr(value, propType, valType);
            lines.push(`${ind}${lhs} = ${rhs};`);
            return;
        }
        if (target.kind === 'dictGet') {
            const write = this.printStructWrite(target.target, target.key, value, valType);
            if (write !== undefined) {
                lines.push(`${ind}${write};`);
                return;
            }
            const dictCode = this.printDictTarget(target.target);
            const keyCode = this.coerceExpr(target.key, 'string');
            // Special typed WS dictionary values (e.g. this.orderbooks[symbol] = IOrderBook, this.trades[symbol] = ArrayCache)
            const elemType = this.inferDictValueCsType(target.target);
            const rhs = elemType === 'object' ? this.printPayload(value) : this.coerceExpr(value, elemType, valType);
            lines.push(`${ind}${dictCode}[${keyCode}] = ${rhs};`);
            return;
        }
        if (target.kind === 'arrGet') {
            const arrCode = this.printListTarget(target.target);
            const idxCode = this.coerceExpr(target.index, 'int');
            const rhs = this.coerceExpr(value, this.inferExprCsType(target), valType);
            lines.push(`${ind}${arrCode}[${idxCode}] = ${rhs};`);
            return;
        }
        const lhs = this.printExpr(target);
        const rhs = this.printExpr(value);
        lines.push(`${ind}${lhs} = ${rhs};`);
    }

    // -----------------------------------------------------------------------
    // Expression emission (exhaustive switch with assertNever)
    // -----------------------------------------------------------------------

    private printExpr(expr: IRExpr, expectedCsType?: string): string {
        switch (expr.kind) {
        case 'strLit':
            return escapeCSharpString(expr.value);
        case 'intLit': {
            const v = expr.value;
            if (v > 2147483647 || v < -2147483648 || expectedCsType === 'Int64' || expectedCsType === 'Int64?') {
                return `${v}L`;
            }
            return String(v);
        }
        case 'floatLit': {
            const s = Number.isInteger(expr.value) ? `${expr.value}.0` : String(expr.value);
            return s;
        }
        case 'boolLit':
            return expr.value ? 'true' : 'false';
        case 'nullLit':
            return 'null';
        case 'arrayLit': {
            if (expr.elements.length === 0) {
                return 'new List<object>() {}';
            }
            const elems = expr.elements.map((el) => this.printExpr(el.expr));
            return `new List<object>() { ${elems.join(', ')} }`;
        }
        case 'dictLit': {
            if (expr.entries.length === 0) {
                return 'new Dictionary<string, object>() {}';
            }
            const parts: string[] = [];
            for (const entry of expr.entries) {
                const k = this.coerceExpr(entry.key, 'string');
                const v = this.printPayload(entry.value);
                parts.push(`{ ${k}, ${v} }`);
            }
            return `new Dictionary<string, object>() { ${parts.join(', ')} }`;
        }
        case 'varRef': {
            if (expr.isErrorClass || CCXT_ERROR_CLASSES.has(expr.name)) {
                return `typeof(${expr.name})`;
            }
            if (expr.cryptoAlgo !== undefined) {
                return expr.cryptoAlgo;
            }
            if (PRECISION_CONSTANTS.has(expr.name)) {
                return expr.name;
            }
            const csName = csharpIdent(expr.name);
            return this.paramShadowMap.get(csName) ?? csName;
        }
        case 'thisRef':
            return 'this';
        case 'propGet': {
            if (expr.target.kind === 'thisRef') {
                if (expr.isMethodRef) {
                    const clsSig = this.classMethodSignatures.get(expr.prop);
                    const baseContract = this.selectBaseContract(expr.prop);
                    const methodName = clsSig?.csName ?? baseContract?.csName ?? csharpIdent(expr.prop);
                    return `this.${methodName}`;
                }
                return `this.${csharpIdent(expr.prop)}`;
            }
            const tgtCode = this.printExpr(expr.target);
            const tgtCsType = this.inferExprCsType(expr.target);
            if (tgtCsType === 'WebSocketClient' || tgtCsType === 'Precise' || tgtCsType.startsWith('ccxt.pro.') || isStructCsType(tgtCsType)) {
                return `${tgtCode}.${csharpIdent(expr.prop)}`;
            }
            if (tgtCsType === 'Exception' && expr.prop === 'message') {
                return `${tgtCode}.Message`;
            }
            if (isDictCsType(tgtCsType)) {
                return `this.safeValue(${tgtCode}, ${escapeCSharpString(expr.prop)})`;
            }
            return `${tgtCode}.${csharpIdent(expr.prop)}`;
        }
        case 'propSet': {
            const lhs = this.printExpr({ kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.type });
            const rhs = this.printExpr(expr.value);
            return `(${lhs} = ${rhs})`;
        }
        case 'strConcat': {
            const l = this.coerceExpr(expr.left, 'string');
            const r = this.coerceExpr(expr.right, 'string');
            return `(${l} + ${r})`;
        }
        case 'numAdd': {
            const lt = this.inferExprCsType(expr.left);
            const rt = this.inferExprCsType(expr.right);
            const numTarget = (lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?') ? 'double' : 'Int64';
            const l = this.coerceExpr(expr.left, numTarget, lt);
            const r = this.coerceExpr(expr.right, numTarget, rt);
            return `(${l} + ${r})`;
        }
        case 'strLen': {
            const t = this.coerceExpr(expr.target, 'string');
            return `(${t}).Length`;
        }
        case 'arrLen': {
            const tt = this.inferExprCsType(expr.target);
            if (tt === 'byte[]') {
                return `(${this.printExpr(expr.target)}).Length`;
            }
            const t = this.printListTarget(expr.target);
            return `(${t}).Count`;
        }
        case 'dictLen': {
            const t = this.printDictTarget(expr.target);
            return `(${t}).Count`;
        }
        case 'bytesLen': {
            const t = this.coerceExpr(expr.target, 'byte[]');
            return `(${t}).Length`;
        }
        case 'strSlice': {
            const s = this.coerceExpr(expr.target, 'string');
            const simple = this.isSimpleTarget(expr.target) && this.inferExprCsType(expr.target) === 'string';
            return this.printStringSlice(s, expr.start, expr.end, simple);
        }
        case 'arrSlice': {
            const a = this.printListTarget(expr.target);
            return this.printArraySlice(a, expr.start, expr.end);
        }
        case 'bytesSlice': {
            const b = this.coerceExpr(expr.target, 'byte[]');
            return this.printBytesSlice(b, expr.start, expr.end);
        }
        case 'dictGet': {
            const tgtType = this.inferExprCsType(expr.target);
            const keyCode = this.coerceExpr(expr.key, 'string');
            if (tgtType === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>' || tgtType === 'Dictionary<string, List<ccxt.OHLCV>>') {
                return this.printSafeDictLookup(this.printExpr(expr.target), expr.key, keyCode);
            }
            // Typed dictionaries: this.ohlcvs[symbol], this.clients[url], this.markets_by_id[id], etc.
            if (tgtType === 'IDictionary<string, IDictionary<string, object>>'
                || tgtType === 'IDictionary<string, List<object>>'
                || tgtType === 'IDictionary<string, ccxt.pro.IOrderBook>'
                || tgtType === 'IDictionary<string, ccxt.pro.ArrayCache>'
                || tgtType === 'IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>'
                || tgtType === 'IDictionary<string, WebSocketClient>') {
                const d = this.printExpr(expr.target);
                return this.printSafeDictLookup(d, expr.key, keyCode);
            }
            if (tgtType === 'ccxt.pro.IOrderBook') {
                const d = this.printExpr(expr.target);
                return `${d}[${keyCode}]`;
            }
            if (isDictCsType(tgtType) && this.isSimpleTarget(expr.target)) {
                const d = this.printExpr(expr.target);
                return this.printSafeDictLookup(d, expr.key, keyCode);
            }
            const d = this.printPayload(expr.target);
            return `this.safeValue(${d}, ${keyCode})`;
        }
        case 'arrGet': {
            const tt = this.inferExprCsType(expr.target);
            const index = this.extractConstInt(expr.index);
            if (index !== null && this.parseCsTupleType(tt)?.[index]) {
                return `${this.printExpr(expr.target)}.Item${index + 1}`;
            }
            const idx = this.coerceExpr(expr.index, 'int');
            if (tt === 'byte[]') {
                return `(${this.printExpr(expr.target)})[${idx}]`;
            }
            const a = this.printListTarget(expr.target);
            return `${a}[${idx}]`;
        }
        case 'strGet': {
            const s = this.coerceExpr(expr.target, 'string');
            const idx = this.coerceExpr(expr.index, 'int');
            return `(${s})[${idx}].ToString()`;
        }
        case 'dictSet': {
            const write = this.printStructWrite(expr.target, expr.key, expr.value);
            if (write !== undefined) return `(${write})`;
            const d = this.printDictTarget(expr.target);
            const k = this.coerceExpr(expr.key, 'string');
            const elemType = this.inferDictValueCsType(expr.target);
            const v = this.coerceExpr(expr.value, elemType);
            return `(${d}[${k}] = ${v})`;
        }
        case 'arrSet': {
            const a = this.printListTarget(expr.target);
            const idx = this.coerceExpr(expr.index, 'int');
            const v = this.printExpr(expr.value);
            return `(${a}[${idx}] = ${v})`;
        }
        case 'strIncludes': {
            const s = this.coerceExpr(expr.target, 'string');
            const q = this.coerceExpr(expr.search, 'string');
            return `(${s}).Contains(${q})`;
        }
        case 'arrIncludes': {
            const a = this.printListTarget(expr.target);
            const item = this.printExpr(expr.item);
            return `(${a}).Contains(${item})`;
        }
        case 'dictHasKey': {
            const tgtType = this.inferExprCsType(expr.target);
            const k = this.coerceExpr(expr.key, 'string');
            const d = this.printExpr(expr.target);
            if (tgtType.startsWith('IDictionary<') || isDictCsType(tgtType) || tgtType.startsWith('OwnedTable<')) {
                if (expr.key.kind === 'strLit') {
                    return `(${d} != null && ${d}.ContainsKey(${k}))`;
                }
                if (this.isSimpleTarget(expr.key)) {
                    return `(${d} != null && ${k} != null && ${d}.ContainsKey(${k}))`;
                }
                const tmpK = this.nextTemp('_hk');
                return `(${d} != null && (${k}) is string ${tmpK} && ${d}.ContainsKey(${tmpK}))`;
            }
            const tmpD = this.nextTemp('_dk');
            const wrapper = WRAPPER_STRUCT_DICT_FIELD[tgtType];
            const hasDict = wrapper
                ? `(${d}).${wrapper.field} is { } ${tmpD}`
                : `(${d}) is IDictionary<string, object> ${tmpD}`;
            if (expr.key.kind === 'strLit') {
                return `(${hasDict} && ${tmpD}.ContainsKey(${k}))`;
            }
            if (this.isSimpleTarget(expr.key)) {
                return `(${hasDict} && ${k} != null && ${tmpD}.ContainsKey(${k}))`;
            }
            const tmpK = this.nextTemp('_hk');
            return `(${hasDict} && (${k}) is string ${tmpK} && ${tmpD}.ContainsKey(${tmpK}))`;
        }
        case 'strIndexOf': {
            const s = this.coerceExpr(expr.target, 'string');
            const q = this.coerceExpr(expr.search, 'string');
            return `(${s}).IndexOf(${q})`;
        }
        case 'arrIndexOf': {
            const a = this.printListTarget(expr.target);
            const item = this.printExpr(expr.item);
            return `(${a}).IndexOf(${item})`;
        }
        case 'strSplit': {
            const s = this.coerceExpr(expr.target, 'string');
            const sep = this.coerceExpr(expr.sep, 'string');
            return `new List<object>((${s}).Split(new string[] { ${sep} }, StringSplitOptions.None))`;
        }
        case 'arrJoin': {
            const a = this.printListTarget(expr.target);
            const sep = this.coerceExpr(expr.sep, 'string');
            return `String.Join(${sep}, ${a})`;
        }
        case 'strReplace': {
            const s = this.coerceExpr(expr.target, 'string');
            const search = this.coerceExpr(expr.search, 'string');
            const repl = this.coerceExpr(expr.replacement, 'string');
            return `(${s}).Replace(${search}, ${repl})`;
        }
        case 'strReplaceAll': {
            const s = this.coerceExpr(expr.target, 'string');
            const search = this.coerceExpr(expr.search, 'string');
            const repl = this.coerceExpr(expr.replacement, 'string');
            return `(${s}).Replace(${search}, ${repl})`;
        }
        case 'strTrim': {
            const s = this.coerceExpr(expr.target, 'string');
            return `(${s}).Trim()`;
        }
        case 'strToLower': {
            const s = this.coerceExpr(expr.target, 'string');
            return `(${s}).ToLower()`;
        }
        case 'strToUpper': {
            const s = this.coerceExpr(expr.target, 'string');
            return `(${s}).ToUpper()`;
        }
        case 'strStartsWith': {
            const s = this.coerceExpr(expr.target, 'string');
            const p = this.coerceExpr(expr.prefix, 'string');
            return `(${s}).StartsWith(${p})`;
        }
        case 'strEndsWith': {
            const s = this.coerceExpr(expr.target, 'string');
            const suf = this.coerceExpr(expr.suffix, 'string');
            return `(${s}).EndsWith(${suf})`;
        }
        case 'strPadStart': {
            const s = this.coerceExpr(expr.target, 'string');
            const len = this.coerceExpr(expr.length, 'int');
            const ch = this.coerceExpr(expr.padChar, 'string');
            return `(${s}).PadLeft(${len}, (${ch})[0])`;
        }
        case 'strPadEnd': {
            const s = this.coerceExpr(expr.target, 'string');
            const len = this.coerceExpr(expr.length, 'int');
            const ch = this.coerceExpr(expr.padChar, 'string');
            return `(${s}).PadRight(${len}, (${ch})[0])`;
        }
        case 'toString': {
            const tt = this.inferExprCsType(expr.target);
            const t = this.printExpr(expr.target);
            if (expr.radix !== undefined) {
                const n = this.coerceRaw(t, tt, 'Int64');
                const r = this.coerceExpr(expr.radix, 'int');
                return `Convert.ToString(${n}, ${r})`;
            }
            if (tt === 'Precise') {
                return `${t}.ToString()`;
            }
            if (tt === 'string') {
                return t;
            }
            return `Convert.ToString(${t}, System.Globalization.CultureInfo.InvariantCulture)`;
        }
        case 'arrPush': {
            const arrT = this.inferExprCsType(expr.target);
            const a = this.printListTarget(expr.target);
            if (arrT === 'List<Task<object>>') {
                return `${a}.Add(ccxt.BaseExchange.AsTaskOfObject(${this.printExpr(expr.item)}))`;
            }
            const structElem = isStructListCsType(arrT);
            const item = structElem !== null ? this.coerceExpr(expr.item, structElem) : this.printPayload(expr.item);
            return `${a}.Add(${item})`;
        }
        case 'arrPop': {
            const a = this.printListTarget(expr.target);
            return `this.arrayPop(${a})`;
        }
        case 'arrShift': {
            const a = this.printListTarget(expr.target);
            return `this.arrayShift(${a})`;
        }
        case 'arrReverse': {
            const a = this.printListTarget(expr.target);
            return `((List<object>)${a}).Reverse()`;
        }
        case 'arrConcat': {
            const a = this.printExpr(expr.target);
            const b = this.printExpr(expr.other);
            return `this.arrayConcat(${a}, ${b})`;
        }
        case 'dictKeys': {
            const type = this.inferExprCsType(expr.target);
            const wrapper = WRAPPER_STRUCT_DICT_FIELD[type];
            if (wrapper) {
                const dict = this.nextTemp('_keys');
                return `((${this.printExpr(expr.target)}).${wrapper.field} is { } ${dict} ? new List<object>(${dict}.Keys) : new List<object>())`;
            }
            if (STRUCT_WRITE_TYPES[type] && BASE_FROM_HELPERS[type]) {
                return `new List<object>(${BASE_FROM_HELPERS[type]}(${this.printExpr(expr.target)}).Keys)`;
            }
            const d = this.printDictTarget(expr.target);
            return `new List<object>(${d}.Keys)`;
        }
        case 'dictValues': {
            const d = this.printDictTarget(expr.target);
            return `new List<object>(${d}.Values)`;
        }
        case 'dictDelete': {
            const d = this.printDictTarget(expr.target);
            const k = this.coerceExpr(expr.key, 'string');
            // ConcurrentDictionary exposes single-key Remove through IDictionary only.
            const targetType = this.inferExprCsType(expr.target);
            if (targetType === THIS_FIELD_CS_TYPES.options) {
                return `((IDictionary<string, object>)${d}).Remove(${k})`;
            }
            if (targetType === THIS_FIELD_CS_TYPES.clients) {
                return `((IDictionary<string, WebSocketClient>)${d}).Remove(${k})`;
            }
            return `${d}.Remove(${k})`;
        }
        case 'jsonParse': {
            const a = this.coerceExpr(expr.arg, 'string');
            if (expectedCsType === 'Dictionary<string, object>' || expectedCsType === 'IDictionary<string, object>') {
                return `JsonHelper.DeserializeDict(${a})`;
            }
            if (expectedCsType === 'List<object>' || expectedCsType === 'IList<object>') {
                return `JsonHelper.DeserializeList(${a})`;
            }
            return `JsonHelper.Deserialize(${a})`;
        }
        case 'jsonStringify': {
            const a = this.printExpr(expr.arg);
            return `this.json(${a})`;
        }
        case 'promiseAll': {
            if (expr.arg.kind === 'arrayLit') {
                const tasks = expr.arg.elements.map((el) => `ccxt.BaseExchange.AsTaskOfObject(${this.printExpr(el.expr)})`);
                return `Task.WhenAll(new List<Task<object>>() { ${tasks.join(', ')} })`;
            }
            const paArgT = this.inferExprCsType(expr.arg);
            const a = this.printExpr(expr.arg);
            if (paArgT === 'List<Task<object>>') {
                return `Task.WhenAll(${a})`;
            }
            return `Task.WhenAll(((IList<object>)${a}).Select(ccxt.BaseExchange.AsTaskOfObject))`;
        }
        case 'mathUnary': {
            const fnMap: Record<typeof expr.op, string> = {
                floor: 'Math.Floor',
                ceil: 'Math.Ceiling',
                round: 'Math.Round',
                abs: 'Math.Abs',
                log: 'Math.Log',
                sqrt: 'Math.Sqrt',
                trunc: 'Math.Truncate',
            };
            const a = this.coerceExpr(expr.arg, 'double');
            return `${fnMap[expr.op]}(${a})`;
        }
        case 'mathBinary': {
            const fnMap: Record<typeof expr.op, string> = {
                min: 'Math.Min',
                max: 'Math.Max',
                pow: 'Math.Pow',
            };
            const lt = this.inferExprCsType(expr.left);
            const rt = this.inferExprCsType(expr.right);
            const numT = (expr.op === 'pow' || lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?') ? 'double' : 'Int64';
            const l = this.coerceExpr(expr.left, numT, lt);
            const r = this.coerceExpr(expr.right, numT, rt);
            return `${fnMap[expr.op]}(${l}, ${r})`;
        }
        case 'parseInt': {
            if (expr.radix !== undefined) {
                const s = this.coerceExpr(expr.arg, 'string');
                const r = this.coerceExpr(expr.radix, 'int');
                return `Convert.ToInt64(${s}, ${r})`;
            }
            const a = this.coerceExpr(expr.arg, 'string');
            return `Int64.Parse(${a})`;
        }
        case 'parseFloat': {
            const a = this.coerceExpr(expr.arg, 'string');
            return `Double.Parse(${a}, System.Globalization.CultureInfo.InvariantCulture)`;
        }
        case 'dateNow':
            return 'this.milliseconds()';
        case 'numberIsInteger': {
            const argT = this.inferExprCsType(expr.arg);
            const a = this.printExpr(expr.arg);
            if (argT === 'Int64' || argT === 'int') return 'true';
            if (argT === 'double') return `(((${a}) % 1) == 0)`;
            if (argT === 'Int64?') return `((${a}) != null)`;
            if (argT === 'double?') {
                const tmpD = this.nextTemp('_nid');
                return `((${a}) is double ${tmpD} && (${tmpD} % 1) == 0)`;
            }
            const tmpO = this.nextTemp('_nio');
            const tmpD = this.nextTemp('_nid');
            return `((${a}) is object ${tmpO} && (${tmpO} is Int64 or int || (${tmpO} is double ${tmpD} && (${tmpD} % 1) == 0)))`;
        }
        case 'typeCheck':
            return this.printTypeCheck(expr);
        case 'compare':
            return this.printCompare(expr);
        case 'arith':
            return this.printArith(expr);
        case 'update': {
            const op = expr.op === 'inc' ? '++' : '--';
            const target = this.printExpr(expr.operand);
            return expr.prefix ? `${op}${target}` : `${target}${op}`;
        }
        case 'logical': {
            if (expr.op === 'not') {
                return `!(${this.printBoolExpr(expr.left)})`;
            }
            const op = expr.op === 'and' ? '&&' : '||';
            const l = this.printBoolExpr(expr.left);
            const r = expr.right !== undefined ? this.printBoolExpr(expr.right) : 'false';
            return `(${l} ${op} ${r})`;
        }
        case 'truthy':
            return this.printTruthy(expr.expr);
        case 'nullishCoalesce': {
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right);
            return `(${l} ?? ${r})`;
        }
        case 'methodCall':
            return this.printMethodCall(expr, expectedCsType);
        case 'superCall':
            return this.printSuperCall(expr);
        case 'staticCall':
            return this.printStaticCall(expr);
        case 'funcCall':
            return this.printFuncCall(expr);
        case 'dynamicCall':
            return this.printDynamicCall(expr);
        case 'newExpr':
            return this.printNewExpr(expr, expectedCsType);
        case 'awaitExpr':
            return `await ${this.printExpr(expr.expr)}`;
        case 'ternary': {
            const c = this.printBoolExpr(expr.cond);
            const tt = this.inferExprCsType(expr.thenExpr);
            const et = this.inferExprCsType(expr.elseExpr);
            const targetT = expectedCsType ?? this.commonTernaryType(tt, et);
            const t = this.coerceExpr(expr.thenExpr, targetT, tt);
            const e = this.coerceExpr(expr.elseExpr, targetT, et);
            return `((${c}) ? ${t} : ${e})`;
        }
        case 'cast': {
            const srcT = this.inferExprCsType(expr.expr);
            if (expr.targetType.kind === 'array') {
                const elem = unwrapNullable(expr.targetType.elem);
                if (elem.kind === 'struct' && (srcT === `List<ccxt.${elem.name}>` || srcT === `List<${elem.name}>`)) {
                    return this.printExpr(expr.expr);
                }
                if (elem.kind !== 'struct' && (srcT === 'List<object>' || srcT === 'IList<object>')) {
                    return this.printExpr(expr.expr);
                }
                if (elem.kind !== 'struct' && srcT === 'object') {
                    return this.coerceExpr(expr.expr, 'IList<object>', srcT);
                }
            }
            if (expr.targetType.kind === 'struct' && (srcT === `ccxt.${expr.targetType.name}` || srcT === expr.targetType.name)) {
                return this.printExpr(expr.expr);
            }
            if (expr.targetType.kind === 'struct' && isDictCsType(srcT) && this.irType(expr.targetType, { nullableValue: true }) === 'IDictionary<string, object>') {
                return this.printExpr(expr.expr);
            }
            if (expr.targetType.kind === 'dict' && (srcT === 'IDictionary<string, object>' || srcT === 'Dictionary<string, object>')) {
                return this.printExpr(expr.expr);
            }
            if (expr.targetType.kind === 'dict' && srcT.startsWith('Dictionary<string, ccxt.')) return this.printExpr(expr.expr);
            if (expr.targetType.kind === 'dict' && expr.targetType.value.kind === 'struct' && expr.targetType.value.name === 'Balance') {
                return this.printExpr(expr.expr);
            }
            const targetT = this.irType(expr.targetType, { nullableValue: true });
            // Nullable numeric conversions may be implicit under assignment, but
            // a standalone cast must also select the matching C# overload.
            if (isNullableValueCsType(targetT) && isValueCsType(srcT)) {
                return `((${targetT})${this.coerceExpr(expr.expr, targetT, srcT)})`;
            }
            return this.coerceExpr(expr.expr, targetT, srcT);
        }
        case 'paren':
            return `(${this.printExpr(expr.expr, expectedCsType)})`;
        case 'lambda': {
            const ps = expr.params.map((p) => csharpIdent(p.name)).join(', ');
            const prefix = expr.isAsync ? 'async ' : '';
            if (Array.isArray(expr.body)) {
                const bodyLines: string[] = [];
                this.pushScope();
                for (const p of expr.params) {
                    this.defineVar(csharpIdent(p.name), this.irType(p.type, { nullableValue: true }));
                }
                for (const s of expr.body) {
                    this.printStmt(s, 0, bodyLines);
                }
                this.popScope();
                return `${prefix}(${ps}) => { ${bodyLines.join(' ')} }`;
            }
            return `${prefix}(${ps}) => ${this.printExpr(expr.body)}`;
        }
        default:
            return assertNever(expr, 'printExpr');
        }
    }

    // -----------------------------------------------------------------------
    // Slice, typeCheck, compare, arith, truthy helpers
    // -----------------------------------------------------------------------

    private printSafeDictLookup(dictCode: string, keyExpr: IRExpr, keyCode: string): string {
        if (keyExpr.kind === 'strLit') {
            return `(${dictCode} != null && ${dictCode}.ContainsKey(${keyCode}) ? ${dictCode}[${keyCode}] : null)`;
        }
        if (this.isSimpleTarget(keyExpr)) {
            return `(${dictCode} != null && ${keyCode} != null && ${dictCode}.ContainsKey(${keyCode}) ? ${dictCode}[${keyCode}] : null)`;
        }
        const tmpK = this.nextTemp('_k');
        return `(${dictCode} != null && (${keyCode}) is string ${tmpK} && ${dictCode}.ContainsKey(${tmpK}) ? ${dictCode}[${tmpK}] : null)`;
    }

    private extractConstInt(expr: IRExpr): number | null {
        if (expr.kind === 'intLit') return expr.value;
        if (expr.kind === 'arith' && expr.op === 'neg' && expr.left.kind === 'intLit') return -expr.left.value;
        return null;
    }

    private printStringSlice(s: string, start: IRExpr, end?: IRExpr, isSimple = false): string {
        const stConst = this.extractConstInt(start);
        const st = this.coerceExpr(start, 'int');
        const sRef = isSimple ? s : this.nextTemp('_ss');
        const wrapS = (body: string, extraBind?: string): string => {
            if (isSimple && !extraBind) {
                return `((${s} == null) ? null : ${body})`;
            }
            if (isSimple && extraBind) {
                return `((${s} != null && ${extraBind}) ? ${body} : null)`;
            }
            const cond = extraBind ? `((${s}) is string ${sRef} && ${extraBind})` : `((${s}) is string ${sRef})`;
            return `(${cond} ? ${body} : null)`;
        };
        if (end === undefined) {
            if (stConst !== null && stConst >= 0) {
                return wrapS(`${sRef}.Substring(Math.Min(${stConst}, ${sRef}.Length))`);
            }
            if (stConst !== null && stConst < 0) {
                const n = -stConst;
                return wrapS(`${sRef}.Substring(Math.Max(${sRef}.Length - ${n}, 0))`);
            }
            const stSimple = this.isSimpleTarget(start);
            const stRef = stSimple ? st : this.nextTemp('_si');
            const bindSt = stSimple ? undefined : `(${st}) is var ${stRef}`;
            const clampedSt = `Math.Max(Math.Min((${stRef} < 0 ? ${sRef}.Length + ${stRef} : ${stRef}), ${sRef}.Length), 0)`;
            return wrapS(`${sRef}.Substring(${clampedSt})`, bindSt);
        }
        const enConst = this.extractConstInt(end);
        const en = this.coerceExpr(end, 'int');
        if (stConst === 0) {
            if (enConst !== null && enConst >= 0) {
                return wrapS(`${sRef}.Substring(0, Math.Min(${enConst}, ${sRef}.Length))`);
            }
            if (enConst !== null && enConst < 0) {
                const n = -enConst;
                return wrapS(`${sRef}.Substring(0, Math.Max(${sRef}.Length - ${n}, 0))`);
            }
            const enSimple = this.isSimpleTarget(end);
            const enRef = enSimple ? en : this.nextTemp('_se');
            const bindEn = enSimple ? undefined : `(${en}) is var ${enRef}`;
            const clampedEn = `Math.Max(Math.Min((${enRef} < 0 ? ${sRef}.Length + ${enRef} : ${enRef}), ${sRef}.Length), 0)`;
            return wrapS(`${sRef}.Substring(0, ${clampedEn})`, bindEn);
        }
        if (stConst !== null && stConst >= 0 && enConst !== null && enConst >= stConst) {
            return wrapS(`${sRef}.Substring(Math.Min(${stConst}, ${sRef}.Length), Math.Max(0, Math.Min(${enConst}, ${sRef}.Length) - Math.Min(${stConst}, ${sRef}.Length)))`);
        }
        if (stConst !== null && stConst >= 0 && enConst !== null && enConst < 0) {
            const n = -enConst;
            return wrapS(`${sRef}.Substring(Math.Min(${stConst}, ${sRef}.Length), Math.Max(0, (${sRef}.Length - ${n}) - Math.Min(${stConst}, ${sRef}.Length)))`);
        }
        const binds: string[] = [];
        let stRef = st;
        if (stConst === null && !this.isSimpleTarget(start)) {
            stRef = this.nextTemp('_si');
            binds.push(`(${st}) is var ${stRef}`);
        }
        let enRef = en;
        if (enConst === null && !this.isSimpleTarget(end)) {
            enRef = this.nextTemp('_se');
            binds.push(`(${en}) is var ${enRef}`);
        }
        const clampedSt = stConst !== null && stConst >= 0
            ? `Math.Min(${stConst}, ${sRef}.Length)`
            : `Math.Max(Math.Min((${stRef} < 0 ? ${sRef}.Length + ${stRef} : ${stRef}), ${sRef}.Length), 0)`;
        const clampedEn = enConst !== null && enConst >= 0
            ? `Math.Min(${enConst}, ${sRef}.Length)`
            : `Math.Max(Math.Min((${enRef} < 0 ? ${sRef}.Length + ${enRef} : ${enRef}), ${sRef}.Length), 0)`;
        return wrapS(`${sRef}.Substring(${clampedSt}, Math.Max(0, ${clampedEn} - ${clampedSt}))`, binds.length > 0 ? binds.join(' && ') : undefined);
    }

    private printArraySlice(a: string, start: IRExpr, end?: IRExpr): string {
        const st = this.coerceExpr(start, 'int');
        if (end === undefined) {
            return `this.arraySlice(${a}, ${st})`;
        }
        const en = this.coerceExpr(end, 'int');
        return `this.arraySlice(${a}, ${st}, ${en})`;
    }

    private printBytesSlice(b: string, start: IRExpr, end?: IRExpr): string {
        const st = this.coerceExpr(start, 'int');
        if (end === undefined) {
            const tmp = this.nextTemp('_bs');
            return `(this.arraySlice(${b}, ${st}) is byte[] ${tmp} ? ${tmp} : ((List<byte>)this.arraySlice(${b}, ${st})).ToArray())`;
        }
        const en = this.coerceExpr(end, 'int');
        return `((byte[])this.arraySlice(${b}, ${st}, ${en}))`;
    }

    private printNullCheck(code: string, type: string, negated: boolean): string {
        // Null returns for a non-nullable struct are emitted as default(T).
        // Keep the test non-constant and evaluate the operand even for scalars.
        if (isStructCsType(type)) {
            return `${negated ? '!' : ''}EqualityComparer<${type}>.Default.Equals(${code}, default(${type}))`;
        }
        if (isValueCsType(type)) return `${negated ? '!' : ''}Object.Equals(${code}, null)`;
        return `(${code} ${negated ? '!=' : '=='} null)`;
    }

    private printTypeCheck(expr: Extract<IRExpr, { kind: 'typeCheck' }>): string {
        const t = this.printExpr(expr.target);
        let checkExpr: string;
        switch (expr.check) {
        case 'isArray':
            checkExpr = `((${t}) is IList<object>)`;
            break;
        case 'isString':
            checkExpr = `((${t}) is string)`;
            break;
        case 'isNumber':
            checkExpr = `((${t}) is int or long or Int64 or float or double or decimal)`;
            break;
        case 'isBool':
            checkExpr = `((${t}) is bool)`;
            break;
        case 'isDict': {
            const wrapper = WRAPPER_STRUCT_DICT_FIELD[this.inferExprCsType(expr.target)];
            checkExpr = wrapper ? `((${t}).${wrapper.field} != null)` : `((${t}) is IDictionary<string, object>)`;
            break;
        }
        case 'isNull':
            if (this.presenceReads.has(expr.target)) return expr.negated ? t : `!${t}`;
            return this.printNullCheck(`(${t})`, this.inferExprCsType(expr.target), !!expr.negated);
        case 'instanceOf': {
            const cls = expr.className ?? 'object';
            checkExpr = `((${t}) is ${cls})`;
            break;
        }
        default:
            return assertNever(expr.check, 'printTypeCheck');
        }
        return expr.negated ? `!${checkExpr}` : checkExpr;
    }

    private printCompare(expr: Extract<IRExpr, { kind: 'compare' }>): string {
        const lt = this.inferExprCsType(expr.left);
        const rt = this.inferExprCsType(expr.right);
        const isNullL = expr.left.kind === 'nullLit';
        const isNullR = expr.right.kind === 'nullLit';
        const opMap: Record<typeof expr.op, string> = {
            eq: '==',
            neq: '!=',
            lt: '<',
            lte: '<=',
            gt: '>',
            gte: '>=',
        };
        const csOp = opMap[expr.op];

        if ((expr.op === 'eq' || expr.op === 'neq') && (isNullL || isNullR)) {
            const other = isNullR ? expr.left : expr.right;
            if (this.presenceReads.has(other)) return `${expr.op === 'neq' ? '' : '!'}${this.printExpr(other)}`;
            const otherT = isNullR ? lt : rt;
            return this.printNullCheck(this.printExpr(other), otherT, expr.op === 'neq');
        }

        if (expr.op === 'eq' || expr.op === 'neq') {
            if (lt === 'string' && rt === 'string') {
                return `(${this.printExpr(expr.left)} ${csOp} ${this.printExpr(expr.right)})`;
            }
            if ((lt === 'string' && rt === 'object') || (rt === 'string' && lt === 'object')) {
                const l = this.printExpr(expr.left);
                const r = this.printExpr(expr.right);
                return expr.op === 'eq' ? `Object.Equals(${l}, ${r})` : `!Object.Equals(${l}, ${r})`;
            }
            if ((lt === 'bool' || lt === 'bool?') && (rt === 'bool' || rt === 'bool?')) {
                return `(${this.printExpr(expr.left)} ${csOp} ${this.printExpr(expr.right)})`;
            }
            if (this.isNumericCsType(lt) && this.isNumericCsType(rt)) {
                const numT = (lt.startsWith('double') || rt.startsWith('double')) ? 'double?' : 'Int64?';
                if (!isNullableValueCsType(lt) && !isNullableValueCsType(rt)) {
                    const baseT = numT.slice(0, -1);
                    return `(${this.coerceExpr(expr.left, baseT, lt)} ${csOp} ${this.coerceExpr(expr.right, baseT, rt)})`;
                }
                return `(${this.coerceExpr(expr.left, numT, lt)} ${csOp} ${this.coerceExpr(expr.right, numT, rt)})`;
            }
            if (lt === 'object' || rt === 'object') {
                const l = this.printExpr(expr.left);
                const r = this.printExpr(expr.right);
                return expr.op === 'eq' ? `Object.Equals(${l}, ${r})` : `!Object.Equals(${l}, ${r})`;
            }
            return `(${this.printExpr(expr.left)} ${csOp} ${this.printExpr(expr.right)})`;
        }

        // Relational: <, <=, >, >=
        if (lt === 'string' && rt === 'string') {
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right);
            return `(String.CompareOrdinal(${l}, ${r}) ${csOp} 0)`;
        }
        const useDouble = lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?';
        const targetNum = useDouble ? 'double' : 'Int64';
        const l = this.coerceExpr(expr.left, targetNum, lt);
        const r = this.coerceExpr(expr.right, targetNum, rt);
        return `(${l} ${csOp} ${r})`;
    }

    private printArith(expr: Extract<IRExpr, { kind: 'arith' }>): string {
        const lt = this.inferExprCsType(expr.left);
        if (expr.op === 'neg') {
            const target = (lt === 'double' || lt === 'double?') ? 'double' : 'Int64';
            return `(-${this.coerceExpr(expr.left, target, lt)})`;
        }
        if (expr.op === 'pos') {
            const target = (lt === 'double' || lt === 'double?') ? 'double' : 'Int64';
            return `(+${this.coerceExpr(expr.left, target, lt)})`;
        }
        if (expr.op === 'bitNot') {
            return `(~${this.coerceExpr(expr.left, 'Int64', lt)})`;
        }
        const right = expr.right!;
        const rt = this.inferExprCsType(right);
        if (expr.op === 'pow') {
            return `Math.Pow(${this.coerceExpr(expr.left, 'double', lt)}, ${this.coerceExpr(right, 'double', rt)})`;
        }
        if (expr.op === 'bitAnd' || expr.op === 'bitOr' || expr.op === 'bitXor' || expr.op === 'shl' || expr.op === 'shr' || expr.op === 'ushr') {
            const bitMap: Record<string, string> = {
                bitAnd: '&', bitOr: '|', bitXor: '^', shl: '<<', shr: '>>', ushr: '>>',
            };
            const l = this.coerceExpr(expr.left, 'Int64', lt);
            const r = this.coerceExpr(right, (expr.op === 'shl' || expr.op === 'shr' || expr.op === 'ushr') ? 'int' : 'Int64', rt);
            if (expr.op === 'ushr') {
                return `((Int64)((ulong)(${l}) >> (${r})))`;
            }
            return `(${l} ${bitMap[expr.op]} ${r})`;
        }
        const opMap: Record<'sub' | 'mul' | 'div' | 'mod', string> = {
            sub: '-', mul: '*', div: '/', mod: '%',
        };
        const useDouble = expr.op === 'div' || lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?';
        const target = useDouble ? 'double' : 'Int64';
        const l = this.coerceExpr(expr.left, target, lt);
        const r = this.coerceExpr(right, target, rt);
        return `(${l} ${opMap[expr.op]} ${r})`;
    }

    private printBoolExpr(expr: IRExpr): string {
        if (expr.kind === 'paren') {
            return `(${this.printBoolExpr(expr.expr)})`;
        }
        if (expr.kind === 'compare' || expr.kind === 'logical' || expr.kind === 'typeCheck' || expr.kind === 'boolLit'
            || expr.kind === 'dictHasKey' || expr.kind === 'strIncludes' || expr.kind === 'arrIncludes'
            || expr.kind === 'strStartsWith' || expr.kind === 'strEndsWith' || expr.kind === 'numberIsInteger') {
            return this.printExpr(expr);
        }
        if (expr.kind === 'truthy') {
            return this.printTruthy(expr.expr);
        }
        return this.printTruthy(expr);
    }

    private printTruthy(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        const code = this.printExpr(expr);
        if (t === 'bool') {
            return code;
        }
        if (t === 'bool?') {
            return `(${code} == true)`;
        }
        if (t === 'string') {
            return `!String.IsNullOrEmpty(${code})`;
        }
        if (t === 'Int64' || t === 'int' || t === 'double') {
            return `(${code} != 0)`;
        }
        if (t === 'Int64?' || t === 'double?') {
            const tmp = this.nextTemp('_nz');
            if (t === 'double?') {
                return `((${code}) is double ${tmp} && ${tmp} != 0.0 && !Double.IsNaN(${tmp}))`;
            }
            return `((${code}) is Int64 ${tmp} && ${tmp} != 0L)`;
        }
        if (isDictCsType(t) || isListCsType(t) || t === 'byte[]' || t.startsWith('ccxt.pro.') || t === 'WebSocketClient' || t.startsWith('IDictionary<') || t.startsWith('OwnedTable<')) {
            return `(${code} != null)`;
        }
        if (isStructCsType(t)) {
            return 'true';
        }
        // Fallback for `object`: JS truthiness (null/false/0/""/NaN are falsy), single evaluation, zero switch
        const tmp = this.nextTemp('_tv');
        const tmpD = this.nextTemp('_td');
        return `((${code}) is object ${tmp} && !(${tmp} is false) && !(${tmp} is 0) && !(${tmp} is 0L) && !(${tmp} is 0.0) && !(${tmp} is double ${tmpD} && Double.IsNaN(${tmpD})) && !(${tmp} is ""))`;
    }

    // -----------------------------------------------------------------------
    // Call & construction emission
    // -----------------------------------------------------------------------

    // At typed core boundaries the backing value may be a struct or tuple, not
    // the IDictionary/IList consumed by Exchange.SafeMethods. Match the same
    // contract when inferring the call's result and when printing the access.
    private typedRead(expr: Extract<IRExpr, { kind: 'methodCall' }>): { type: string; render: () => string } | undefined {
        const [source, key, fallback] = expr.args;
        if (!source || !key || (!expr.method.startsWith('safe') && expr.method !== 'extend')) return undefined;
        if (expr.method === 'extend' && source.kind === 'dictLit' && !source.entries.length && !fallback) {
            const result = this.inferExprCsType(key);
            if (result === 'ccxt.DepositAddresses' || result === 'ccxt.LedgerEntry') return { type: result, render: () => this.printExpr(key) };
        }
        const type = this.inferExprCsType(source);
        if (expr.method === 'safeList' && type.startsWith('(')) {
            const index = this.extractConstInt(key);
            const elem = index === null ? undefined : this.parseCsTupleType(type)?.[index];
            if (index !== null && elem && isListCsType(elem)) return { type: elem, render: () => `${this.printExpr(source)}.Item${index + 1}` };
        }
        if (expr.method === 'safeDict' && source.kind === 'varRef' && (key.kind === 'varRef' || key.kind === 'intLit')
            && ['List<ccxt.DepositAddress>', 'List<ccxt.PredictionOrder>', 'List<ccxt.PredictionPosition>', 'List<ccxt.LedgerEntry>',
                'List<ccxt.Transaction>', 'List<ccxt.OpenInterest>', 'List<ccxt.LeverageTier>'].includes(type)) {
            const element = type.slice(5, -1);
            return { type: element, render: () => {
                const list = this.printExpr(source);
                const idx = this.coerceExpr(key, 'Int64');
                return `(${list} != null && ${idx} >= 0 && ${idx} < ${list}.Count ? ${list}[(int)${idx}] : default(${element}))`;
            } };
        }
        if (key.kind !== 'strLit') return undefined;
        const k = key.value;
        const fields: Record<string, string[]> = {
            'ccxt.PredictionOrder': ['id', 'type', 'timestamp', 'price', 'info', 'outcome', 'outcomeId', 'label', 'market', 'side', 'filled'],
            'ccxt.TransferEntry': ['fromAccount', 'toAccount', 'info'],
            'ccxt.PredictionPosition': ['id', 'contracts'],
            'ccxt.LedgerEntry': ['info'],
            'ccxt.OpenInterest': ['symbol'],
            'ccxt.LeverageTier': ['symbol'],
            'ccxt.Leverage': ['info', 'symbol', 'marginMode'],
            'ccxt.DepositAddress': ['network', 'address', 'currency', 'tag', 'info'],
        };
        if (!fields[type]?.includes(k)) return undefined;
        const numeric = k === 'price' || k === 'filled' || k === 'contracts';
        const method = k === 'timestamp' ? 'safeInteger' : numeric ? 'safeNumber' : k === 'info' ? 'safeDict' : 'safeString';
        if (expr.method !== method) return undefined;
        const result = k === 'timestamp' ? 'Int64?' : numeric ? 'double?' : k === 'info' ? 'Dictionary<string, object>' : 'string';
        return { type: result, render: () => {
            const field = `(${this.printExpr(source)}).${k}`;
            return fallback ? `(${field} ?? ${this.printExpr(fallback)})` : field;
        } };
    }

    private wrapperRead(expr: Extract<IRExpr, { kind: 'methodCall' }>) {
        if (expr.receiver.kind !== 'thisRef' || !['safeDict', 'safeValue', 'safeList'].includes(expr.method) || expr.args.length < 2) return undefined;
        const type = this.inferExprCsType(expr.args[0]);
        return BASE_FROM_HELPERS[type] ? undefined : WRAPPER_STRUCT_DICT_FIELD[type];
    }

    private webEndpointContract(expr: Extract<IRExpr, { kind: 'methodCall' }>): { name: string; result: string } {
        // The typed adapters are for a directly awaited result. A pending promise
        // (e.g. one passed to Promise.all) keeps the Task<object> contract.
        const json = expr.args[2];
        if (json?.kind === 'boolLit' && this.currentMethod) {
            for (const stmt of this.currentMethod.body) {
                if (stmt.kind === 'varDecl' && stmt.init?.kind === 'awaitExpr' && stmt.init.expr === expr) {
                    return json.value
                        ? { name: 'fetchWebEndpointDict', result: 'Task<Dictionary<string, object>>' }
                        : { name: 'fetchWebEndpointString', result: 'Task<string?>' };
                }
            }
        }
        return { name: 'fetchWebEndpoint', result: 'Task<object>' };
    }

    // Bind the first argument and result together, before the name-only base
    // contracts erase overloads or expose a declaration's unbound T at a call.
    private collectionCallContract(expr: Extract<IRExpr, { kind: 'methodCall' }>):
        { input: 'direct' | 'list' | 'array'; result: string } | undefined {
        const m = expr.method;
        if ((!m.startsWith('filterBy') && m !== 'sortBy' && m !== 'indexBy') || !expr.args.length) return undefined;
        const src = this.inferExprCsType(expr.args[0]);
        // ArrayCache and its subclasses inherit List<object>; ArrayCache<X> inherits List<X>.
        const list = isListCsType(src) ? (src.startsWith('IList<') ? src.slice(1) : src)
            : src.startsWith('ccxt.pro.ArrayCache<') ? `List${src.slice('ccxt.pro.ArrayCache'.length)}`
            : src.startsWith('ccxt.pro.ArrayCache') ? 'List<object>' : undefined;
        const row = list && isStructListCsType(list);
        if (m === 'sortBy' || m === 'filterBy') {
            return { input: 'direct', result: list && (m === 'sortBy' || row) ? list : 'List<object>' };
        }
        if (m === 'indexBy') {
            // Exchange.Generic.cs has typed overloads only for these two rows.
            if ((row === 'ccxt.DepositAddress' || row === 'ccxt.Account') && expr.args[1]) {
                const key = this.inferExprCsType(expr.args[1]);
                if (key === 'string' || key === 'string?' || key === 'null') {
                    return { input: 'direct', result: `Dictionary<string, ${row}>` };
                }
            }
            return { input: list && BASE_FROM_HELPERS[list] ? 'list' : 'direct', result: 'Dictionary<string, object>' };
        }
        if (m === 'filterBySymbol' || m === 'filterBySymbolsSinceLimit' || m === 'filterByArrayPositions') {
            // The generic overloads of these helpers are constrained to structs.
            if (list && row) return { input: 'direct', result: list };
            if (m === 'filterByArrayPositions') return { input: 'array', result: 'object' };
            return { input: 'list', result: 'IList<object>' };
        }
        if (m === 'filterByArray' || m === 'filterByArrayTickers') {
            if (m === 'filterByArray' && list === 'List<ccxt.Transaction>' && expr.args.length === 4 && this.inferExprCsType(expr.args[3]) === 'bool') {
                return { input: 'direct', result: list };
            }
            const indexed = m === 'filterByArray' && expr.args.length === 3;
            return { input: 'array', result: indexed ? 'Dictionary<string, object>' : 'object' };
        }
        if (this.selectBaseContract(m)?.params[0]?.type === 'IList<T>') {
            return { input: list ? 'direct' : 'list', result: list ?? 'List<object>' };
        }
        return undefined;
    }

    private printCollectionInput(arg: IRExpr, input: 'direct' | 'list' | 'array'): string {
        if (input === 'direct') return this.printExpr(arg);
        const src = this.inferExprCsType(arg);
        if (input === 'array' && src === 'Dictionary<string, ccxt.Ticker>') {
            return `ccxt.BaseExchange.FromTickerMap(${this.printExpr(arg)})`;
        }
        if (input === 'array' && (isDictCsType(src) || src === 'ccxt.Tickers' || (src === 'object' && isDictIRType(arg.type)))) {
            return this.coerceExpr(arg, 'IDictionary<string, object>', src);
        }
        if (input === 'array' && src === 'object' && !isArrayIRType(arg.type)) {
            // Untyped watch results can carry either shape. Mirror the dictionary
            // overload's Values conversion, evaluating a non-local input just once.
            const raw = this.printExpr(arg);
            const map = this.nextTemp('_map');
            const value = arg.kind === 'varRef' ? raw : this.nextTemp('_rows');
            const rows = `(${value} is IDictionary<string, object> ${map} ? new List<object>(${map}.Values) : (IList<object>)${value})`;
            return arg.kind === 'varRef' ? rows : `((${raw}) is object ${value} ? ${rows} : null)`;
        }
        if (src.startsWith('IList<') && BASE_FROM_HELPERS[src.slice(1)]) {
            return `${BASE_FROM_HELPERS[src.slice(1)]}((${this.printExpr(arg)})?.ToList())`;
        }
        if (src === 'null' || arg.type.kind === 'null') return '((IList<object>)null)';
        return this.coerceExpr(arg, 'IList<object>', src);
    }

    private printMethodCall(expr: Extract<IRExpr, { kind: 'methodCall' }>, expectedCsType?: string): string {
        const m = expr.method;
        const recv = expr.receiver;

        // Calls on `this`
        if (recv.kind === 'thisRef') {
            if (m === 'safeValue') {
                const wsType = this.wsExprType(expr);
                const [source, key] = expr.args;
                if (wsType === 'ccxt.BaseExchange.Future' && source.kind === 'propGet') {
                    return `${this.printExpr(source.target)}.getFuture(${this.coerceExpr(key, 'string')})`;
                }
                if (wsType === 'ccxt.pro.IOrderBook') {
                    const args = expr.args.map((a) => this.printExpr(a));
                    return `this.safeOrderBook(${args.join(', ')})`;
                }
                if (wsType === THIS_FIELD_CS_TYPES.liquidations && source.kind === 'propGet' && source.prop === 'liquidations') {
                    // This is a single cache in C#, not a symbol-indexed dictionary.
                    return this.printExpr(source);
                }
                if (wsType !== undefined) {
                    return `this.safeValue<${wsType}>(${this.printExpr(source)}, ${this.printExpr(key)})`;
                }
            }
            // Inside generic safeDeterministicCall<T> overrides, route endpoint calls through the injected typed delegates
            if (this.currentMethod?.name === 'safeDeterministicCall' && this.currentMethodReturnCs === 'Task<List<T>>') {
                if (m === 'fetchOHLCV' && expr.args.length === 5 && this.lookupVar('methodTimeframeEndpoint') !== undefined) {
                    return `methodTimeframeEndpoint(${this.coerceExpr(expr.args[0], 'string')}, ${this.coerceExpr(expr.args[1], 'string')}, ${this.coerceExpr(expr.args[2], 'Int64?')}, ${this.coerceExpr(expr.args[3], 'Int64?')}, ${this.coerceExpr(expr.args[4], 'IDictionary<string, object>')})`;
                }
                if ((m === 'fetchFundingRateHistory' || m === 'fetchTrades') && expr.args.length === 4 && this.lookupVar('methodEndpoint') !== undefined) {
                    return `methodEndpoint(${this.coerceExpr(expr.args[0], 'string')}, ${this.coerceExpr(expr.args[1], 'Int64?')}, ${this.coerceExpr(expr.args[2], 'Int64?')}, ${this.coerceExpr(expr.args[3], 'IDictionary<string, object>')})`;
                }
            }
            const typedRead = this.typedRead(expr);
            if (typedRead) return typedRead.render();
            const wrapper = this.wrapperRead(expr);
            if (wrapper) {
                const map = this.nextTemp('_map');
                const key = this.nextTemp('_key');
                const item = this.nextTemp('_value');
                const fallback = expr.args.length === 3 && wrapper.valType.startsWith('List<') ? `new ${wrapper.valType}()` : `default(${wrapper.valType})`;
                return `((${this.printExpr(expr.args[0])}).${wrapper.field} is Dictionary<string, ${wrapper.valType}> ${map} && (${this.printExpr(expr.args[1])}) is string ${key} && ${map}.TryGetValue(${key}, out ${wrapper.valType} ${item}) ? ${item} : ${fallback})`;
            }
            // Hash expects text (except binary keccak); encoding is a no-op at this boundary.
            if (m === 'jwt' && expr.args[1]?.kind === 'methodCall' && expr.args[1].method === 'encode'
                && expr.args[4]?.kind === 'dictLit' && expr.args[4].entries.some(e => e.key.kind === 'strLit' && e.key.value === 'alg' && e.value.kind === 'strLit' && e.value.value === 'ES256')) {
                // SignP256 reads the PEM as text; EdDSA accepts a binary seed instead.
                const args = [...expr.args];
                args[1] = expr.args[1].args[0];
                return `this.jwt(${args.map(a => this.printExpr(a)).join(', ')})`;
            }
            if (m === 'hash' && expr.args[0]?.kind === 'methodCall' && expr.args[0].method === 'encode') {
                const args = [this.coerceExpr(expr.args[0].args[0], 'string'), ...expr.args.slice(1).map(a => this.printExpr(a))];
                return `this.hash(${args.join(', ')})`;
            }
            if (m === 'arraySlice' && expr.args.length === 3 && this.inferExprCsType(expr.args[0]) === 'byte[]') {
                return `((byte[])this.arraySlice(${expr.args.map(a => this.printExpr(a)).join(', ')}))`;
            }
            // Special case: this.encode(str) -> UTF8 byte[] (no instance encode() on C# Exchange)
            if (m === 'encode' && expr.args.length >= 1) {
                const argCode = this.coerceExpr(expr.args[0], 'string');
                return `System.Text.Encoding.UTF8.GetBytes((${argCode}) ?? "")`;
            }
            // Special case: this.parseJson(x) -> JsonHelper.Deserialize* (parseJson is a forbidden deleted helper)
            if (m === 'parseJson' && expr.args.length >= 1) {
                const argCode = this.coerceExpr(expr.args[0], 'string');
                if (expectedCsType === 'Dictionary<string, object>' || expectedCsType === 'IDictionary<string, object>') {
                    return `JsonHelper.DeserializeDict(${argCode})`;
                }
                if (expectedCsType === 'List<object>' || expectedCsType === 'IList<object>') {
                    return `JsonHelper.DeserializeList(${argCode})`;
                }
                return `JsonHelper.Deserialize(${argCode})`;
            }
            // Special case: this.toArray(x) -> native list/dict-values conversion (toArray is a forbidden deleted helper)
            if (m === 'toArray' && expr.args.length >= 1) {
                const arg = expr.args[0];
                const argT = this.inferExprCsType(arg);
                const argCode = this.printExpr(arg);
                if (argT === 'List<ccxt.TransferEntry>' || argT === 'List<ccxt.LedgerEntry>') return argCode;
                if (isStructListCsType(argT) !== null) {
                    const fh = BASE_FROM_HELPERS[argT];
                    return fh ? `${fh}(${argCode})` : `((IList<object>)ccxt.BaseExchange.FromTyped(${argCode}))`;
                }
                if (isListCsType(argT) || argT.includes('ArrayCache')) {
                    return argCode;
                }
                if (isDictCsType(argT) || argT.startsWith('IDictionary<')) {
                    if (this.isSimpleTarget(arg)) {
                        return `(${argCode} == null ? null : new List<object>(${argCode}.Values))`;
                    }
                    const tmpD = this.nextTemp('_tad');
                    return `((${argCode}) is IDictionary<string, object> ${tmpD} ? new List<object>(${tmpD}.Values) : null)`;
                }
                const tmpO = this.nextTemp('_tao');
                const tmpL = this.nextTemp('_tal');
                const tmpD = this.nextTemp('_tad');
                return `((${argCode}) is object ${tmpO} ? (${tmpO} is IList<object> ${tmpL} ? ${tmpL} : (${tmpO} is IDictionary<string, object> ${tmpD} ? new List<object>(${tmpD}.Values) : null)) : null)`;
            }
            // Special case: this.spawn(fn, ...args) -> this.spawn(fn, new object[] { ...args })
            if (m === 'spawn' && expr.args.length >= 1) {
                const fnCode = this.printExpr(expr.args[0]);
                if (expr.args.length === 1) {
                    return `this.spawn(${fnCode})`;
                }
                const rest = expr.args.slice(1).map((a) => this.printExpr(a));
                return `this.spawn(${fnCode}, new object[] { ${rest.join(', ')} })`;
            }
            // Special case: this.delay(timeout, fn, ...args) -> this.delay(timeout, fn, new object[] { ...args })
            if (m === 'delay' && expr.args.length >= 2) {
                const timeoutCode = this.printExpr(expr.args[0]);
                const fnCode = this.printExpr(expr.args[1]);
                if (expr.args.length === 2) {
                    return `this.delay(${timeoutCode}, ${fnCode})`;
                }
                const rest = expr.args.slice(2).map((a) => this.printExpr(a));
                return `this.delay(${timeoutCode}, ${fnCode}, new object[] { ${rest.join(', ')} })`;
            }
            // Special case: fetchPaginatedCall* in TS omits the C# delegate arg (`this.<Endpoint>`)
            if ((m === 'fetchPaginatedCallDynamic' || m === 'fetchPaginatedCallDeterministic' || m === 'fetchPaginatedCallCursor' || m === 'fetchPaginatedCallIncremental')
                && expr.args.length >= 1 && expr.args[0].kind === 'strLit') {
                const hasDelegateArg = expr.args.length >= 2 && expr.args[1].kind === 'propGet' && expr.args[1].target.kind === 'thisRef';
                if (!hasDelegateArg) {
                    const targetMethod = expr.args[0].value;
                    const targetOwn = this.classMethodSignatures.get(targetMethod);
                    const targetBase = this.selectBaseContract(targetMethod);
                    const csEndpoint = targetOwn?.csName ?? targetBase?.csName ?? csharpIdent(targetMethod);
                    const targetParams = targetOwn?.paramTypes ?? targetBase?.params.map((p) => p.type) ?? [];
                    let csCallName = m;
                    if (m === 'fetchPaginatedCallCursor' && targetParams.length === 4 && targetParams[0] === 'IList<object>') {
                        csCallName = 'fetchPaginatedCallCursorSymbols';
                    }
                    const printedArgs: string[] = [
                        this.printExpr(expr.args[0]),
                        `this.${csEndpoint}`,
                    ];
                    for (let i = 1; i < expr.args.length; i++) {
                        const arg = expr.args[i];
                        // Match C# parameter types for known paginated helper positions
                        if (m === 'fetchPaginatedCallIncremental' && i === 1) {
                            printedArgs.push(this.coerceExpr(arg, 'string'));
                        } else if ((i === 2 || i === 3) && (m === 'fetchPaginatedCallDynamic' || m === 'fetchPaginatedCallCursor' || m === 'fetchPaginatedCallIncremental' || m === 'fetchPaginatedCallDeterministic')) {
                            printedArgs.push(this.coerceExpr(arg, 'Int64?'));
                        } else if (m === 'fetchPaginatedCallDeterministic' && i === 4) {
                            printedArgs.push(this.coerceExpr(arg, 'string'));
                        } else if (m === 'fetchPaginatedCallCursor' && (i === 5 || i === 6)) {
                            printedArgs.push(this.coerceExpr(arg, 'string'));
                        } else if (m === 'fetchPaginatedCallIncremental' && i === 5) {
                            printedArgs.push(this.coerceExpr(arg, 'string'));
                        } else if (m === 'fetchPaginatedCallDynamic' && i === 6) {
                            printedArgs.push(this.coerceExpr(arg, 'bool?'));
                        } else {
                            printedArgs.push(this.printExpr(arg));
                        }
                    }
                    return `this.${csCallName}(${printedArgs.join(', ')})`;
                }
            }
            const ownSig = this.classMethodSignatures.get(m);
            const baseList = this.getBaseVirtuals().get(m);
            const singleBase = baseList && baseList.length === 1 ? baseList[0] : undefined;
            const baseContract = singleBase ?? this.selectBaseContract(m);
            const web = m === 'fetchWebEndpoint' ? this.webEndpointContract(expr) : undefined;
            const collection = this.collectionCallContract(expr);
            const csMethodName = web?.name ?? ownSig?.csName ?? baseContract?.csName ?? csharpIdent(m);
            // A Pro exchange inherits venue-specific helpers from its REST class.
            // These have no Exchange contract, but use the same signature mapping
            // as other non-override methods when that class is printed separately.
            const inherited = this.isWs && !ownSig && !baseContract && !expr.isImplicitApi && expr.calleeSig?.declaringClass === this.className
                ? expr.calleeSig.params.map(p => this.irType(p.type, { asParam: true, nullableValue: p.isOptional || p.hasDefault, rawTypeName: p.rawTypeName }))
                : undefined;
            const paramTypes = ownSig?.paramTypes ?? singleBase?.params.map((p) => p.type) ?? inherited;

            const printedArgs: string[] = [];
            for (let i = 0; i < expr.args.length; i++) {
                const arg = expr.args[i];
                const expectedParamT = paramTypes?.[i];
                if (web && i === 1) {
                    // WebApiEndpoint<T> is inferred from the endpoint method group.
                    if (arg.kind === 'strLit') {
                        const name = this.classMethodSignatures.get(arg.value)?.csName ?? this.selectBaseContract(arg.value)?.csName ?? csharpIdent(arg.value);
                        printedArgs.push(`this.${name}`);
                    } else {
                        printedArgs.push(this.printExpr(arg));
                    }
                } else if (m === 'selectNetworkKeyFromNetworks' && i === 2 && this.inferExprCsType(arg) === 'ccxt.DepositAddresses') {
                    printedArgs.push(`(${this.printExpr(arg)}).depositAddresses`);
                } else if (m === 'getListFromObjectValues' && i === 0 && this.inferExprCsType(arg) === 'List<ccxt.TransferEntry>') {
                    printedArgs.push(this.printExpr(arg));
                } else if (collection && i === 0) {
                    printedArgs.push(this.printCollectionInput(arg, collection.input));
                } else if (expectedParamT !== undefined && expectedParamT !== 'object') {
                    printedArgs.push(this.coerceExpr(arg, expectedParamT));
                } else {
                    printedArgs.push(this.printCallArgForBase(m, i, arg));
                }
            }
            // SafeValue(Order, ...) doesn't expose status. Use the dictionary overload
            // for this filter and restore the typed result at the call boundary.
            if (m === 'filterBy' && collection?.result === 'List<ccxt.Order>' && expr.args[1]?.kind === 'strLit' && expr.args[1].value === 'status') {
                printedArgs[0] = `ccxt.BaseExchange.FromOrderList(${printedArgs[0]})`;
                return `ccxt.BaseExchange.ToOrderList(this.filterBy(${printedArgs.join(', ')}))`;
            }
            return `this.${csMethodName}(${printedArgs.join(', ')})`;
        }

        // Calls on other receivers (client, orderbook, bookside, cache, precise, list, dict)
        const recvType = this.inferExprCsType(recv);
        const recvCode = this.printExpr(recv);

        // ArrayCache.append(item): convert typed struct to dict so SafeString/hashmap works
        if (m === 'append' && (recvType.includes('ArrayCache') || recvType === 'object')) {
            const arg = expr.args[0];
            if (arg !== undefined) {
                const argT = this.inferExprCsType(arg);
                let argCode = this.printExpr(arg);
                if (recvType === THIS_FIELD_CS_TYPES.liquidations) {
                    const item = argT === 'ccxt.Liquidation' ? argCode : `new ccxt.Liquidation(${argCode})`;
                    return `${recvCode}.append(${item})`;
                }
                if (isStructCsType(argT)) {
                    const fromHelper = BASE_FROM_HELPERS[argT];
                    argCode = fromHelper ? `${fromHelper}(${argCode})` : `ccxt.BaseExchange.FromTyped(${argCode})`;
                }
                // ArrayCacheByTimestamp and ArrayCache are siblings, not subclasses of one another.
                const castRecv = recvType.includes('ArrayCache') ? recvCode : `((ccxt.pro.BaseCache)${recvCode})`;
                return `${castRecv}.append(${argCode})`;
            }
        }

        // OrderBookSide.store / storeArray / limit
        if (m === 'store' || m === 'storeArray') {
            const castRecv = recvType === 'ccxt.pro.IOrderBookSide' ? recvCode : `((ccxt.pro.IOrderBookSide)${recvCode})`;
            if (m === 'storeArray' && expr.args.length === 1) {
                const argCode = this.coerceExpr(expr.args[0], 'IList<object>');
                return `${castRecv}.storeArray(${argCode})`;
            }
            const args = expr.args.map((a) => this.printExpr(a));
            return `${castRecv}.${m}(${args.join(', ')})`;
        }

        // IOrderBook methods: reset, limit, cache
        if ((m === 'reset' || m === 'limit') && (recvType === 'ccxt.pro.IOrderBook' || recvType === 'object')) {
            const castRecv = recvType === 'ccxt.pro.IOrderBook' ? recvCode : `((ccxt.pro.IOrderBook)${recvCode})`;
            const args = expr.args.map((a) => this.printPayload(a));
            return `${castRecv}.${m}(${args.join(', ')})`;
        }

        // ArrayCache.getLimit(symbol, limit)
        if (m === 'getLimit' && (recvType.includes('ArrayCache') || recvType === 'object')) {
            const castRecv = recvType.includes('ArrayCache') ? recvCode : `((ccxt.pro.BaseCache)${recvCode})`;
            const sym = expr.args[0] ? this.coerceExpr(expr.args[0], 'string') : 'null';
            const lim = expr.args[1] ? this.coerceExpr(expr.args[1], 'Int64?') : 'null';
            return `${castRecv}.getLimit(${sym}, ${lim})`;
        }

        // WebSocketClient.resolve / reject / future
        if (recvType === 'WebSocketClient' && (m === 'resolve' || m === 'reject' || m === 'future')) {
            const args = expr.args.map((a, idx) => {
                if (idx === 0 && (m === 'resolve' || m === 'reject')) {
                    const at = this.inferExprCsType(a);
                    const ac = this.printExpr(a);
                    if (isStructCsType(at) || isStructListCsType(at) !== null) {
                        const fh = BASE_FROM_HELPERS[at];
                        return fh ? `${fh}(${ac})` : `ccxt.BaseExchange.FromTyped(${ac})`;
                    }
                    return ac;
                }
                if ((m === 'resolve' && idx === 1) || (m === 'reject' && idx === 1) || (m === 'future' && idx === 0)) {
                    return this.coerceExpr(a, 'string');
                }
                return this.printExpr(a);
            });
            return `${recvCode}.${m}(${args.join(', ')})`;
        }

        // Precise.reduce()
        if (recvType === 'Precise' && m === 'toString') {
            return `${recvCode}.ToString()`;
        }

        const args = expr.args.map((a) => this.printExpr(a));
        return `${recvCode}.${csharpIdent(m)}(${args.join(', ')})`;
    }

    // Generic containers and safe readers expect dictionary/list payloads rather
    // than boxed value structs. Convert only types with an actual runtime adapter.
    private printPayload(arg: IRExpr): string {
        const type = this.inferExprCsType(arg);
        const helper = BASE_FROM_HELPERS[type];
        const raw = this.printExpr(arg);
        return helper ? `${helper}(${raw})` : raw;
    }

    private printCallArgForBase(methodName: string, argIdx: number, arg: IRExpr): string {
        const argType = this.inferExprCsType(arg);
        if (argIdx === 0 && methodName.startsWith('safe') && argType === 'Dictionary<string, ccxt.Ticker>') {
            return `ccxt.BaseExchange.FromTickerMap(${this.printExpr(arg)})`;
        }
        if (argIdx === 0 && (methodName.startsWith('safe') || methodName === 'orderBook' || methodName === 'countedOrderBook') && BASE_FROM_HELPERS[argType]) {
            return this.printPayload(arg);
        }
        // Methods that expect IDictionary<string, object> or dict-compatible values
        if ((methodName === 'extend' || methodName === 'deepExtend' || methodName === 'omit' || methodName === 'keysort' || methodName === 'urlencode' || methodName === 'urlencodeWithArrayRepeat')
            && isStructCsType(argType)) {
            const fh = BASE_FROM_HELPERS[argType];
            const raw = this.printExpr(arg);
            return fh ? `${fh}(${raw})` : `ccxt.BaseExchange.FromTyped(${raw})`;
        }
        // Safe* methods on Ticker struct or typed List<Struct> (SafeValueN expects IDictionary / IList<object>)
        if (methodName.startsWith('safe') && argIdx === 0) {
            if (argType === 'ccxt.Ticker') {
                return `ccxt.BaseExchange.FromTicker(${this.printExpr(arg)})`;
            }
            if (isStructListCsType(argType) !== null) {
                const fh = BASE_FROM_HELPERS[argType];
                const raw = this.printExpr(arg);
                return fh ? `${fh}(${raw})` : `(${raw}).Cast<object>().Select(ccxt.BaseExchange.FromTyped).ToList()`;
            }
        }
        // Safe* methods key argument (usually string or IList<object>, keep string/object clean)
        if (methodName === 'parseMarkets' || methodName === 'parseTrades' || methodName === 'parseOrders'
            || methodName === 'parsePositions' || methodName === 'parseOHLCVs' || methodName === 'parseTransactions'
            || methodName === 'parseLedger' || methodName === 'parseTransfers' || methodName === 'parseConversions'
            || methodName === 'parseLeverageTiers' || methodName === 'parseCurrencies' || methodName === 'parseTickers') {
            if (argIdx === 0) {
                if (isStructListCsType(argType) !== null) {
                    const fh = BASE_FROM_HELPERS[argType];
                    const raw = this.printExpr(arg);
                    return fh ? `${fh}(${raw})` : `ccxt.BaseExchange.FromTyped(${raw})`;
                }
            }
        }
        // safeOrder/safeTrade/safeTicker/safeBalance accept IDictionary<string, object> or object
        if ((methodName === 'safeOrder' || methodName === 'safeTrade' || methodName === 'safeTicker' || methodName === 'safeBalance') && argIdx === 0) {
            if (isStructCsType(argType)) {
                const fh = BASE_FROM_HELPERS[argType];
                const raw = this.printExpr(arg);
                return fh ? `${fh}(${raw})` : `ccxt.BaseExchange.FromTyped(${raw})`;
            }
        }
        // The list and dictionary overloads agree on the key and indexed slots.
        if (methodName === 'filterByArray' || methodName === 'filterByArrayTickers' || methodName === 'filterByArrayPositions') {
            if (argIdx === 1) return this.coerceExpr(arg, 'string', argType);
            if (argIdx === 3) return this.coerceExpr(arg, 'bool?', argType);
        }
        // parseCurrencies / parseLedger expect IReadOnlyList<object> (List<object> implements it, IList<object> does not)
        if ((methodName === 'parseCurrencies' || methodName === 'parseLedger') && argIdx === 0) {
            return this.coerceExpr(arg, 'List<object>');
        }
        // throwExactlyMatchedException / throwBroadlyMatchedException expect IDictionary<string, object> as arg 0
        if ((methodName === 'throwExactlyMatchedException' || methodName === 'throwBroadlyMatchedException') && argIdx === 0) {
            return this.coerceExpr(arg, 'IDictionary<string, object>');
        }
        // filterByArrayADLRanks expects IList<ccxt.ADL> as arg 0
        if (methodName === 'filterByArrayADLRanks' && argIdx === 0) {
            return this.coerceExpr(arg, 'List<ccxt.ADL>');
        }
        // Methods taking concrete Dictionary<string, object> (not IDictionary)
        if ((methodName === 'safeCurrencyStructure' && argIdx === 0)
            || (methodName === 'parseDepositAddress' && argIdx === 1)
            || (methodName === 'getSupportedMapping' && argIdx === 1)) {
            return this.coerceExpr(arg, 'Dictionary<string, object>');
        }
        // hash / hmac / ecdsa: first arg is string or byte[]
        if (methodName === 'hmac' && argIdx === 1) {
            return this.coerceExpr(arg, 'object');
        }
        // parsePrecision / parseTimeframe / market / currency / marketId / symbol / checkAddress
        if ((methodName === 'parsePrecision' || methodName === 'parseTimeframe' || methodName === 'market' || methodName === 'currency' || methodName === 'marketId' || methodName === 'symbol' || methodName === 'checkAddress' || methodName === 'implodeParams' || methodName === 'extractParams' || methodName === 'implodeHostname') && argIdx === 0) {
            return this.coerceExpr(arg, 'string');
        }
        // amountToPrecision / priceToPrecision / costToPrecision / currencyToPrecision: (string, object)
        if ((methodName === 'amountToPrecision' || methodName === 'priceToPrecision' || methodName === 'costToPrecision' || methodName === 'currencyToPrecision') && argIdx === 0) {
            return this.coerceExpr(arg, 'string');
        }
        // handleMarketTypeAndParams / handleSubTypeAndParams / handleOption* / handleParam*: ensure dict param is IDictionary<string, object>
        if ((methodName === 'fetchPaginatedCallDynamic' || methodName === 'fetchPaginatedCallDeterministic' || methodName === 'fetchPaginatedCallCursor' || methodName === 'fetchPaginatedCallIncremental')
            && argIdx === 1 && arg.kind === 'propGet' && arg.target.kind === 'thisRef') {
            const clsSig = this.classMethodSignatures.get(arg.prop);
            const baseContract = this.selectBaseContract(arg.prop);
            const csName = clsSig?.csName ?? baseContract?.csName ?? csharpIdent(arg.prop);
            return `this.${csName}`;
        }
        return this.printExpr(arg);
    }

    private printSuperCall(expr: Extract<IRExpr, { kind: 'superCall' }>): string {
        const baseContract = this.selectBaseContract(expr.method);
        const csName = baseContract?.csName ?? csharpIdent(expr.method);
        const args = expr.args.map((a, i) => {
            const pt = baseContract?.params[i]?.type;
            return pt && pt !== 'object' ? this.coerceExpr(a, pt) : this.printExpr(a);
        });
        return `base.${csName}(${args.join(', ')})`;
    }

    private printStaticCall(expr: Extract<IRExpr, { kind: 'staticCall' }>): string {
        if (expr.className === 'Precise') {
            const args = expr.args.map((a) => this.printExpr(a));
            return `Precise.${expr.method}(${args.join(', ')})`;
        }
        const args = expr.args.map((a) => this.printExpr(a));
        return `${expr.className}.${csharpIdent(expr.method)}(${args.join(', ')})`;
    }

    private printFuncCall(expr: Extract<IRExpr, { kind: 'funcCall' }>): string {
        const args = expr.args.map((a) => this.printExpr(a));
        return `${csharpIdent(expr.name)}(${args.join(', ')})`;
    }

    private printDynamicCall(expr: Extract<IRExpr, { kind: 'dynamicCall' }>): string {
        const callee = this.printExpr(expr.callee);
        const calleeT = this.inferExprCsType(expr.callee);
        const delExpr = calleeT === 'Delegate' ? callee : `((Delegate)${callee})`;
        const args = expr.args.map((a) => this.printExpr(a));
        return `DynamicInvoker.InvokeMethod(${delExpr}, new object[] { ${args.join(', ')} })`;
    }

    private printNewExpr(expr: Extract<IRExpr, { kind: 'newExpr' }>, expectedCsType?: string): string {
        const cls = this.restImports.get(expr.className) ?? expr.className;
        if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheByOutcomeById' || cls === 'ArrayCacheBySymbolBySide') {
            const args = expr.args.map((a) => this.printExpr(a));
            const cacheType = cls === 'ArrayCache' && expectedCsType === THIS_FIELD_CS_TYPES.liquidations
                ? expectedCsType : `ccxt.pro.${cls}`;
            return `new ${cacheType}(${args.join(', ')})`;
        }
        if (cls === 'Precise') {
            const args = expr.args.map((a) => this.printExpr(a));
            return `new Precise(${args.join(', ')})`;
        }
        if (CCXT_ERROR_CLASSES.has(cls)) {
            const args = expr.args.map((a) => this.coerceExpr(a, 'string'));
            return `new ${cls}(${args.join(', ')})`;
        }
        if (expr.targetExpr !== undefined) {
            const target = this.printExpr(expr.targetExpr);
            const args = expr.args.map((a) => this.printExpr(a));
            return `((Exception)Activator.CreateInstance((Type)${target}, new object[] { ${args.join(', ')} }))`;
        }
        const args = expr.args.map((a) => this.printExpr(a));
        return `new ${cls}(${args.join(', ')})`;
    }

    // -----------------------------------------------------------------------
    // Expression C# type inference & coercion helpers
    // -----------------------------------------------------------------------

    // Only claim the static type emitted by the WS bridge or printMethodCall here.
    // Object-valued lookups and awaited payloads are narrowed at the local instead.
    private wsExprType(expr: IRExpr): string | undefined {
        if (!this.isWs && !this.isPrediction) return undefined;
        if (expr.kind === 'awaitExpr') {
            // Future.GetAwaiter() returns TaskAwaiter<object>, not Future or a TS Dict.
            return this.inferExprCsType(expr.expr) === 'ccxt.BaseExchange.Future' ? 'object' : undefined;
        }
        if (expr.kind === 'propGet' && expr.prop === 'cache' && this.inferExprCsType(expr.target) === 'ccxt.pro.IOrderBook') {
            return 'IList<object>';
        }
        if (expr.kind !== 'methodCall') return undefined;
        const m = expr.method;
        if (expr.receiver.kind !== 'thisRef') {
            if ((m === 'future' || m === 'reusableFuture' || m === 'getFuture') && this.inferExprCsType(expr.receiver) === 'WebSocketClient') {
                return 'ccxt.BaseExchange.Future';
            }
            if (m === 'getLimit' && this.inferExprCsType(expr.receiver) === 'object') return 'Int64?';
            return undefined;
        }
        if (m === 'watch' || m === 'watchMultiple') return 'Task<object>';
        if (m === 'getOrderBook' || m === 'safeOrderBook') return 'ccxt.pro.IOrderBook';
        if (m !== 'safeValue' || expr.args.length < 2) return undefined;
        const source = expr.args[0];
        if (source.kind === 'propGet' && source.target.kind === 'thisRef' && source.prop === 'orderbooks') {
            if (expr.args.length === 2 || (expr.args.length === 3 && this.inferExprCsType(expr.args[2]) === 'ccxt.pro.IOrderBook')) {
                return 'ccxt.pro.IOrderBook';
            }
        }
        // The typed safeValue<T> overload has no default-value parameter.
        if (expr.args.length !== 2) return undefined;
        if (source.kind === 'propGet') {
            if (source.prop === 'futures' && this.inferExprCsType(source.target) === 'WebSocketClient') return 'ccxt.BaseExchange.Future';
            if (source.target.kind !== 'thisRef') return undefined;
            if (source.prop === 'clients') return 'WebSocketClient';
            if (source.prop === 'positionsByType' || source.prop === 'trades') return 'ccxt.pro.ArrayCache';
            if (source.prop === 'liquidationsBySymbol') return THIS_FIELD_CS_TYPES.liquidations;
            const key = expr.args[1];
            if (source.prop === 'liquidations' && key.kind === 'varRef' && key.name === 'symbol') return THIS_FIELD_CS_TYPES.liquidations;
        }
        // The first OHLCV key selects the symbol's dictionary; only the second selects a cache.
        const rows = source.kind === 'dictGet' ? source.target
            : source.kind === 'methodCall' && source.receiver.kind === 'thisRef' && source.method === 'safeDict' ? source.args[0] : undefined;
        if (rows?.kind === 'propGet' && rows.target.kind === 'thisRef' && rows.prop === 'ohlcvs') return 'ccxt.pro.ArrayCacheByTimestamp';
        return undefined;
    }

    private wsLocalType(name: string, init: IRExpr): string | undefined {
        if (!this.isWs && !this.isPrediction) return undefined;
        if (init.kind === 'dictGet') {
            const source = init.target;
            if (source.kind === 'propGet') {
                if (source.prop === 'futures' && this.inferExprCsType(source.target) === 'WebSocketClient') return 'ccxt.BaseExchange.Future';
                if (source.target.kind !== 'thisRef') return undefined;
                if (source.prop === 'orderbooks') return 'ccxt.pro.IOrderBook';
                if (source.prop === 'trades') return 'ccxt.pro.ArrayCache';
            }
            if (source.kind === 'dictGet' && source.target.kind === 'propGet' && source.target.target.kind === 'thisRef' && source.target.prop === 'ohlcvs') {
                return 'ccxt.pro.ArrayCacheByTimestamp';
            }
        }
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method === 'safeValue') {
            const source = init.args[0];
            // Some venues cache a reusable authentication Future in subscriptions.
            // Other subscription entries are plain records or boolean sentinels.
            if (source?.kind === 'propGet' && source.prop === 'subscriptions' && this.inferExprCsType(source.target) === 'WebSocketClient') {
                const flow = this.localFlow(name);
                if (flow?.writes.length && flow.writes.every(v => this.wsExprType(v) === 'ccxt.BaseExchange.Future')) return 'ccxt.BaseExchange.Future';
            }
            // The negotiation URL table holds spawn() futures, not Task<string>.
            if (name === 'future' && source?.kind === 'varRef' && source.name === 'urls') return 'ccxt.BaseExchange.Future';
            if (name === 'liquidations' && source?.kind === 'varRef' && source.name === 'caches') return THIS_FIELD_CS_TYPES.liquidations;
        }
        if (init.kind === 'awaitExpr') {
            const call = init.expr;
            const result = this.inferExprCsType(call);
            const future = result === 'ccxt.BaseExchange.Future';
            const watch = result === 'Task<object>' && call.kind === 'methodCall' && call.receiver.kind === 'thisRef'
                && (call.method.startsWith('watch') || call.method.startsWith('subscribe'));
            if (future || watch) {
                if (name === 'orderbook' || name === 'orderBook') return 'ccxt.pro.IOrderBook';
                // REST-over-WS calls also use watch(), but resolve plain lists rather than caches.
                const method = this.currentMethod?.name;
                if (name === 'ohlcv' && (future || method === 'watchOHLCV')) return 'ccxt.pro.ArrayCacheByTimestamp';
                if (name === 'orders' && (future || method === 'watchOrders' || method === 'watchOrdersForSymbols')) return 'ccxt.pro.ArrayCache';
                if (name === 'trades' && (future || method === 'watchTrades' || method === 'watchTradesForSymbols'
                    || method === 'watchMyTrades' || method === 'watchMyTradesForSymbols')) return 'ccxt.pro.ArrayCache';
                if (name === 'liquidations' && method === 'watchLiquidations') return THIS_FIELD_CS_TYPES.liquidations;
            }
            return future ? 'object' : undefined;
        }
        return this.wsExprType(init);
    }

    private inferExprCsType(expr: IRExpr): string {
        const wsType = this.wsExprType(expr);
        if (wsType !== undefined) return wsType;
        switch (expr.kind) {
        case 'strLit':
        case 'strConcat':
        case 'strSlice':
        case 'strGet':
        case 'arrJoin':
        case 'strReplace':
        case 'strReplaceAll':
        case 'strTrim':
        case 'strToLower':
        case 'strToUpper':
        case 'strPadStart':
        case 'strPadEnd':
        case 'toString':
        case 'jsonStringify':
            return 'string';
        case 'intLit':
            return (expr.value > 2147483647 || expr.value < -2147483648) ? 'Int64' : 'int';
        case 'floatLit':
        case 'parseFloat':
            return 'double';
        case 'boolLit':
        case 'strIncludes':
        case 'arrIncludes':
        case 'dictHasKey':
        case 'strStartsWith':
        case 'strEndsWith':
        case 'dictDelete':
        case 'numberIsInteger':
        case 'typeCheck':
        case 'compare':
        case 'logical':
        case 'truthy':
            return 'bool';
        case 'nullLit':
            return 'null';
        case 'strLen':
        case 'arrLen':
        case 'dictLen':
        case 'bytesLen':
        case 'strIndexOf':
        case 'arrIndexOf':
            return 'int';
        case 'parseInt':
        case 'dateNow':
            return 'Int64';
        case 'bytesSlice':
            return 'byte[]';
        case 'arrayLit':
        case 'strSplit':
        case 'arrConcat':
        case 'dictKeys':
        case 'dictValues':
            return 'List<object>';
        case 'arrSlice':
            return 'IList<object>';
        case 'dictLit':
            return 'Dictionary<string, object>';
        case 'varRef': {
            if (expr.isErrorClass || CCXT_ERROR_CLASSES.has(expr.name)) {
                return 'Type';
            }
            if (PRECISION_CONSTANTS.has(expr.name)) {
                return 'int';
            }
            const csName = csharpIdent(expr.name);
            const fromScope = this.lookupVar(this.paramShadowMap.get(csName) ?? csName);
            if (fromScope !== undefined) {
                return fromScope;
            }
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'thisRef':
            return this.className || 'Exchange';
        case 'propGet': {
            if (expr.target.kind === 'thisRef') {
                if (expr.isMethodRef) return 'Delegate';
                return THIS_FIELD_CS_TYPES[expr.prop] ?? this.irType(expr.type, { nullableValue: true });
            }
            const tgtT = this.inferExprCsType(expr.target);
            if (tgtT === 'WebSocketClient') {
                if (expr.prop === 'subscriptions' || expr.prop === 'futures') return 'IDictionary<string, object>';
                if (expr.prop === 'url') return 'string';
                return 'object';
            }
            if (tgtT === 'Precise') {
                if (expr.prop === 'decimals') return 'Int64';
                return 'object';
            }
            if (tgtT === 'Exception' && expr.prop === 'message') return 'string';
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'propSet':
            return this.inferExprCsType(expr.value);
        case 'numAdd': {
            const lt = this.inferExprCsType(expr.left);
            const rt = this.inferExprCsType(expr.right);
            return (lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?') ? 'double' : 'Int64';
        }
        case 'arith': {
            if (expr.op === 'pow' || expr.op === 'div') return 'double';
            const lt = this.inferExprCsType(expr.left);
            const rt = expr.right ? this.inferExprCsType(expr.right) : 'Int64';
            return (lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?') ? 'double' : 'Int64';
        }
        case 'update':
            return this.inferExprCsType(expr.operand);
        case 'mathUnary':
            return 'double';
        case 'mathBinary': {
            if (expr.op === 'pow') return 'double';
            const lt = this.inferExprCsType(expr.left);
            const rt = this.inferExprCsType(expr.right);
            return (lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?') ? 'double' : 'Int64';
        }
        case 'dictGet': {
            const tgtT = this.inferExprCsType(expr.target);
            if (tgtT === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>') return 'Dictionary<string, List<ccxt.OHLCV>>';
            if (tgtT === 'Dictionary<string, List<ccxt.OHLCV>>') return 'List<ccxt.OHLCV>';
            if (tgtT === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
            if (tgtT === 'IDictionary<string, List<object>>') return 'List<object>';
            if (tgtT === 'IDictionary<string, ccxt.pro.IOrderBook>') return 'ccxt.pro.IOrderBook';
            if (tgtT === 'IDictionary<string, ccxt.pro.ArrayCache>') return 'ccxt.pro.ArrayCache';
            if (tgtT === 'IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>') return 'ccxt.pro.ArrayCache<ccxt.Liquidation>';
            if (tgtT === 'IDictionary<string, WebSocketClient>') return 'WebSocketClient';
            return 'object';
        }
        case 'arrGet': {
            const tgtT = this.inferExprCsType(expr.target);
            if (tgtT === 'byte[]') return 'int';
            const index = this.extractConstInt(expr.index);
            if (index !== null && tgtT.startsWith('(')) return this.parseCsTupleType(tgtT)?.[index] ?? 'object';
            if (tgtT === THIS_FIELD_CS_TYPES.liquidations) return 'ccxt.Liquidation';
            const elemStruct = isStructListCsType(tgtT);
            if (elemStruct !== null) return elemStruct;
            return 'object';
        }
        case 'dictSet':
        case 'arrSet':
            return this.inferExprCsType(expr.value);
        case 'arrPush':
        case 'arrReverse':
            return 'void';
        case 'arrPop':
        case 'arrShift':
        case 'jsonParse':
        case 'dynamicCall':
            return 'object';
        case 'promiseAll':
            return 'Task<IList<object>>';
        case 'nullishCoalesce': {
            const lt = this.inferExprCsType(expr.left);
            const rt = this.inferExprCsType(expr.right);
            return lt === 'null' ? rt : lt;
        }
        case 'methodCall': {
            if (expr.receiver.kind === 'thisRef') {
                if (this.currentMethod?.name === 'safeDeterministicCall' && this.currentMethodReturnCs === 'Task<List<T>>') {
                    if ((expr.method === 'fetchOHLCV' && expr.args.length === 5 && this.lookupVar('methodTimeframeEndpoint') !== undefined)
                        || ((expr.method === 'fetchFundingRateHistory' || expr.method === 'fetchTrades') && expr.args.length === 4 && this.lookupVar('methodEndpoint') !== undefined)) {
                        return 'Task<List<T>>';
                    }
                }
                // Overloaded helpers must be resolved from the argument types,
                // not the first declaration in Exchange.Generic.cs.
                const typedRead = this.typedRead(expr);
                if (typedRead) return typedRead.type;
                const wrapper = this.wrapperRead(expr);
                if (wrapper) return wrapper.valType;
                if (expr.method === 'toArray' && expr.args[0]) {
                    const list = this.inferExprCsType(expr.args[0]);
                    if (list === 'List<ccxt.TransferEntry>' || list === 'List<ccxt.LedgerEntry>') return list;
                }
                if (expr.method === 'arraySlice' && expr.args.length === 3 && this.inferExprCsType(expr.args[0]) === 'byte[]') return 'byte[]';
                if (expr.method === 'convertToBigInt') return 'System.Numerics.BigInteger';
                if (expr.method === 'sort') return 'List<string>';
                if (expr.method === 'filterOutByArray' && expr.args.length === 3) return 'Dictionary<string, object>';
                if (expr.method === 'arrayConcat' && expr.args.length === 2) {
                    const [left, right] = expr.args.map(a => this.inferExprCsType(a));
                    if (left === right && isStructListCsType(left)) return left;
                    return 'List<object>';
                }
                if (expr.method === 'sum') {
                    if (expr.args.length === 2) {
                        const [a, b] = expr.args.map(arg => this.inferExprCsType(arg));
                        if ([a, b].every(t => t === 'Int64' || t === 'Int64?' || t === 'int')) return 'Int64';
                        if ((a === 'double' || a === 'Int64' || a === 'int') && this.isNumericCsType(b)) return 'double';
                    }
                    return 'object';
                }
                if (expr.method === 'parseToInt' && expr.args.length >= 1) {
                    const a0 = this.inferExprCsType(expr.args[0]);
                    if (a0 === 'Int64' || a0 === 'int' || a0 === 'double') {
                        return 'Int64';
                    }
                    return 'Int64?';
                }
                if (expr.method === 'toArray' && expr.args.length >= 1) {
                    return 'IList<object>';
                }
                if (expr.method === 'parseJson') {
                    return 'object';
                }
                if ((expr.method === 'fetchPaginatedCallDynamic' || expr.method === 'fetchPaginatedCallDeterministic' || expr.method === 'fetchPaginatedCallCursor' || expr.method === 'fetchPaginatedCallIncremental')
                    && expr.args.length >= 1 && expr.args[0].kind === 'strLit') {
                    const targetMethod = expr.args[0].value;
                    const targetOwn = this.classMethodSignatures.get(targetMethod);
                    if (targetOwn !== undefined) return targetOwn.returnCs;
                    const targetContract = this.selectBaseContract(targetMethod);
                    if (targetContract !== undefined) return targetContract.returnType;
                }
                if (expr.method === 'fetchWebEndpoint') return this.webEndpointContract(expr).result;
                if (expr.method === 'omit' && expr.args.length) {
                    // omit(object, ...) can pass an IList through unchanged.
                    const src = this.inferExprCsType(expr.args[0]);
                    return isDictCsType(src) || (isStructCsType(src) && BASE_FROM_HELPERS[src]) ? 'Dictionary<string, object>' : 'object';
                }
                const collection = this.collectionCallContract(expr);
                if (collection) return collection.result;
                const ownSig = this.classMethodSignatures.get(expr.method);
                if (ownSig !== undefined) return ownSig.returnCs;
                const baseContract = this.selectBaseContract(expr.method);
                if (baseContract !== undefined) return baseContract.returnType;
                const baseRet = BASE_METHOD_CS_RETURN[expr.method];
                if (baseRet !== undefined) {
                    return expr.calleeSig?.isAsync ? `Task<${baseRet}>` : baseRet;
                }
                const loadedBaseRet = this.getBaseReturns().get(expr.method);
                if (loadedBaseRet !== undefined) {
                    return loadedBaseRet;
                }
                if (expr.isImplicitApi) {
                    return this.implicitApiReturns.get(expr.method) ?? 'Task<object>';
                }


            }
            const recvT = this.inferExprCsType(expr.receiver);
            if (expr.method === 'limit' && recvT === 'ccxt.pro.IOrderBook') return 'ccxt.pro.IOrderBook';
            if (expr.method === 'getLimit' && recvT.includes('ArrayCache')) return 'Int64?';
            if (expr.method === 'reduce' && recvT === 'Precise') return 'Precise';
            if (expr.method === 'toString' && recvT === 'Precise') return 'string';
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'superCall': {
            const baseContract = this.selectBaseContract(expr.method);
            if (baseContract !== undefined) return baseContract.returnType;
            return BASE_METHOD_CS_RETURN[expr.method] ?? this.getBaseReturns().get(expr.method) ?? this.irType(expr.type, { nullableValue: true });
        }
        case 'staticCall': {
            if (expr.className === 'Precise') {
                return /^(?:stringEq|stringEquals|stringGt|stringGe|stringLt|stringLe)$/.test(expr.method) ? 'bool' : 'string';
            }
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'funcCall':
            return this.irType(expr.type, { nullableValue: true });
        case 'newExpr': {
            const cls = this.restImports.get(expr.className) ?? expr.className;
            if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheByOutcomeById' || cls === 'ArrayCacheBySymbolBySide') {
                return `ccxt.pro.${cls}`;
            }
            if (cls === 'Precise' || this.restImports.has(expr.className)) return cls;
            if (CCXT_ERROR_CLASSES.has(cls)) return cls;
            return 'object';
        }
        case 'awaitExpr': {
            const inner = this.inferExprCsType(expr.expr);
            return unwrapTaskType(inner);
        }
        case 'ternary': {
            const tt = this.inferExprCsType(expr.thenExpr);
            const et = this.inferExprCsType(expr.elseExpr);
            return this.commonTernaryType(tt, et);
        }
        case 'cast': {
            const srcT = this.inferExprCsType(expr.expr);
            if (expr.targetType.kind === 'array') {
                const elem = unwrapNullable(expr.targetType.elem);
                if (elem.kind === 'struct' && (srcT === `List<ccxt.${elem.name}>` || srcT === `List<${elem.name}>`)) {
                    return srcT;
                }
                if (elem.kind !== 'struct' && (srcT === 'List<object>' || srcT === 'IList<object>')) {
                    return srcT;
                }
                if (elem.kind !== 'struct' && srcT === 'object') {
                    return 'IList<object>';
                }
            }
            if (expr.targetType.kind === 'struct' && (srcT === `ccxt.${expr.targetType.name}` || srcT === expr.targetType.name)) {
                return srcT;
            }
            if (expr.targetType.kind === 'struct' && isDictCsType(srcT) && this.irType(expr.targetType, { nullableValue: true }) === 'IDictionary<string, object>') {
                return srcT;
            }
            if (expr.targetType.kind === 'dict' && isDictCsType(srcT)) {
                return srcT;
            }
            if (expr.targetType.kind === 'dict' && srcT.startsWith('Dictionary<string, ccxt.')) return srcT;
            return this.irType(expr.targetType, { nullableValue: true });
        }
        case 'paren':
            return this.inferExprCsType(expr.expr);
        case 'lambda':
            return 'Delegate';
        default:
            return assertNever(expr, 'inferExprCsType');
        }
    }

    // Collect evidence once, and only for methods containing an erased local.
    // Do not mix sibling block declarations that happen to have the same name.
    private localFlow(name: string): LocalFlow | undefined {
        if (!this.localUses) {
            const locals = new Map<string, LocalFlow>();
            const get = (n: string): LocalFlow => {
                let flow = locals.get(n);
                if (!flow) {
                    flow = { reads: [], writes: [], slots: [], declarations: 0 };
                    locals.set(n, flow);
                }
                return flow;
            };
            const visit = (value: unknown, parent?: IRExpr | IRStmt): void => {
                if (!value || typeof value !== 'object') return;
                if (Array.isArray(value)) {
                    for (const item of value) visit(item, parent);
                    return;
                }
                const node = value as IRExpr | IRStmt;
                if (node.kind === 'varDecl') get(node.name).declarations++;
                if (node.kind === 'arrayDestructure') {
                    node.targets.forEach((slot, index) => {
                        if (slot) get(slot.name).slots.push({ expr: node.init, index });
                    });
                }
                if (node.kind === 'varRef' && parent) {
                    const flow = get(node.name);
                    if (parent.kind === 'assign' && parent.target === node) flow.writes.push(parent.value);
                    else flow.reads.push({ ref: node, parent });
                    return;
                }
                for (const [k, child] of Object.entries(value)) {
                    if (k === 'span' || k === 'comments' || k === 'calleeSig' || k.endsWith('Type') || k === 'type') continue;
                    visit(child, node);
                }
            };
            visit(this.currentMethod?.body);
            this.localUses = locals;
        }
        const flow = this.localUses.get(name);
        return flow && flow.declarations <= 1 ? flow : undefined;
    }

    private slotType(expr: IRExpr, index: number, name: string): string | undefined {
        const tuple = this.parseCsTupleType(this.inferExprCsType(expr));
        if (tuple) return tuple[index];
        // Every OHLCV-for-symbols subscription resolves a [symbol, timeframe, cache] row.
        if (this.currentMethod?.name === 'watchOHLCVForSymbols' && this.isWs) {
            if (index < 2 && /(?:symbol|timeframe)$/i.test(name)) return 'string';
            if (index === 2 && /^(?:stored|candles|stockCandles)$/.test(name)) return 'ccxt.pro.ArrayCacheByTimestamp';
        }
        const call = expr.kind === 'awaitExpr' ? expr.expr : expr;
        if (call.kind !== 'methodCall') return undefined;
        if (call.method.startsWith('handle') && call.method.endsWith('AndParams') && name.startsWith('params') && index > 0) {
            return 'IDictionary<string, object>';
        }
        if (this.className === 'lighter' && (call.method.startsWith('lighterSign') || call.method.startsWith('signAnd'))) {
            if (index === 0 && name === 'txType') return 'byte';
            if (index === 1 && name === 'txInfo') return 'string';
        }
        return undefined;
    }

    private seedType(name: string, declared: string): string {
        const flow = this.localFlow(name);
        if (!flow) return declared;
        const types = flow.writes.filter(v => v.kind !== 'nullLit').map(v => this.wsLocalType(name, v) ?? this.inferExprCsType(v));
        for (const { expr, index } of flow.slots) types.push(this.slotType(expr, index, name) ?? 'object');
        // A parsed REST snapshot is not the mutable book stored in this.orderbooks.
        if (declared === 'ccxt.pro.IOrderBook' && types.includes('ccxt.OrderBook')) return 'Dictionary<string, object>';
        if (types.length && types.every(t => t === 'byte')) return 'byte?';
        if (types.length && types.every(t => t === 'string') && flow.slots.length) return 'string';
        if (declared !== 'object') return declared;
        if (name.startsWith('params') && flow.slots.length && flow.slots.every(s => s.index > 0)
            && types.every(t => t === 'object' || isDictCsType(t))) return 'IDictionary<string, object>';
        const joined = types.reduce((a, b) => this.commonTernaryType(a, b), 'null');
        if (joined !== 'null' && joined !== 'object') {
            if (isStructCsType(joined)) return BASE_FROM_HELPERS[joined] ? 'IDictionary<string, object>' : declared;
            return joined;
        }
        if (types.length && !types.every(t => t === 'object')) return declared;
        return this.useType(name, flow) ?? declared;
    }

    // A TS any may be a genuine union. Preserve the box on conflicting evidence,
    // especially for polymorphic endpoints tested with Array.isArray.
    private useType(name: string, flow: LocalFlow): string | undefined {
        const hints = new Set<string>();
        const dict = 'IDictionary<string, object>';
        const list = 'IList<object>';
        for (const { ref, parent: p } of flow.reads) {
            if (p.kind === 'typeCheck' && p.check !== 'isNull') return undefined;
            // A safe reader tolerates boolean acknowledgements as well as payloads.
            if (p.kind === 'compare' && (p.left.kind === 'boolLit' || p.right.kind === 'boolLit')) return undefined;
            if (p.kind === 'dynamicCall' && p.callee === ref) hints.add('Delegate');
            if (p.kind === 'cast' && p.expr === ref) {
                const t = this.irType(p.targetType, { nullableValue: true, asParam: true });
                if (t === dict || t === list || t === 'string' || t.startsWith('ccxt.pro.')) hints.add(t);
            }
            if ('target' in p && p.target === ref) {
                if (p.kind.startsWith('arr')) hints.add(list);
                if (p.kind.startsWith('dict')) hints.add(dict);
                if (p.kind.startsWith('str')) hints.add('string');
            }
            if (p.kind === 'methodCall') {
                if (p.receiver === ref && (p.method === 'store' || p.method === 'storeArray')) hints.add('ccxt.pro.IOrderBookSide');
                if (p.receiver === ref && p.method === 'getLimit') hints.add('ccxt.pro.BaseCache');
                if (p.args[0] !== ref || p.receiver.kind !== 'thisRef') continue;
                if (/^safe(?:String|Integer|Number|Bool|Dict|List|Value|Timestamp|Float)/.test(p.method)) {
                    if (p.args[1]?.kind === 'strLit') hints.add(dict);
                    if (p.args[1]?.kind === 'intLit') hints.add(list);
                }
                if (['watch', 'watchMultiple', 'unWatch', 'client', 'clientForUrl'].includes(p.method)) hints.add('string');
                if (['filterBySinceLimit', 'filterBySymbolSinceLimit', 'filterBySymbolsSinceLimit', 'filterByValueSinceLimit'].includes(p.method)) hints.add(list);
            }
        }
        if (hints.has('ccxt.pro.BaseCache')) hints.delete(list);
        if (hints.size === 1) return hints.values().next().value;
        if (hints.size === 0 && (this.isWs || this.isPrediction) && name === 'url') return 'string';
        return undefined;
    }

    private erasedLocalType(name: string, init: IRExpr): string | undefined {
        const flow = this.localFlow(name);
        if (!flow) return undefined;
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef') {
            if (init.method === 'handleOption' && init.args[2]) {
                const fallback = this.inferExprCsType(init.args[2]);
                if (init.args[2].kind === 'arrayLit') return 'IList<object>';
                if (fallback === 'bool' || fallback === 'string') return fallback;
                if (fallback === 'int' || fallback === 'Int64') return 'Int64?';
            }
            if (init.method === 'filterByArray' && init.args[3]?.kind === 'boolLit') {
                return init.args[3].value ? 'IDictionary<string, object>' : 'IList<object>';
            }
            if (init.method === 'sum' && init.args.every(arg => this.isNumericCsType(this.inferExprCsType(arg)))) return 'double';
        }
        if (init.kind === 'awaitExpr' && init.expr.kind === 'methodCall') {
            const call = init.expr;
            const method = this.currentMethod?.name ?? '';
            if (this.isPrediction && call.method === 'ethRpc' && ['ensureErc20Allowance', 'fetchBalance', 'fetchErc20Name', 'approve'].includes(method)) return 'string';
            if (this.isWs && call.method === 'watchRequest' && ['fetchWithdrawalsWs', 'fetchDepositsWs'].includes(method)) return 'IList<object>';
            if (this.isWs && call.method === 'requestPrivate' && this.className === 'gate' && name === 'rawOrder') return 'IDictionary<string, object>';
            if (this.isWs && call.method === 'requestWs' && this.className === 'coinbaseinternational') {
                if (method === 'fetchOpenOrdersWs') return 'IList<object>';
                if (method === 'cancelOrderWs' || method === 'fetchOrderWs') return 'IDictionary<string, object>';
            }
            if (this.isWs && call.method === 'watch' && this.className === 'cex' && method.endsWith('OrderWs')) return 'IList<object>';
            // publicPostInfo multiplexes unrelated endpoint shapes via the request's
            // type field. Only narrow callers which fix the operation unconditionally.
            if (this.className === 'hyperliquid' && call.method === 'publicPostInfo') {
                if (['fetchLeverage', 'fetchTicker', 'fetchTickers', 'fetchOrder'].includes(method)) return 'IDictionary<string, object>';
                if (['fetchHip3Markets', 'fetchFundingRates', 'fetchOHLCV', 'fetchTrades', 'fetchFundingRateHistory',
                    'fetchOpenOrders', 'fetchOrders', 'fetchMyTrades', 'fetchMyLiquidations', 'fetchLedger', 'fetchDeposits',
                    'fetchWithdrawals', 'fetchFundingHistory', 'fetchApprovedBuilders', 'fetchStakingDelegations',
                    'fetchStakingHistory', 'fetchStakingRewards', 'fetchAccounts', 'fetchCrossBorrowRates'].includes(method)) return 'IList<object>';
            }
            if (this.isWs && call.receiver.kind === 'thisRef' && /^(?:watch|subscribe)/.test(call.method)) {
                // watchPositions handlers resolve lists or ArrayCache (also IList<object>).
                // Symbol-specific channels can instead resolve a single position.
                if (method === 'watchPositions' && (name === 'positions' || name === 'newPositions')) {
                    if (this.className === 'blofin' || this.className === 'hashkey') return 'IDictionary<string, object>';
                    if (!['aster', 'modetrade', 'woo', 'woofipro'].includes(this.className)) return 'IList<object>';
                }
                if (call.method === 'watchPublic' && ['modetrade', 'woo', 'woofipro'].includes(this.className)
                    && (method === 'watchTickers' || method === 'watchBidsAsks')) return 'IList<object>';
                if (call.method === 'watchMultiTickerHelper' || (this.className === 'lighter' && name === 'rawMessage')) return 'IDictionary<string, object>';
                if ((name === 'ticker' || name === 'tickers' || name === 'newTickers') && ['watchTickers', 'watchBidsAsks', 'ibkrWatchMarketData', 'watchUtaTickers', 'watchMarkPrices', 'fetchTickerWs'].includes(method)) return 'IDictionary<string, object>';
            }
            if (this.className === 'lighter' && call.method === 'loadAccount') return 'LighterSigner.Signer';
            if (call.method === 'future' && name === 'snapshot' && this.currentMethod?.name === 'watchPositions') return 'ccxt.pro.ArrayCache';
        }
        if (this.isWs && name === 'url' && (init.kind === 'dictGet' || init.kind === 'ternary')) return 'string';
        if (flow.writes.length && !flow.writes.every(v => this.inferExprCsType(v) === 'object')) return undefined;
        if (flow.reads.length && !flow.writes.length && !flow.slots.length && flow.reads.every(({ parent }) =>
            (parent.kind === 'compare' && (parent.left.kind === 'nullLit' || parent.right.kind === 'nullLit'))
            || (parent.kind === 'typeCheck' && parent.check === 'isNull'))) {
            for (const { ref } of flow.reads) this.presenceReads.add(ref);
            return 'presence';
        }
        return this.useType(name, flow);
    }

    private chooseLocalVarType(varType: IRType, initCsType: string, isConst: boolean, rawTypeName?: string): string {
        // If initializer is a known concrete C# type (struct, List<struct>, WS cache, Precise, ConcurrentDictionary, byte[], tuple), preserve it
        if (this.parseCsTupleType(initCsType) || initCsType.startsWith('Dictionary<string, ccxt.') || initCsType === 'ccxt.BaseExchange.Future'
            || initCsType === 'List<string>' || initCsType === 'byte[]' || initCsType === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>'
            || initCsType === 'Dictionary<string, List<ccxt.OHLCV>>') return initCsType;
        if (initCsType === 'Precise' || initCsType === 'WebSocketClient' || initCsType.startsWith('ccxt.pro.') || initCsType === 'byte[]' || initCsType === 'Delegate') {
            return initCsType;
        }
        if (initCsType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            return 'System.Collections.Concurrent.ConcurrentDictionary<string, object>';
        }
        if (isStructCsType(initCsType) || isStructListCsType(initCsType) !== null) {
            return initCsType;
        }
        if (initCsType === 'IDictionary<string, IDictionary<string, object>>'
            || initCsType === 'IDictionary<string, List<object>>'
            || initCsType === 'IDictionary<string, ccxt.pro.IOrderBook>'
            || initCsType === 'IDictionary<string, ccxt.pro.ArrayCache>'
            || initCsType === 'IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>'
            || initCsType === 'IDictionary<string, WebSocketClient>') {
            return initCsType;
        }
        // Mutable `let` variables that may be assigned null or other numeric types: use nullable value type
        const fromIr = this.irType(varType, { nullableValue: !isConst || isNullableType(varType), rawTypeName });
        if (!isConst) {
            if (fromIr === 'Int64' && (initCsType === 'Int64?' || isNullableType(varType))) return 'Int64?';
            if (fromIr === 'double' && (initCsType === 'double?' || isNullableType(varType))) return 'double?';
            if (fromIr === 'bool' && (initCsType === 'bool?' || isNullableType(varType))) return 'bool?';
            if (fromIr === 'Dictionary<string, object>' && initCsType === 'IDictionary<string, object>') return 'IDictionary<string, object>';
            if (fromIr === 'List<object>' && initCsType === 'IList<object>') return 'IList<object>';
            return fromIr;
        }
        // Const locals: prefer concrete initCsType when it matches compatibly to avoid unnecessary casts
        if (initCsType === 'Dictionary<string, object>' || initCsType === 'IDictionary<string, object>') {
            return initCsType;
        }
        if (fromIr === 'Dictionary<string, object>' && initCsType === 'object') {
            return 'IDictionary<string, object>';
        }
        if (fromIr === 'List<object>' && initCsType === 'object') {
            return 'IList<object>';
        }
        if (initCsType === 'IList<object>' || initCsType === 'List<object>') {
            return initCsType;
        }
        if (initCsType === 'string' && fromIr === 'string') return 'string';
        if ((initCsType === 'Int64?' || initCsType === 'Int64' || initCsType === 'int') && (fromIr === 'Int64' || fromIr === 'Int64?')) {
            return (initCsType === 'Int64?' || fromIr === 'Int64?') ? 'Int64?' : 'Int64';
        }
        if ((initCsType === 'double?' || initCsType === 'double') && (fromIr === 'double' || fromIr === 'double?')) {
            return (initCsType === 'double?' || fromIr === 'double?') ? 'double?' : 'double';
        }
        if ((initCsType === 'bool?' || initCsType === 'bool') && (fromIr === 'bool' || fromIr === 'bool?')) {
            return (initCsType === 'bool?' || fromIr === 'bool?') ? 'bool?' : 'bool';
        }
        if (fromIr === 'object' && initCsType !== 'null' && initCsType !== 'void') {
            return initCsType;
        }
        return fromIr;
    }

    private parseCsTupleType(csType: string): string[] | null {
        if (!csType.startsWith('(') || !csType.endsWith(')')) return null;
        const inner = csType.slice(1, -1);
        const parts: string[] = [];
        let depth = 0;
        let cur = '';
        for (let i = 0; i < inner.length; i++) {
            const ch = inner[i];
            if (ch === '<' || ch === '(') depth++;
            else if (ch === '>' || ch === ')') depth--;
            else if (ch === ',' && depth === 0) {
                parts.push(cur.trim());
                cur = '';
                continue;
            }
            cur += ch;
        }
        if (cur.trim().length > 0) parts.push(cur.trim());
        return parts.length >= 2 ? parts : null;
    }

    private coerceExpr(expr: IRExpr, targetCsType: string, knownSrcType?: string): string {
        const srcType = knownSrcType ?? this.inferExprCsType(expr);
        // Handle null literal or null-narrowed expression directly
        if (expr.kind === 'nullLit' || expr.type.kind === 'null') {
            if (isValueCsType(targetCsType) || isStructCsType(targetCsType)) {
                return `default(${targetCsType})`;
            }
            return 'null';
        }
        // Both arms are already coerced to the contextual type by printExpr.
        // Coercing the result again would apply ?? to non-nullable numerics.
        if (expr.kind === 'ternary' && targetCsType !== 'object') return this.printExpr(expr, targetCsType);
        if (expr.kind === 'paren') return `(${this.coerceExpr(expr.expr, targetCsType)})`;
        if (expr.kind === 'cast' && expr.targetType.kind === 'array' && targetCsType === 'List<object>' && this.inferExprCsType(expr.expr) === 'List<object>') return this.printExpr(expr.expr);
        if (expr.kind === 'newExpr' && expr.className === 'ArrayCache' && targetCsType === THIS_FIELD_CS_TYPES.liquidations) {
            return this.printNewExpr(expr, targetCsType);
        }
        if (expr.kind === 'arrayLit') {
            if (targetCsType === 'IList<Int64>' || targetCsType === 'List<Int64>') {
                return `new List<Int64>() { ${expr.elements.map(el => this.coerceExpr(el.expr, 'Int64')).join(', ')} }`;
            }
            const tuple = this.parseCsTupleType(targetCsType);
            if (tuple && tuple.length === expr.elements.length) {
                return `(${expr.elements.map((el, i) => this.coerceExpr(el.expr, tuple[i])).join(', ')})`;
            }
            const structElem = isStructListCsType(targetCsType);
            if (structElem !== null) {
                if (expr.elements.length === 0) {
                    return `new List<${structElem}>()`;
                }
                const items = expr.elements.map((el) => this.coerceExpr(el.expr, structElem));
                return `new List<${structElem}>() { ${items.join(', ')} }`;
            }
            if (expr.elements.length === 0 && targetCsType.startsWith('List<') && targetCsType.endsWith('>')) {
                return `new ${targetCsType}()`;
            }
        }
        // Handle method group ref when target is Delegate or object
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.isMethodRef && (targetCsType === 'Delegate' || targetCsType === 'object')) {
            return this.printExpr(expr);
        }
        const raw = this.printExpr(expr, targetCsType);
        return this.coerceRaw(raw, srcType, targetCsType);
    }

    private coerceRaw(raw: string, srcType: string, targetCsType: string): string {
        const tgt = targetCsType.endsWith('?') && !isNullableValueCsType(targetCsType)
            ? targetCsType.slice(0, -1)
            : targetCsType;

        if (srcType === tgt || srcType === targetCsType || tgt === 'object') {
            return raw;
        }
        if (srcType === 'null') {
            return (isValueCsType(tgt) || isStructCsType(tgt)) ? `default(${tgt})` : 'null';
        }

        // Typed core struct / List<struct> conversions
        if (BASE_TO_HELPERS[tgt] !== undefined) {
            return `${BASE_TO_HELPERS[tgt]}(${raw})`;
        }
        if (tgt === 'List<ccxt.Liquidation>' && srcType === THIS_FIELD_CS_TYPES.liquidations) return raw;
        if (isStructCsType(tgt)) {
            const wrapper = WRAPPER_STRUCT_DICT_FIELD[tgt];
            if (wrapper && srcType === `Dictionary<string, ${wrapper.valType}>`) {
                return `new ${tgt} { ${wrapper.field} = ${raw} }`;
            }
            // limit() on a dynamic receiver also emits an IOrderBook call.
            // Snapshot the live book once before constructing the value type.
            if ((tgt === 'ccxt.OrderBook' || tgt === 'ccxt.PredictionOrderBook')
                && (srcType === 'ccxt.pro.IOrderBook' || raw.endsWith('.limit()'))) {
                const book = raw.startsWith('await ') ? `(${raw})` : raw;
                return `new ${tgt}(${book}.Copy())`;
            }
            // An erased `as any` on a fee literal still leaves a concrete dictionary.
            if (isDictCsType(srcType) || (tgt === 'ccxt.PredictionTradingFee' && raw.startsWith('new Dictionary<string, object>'))) {
                return `new ${tgt}(${raw})`;
            }
            const tmpS = this.nextTemp('_st');
            const payload = this.nextTemp('_payload');
            return `((${raw}) is object ${payload} ? (${payload} is ${tgt} ${tmpS} ? ${tmpS} : new ${tgt}(${payload})) : default(${tgt}))`;
        }
        const targetStructElem = isStructListCsType(tgt);
        if (targetStructElem !== null) {
            throw new Error(`C# ${this.className}.${this.currentMethod?.name}: ${srcType} -> ${tgt} requires statement-level list conversion`);
        }

        // Struct or List<Struct> -> Dict or List<object>
        if (isDictCsType(tgt) && isStructCsType(srcType)) {
            const fh = BASE_FROM_HELPERS[srcType];
            const dictExpr = fh ? `${fh}(${raw})` : `((Dictionary<string, object>)ccxt.BaseExchange.FromTyped(${raw}))`;
            if (tgt === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
                return `new System.Collections.Concurrent.ConcurrentDictionary<string, object>(${dictExpr})`;
            }
            return dictExpr;
        }
        if ((tgt === 'IList<object>' || tgt === 'List<object>') && isStructListCsType(srcType) !== null) {
            const fh = BASE_FROM_HELPERS[srcType];
            if (fh !== undefined) return `${fh}(${raw})`;
            return `(${raw}).Cast<object>().ToList()`;
        }

        // ConcurrentDictionary<string, object>
        if (tgt === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            const tmpO = this.nextTemp('_cdo');
            const tmpC = this.nextTemp('_cdc');
            const tmpD = this.nextTemp('_cdd');
            if (isDictCsType(srcType)) {
                return `((${raw}) is IDictionary<string, object> ${tmpD} ? (${tmpD} is System.Collections.Concurrent.ConcurrentDictionary<string, object> ${tmpC} ? ${tmpC} : new System.Collections.Concurrent.ConcurrentDictionary<string, object>(${tmpD})) : null)`;
            }
            return `((${raw}) is object ${tmpO} ? (${tmpO} is System.Collections.Concurrent.ConcurrentDictionary<string, object> ${tmpC} ? ${tmpC} : new System.Collections.Concurrent.ConcurrentDictionary<string, object>((IDictionary<string, object>)${tmpO})) : null)`;
        }

        if (tgt === 'IReadOnlyList<object>' && isDictCsType(srcType)) return `new List<object>((${raw}).Values)`;
        if ((tgt === 'List<object>' || tgt === 'IList<object>') && (srcType === 'List<Dictionary<string, object>>' || srcType === 'List<string>')) return `new List<object>(${raw})`;
        if (tgt === 'IList<ccxt.ADL>' && isListCsType(srcType)) return this.coerceRaw(raw, srcType, 'List<ccxt.ADL>');
        // Dictionary / IDictionary compatibility
        if (tgt === 'IDictionary<string, object>' && isDictCsType(srcType)) {
            return raw;
        }
        if (tgt === 'Dictionary<string, object>' && srcType === 'IDictionary<string, object>') {
            const tmpI = this.nextTemp('_id');
            const tmpD = this.nextTemp('_d');
            return `((${raw}) is IDictionary<string, object> ${tmpI} ? (${tmpI} is Dictionary<string, object> ${tmpD} ? ${tmpD} : new Dictionary<string, object>(${tmpI})) : null)`;
        }
        if (tgt === 'Dictionary<string, object>' && srcType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            const tmpC = this.nextTemp('_cd');
            return `((${raw}) is System.Collections.Concurrent.ConcurrentDictionary<string, object> ${tmpC} ? new Dictionary<string, object>(${tmpC}) : null)`;
        }
        if (isDictCsType(tgt)) {
            if (tgt === 'Dictionary<string, object>') {
                const tmpO = this.nextTemp('_do');
                const tmpD = this.nextTemp('_d');
                const tmpI = this.nextTemp('_id');
                return `((${raw}) is object ${tmpO} ? (${tmpO} is Dictionary<string, object> ${tmpD} ? ${tmpD} : (${tmpO} is IDictionary<string, object> ${tmpI} ? new Dictionary<string, object>(${tmpI}) : (Dictionary<string, object>)${tmpO})) : null)`;
            }
            return `((IDictionary<string, object>)${raw})`;
        }

        // List / IList compatibility
        if (tgt === 'IList<object>' && (srcType === 'List<object>' || srcType === 'IList<object>' || srcType.includes('ArrayCache'))) {
            return raw;
        }
        if (tgt === 'List<object>' && (srcType === 'IList<object>' || srcType.includes('ArrayCache'))) {
            const tmpI = this.nextTemp('_il');
            const tmpL = this.nextTemp('_l');
            return `((${raw}) is IList<object> ${tmpI} ? (${tmpI} is List<object> ${tmpL} ? ${tmpL} : new List<object>(${tmpI})) : null)`;
        }
        if (tgt === 'IList<object>' || tgt === 'List<object>') {
            if (tgt === 'List<object>') {
                const tmpO = this.nextTemp('_lo');
                const tmpL = this.nextTemp('_l');
                const tmpI = this.nextTemp('_il');
                return `((${raw}) is object ${tmpO} ? (${tmpO} is List<object> ${tmpL} ? ${tmpL} : (${tmpO} is IList<object> ${tmpI} ? new List<object>(${tmpI}) : (List<object>)${tmpO})) : null)`;
            }
            return `((${tgt})${raw})`;
        }

        // Numeric & bool coercions
        if (tgt === 'int') {
            if (srcType === 'Int64' || srcType === 'double') return `((int)${raw})`;
            if (srcType === 'Int64?') return `((int)(${raw} ?? 0L))`;
            if (srcType === 'double?') return `((int)(${raw} ?? 0.0))`;
            return `Convert.ToInt32(${raw})`;
        }
        if (tgt === 'Int64') {
            if (srcType === 'int') return raw;
            if (srcType === 'Int64?') return `(${raw} ?? 0L)`;
            if (srcType === 'double') return `((Int64)${raw})`;
            if (srcType === 'double?') return `((Int64)(${raw} ?? 0.0))`;
            return `Convert.ToInt64(${raw})`;
        }
        if (tgt === 'Int64?') {
            if (srcType === 'int' || srcType === 'Int64') return raw;
            if (srcType === 'double') return `((Int64)${raw})`;
            if (srcType === 'double?') return `((Int64?)${raw})`;
            return `this.parseToInt(${raw})`;
        }
        if (tgt === 'double') {
            if (srcType === 'int' || srcType === 'Int64') return `((double)${raw})`;
            if (srcType === 'Int64?') return `((double)(${raw} ?? 0L))`;
            if (srcType === 'double?') return `(${raw} ?? 0.0)`;
            return `Convert.ToDouble(${raw}, System.Globalization.CultureInfo.InvariantCulture)`;
        }
        if (tgt === 'double?') {
            if (srcType === 'int' || srcType === 'Int64' || srcType === 'double') return raw;
            if (srcType === 'Int64?') return `((double?)${raw})`;
            return `this.parseNumber(${raw})`;
        }
        if (tgt === 'bool') {
            if (srcType === 'bool?') return `(${raw} == true)`;
            return `Convert.ToBoolean(${raw})`;
        }
        if (tgt === 'bool?') {
            if (srcType === 'bool') return raw;
            if (isValueCsType(srcType)) return `(bool?)Convert.ToBoolean(${raw})`;
            if (srcType === 'Int64?') {
                const tmp = this.nextTemp('_bi');
                return `((${raw}) is Int64 ${tmp} ? (bool?)(${tmp} != 0L) : (bool?)null)`;
            }
            if (srcType === 'double?') {
                const tmp = this.nextTemp('_bd');
                return `((${raw}) is double ${tmp} ? (bool?)(${tmp} != 0.0 && !Double.IsNaN(${tmp})) : (bool?)null)`;
            }
            const tmpB = this.nextTemp('_bv');
            return `((${raw}) is object ${tmpB} ? (bool?)Convert.ToBoolean(${tmpB}) : (bool?)null)`;
        }
        if (tgt === 'string') {
            if (srcType === 'string') return raw;
            if (srcType === 'object') return `((string)${raw})`;
            return `Convert.ToString(${raw}, System.Globalization.CultureInfo.InvariantCulture)`;
        }
        if (tgt === 'byte[]') {
            return `((byte[])${raw})`;
        }

        // Class / interface casts (IOrderBook, ArrayCache, WebSocketClient, Delegate, etc.)
        return `((${tgt})${raw})`;
    }

    private printDictTarget(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        const code = this.printExpr(expr);
        if (isDictCsType(t) || t.startsWith('IDictionary<') || t === 'ccxt.pro.IOrderBook') {
            return code;
        }
        return `((IDictionary<string, object>)${code})`;
    }

    private printListTarget(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        const code = this.printExpr(expr);
        if (isListCsType(t) || t === 'List<Task<object>>' || t.includes('ArrayCache')) {
            return code;
        }
        return `((IList<object>)${code})`;
    }

    private inferDictValueCsType(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        if (t === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
        if (t === 'IDictionary<string, List<object>>') return 'List<object>';
        if (t === 'IDictionary<string, ccxt.pro.IOrderBook>') return 'ccxt.pro.IOrderBook';
        if (t === 'IDictionary<string, ccxt.pro.ArrayCache>') return 'ccxt.pro.ArrayCache';
        if (t === 'IDictionary<string, ccxt.pro.ArrayCache<ccxt.Liquidation>>') return 'ccxt.pro.ArrayCache<ccxt.Liquidation>';
        if (t === 'IDictionary<string, WebSocketClient>') return 'WebSocketClient';
        return 'object';
    }

    private isSimpleTarget(expr: IRExpr): boolean {
        return expr.kind === 'varRef' || expr.kind === 'thisRef' || (expr.kind === 'propGet' && expr.target.kind === 'thisRef');
    }

    private isNumericCsType(csType: string): boolean {
        return csType === 'int' || csType === 'Int64' || csType === 'Int64?' || csType === 'double' || csType === 'double?';
    }

    private commonTernaryType(a: string, b: string): string {
        if (a === b) return a;
        if (a === 'null') {
            if (b === 'Int64' || b === 'int') return 'Int64?';
            if (b === 'double') return 'double?';
            if (b === 'bool') return 'bool?';
            return b;
        }
        if (b === 'null') {
            if (a === 'Int64' || a === 'int') return 'Int64?';
            if (a === 'double') return 'double?';
            if (a === 'bool') return 'bool?';
            return a;
        }
        if (this.isNumericCsType(a) && this.isNumericCsType(b)) {
            const hasNull = isNullableValueCsType(a) || isNullableValueCsType(b);
            const hasDouble = a.startsWith('double') || b.startsWith('double');
            if (hasDouble) return hasNull ? 'double?' : 'double';
            return hasNull ? 'Int64?' : 'Int64';
        }
        if ((a === 'bool' || a === 'bool?') && (b === 'bool' || b === 'bool?')) {
            return (a === 'bool?' || b === 'bool?') ? 'bool?' : 'bool';
        }
        if (isDictCsType(a) && isDictCsType(b)) return 'IDictionary<string, object>';
        if (isListCsType(a) && isListCsType(b)) return 'IList<object>';
        return 'object';
    }
}
