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
import {
    forEachIRChild,
    someIRNode,
    walkIR,
    type IRNode,
} from '../walk.js';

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

export function csharpIdent(name: string): string {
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
    readonly structFields: Map<string, Map<string, { name: string; type: string }>>;
    readonly wrappers: Map<string, { field: string; valType: string }>;
    readonly exchangeVirtuals: Map<string, CSharpMethodContract[]>;
    readonly predictionVirtuals: Map<string, CSharpMethodContract[]>;
    readonly exchangeReturns: Map<string, string>;
    readonly predictionReturns: Map<string, string>;
}

function lcFirst(s: string): string {
    return s.length > 0 ? s[0].toLowerCase() + s.slice(1) : s;
}

export function splitCSharpParamList(paramStr: string): string[] {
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

const EXCHANGE_SUBCLASS_BASES: Record<string, string> = {
    dydx: 'DydxExchange',
    mexc: 'MexcExchange',
    paradex: 'StarknetExchange',
    extended: 'StarknetExchange',
    apex: 'ZklinkExchange',
};

const EXCHANGE_SUBCLASS_NAMES = new Set<string>(Object.values(EXCHANGE_SUBCLASS_BASES));

let cachedBaseContracts: LoadedBaseContracts | null = null;

export function invalidateBaseContracts(): void {
    cachedBaseContracts = null;
}

export function getBaseContracts(cwd: string, handWrittenOnly = false): LoadedBaseContracts {
    if (!handWrittenOnly && cachedBaseContracts !== null) return cachedBaseContracts;

    const baseExchangeVirtuals = new Map<string, CSharpMethodContract[]>();
    const exchangeOnlyVirtuals = new Map<string, CSharpMethodContract[]>();
    const predictionOnlyVirtuals = new Map<string, CSharpMethodContract[]>();
    const baseExchangeReturns = new Map<string, string>();
    const exchangeOnlyReturns = new Map<string, string>();
    const predictionOnlyReturns = new Map<string, string>();

    const exchangeSubclassesDir = path.resolve(cwd, 'cs/ccxt/base/exchanges');
    const exchangeSubclassFiles = fs.existsSync(exchangeSubclassesDir)
        ? fs.readdirSync(exchangeSubclassesDir)
            .filter((f) => f.endsWith('.cs'))
            .sort()
            .map((f) => `cs/ccxt/base/exchanges/${f}`)
        : [];

    const baseFiles = [
        'cs/ccxt/base/Exchange.cs',
        ...handWrittenOnly ? [] : ['cs/ccxt/base/Exchange.BaseMethods.cs', 'cs/ccxt/base/Exchange.TradingMethods.cs'],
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
        ...exchangeSubclassFiles,
        ...handWrittenOnly ? [] : ['cs/ccxt/base/PredictionExchange.cs'],
    ];

    const classRe = /^public\s+(?:partial\s+)?class\s+(\w+)/;
    const methodRe = /^\s+(?:public|internal)\s+((?:(?:async|virtual|override|new)\s+)*)(.+?)\s+(\w+)\s*(<[^>]+>)?\s*\(([^)]*)\)(?:\s*=>|\s*$)/;

    for (const rel of baseFiles) {
        const abs = path.resolve(cwd, rel);
        if (!fs.existsSync(abs)) continue;
        const src = fs.readFileSync(abs, 'utf8');
        let curClass = '';
        const lines = src.split('\n');
        for (let i = 0; i < lines.length; i++) {
            let line = lines[i];
            // Match only top-level class declarations so nested helper classes (e.g. DynamicInvoker inside BaseExchange) do not clobber curClass
            const cm = classRe.exec(line);
            if (cm) {
                curClass = cm[1];
                continue;
            }
            const isExchangeSubclass = EXCHANGE_SUBCLASS_NAMES.has(curClass);
            if (curClass !== 'BaseExchange' && curClass !== 'Exchange' && curClass !== 'PredictionExchange' && !isExchangeSubclass) {
                continue;
            }
            if (!/^\s+(?:public\s+|internal\s+\()/.test(line) || /\b(?:class|struct|interface|delegate|static|const)\b/.test(line)) {
                continue;
            }
            // Long generated base signatures put the parameters on continuation lines.
            if (line.endsWith('(')) {
                while (i + 1 < lines.length && !line.endsWith(')')) line += lines[++i].trim();
            }
            const m = methodRe.exec(line);
            if (!m) continue;
            const mods = m[1];
            const csName = m[3];
            // Venue-only prints can precede regeneration of the generated base file.
            const tuple = rel.endsWith('/Exchange.BaseMethods.cs') ? baseTupleReturn(csName) : undefined;
            const returnType = tuple ?? m[2].trim();
            const typeParams = m[4];
            const paramsRaw = m[5];
            if (returnType === curClass || csName === curClass) continue;
            const isAsync = mods.includes('async') || returnType === 'Task' || returnType.startsWith('Task<');
            const isVirtualOrOverride = /\b(?:virtual|override)\b/.test(mods);
            const key = lcFirst(csName);
            let retMap = baseExchangeReturns;
            if (curClass === 'PredictionExchange') {
                retMap = predictionOnlyReturns;
            } else if (curClass === 'Exchange' || isExchangeSubclass) {
                retMap = exchangeOnlyReturns;
            }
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
            let vMap = baseExchangeVirtuals;
            if (curClass === 'PredictionExchange') {
                vMap = predictionOnlyVirtuals;
            } else if (curClass === 'Exchange' || isExchangeSubclass) {
                vMap = exchangeOnlyVirtuals;
            }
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

    // The row declarations, not the TS annotations, determine the C# member
    // types. Only a string indexer backed by a matching map denotes a wrapper
    // (e.g. Balances.balances is the index, Balances.free is a separate field).
    const structFields: LoadedBaseContracts['structFields'] = new Map();
    const wrappers: LoadedBaseContracts['wrappers'] = new Map();
    const indexers = new Map<string, string>();
    for (const file of ['Exchange.Types.cs', 'PredictionTypes.cs']) {
        const abs = path.resolve(cwd, 'cs/ccxt/base', file);
        if (!fs.existsSync(abs)) continue;
        let owner = '';
        for (const line of fs.readFileSync(abs, 'utf8').split('\n')) {
            const decl = /^public\s+struct\s+(\w+)/.exec(line);
            if (decl) {
                owner = `ccxt.${decl[1]}`;
                structFields.set(owner, new Map());
            } else if (line.startsWith('}')) {
                owner = '';
            } else if (owner) {
                const field = /^\s+public\s+([\w.<>,? ]+?)\s+(@?\w+)\s*;/.exec(line);
                if (field) structFields.get(owner)!.set(field[2].replace(/^@/, ''), { name: field[2], type: field[1] });
                const index = /^\s+public\s+(.+?)\s+this\[string\s+\w+\]/.exec(line);
                if (index) indexers.set(owner, index[1]);
            }
        }
    }
    for (const [owner, fields] of structFields) {
        for (const field of fields.values()) {
            const isIndex = field.type === `Dictionary<string, ${indexers.get(owner)}>`;
            // Qualify nested row types too. Only reference annotations are
            // erased; Fee?, bool?, double?, etc. are actual Nullable<T> values.
            field.type = field.type.replace(/\b\w+\b/g, t => structFields.has(`ccxt.${t}`) ? `ccxt.${t}` : t)
                .replace(/^(string|.*>)\?$/, '$1');
            if (isIndex) wrappers.set(owner, { field: field.name, valType: field.type.slice('Dictionary<string, '.length, -1) });
        }
    }
    const contracts = { exchangeVirtuals, predictionVirtuals, exchangeReturns, predictionReturns, structFields, wrappers };
    if (!handWrittenOnly) cachedBaseContracts = contracts;
    return contracts;
}

// ---------------------------------------------------------------------------
// Base helper return types & typed-core conversion helpers
// ---------------------------------------------------------------------------

// These helpers also run on list-shaped request bodies in fetch2.
const bodyPairs = new Map([
    ['handleParamString', 'string?'], ['handleOptionAndParams', 'object'],
    ['handleOptionIntegerAndParams', 'Int64?'], ['handleOptionIntegerAndParams2', 'Int64?'],
]);

export function dictionaryPair(name: string): string | undefined {
    const first = bodyPairs.get(name);
    if (first) return `(${first}, IDictionary<string, object>)`;
}

export function baseTupleReturn(name: string): string | undefined {
    const first = bodyPairs.get(name);
    if (first) return `(${first}, object)`;
    const dict = 'IDictionary<string, object>';
    switch (name) {
        case 'handleMarketTypeAndParams': case 'handleSubTypeAndParams': case 'handleParamString2':
        case 'handleOptionStringAndParams': case 'handleOptionStringAndParams2': case 'handleNetworkCodeAndParams':
        case 'handleMarginModeAndParams': case 'handleTriggerDirectionAndParams': return `(string?, ${dict})`;
        case 'handleOptionBoolAndParams': case 'handleOptionBoolAndParams2': case 'handleParamBool':
        case 'handleParamBool2': case 'handleTriggerAndParams': case 'isTriggerOrder': return `(bool?, ${dict})`;
        case 'handlePostOnly': return `(bool, ${dict})`;
        case 'handleParamInteger': case 'handleParamInteger2': case 'handleMaxEntriesPerRequestAndParams': return `(Int64?, ${dict})`;
        case 'handleUntilOption': return `(${dict}, ${dict})`;
        case 'handleOptionAndParams2': return `(object, ${dict})`;
        case 'handleTriggerPricesAndParams': return `(string?, string?, string?, ${dict})`;
        case 'parsedFeeAndFees': return `(${dict}, List<object>)`;
    }
}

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
    handleParamDict: 'List<object>',
    handleDirectionAndParams: 'List<object>',
    handleTimeInForce: 'string',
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


// BaseExchange.From* helpers that exist in cs/ccxt/base/Exchange.TypedCores.cs
const BASE_FROM_HELPERS: Record<string, string> = {
    'List<ccxt.Account>': 'ccxt.BaseExchange.FromAccountList',
    'ccxt.Balances': 'ccxt.BaseExchange.FromBalances',
    'ccxt.Currencies': 'ccxt.BaseExchange.FromCurrencies',
    'ccxt.Fee?': 'ccxt.BaseExchange.FromFee',
    'List<ccxt.FundingRateHistory>': 'ccxt.BaseExchange.FromFundingRateHistoryList',
    'ccxt.MarginModification': 'ccxt.BaseExchange.FromMarginModification',
    'List<MarketInterface>': 'ccxt.BaseExchange.FromMarketInterfaceList',
    'List<ccxt.MarketInterface>': 'ccxt.BaseExchange.FromMarketInterfaceList',
    'ccxt.OHLCV': 'ccxt.BaseExchange.FromOHLCV',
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

const DICT_ROWS = 'List<Dictionary<string, object>>';
const LIST_BUCKETS = 'Dictionary<string, IList<object>>';

function structMapValue(type: string): string | undefined {
    return /^Dictionary<string, (ccxt\.\w+|List<ccxt\.\w+>)>$/.exec(type)?.[1];
}

function isListCsType(csType: string): boolean {
    return csType === 'IList<object>' || csType === 'List<object>' || csType.startsWith('List<') || csType.startsWith('IList<');
}

function isInt64ListCsType(csType: string): boolean {
    return csType === 'List<Int64>' || csType === 'IList<Int64>' || csType === 'IReadOnlyList<Int64>';
}

function isIntegralCsType(csType: string): boolean {
    return csType === 'int' || csType === 'Int64' || csType === 'Int64?';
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
    init?: IRExpr;
    next?: IRStmt;
    reads: Array<{ ref: IRExpr; parent: IRExpr | IRStmt }>;
    writes: IRExpr[];
    slots: Array<{ expr: IRExpr; index: number }>;
    declarations: number;
}

interface VarScope {
    readonly vars: Map<string, string>; // csVarName -> csType
    listView?: { target: string; name: string };
}

interface PromiseList {
    pushes: IRExpr[];
    replacements: IRExpr[];
    uses: IRExpr[];
    loopDepth: number;
    repeated: boolean;
}

interface PromiseSlot {
    name: string;
    task: string;
    optional: boolean;
}

interface PromiseBatch {
    join: string;
    element?: string;
    slots?: PromiseSlot[];
    variants?: { source: string; tasks: string[] };
}

export interface CSharpCoreConfig {
    base: Record<string, string>;
    prediction: Record<string, string>;
    snapshot: Record<string, { type: string; helper: string; predictionType?: string; predictionHelper?: string }>;
    venue: Record<string, Record<string, string>>;
    sync: Record<string, string>;
    collections?: Record<string, string>;
    venueParents: Record<string, string>;
    parentClass?: (name: string, isWs: boolean, isPrediction: boolean) => IRClass | undefined;
    signatureCache?: Map<string, Map<string, MethodSignature>>;
}

export interface MethodSignature {
    csName: string;
    polymorphicListParam?: string;
    typeParams?: string;
    returnCs: string;
    isAsync: boolean;
    isOverride: boolean;
    paramTypes: string[];
    paramDefaults: Array<string | undefined>;
    resolvedParams: Array<{ name: string; type: string; defaultVal?: string; irParam?: IRParam }>;
}

export class CSharpPrinter implements IRPrinter {
    readonly lang = 'csharp' as const;

    constructor(private readonly cores?: CSharpCoreConfig) {
        if (cores?.signatureCache) this.signatureCache = cores.signatureCache;
    }

    private typedCoreType(name: string): string | undefined {
        const config = this.cores;
        if (!config) return undefined;
        const visited = new Set<string>();
        let type: string | undefined;
        for (let venue = this.className; venue && !visited.has(venue); venue = config.venueParents[venue]) {
            visited.add(venue);
            const table = config.venue[venue];
            if (table && Object.hasOwn(table, name)) {
                type = table[name];
                break;
            }
        }
        const snapshot = config.snapshot[name];
        type ??= (this.isPrediction ? snapshot?.predictionType : undefined) ?? snapshot?.type
            ?? (this.isPrediction ? config.prediction[name] : undefined) ?? config.base[name];
        if (typeof type !== 'string' || type === '') return undefined;
        // Qualify only unified row types; e.g. pro.OrderBook is not ccxt.OrderBook.
        if (type === 'Dictionary<string, Dictionary<string, List<OHLCV>>>') return 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>';
        if (/^List<[A-Z]\w*>$/.test(type)) return `List<ccxt.${type.slice(5, -1)}>`;
        return type !== 'Int64' && /^[A-Z]\w*$/.test(type) ? `ccxt.${type}` : type;
    }

    private coreName(name: string): string {
        return this.typedCoreType(name) ? name[0].toUpperCase() + name.slice(1) : csharpIdent(name);
    }

    protected readonly multiline: boolean = false;
    private indentUnit = '    ';
    private isWs = false;
    protected isPrediction = false;
    protected get isBaseClass(): boolean { return false; }
    protected baseContracts: LoadedBaseContracts | null = null;
    protected className = '';
    private scopes: VarScope[] = [];
    protected currentMethod: IRMethod | null = null;
    protected currentMethodReturnCs = 'object';
    private currentMethodIsAsync = false;
    protected classMethodSignatures = new Map<string, MethodSignature>();
    private inheritedMethods = new Map<string, MethodSignature>();
    private signatureCache = new Map<string, Map<string, MethodSignature>>();
    private genericWatches = new Set<string>();
    private readonly parameterTypes = new Map<IRParam, string>();
    private implicitApiReturns = new Map<string, string>();
    private hasBatchBodies = false;
    private restImports = new Map<string, string>();
    private tempCounter = 0;
    private paramShadowMap = new Map<string, string>(); // original param name -> shadowed local name when param has non-null default
    private promiseListVars = new Map<IRStmt, PromiseList>();
    private promiseBatches = new WeakMap<IRExpr, PromiseBatch>();
    private promisePushNames = new WeakMap<IRExpr, string>();
    private promiseProducers = new WeakMap<IRExpr, IRExpr>();
    private localUses?: Map<string, LocalFlow>;
    private readonly methodLocalUses = new WeakMap<IRMethod, Map<string, LocalFlow>>();
    private readonly guardedLists = new WeakSet<IRStmt>();
    private readonly listEndpoints = new WeakSet<IRExpr>();
    private readonly mixedEndpoints = new WeakSet<IRExpr>();
    private readonly caughtExceptions = new WeakSet<IRExpr>();
    private payloadConsumers = new WeakMap<IRStmt, IRStmt>();
    private presenceReads = new WeakSet<IRExpr>();
    private readonly nullPayloads = new WeakSet<IRExpr>();
    private readonly literalConsumers = new WeakMap<IRExpr, IRExpr | IRStmt>();
    private readonly cachedHandles = new Map<string, string>();
    private readonly boxedNumberMethods = new Set<string>();
    private positionPayload?: string;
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
        return someIRNode(stmts, (node) => {
            if (paramName === undefined && node.kind === 'methodCall' && node.isImplicitApi) {
                const arg = node.args[0];
                if (arg && (arg.kind === 'arrayLit' || isArrayIRType(arg.type))) return true;
            }
            if (node.kind === 'typeCheck' && node.check === 'isArray') {
                if (node.target.kind === 'varRef' && node.target.name === paramName) return true;
            }
            if (node.kind === 'arrGet' || node.kind === 'arrLen') {
                if (node.target.kind === 'varRef' && node.target.name === paramName) return true;
            }
            return false;
        });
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
        // The IList<object> overload forwards to the object virtual unless
        // the parser and all of its callers agree on a row list.
        const paramCount = method?.params.length;
        const byCount = paramCount !== undefined ? list.filter((c) => c.params.length === paramCount) : list;
        const pool = byCount.length > 0 ? byCount : list;
        if (method && this.parameterTypes.get(method.params[0]) === 'IList<object>') {
            const rows = pool.find(c => c.params[0]?.type === 'IList<object>');
            if (rows) return rows;
        }
        const objFirst = pool.find((c) => c.params[0]?.type === 'object');
        return objFirst ?? pool[0];
    }

    private collectPromiseListVars(stmts: readonly IRStmt[]): Map<IRStmt, PromiseList> {
        // Bind by declaration, not spelling: sibling blocks can have different
        // endpoint carriers even when both arrays are named `promises`.
        const vars = new Map<IRStmt, PromiseList>();
        const visitBlock = (list: readonly IRStmt[], scope: Map<string, IRStmt>, depth: number): void => {
            let block = scope;
            for (let i = 0; i < list.length; i++) {
                if (list[i].kind === 'varDecl') { block = new Map(scope); break; }
            }
            for (let i = 0; i < list.length; i++) visitNode(list[i], block, depth);
        };
        const visitNode = (node: IRNode, scope: Map<string, IRStmt>, depth: number): void => {
            if (node.kind === 'varDecl') {
                scope.set(node.name, node);
                if (!node.init || node.init.kind === 'arrayLit' || node.init.kind === 'nullLit') {
                    vars.set(node, { pushes: [], replacements: [], uses: [], loopDepth: depth, repeated: false });
                }
            } else if (node.kind === 'promiseAll' || node.kind === 'arrPush' || node.kind === 'assign') {
                const ref = node.kind === 'promiseAll' ? node.arg : node.target;
                const decl = ref.kind === 'varRef' ? scope.get(ref.name) : undefined;
                const list = decl && vars.get(decl);
                if (list) {
                    // A pushed task may be declared after the array, so it is
                    // not yet in the printer's scope when we type the array.
                    const remember = (item: IRExpr): void => {
                        if (item.kind !== 'varRef') return;
                        const local = scope.get(item.name);
                        if (local?.kind === 'varDecl' && local.isConst && local.init) this.promiseProducers.set(item, local.init);
                    };
                    if (node.kind === 'promiseAll') list.uses.push(ref);
                    else if (node.kind === 'assign') {
                        list.replacements.push(node.value);
                        if (node.value.kind === 'arrayLit') for (const el of node.value.elements) remember(el.expr);
                    } else {
                        remember(node.item);
                        list.pushes.push(node.item);
                        if (depth > list.loopDepth) list.repeated = true;
                    }
                }
            }
            switch (node.kind) {
            case 'ifStmt':
                visitNode(node.cond, scope, depth);
                visitBlock(node.thenBody, scope, depth);
                if (node.elseBody) visitBlock(node.elseBody, scope, depth);
                return;
            case 'forRange':
                visitNode(node.start, scope, depth + 1);
                visitNode(node.end, scope, depth + 1);
                visitNode(node.step, scope, depth + 1);
                visitBlock(node.body, scope, depth + 1);
                return;
            case 'forLoop':
                if (node.init) visitNode(node.init, scope, depth + 1);
                if (node.cond) visitNode(node.cond, scope, depth + 1);
                if (node.update) visitNode(node.update, scope, depth + 1);
                visitBlock(node.body, scope, depth + 1);
                return;
            case 'forOf':
                visitNode(node.iterable, scope, depth + 1);
                visitBlock(node.body, scope, depth + 1);
                return;
            case 'forIn':
                visitNode(node.object, scope, depth + 1);
                visitBlock(node.body, scope, depth + 1);
                return;
            case 'whileStmt':
                visitNode(node.cond, scope, depth + 1);
                visitBlock(node.body, scope, depth + 1);
                return;
            case 'switchStmt':
                visitNode(node.discr, scope, depth);
                for (let i = 0; i < node.cases.length; i++) {
                    const c = node.cases[i];
                    if (c.test) visitNode(c.test, scope, depth);
                    visitBlock(c.body, scope, depth);
                }
                return;
            case 'tryStmt':
                visitBlock(node.tryBody, scope, depth);
                if (node.catchBody) visitBlock(node.catchBody, scope, depth);
                if (node.finallyBody) visitBlock(node.finallyBody, scope, depth);
                return;
            case 'blockStmt':
                visitBlock(node.body, scope, depth);
                return;
            case 'lambda':
                for (let i = 0; i < node.params.length; i++) {
                    const def = node.params[i].defaultValue;
                    if (def) visitNode(def, scope, depth);
                }
                if (Array.isArray(node.body)) visitBlock(node.body, scope, depth);
                else visitNode(node.body, scope, depth);
                return;
            default: {
                const prevScope = curScope;
                const prevDepth = curDepth;
                curScope = scope;
                curDepth = depth;
                forEachIRChild(node, visitCur);
                curScope = prevScope;
                curDepth = prevDepth;
            }
            }
        };
        let curScope: Map<string, IRStmt> = new Map();
        let curDepth = 0;
        const visitCur = (child: IRNode): void => visitNode(child, curScope, curDepth);
        visitBlock(stmts, curScope, 0);
        for (const [decl, list] of vars) if (!list.uses.length) vars.delete(decl);
        return vars;
    }

    private promiseItems(expr?: IRExpr): IRExpr[] {
        if (!expr || expr.kind === 'nullLit') return [];
        if (expr.kind !== 'arrayLit' || expr.elements.some(el => el.spread)) {
            throw new Error(`C# ${this.className}.${this.currentMethod?.name}: expected an explicit promise array`);
        }
        return expr.elements.map(el => el.expr);
    }

    private promiseTaskType(item: IRExpr): string {
        return this.inferExprCsType(this.promiseProducers.get(item) ?? item);
    }

    private promiseCarrier(items: IRExpr[]): string {
        const types = new Set(items.map(item => this.promiseTaskType(item)));
        for (const type of types) {
            if (type !== 'Task' && !type.startsWith('Task<')) {
                throw new Error(`C# ${this.className}.${this.currentMethod?.name}: unproven Promise.all task ${type}`);
            }
        }
        return types.size > 1 ? 'Task' : (types.values().next().value ?? 'Task<object>');
    }

    private promiseArray(type: string, items: IRExpr[]): string {
        if (!items.length) return `new ${type}()`;
        return `new ${type}() { ${items.map(item => this.printExpr(item)).join(', ')} }`;
    }

    private promiseSlot(item: IRExpr, optional: boolean, ind: string, lines: string[]): PromiseSlot {
        const task = this.promiseTaskType(item);
        const name = this.nextTemp('_pt');
        // Keep the call at its original push, inside the original guard. A null
        // task means absent; a completed task *returning* null still takes a slot.
        if (optional) this.promisePushNames.set(item, name);
        lines.push(`${ind}${task}${optional ? '?' : ''} ${name} = ${optional ? 'null' : this.printExpr(item)};`);
        return { name, task, optional };
    }

    private printPromiseList(stmt: Extract<IRStmt, { kind: 'varDecl' }>, list: PromiseList, ind: string, lines: string[]): void {
        const name = csharpIdent(stmt.name);
        const initial = this.promiseItems(stmt.init);
        const items = [...initial, ...list.pushes, ...list.replacements.flatMap(rhs => this.promiseItems(rhs))];
        const carrier = this.promiseCarrier(items);
        const type = `List<${carrier}>`;
        const batch: PromiseBatch = { join: `Task.WhenAll(${name})` };
        let rhs: string;
        if (carrier === 'Task' && !list.repeated && !list.replacements.length) {
            const slots = initial.map(item => this.promiseSlot(item, false, ind, lines));
            rhs = slots.length ? `new List<Task>() { ${slots.map(slot => slot.name).join(', ')} }` : 'new List<Task>()';
            batch.slots = slots.concat(list.pushes.map(item => this.promiseSlot(item, true, ind, lines)));
        } else {
            rhs = this.promiseArray(type, initial);
            // A push inside a loop can execute more than once. Keep the actual
            // sequence rather than treating a source location as a single slot.
            if (carrier === 'Task') batch.variants = { source: name, tasks: [...new Set(items.map(item => this.promiseTaskType(item)))] };
            else batch.element = unwrapTaskType(carrier);
        }
        for (const ref of list.uses) this.promiseBatches.set(ref, batch);
        this.defineVar(name, type);
        lines.push(`${ind}${type} ${name} = ${!stmt.init || stmt.init.kind === 'nullLit' ? 'null' : rhs};`);
    }

    private promiseBatch(arg: IRExpr, ind: string, lines: string[]): PromiseBatch {
        const batch = this.promiseBatches.get(arg);
        if (batch) return batch;
        const items = this.promiseItems(arg);
        const carrier = this.promiseCarrier(items);
        if (carrier !== 'Task') {
            return { join: `Task.WhenAll(${this.promiseArray(`List<${carrier}>`, items)})`, element: unwrapTaskType(carrier) };
        }
        const slots = items.map(item => this.promiseSlot(item, false, ind, lines));
        return { join: `Task.WhenAll(${slots.map(slot => slot.name).join(', ')})`, slots };
    }

    private promiseResult(batch: PromiseBatch, ind: string, lines: string[], destination?: string): string {
        const { element, join, slots, variants } = batch;
        const rowList = (type: string): boolean => type === 'List<Dictionary<string, object>>' || type === 'List<string>';
        const payload = (type: string, raw: string): string => {
            if (rowList(type)) return `(${raw} == null ? null : new List<object>(${raw}))`;
            const helper = BASE_FROM_HELPERS[type];
            return helper ? `${helper}(${raw})` : raw;
        };
        const result = (task: string, name: string): string => task === 'Task' ? 'null' : payload(unwrapTaskType(task), `${name}.Result`);
        if (element) {
            // Reference arrays are covariant. Value payloads require boxing per
            // element; typed rows must reach safe readers in their wire shape.
            if (!rowList(element) && !BASE_FROM_HELPERS[element] && !isValueCsType(element) && !isNullableValueCsType(element) && !isStructCsType(element) && !element.startsWith('(')) {
                return `new List<object>(await ${join})`;
            }
            const list = destination ?? this.nextTemp('_results');
            const item = this.nextTemp('_item');
            lines.push(`${ind}List<object> ${list} = new List<object>();`);
            lines.push(`${ind}foreach (${element} ${item} in await ${join}) { ${list}.Add(${payload(element, item)}); }`);
            return list;
        }
        lines.push(`${ind}await ${join};`);
        if (slots && slots.every(slot => !slot.optional)) {
            return `new List<object>() { ${slots.map(slot => result(slot.task, slot.name)).join(', ')} }`;
        }
        const list = destination ?? this.nextTemp('_results');
        lines.push(`${ind}List<object> ${list} = new List<object>();`);
        for (const { name, task, optional } of slots ?? []) {
            const add = `${list}.Add(${result(task, name)});`;
            lines.push(`${ind}${optional ? `if (${name} != null) { ${add} }` : add}`);
        }
        if (variants) {
            const item = this.nextTemp('_task');
            lines.push(`${ind}foreach (Task ${item} in ${variants.source})`, `${ind}{`);
            for (const task of variants.tasks) {
                if (task === 'Task') continue;
                const name = this.nextTemp('_pt');
                lines.push(`${ind}${this.indentUnit}if (${item} is ${task} ${name}) { ${list}.Add(${result(task, name)}); continue; }`);
            }
            lines.push(`${ind}${this.indentUnit}${list}.Add(null);`, `${ind}}`);
        }
        return list;
    }

    private collectPaginatedCursorMethods(cls: IRClass): Set<string> {
        const targets = new Set<string>();
        for (const m of cls.methods) {
            walkIR(m.body, (node) => {
                if (node.kind === 'methodCall' && node.receiver.kind === 'thisRef'
                    && node.method === 'fetchPaginatedCallCursor' && node.args.length >= 1) {
                    const a0 = node.args[0];
                    if (a0.kind === 'strLit') targets.add(a0.value);
                }
            });
        }
        return targets;
    }

    private pushScope(): void {
        this.scopes.push({ vars: new Map() });
    }

    private popScope(): void {
        this.scopes.pop();
    }

    protected defineVar(csName: string, csType: string): void {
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

    protected nextTemp(prefix: string): string {
        this.tempCounter += 1;
        return `${prefix}${this.tempCounter}`;
    }

    private irType(t: IRType, opts?: { nullableValue?: boolean; asParam?: boolean; rawTypeName?: string }): string {
        return irTypeToCSharp(t, { ...opts, isWs: this.isWs });
    }

    private resolveMethodSignature(m: IRMethod): MethodSignature {
        const baseContract = this.selectBaseContract(m.name, m);
        const parent = this.inheritedMethods.get(m.name);
        const core = m.isAsync ? this.typedCoreType(m.name) : undefined;
        if (baseContract && (m.isOverride || (core && baseContract.csName === this.coreName(m.name)))) {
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
        // The ws dispatcher gives these handlers a decoded JSON object. Preserve
        // that concrete contract when a handler returns the incoming row itself.
        const messageResult = this.isWs && m.params[0]?.rawTypeName === 'Client' && m.params[1]?.rawTypeName === 'Dict'
            && [...this.bodyStatements(m.body)].some(s => s.kind === 'returnStmt' && s.value?.kind === 'varRef' && s.value.name === 'message');
        const paramTypes: string[] = [];
        const paramDefaults: Array<string | undefined> = [];
        const resolvedParams: Array<{ name: string; type: string; defaultVal?: string; irParam?: IRMethod['params'][number] }> = [];
        for (const p of m.params) {
            const isOpt = p.isOptional || p.defaultValue !== undefined;
            let pt = this.irType(p.type, { asParam: true, nullableValue: isOpt, rawTypeName: p.rawTypeName });
            if (messageResult && p.name === 'message' && isDictCsType(pt)) pt = 'Dictionary<string, object>';
            if (p.rawTypeName === 'Num' && pt === 'double') pt = 'double?';
            if (p.rawTypeName === 'Int' && pt === 'Int64') pt = 'Int64?';
            pt = this.parameterTypes.get(p) ?? pt;
            // These private conversion helpers receive parsed rows, not their wire dictionaries.
            if (this.isPrediction && m.name === 'orderToTrade' && p.name === 'order') pt = 'ccxt.PredictionOrder';
            if (m.name === 'filterTransfersByType' && p.name === 'transfers') pt = 'List<ccxt.TransferEntry>';
            // A typed transaction filter accepts the rows returned by the
            // pagination delegate, rather than a second list of boxed copies.
            if (p.type.kind === 'array' && p.type.elem.kind === 'struct' && p.type.elem.name === 'Transaction'
                && m.returnType.kind === 'array' && m.returnType.elem.kind === 'struct' && m.returnType.elem.name === p.type.elem.name) {
                pt = `List<ccxt.${p.type.elem.name}>`;
            }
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
        // A required boolean and an integral counter never carry absence.
        // Other numeric return sites can still propagate failed parses.
        const requiredScalar = (retType.kind === 'bool' && /^(?:boolean|Promise<boolean>)$/.test(m.rawReturnTypeName ?? ''))
            || (retType.kind === 'int' && this.returnsCounter(m));
        let innerCs = this.irType(retType, { nullableValue: !requiredScalar, rawTypeName: m.rawReturnTypeName });
        // A tuple-shaped TS literal is emitted as a concrete list unless a
        // value-tuple contract takes precedence. Forwarded interfaces, on the
        // other hand, need not be materialized merely to leave the method.
        if (innerCs === 'IList<object>' || innerCs === 'List<object>') {
            const returns = [...this.bodyStatements(m.body)].filter(s => s.kind === 'returnStmt');
            if (returns.length && retType.kind === 'tuple' && returns.every(s => s.value?.kind === 'arrayLit')) innerCs = 'List<object>';
            if (returns.length && retType.kind === 'array' && returns.every(({ value: v }) => v?.kind === 'methodCall'
                && v.receiver.kind === 'thisRef' && this.selectBaseContract(v.method)?.returnType === 'IList<object>')) innerCs = 'IList<object>';
            if (retType.kind === 'array' && returns.some(({ value: v }) => v?.kind === 'varRef'
                && m.params.some((p, i) => p.name === v.name && paramTypes[i] === 'IList<object>'))) innerCs = 'IList<object>';
        }
        if (retType.kind === 'tuple' && retType.elems.length >= 2) {
            const elems = retType.elems.map(unwrapNullable);
            const returns = [...this.bodyStatements(m.body)].filter(s => s.kind === 'returnStmt');
            const fixed = returns.length > 0 && returns.every(({ value }) => value?.kind === 'arrayLit'
                && value.elements.length === elems.length && !value.elements.some(e => e.spread));
            const last = elems.at(-1)?.kind;
            const bag = last === 'dict' && (!isAsync || fixed);
            const supported = elems.every(t => t.kind === 'string' || t.kind === 'dict' || (t.kind === 'bool' && !isAsync && fixed));
            if (supported && (bag || (fixed && last === 'string'))) {
                const slots = elems.map((t, i) => {
                    if (t.kind === 'string') return 'string?';
                    if (t.kind === 'bool') return 'bool?';
                    // Keep the interface for trailing params and forwarded request bags.
                    const forwarded = returns.some(({ value }) => {
                        const item = value?.kind === 'arrayLit' && value.elements[i]?.expr;
                        return item && item.kind === 'varRef' && m.params.some(p => p.name === item.name);
                    });
                    return i === elems.length - 1 || forwarded ? 'IDictionary<string, object>' : 'Dictionary<string, object>';
                });
                innerCs = `(${slots.join(', ')})`;
            }
        }
        if (retType.kind === 'array' && retType.elem.kind === 'struct' && ['TransferEntry', 'PredictionOrder', 'Transaction'].includes(retType.elem.name)) {
            innerCs = `List<ccxt.${retType.elem.name}>`;
        }
        if (m.name === 'filterTransfersByType') innerCs = '(List<ccxt.TransferEntry>, List<ccxt.TransferEntry>)';
        if (!isAsync && this.cores && Object.hasOwn(this.cores.sync, m.name)) innerCs = this.cores.sync[m.name];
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
        if (core) innerCs = core;
        const returnCs = isAsync
            ? (innerCs === 'void' ? 'Task' : `Task<${innerCs}>`)
            : innerCs;
        const overridesParent = parent && parent.isAsync === isAsync && parent.paramTypes.length === paramTypes.length;
        if (overridesParent) {
            for (const [i, param] of resolvedParams.entries()) param.type = paramTypes[i] = parent.paramTypes[i];
        }
        return {
            csName: overridesParent ? parent.csName : core ? this.coreName(m.name) : csharpIdent(m.name),
            returnCs: overridesParent ? parent.returnCs : returnCs,
            typeParams: overridesParent ? parent.typeParams : undefined,
            isAsync,
            isOverride: m.isOverride || !!overridesParent,
            paramTypes,
            paramDefaults,
            resolvedParams,
        };
    }

    // Return evidence belongs to this function, never to a nested lambda.
    private *bodyStatements(body: IRStmt[]): Generator<IRStmt> {
        for (const s of body) {
            yield s;
            if ('body' in s) yield* this.bodyStatements(s.body);
            if (s.kind === 'ifStmt') {
                yield* this.bodyStatements(s.thenBody);
                if (s.elseBody) yield* this.bodyStatements(s.elseBody);
            } else if (s.kind === 'tryStmt') {
                yield* this.bodyStatements(s.tryBody);
                if (s.catchBody) yield* this.bodyStatements(s.catchBody);
                if (s.finallyBody) yield* this.bodyStatements(s.finallyBody);
            } else if (s.kind === 'switchStmt') {
                for (const arm of s.cases) yield* this.bodyStatements(arm.body);
            }
        }
    }

    private readonly returnLocalTypes = new Map<IRExpr, string>();

    // Collect direct calls once. Method-group consumers have no argument
    // evidence and can require a different delegate contract.
    private planParameters(cls: IRClass): void {
        this.parameterTypes.clear();
        const calls = new Map<string, Array<{ args: IRExpr[]; body: IRStmt[] }>>();
        const escaped = new Set<string>();
        for (const caller of cls.methods) {
            // Resolve producer contracts before tracing arguments, even if a
            // producer is declared below the consumer (e.g. a nonce counter).
            this.classMethodSignatures.set(caller.name, this.resolveMethodSignature(caller));
            let body: IRStmt[] | undefined;
            walkIR(caller.body, (node) => {
                if (node.kind === 'propGet' && node.target.kind === 'thisRef') escaped.add(node.prop);
                else if (node.kind === 'methodCall' && node.receiver.kind === 'thisRef') {
                    if (!body) body = [...this.bodyStatements(caller.body)];
                    let sites = calls.get(node.method);
                    if (!sites) {
                        sites = [];
                        calls.set(node.method, sites);
                    }
                    sites.push({ args: node.args, body });
                }
            });
        }
        for (const m of cls.methods) {
            if (escaped.has(m.name) || this.inheritedMethods.has(m.name)) continue;
            const sites = calls.get(m.name) ?? [];
            const first = m.params[0];
            // toArray and indexBy accept maps, too. Require a row producer at
            // every call before selecting the typed parser overload.
            const listOverride = m.isOverride && this.getBaseVirtuals().get(m.name)?.some(c =>
                c.params.length === m.params.length && c.params[0]?.type === 'IList<object>');
            if (first && sites.length && (first.type.kind === 'any' || (listOverride && isArrayIRType(first.type)))
                && ((listOverride && this.methodUsesParamAsArray(m.body, first.name))
                    || m.body.some(s => s.kind === 'varDecl' && s.init?.kind === 'methodCall' && s.init.receiver.kind === 'thisRef'
                        && ['toArray', 'filterByArray', 'indexBy'].includes(s.init.method)
                        && s.init.args[0]?.kind === 'varRef' && s.init.args[0].name === first.name))
                && sites.every(({ args, body }) => this.listArgument(args[0], body))) this.parameterTypes.set(first, 'IList<object>');
            if (m.isOverride || this.paginatedCursorMethods.has(m.name)) continue;
            this.currentMethod = m;
            this.localUses = undefined;
            for (const [i, p] of m.params.entries()) {
                if (p.isOptional || p.isRest || p.defaultValue || this.parameterTypes.has(p) || sites.some(s => !s.args[i])) continue;
                const acceptsRows = unwrapNullable(p.type).kind === 'dict' && sites.some(s => isArrayIRType(s.args[i].type));
                if (!acceptsRows && p.type.kind !== 'any' && p.type.kind !== 'float') continue;
                const flow = this.localFlow(p.name);
                if (!flow?.reads.length || flow.writes.length || flow.declarations || flow.slots.length) continue;
                const args = sites.map(s => s.args[i]);
                if (acceptsRows) {
                    // A payload forwarded unchanged may be a batch despite a Dict annotation.
                    if (this.onlyPayloadReads(flow)) this.parameterTypes.set(p, 'object');
                } else if (p.type.kind === 'any') {
                    const type = this.erasedParameter(flow, args);
                    if (type) this.parameterTypes.set(p, type);
                } else if (!sites.length) {
                    if (this.documentedInteger(m, p, flow)) this.parameterTypes.set(p, 'Int64');
                } else {
                    // A TS number assertion on an integer payload does not change its JSON representation.
                    const types = sites.map(({ args, body }) => {
                        let arg = args[i];
                        while (arg.kind === 'paren' || (arg.kind === 'cast' && arg.targetType.kind === 'float')) arg = arg.expr;
                        if (arg !== args[i] && !this.onlyPayloadReads(flow)) return undefined;
                        return arg.kind === 'varRef' || arg.kind === 'intLit' ? this.integerSource(arg, body) : undefined;
                    });
                    if (types.every(t => t !== undefined)) {
                        this.parameterTypes.set(p, types.includes('Int64?') ? 'Int64?' : 'Int64');
                    }
                }
            }
        }
        this.currentMethod = null;
        this.localUses = undefined;
    }

    private listArgument(arg: IRExpr | undefined, body: IRStmt[]): boolean {
        if (arg?.kind === 'varRef') {
            const name = arg.name;
            const defs = body.filter(s => s.kind === 'varDecl' && s.name === name);
            arg = defs.length === 1 && defs[0].kind === 'varDecl' && defs[0].isConst ? defs[0].init : undefined;
        }
        while (arg?.kind === 'paren' || arg?.kind === 'cast') arg = arg.expr;
        return arg?.kind === 'arrayLit' || (arg?.kind === 'methodCall' && arg.receiver.kind === 'thisRef'
            && ['safeList', 'safeList2', 'safeListN', 'sortBy'].includes(arg.method))
            || (arg?.kind === 'awaitExpr' && arg.expr.kind === 'methodCall' && arg.expr.receiver.kind === 'thisRef'
                && (arg.expr.isImplicitApi || this.paginatedCursorMethods.has(arg.expr.method)) && isArrayIRType(arg.type));
    }

    private erasedParameter(flow: LocalFlow, args: IRExpr[]): string | undefined {
        // A dictionary key used only by a string reader has no numeric index
        // alternative. Do not apply this to keys of arrays or unknown rows.
        if (flow.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.method === 'safeString' && parent.args[1] === ref && isDictIRType(parent.args[0].type))
            && args.every(a => isStringIRType(a.type))) return 'string?';
        if (!args.length) return undefined;
        if (args.every(a => isStringIRType(a.type)) && (flow.reads.some(({ parent }) => parent.kind === 'cast'
            && isStringIRType(parent.targetType)) || (args.length > 1 && args.every(a => a.kind === 'strLit')))) return 'string?';
        // A safe read alone cannot establish the contract of an argument
        // forwarded to a different helper. Only specialize row consumers.
        if (args.every(a => unwrapNullable(a.type).kind === 'struct' && isDictCsType(this.irType(a.type)))
            && flow.reads.every(({ parent, ref }) => parent.kind !== 'methodCall' || parent.args[0] === ref)
            && this.useType('', flow) === 'IDictionary<string, object>') return 'IDictionary<string, object>';
        return undefined;
    }

    // Some public helpers have no calls in their class. Only trust a documented
    // integral enum when the body also compares the parameter to its values.
    private documentedInteger(m: IRMethod, p: IRParam, flow: LocalFlow): boolean {
        const tests = flow.reads.flatMap(({ parent, ref }) => {
            if (parent.kind !== 'compare') return [];
            const other = parent.left === ref ? parent.right : parent.left;
            return other.kind === 'intLit' ? [other.value] : [];
        });
        if (!tests.length) return false;
        for (const comment of m.comments?.leading ?? []) {
            if (comment.kind !== 'jsdoc') continue;
            for (const [, type, name, description] of comment.text.matchAll(/@param\s+\{(\w+)\}\s+(\w+)\s+([^\n]*)/g)) {
                if (name !== p.name) continue;
                const values = new Set([...description.matchAll(/\b(\d+)\s*(?:-|=)\s+/g)].map(match => Number(match[1])));
                return values.size > 1 && tests.every(n => values.has(n)) && (type === 'int' || tests.length > 1);
            }
        }
        return false;
    }

    // Both operands must be integral. Arithmetic emission alone cannot prove
    // this because it also coerces erased operands. Only trace caller locals
    // with an unambiguous declaration and a complete set of integer writes.
    private integerSource(arg: IRExpr, body?: IRStmt[], depth = 0): string | undefined {
        if (depth > 8) return undefined;
        const integral = (v: IRExpr) => this.integerSource(v, body, depth + 1);
        if (arg.kind === 'intLit') return 'Int64';
        if (arg.kind === 'paren') return integral(arg.expr);
        if (arg.kind === 'methodCall' && arg.receiver.kind === 'thisRef') {
            const type = this.classMethodSignatures.get(arg.method)?.returnCs ?? this.inheritedMethods.get(arg.method)?.returnCs
                ?? BASE_METHOD_CS_RETURN[arg.method] ?? this.getBaseReturns().get(arg.method);
            if (type === 'int' || type === 'Int64') return 'Int64';
            if (type === 'Int64?') return type;
        }
        if (arg.kind === 'ternary') {
            const a = integral(arg.thenExpr), b = integral(arg.elseExpr);
            return a && b ? this.commonTernaryType(a, b) : undefined;
        }
        if (arg.kind === 'numAdd' || (arg.kind === 'arith' && arg.op !== 'div' && arg.op !== 'pow')) {
            return integral(arg.left) && (!arg.right || integral(arg.right)) ? 'Int64' : undefined;
        }
        if (arg.kind !== 'varRef' || !body) return undefined;
        const defs = body.filter(s => s.kind === 'varDecl' && s.name === arg.name);
        if (!defs.length) {
            const slots = body.filter(s => s.kind === 'arrayDestructure' && s.targets.some(t => t?.name === arg.name));
            const slot = slots[0];
            if (slots.length !== 1 || slot.kind !== 'arrayDestructure' || !slot.isConst) return undefined;
            const index = slot.targets.findIndex(t => t?.name === arg.name);
            const type = this.parseCsTupleType(this.inferExprCsType(slot.init))?.[index];
            return type === 'Int64' || type === 'Int64?' ? type : undefined;
        }
        const decl = defs[0];
        if (defs.length !== 1 || decl.kind !== 'varDecl' || !decl.init) return undefined;
        const type = decl.init.kind === 'nullLit' && unwrapNullable(decl.varType).kind === 'int' ? 'Int64?' : integral(decl.init);
        if (!type) return undefined;
        if (decl.isConst) return type;
        return body.every(s => s.kind !== 'assign' || s.target.kind !== 'varRef' || s.target.name !== arg.name || integral(s.value)) ? 'Int64?' : undefined;
    }

    private returnsCounter(m: IRMethod): boolean {
        const returns = [...this.bodyStatements(m.body)].filter(s => s.kind === 'returnStmt');
        const value = returns.length === 1 ? returns[0].value : undefined;
        return value?.kind === 'varRef' && m.body.some(s => s.kind === 'varDecl' && s.name === value.name && s.isConst
            && s.init?.kind === 'methodCall' && s.init.receiver.kind === 'thisRef' && s.init.method === 'sum');
    }

    private planMethods(cls: IRClass): void {
        this.className = cls.name;
        this.currentMethod = null;
        this.scopes = [];
        this.classMethodSignatures.clear();
        this.inheritedMethods = new Map();
        const parent = cls.superClass;
        const restParent = this.isWs && parent?.endsWith('Rest');
        const venue = restParent ? parent!.slice(0, -4) : parent;
        if (venue && venue !== 'Exchange' && venue !== 'PredictionExchange' && !EXCHANGE_SUBCLASS_NAMES.has(venue) && this.cores) {
            if (venue !== cls.name) this.cores.venueParents[cls.name] = venue;
            const ws = this.isWs && !restParent;
            const key = `${ws}:${this.isPrediction}:${venue}`;
            if (!this.signatureCache.has(key)) {
                const base = this.cores.parentClass?.(venue, ws, this.isPrediction);
                if (base) {
                    const printer = new CSharpPrinter(this.cores);
                    printer.isWs = ws;
                    printer.isPrediction = this.isPrediction;
                    printer.baseContracts = this.baseContracts;
                    printer.signatureCache = this.signatureCache;
                    printer.planMethods(base);
                }
            }
            this.inheritedMethods = this.signatureCache.get(key) ?? new Map();
        }
        this.paginatedCursorMethods = this.collectPaginatedCursorMethods(cls);
        this.hasBatchBodies = cls.methods.some(m => m.name === 'sign') && cls.methods.some(m => this.methodUsesParamAsArray(m.body));
        this.loadImplicitApiReturns(restParent ? venue! : cls.name, parent);
        this.planParameters(cls);
        for (const m of cls.methods) {
            if (m.params.some(p => this.parameterTypes.has(p))) this.classMethodSignatures.set(m.name, this.resolveMethodSignature(m));
        }
        this.inferBodyReturns(cls);
        this.planListReturns(cls);
        this.planWatchForwarders(cls);
        if (this.isWs) this.planResolvedRows(cls);
        this.signatureCache.set(`${this.isWs}:${this.isPrediction}:${cls.name}`, new Map([...this.inheritedMethods, ...this.classMethodSignatures]));
    }

    // Infer the wire container from the resolver, not the public return type:
    // a Tickers result can originate from either a list of updates or the map.
    private planResolvedRows(cls: IRClass): void {
        const lists = new Set<string>();
        const maps = new Set<string>();
        const positions = new Set<string>();
        const batches = new Set<string>();
        for (const handler of cls.methods) {
            if (!handler.name.startsWith('handle')) continue;
            const body = [...this.bodyStatements(handler.body)];
            const batch = this.planCacheBatch(body);
            if (batch) batches.add(batch);
            for (const s of body) {
                if (s.kind !== 'exprStmt' || s.expr.kind !== 'methodCall' || s.expr.method !== 'resolve') continue;
                const [data] = s.expr.args;
                // Some position streams resolve one parsed row per hash, not
                // the list returned by the public method. Others return the
                // live cache or a list of updates. Follow the actual resolver.
                const hash = s.expr.args[1];
                if (/^handle\w*Positions?$/.test(handler.name) || (hash?.kind === 'strConcat' && hash.left.kind === 'strLit' && hash.left.value === 'positions:')) {
                    const bindings = data?.kind === 'varRef' ? body.filter(d => d.kind === 'varDecl' && d.name === data.name) : [];
                    const value = bindings.length === 1 && bindings[0].kind === 'varDecl' && bindings[0].isConst ? bindings[0].init : data;
                    if (value?.kind === 'methodCall' && value.receiver.kind === 'thisRef' && /^parse\w*Position$/.test(value.method)
                        && this.inferExprCsType(value) === 'Dictionary<string, object>') {
                        positions.add('Dictionary<string, object>');
                    } else if (value?.kind === 'propGet' && value.target.kind === 'thisRef' && value.prop === 'positions') {
                        positions.add('ccxt.pro.ArrayCache');
                    } else if (value?.kind === 'arrayLit') positions.add('List<object>');
                    else positions.add('IList<object>');
                }
                if (data?.kind === 'propGet' && data.target.kind === 'thisRef' && data.prop === 'tickers') maps.add(handler.name);
                if (data?.kind !== 'varRef') continue;
                const decls = body.filter(d => d.kind === 'varDecl' && d.name === data.name);
                if (decls.length !== 1 || decls[0].kind !== 'varDecl' || decls[0].init?.kind !== 'arrayLit'
                    || body.some(d => d.kind === 'assign' && d.target.kind === 'varRef' && d.target.name === data.name)) continue;
                lists.add(handler.name);
                if (data.name === 'newPositions') lists.add('newPositions');
            }
        }
        this.positionPayload = positions.size === 1 ? positions.values().next().value : undefined;
        for (const m of cls.methods) {
            if (!m.isAsync) continue;
            const rows = unwrapTaskType(this.classMethodSignatures.get(m.name)!.returnCs);
            if (batches.has(rows)) {
                this.currentMethod = m;
                this.localUses = undefined;
                for (const stmt of this.bodyStatements(m.body)) {
                    if (stmt.kind !== 'returnStmt' || !stmt.value) continue;
                    const source = this.returnedListSource(stmt.value);
                    if (source?.kind !== 'awaitExpr' || source.expr.kind !== 'methodCall' || source.expr.receiver.kind !== 'thisRef'
                        || !this.genericWatches.has(source.expr.method)) continue;
                    this.cacheBatches.set(source.expr, rows);
                    this.returnLocalTypes.set(source, rows);
                }
                this.currentMethod = null;
                this.localUses = undefined;
            }
            for (const s of this.bodyStatements(m.body)) {
                if (s.kind !== 'varDecl' || !s.isConst || s.init?.kind !== 'awaitExpr' || s.init.expr.kind !== 'methodCall') continue;
                const call = s.init.expr;
                if (call.receiver.kind !== 'thisRef' || !this.genericWatches.has(call.method)) continue;
                if (m.name === 'watchPositions' && s.name === 'newPositions' && lists.has('newPositions')) {
                    this.returnLocalTypes.set(s.init, 'IList<object>');
                } else if (m.name === 'fetchPositionsWs' && s.name === 'result' && lists.has('handlePositionsWs')) {
                    this.returnLocalTypes.set(s.init, 'List<object>');
                } else if (s.name === 'tickers' && call.method === 'watchPublic'
                    && ((m.name === 'watchTickers' && lists.has('handleTickers')) || (m.name === 'watchBidsAsks' && lists.has('handleBidAsk')))) {
                    this.returnLocalTypes.set(s.init, 'List<object>');
                } else if (s.name === 'tickers' && m.name === 'watchTickers' && call.method === 'watch' && maps.has('handleWsTickers')) {
                    this.returnLocalTypes.set(s.init, 'IDictionary<string, object>');
                }
            }
        }
    }

    private readonly cacheBatches = new WeakMap<IRExpr, string>();

    // watch<T> only casts the resolved value. A handler that appends to a
    // typed cache must also publish List<T> updates, including singletons,
    // filtered batches and per-key buckets. Never retype the raw input rows.
    private planCacheBatch(body: IRStmt[]): string | undefined {
        const caches = new Map<string, string>();
        const locals = new Map<string, IRExpr>();
        const calls = body.flatMap(s => s.kind === 'exprStmt' && s.expr.kind === 'methodCall' ? [s.expr] : []);
        const payloads = calls.filter(c => c.method === 'resolve' && c.args.length >= 2).map(c => c.args[0]);
        if (!payloads.length) return;
        for (const stmt of body) {
            if (stmt.kind !== 'varDecl' || !stmt.init) continue;
            locals.set(stmt.name, stmt.init);
            if (stmt.init.kind !== 'propGet' && !(stmt.init.kind === 'methodCall' && stmt.init.method === 'safeValue')) continue;
            const cache = /^ccxt\.pro\.ArrayCache<(ccxt\.\w+)>$/.exec(this.inferExprCsType(stmt.init));
            if (cache) caches.set(stmt.name, cache[1]);
        }
        const types = new Set(caches.values());
        if (types.size !== 1) return;
        const [row] = types;
        const rows = `List<${row}>`;
        const appended = calls.flatMap(c => c.method === 'append' && c.receiver.kind === 'varRef' && caches.has(c.receiver.name) ? [c.args[0]] : []);
        const pushed = (name: string) => body.flatMap(s => s.kind === 'exprStmt' && s.expr.kind === 'arrPush'
            && s.expr.target.kind === 'varRef' && s.expr.target.name === name ? [s.expr.item] : []);
        const cached = (item: IRExpr) => item.kind === 'varRef' && appended.some(a => a.kind === 'varRef' && a.name === item.name);
        const plans = new Map<IRExpr, string>();
        for (const payload of payloads) {
            if (payload.kind === 'arrayLit' && payload.elements.length && payload.elements.every(e => !e.spread && cached(e.expr))) continue;
            if (payload.kind === 'varRef' && caches.has(payload.name)) continue;
            if (payload.kind === 'dictGet' && payload.target.kind === 'varRef') {
                const table = payload.target.name;
                const init = locals.get(table);
                if (init?.kind !== 'dictLit' || init.entries.length) return;
                const writes = body.flatMap(s => s.kind === 'exprStmt' && s.expr.kind === 'dictSet'
                    && s.expr.target.kind === 'varRef' && s.expr.target.name === table ? [s.expr.value] : []);
                if (!writes.length || !writes.every(w => {
                    if (w.kind !== 'varRef') return false;
                    const bucket = locals.get(w.name);
                    const items = pushed(w.name);
                    return bucket?.kind === 'methodCall' && bucket.method === 'safeList' && bucket.args[0]?.kind === 'varRef'
                        && bucket.args[0].name === table && items.length && items.every(cached);
                })) return;
                plans.set(init, `Dictionary<string, ${rows}>`);
                continue;
            }
            if (payload.kind !== 'varRef') return;
            const expr = locals.get(payload.name);
            const batch = expr?.kind === 'methodCall' && this.preservesListRows(expr, rows) ? expr.args[0] : payload;
            if (batch.kind !== 'varRef') return;
            const init = locals.get(batch.name);
            const items = pushed(batch.name);
            if (init?.kind !== 'arrayLit' || init.elements.length || !items.length || !(items.every(cached)
                || (items.every(i => isDictCsType(this.inferExprCsType(i))) && appended.some(a => a.kind === 'arrGet'
                    && a.target.kind === 'varRef' && a.target.name === batch.name)))) return;
            plans.set(init, rows);
        }
        for (const [init, type] of plans) this.returnLocalTypes.set(init, type);
        for (const payload of payloads) this.cacheBatches.set(payload, rows);
        return rows;
    }

    private planWatchForwarders(cls: IRClass): void {
        this.genericWatches.clear();
        if (!(this.isWs || this.isPrediction)) return;
        this.genericWatches.add('watch');
        this.genericWatches.add('watchMultiple');
        for (const [name, sig] of this.inheritedMethods) {
            if (sig.returnCs === 'Task<T>' && !this.classMethodSignatures.has(name)) this.genericWatches.add(name);
        }
        // A forwarding wrapper is generic only if *all* its returns forward a
        // subscription. Compute the transitive closure independent of source order.
        const pending = new Map<string, { calls: string[]; locals: IRExpr[] }>();
        for (const m of cls.methods) {
            const sig = this.classMethodSignatures.get(m.name)!;
            if (sig.isOverride || sig.returnCs !== 'Task<object>') continue;
            const stmts = [...this.bodyStatements(m.body)];
            const returns = stmts.filter(s => s.kind === 'returnStmt');
            const locals: IRExpr[] = [];
            const calls: string[] = [];
            for (const stmt of returns) {
                let value = stmt.value;
                if (value?.kind === 'varRef') {
                    const name = value.name;
                    const bindings = stmts.filter(s => s.kind === 'varDecl' && s.name === name);
                    if (bindings.length !== 1 || bindings[0].kind !== 'varDecl' || !bindings[0].isConst) break;
                    value = bindings[0].init;
                    if (value) locals.push(value);
                }
                const call = value?.kind === 'awaitExpr' ? value.expr : undefined;
                if (call?.kind !== 'methodCall' || call.receiver.kind !== 'thisRef') break;
                calls.push(call.method);
            }
            if (calls.length && calls.length === returns.length) pending.set(m.name, { calls, locals });
        }
        let previous: number;
        do {
            previous = pending.size;
            for (const [name, { calls, locals }] of pending) {
                if (!calls.every(c => this.genericWatches.has(c))) continue;
                for (const init of locals) this.returnLocalTypes.set(init, 'T');
                this.genericWatches.add(name);
                const sig = this.classMethodSignatures.get(name)!;
                sig.returnCs = 'Task<T>';
                sig.typeParams = '<T>';
                pending.delete(name);
            }
        } while (pending.size < previous);
    }

    // A ticker consumer alone does not prove a multiplexed subscription. Require
    // a fixed channel in the wrapper and a matching message-hash prefix in both
    // the typed caller and a handler that resolves a parsed ticker on that hash.
    private resolvesTickerRow(cls: IRClass, m: IRMethod): boolean {
        for (const channel of m.body) {
            if (channel.kind !== 'varDecl' || !channel.isConst || channel.init?.kind !== 'strLit') continue;
            const prefix = channel.init.value + '.';
            const hasHash = (s: IRStmt) => s.kind === 'varDecl' && s.init?.kind === 'strConcat'
                && s.init.left.kind === 'strLit' && s.init.left.value === prefix;
            if (!cls.methods.some(c => c.isOverride && this.classMethodSignatures.get(c.name)?.returnCs === 'Task<ccxt.Ticker>'
                && c.body.some(hasHash) && c.body.some(s => s.kind === 'returnStmt' && s.value?.kind === 'awaitExpr'
                    && s.value.expr.kind === 'methodCall' && s.value.expr.receiver.kind === 'thisRef' && s.value.expr.method === m.name))) continue;
            for (const handler of cls.methods) {
                const hash = handler.body.find(hasHash);
                if (hash?.kind !== 'varDecl') continue;
                for (const s of handler.body) {
                    if (s.kind !== 'exprStmt' || s.expr.kind !== 'methodCall' || s.expr.method !== 'resolve') continue;
                    const [row, key] = s.expr.args;
                    if (row?.kind !== 'varRef' || key?.kind !== 'varRef' || key.name !== hash.name) continue;
                    if (handler.body.some(d => d.kind === 'varDecl' && d.name === row.name && d.isConst && d.init
                        && this.inferExprCsType(d.init) === 'ccxt.Ticker')) return true;
                }
            }
        }
        return false;
    }

    private inferBodyReturns(cls: IRClass): void {
        this.returnLocalTypes.clear();
        this.cachedHandles.clear();
        this.boxedNumberMethods.clear();
        // A runtime handle has both a concrete factory and an asynchronous
        // loader in the C# base. The TS declarations can erase both to any.
        const contracts = new Set(this.getBaseReturns().values());
        const isHandle = (type: string) => /^[A-Z]\w*\.[A-Z]\w*$/.test(type)
            && contracts.has(type) && contracts.has(`Task<${type}>`);
        // Never specialize an override or change a pagination delegate's Task<T>.
        const pending = new Map<IRMethod, IRStmt[]>();
        for (const m of cls.methods) {
            const sig = this.classMethodSignatures.get(m.name);
            if (!sig || sig.isOverride || this.paginatedCursorMethods.has(m.name)) continue;
            if (sig.returnCs === 'double?' && !this.typedCoreType(m.name)) {
                const returns = [...this.bodyStatements(m.body)].filter(s => s.kind === 'returnStmt');
                if (returns.length && returns.every(s => s.value && this.integerSource(s.value))) sig.returnCs = 'Int64?';
            }
            if (unwrapTaskType(sig.returnCs) === 'IDictionary<string, object>' && !this.typedCoreType(m.name)) {
                const mapped = this.cores?.collections?.[m.name];
                if (mapped === 'Dictionary<string, object>' || mapped === LIST_BUCKETS) {
                    sig.returnCs = sig.isAsync ? `Task<${mapped}>` : mapped;
                } else {
                    pending.set(m, [...this.bodyStatements(m.body)]);
                }
                continue;
            }
            const ret = m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
            const numericPair = ret.kind === 'tuple' && ret.elems.length === 2
                && ['int', 'float'].includes(unwrapNullable(ret.elems[0]).kind) && ret.elems[1].kind === 'dict';
            if ((numericPair && isListCsType(unwrapTaskType(sig.returnCs)))
                || sig.returnCs === 'object' || sig.returnCs === 'Task<object>'
                || sig.returnCs === 'Task<IList<object>>' || sig.returnCs === 'Task<List<object>>') {
                pending.set(m, [...this.bodyStatements(m.body)]);
            }
        }
        // A returned local can await a sibling declared later. Each successful
        // iteration permanently removes at least one erased signature.
        let before: number;
        do {
            before = pending.size;
            for (const [m, stmts] of pending) {
                const sig = this.classMethodSignatures.get(m.name)!;
                const returns = stmts.filter(s => s.kind === 'returnStmt');
                if (!returns.length || returns.some(s => !s.value)) continue;
                const values = returns.map(s => s.value!);
                if (sig.returnCs === 'object' && this.methodReturnsParseToNumeric(m.body) && values.every(v => v.kind === 'nullLit'
                    || (v.kind === 'methodCall' && v.receiver.kind === 'thisRef' && v.method === 'parseToNumeric'))) {
                    this.boxedNumberMethods.add(m.name);
                }
                const locals = new Map<IRExpr, string>();
                const typeOf = (v: IRExpr): string => {
                    if (v.kind === 'cast' || v.kind === 'paren') return typeOf(v.expr);
                    // Awaiting a custom Future does not return the Future itself,
                    // even if its TS interface is represented by a dictionary.
                    if (v.kind === 'awaitExpr' && (v.expr.kind !== 'methodCall' || v.expr.receiver.kind !== 'thisRef')) return 'object';
                    if (v.kind !== 'varRef') return this.inferExprCsType(v);
                    const declarations = stmts.filter(s => s.kind === 'varDecl' && s.name === v.name);
                    if (declarations.length > 1) return 'object';
                    const decl = declarations[0];
                    const init = decl?.kind === 'varDecl' ? decl.init : undefined;
                    const types: string[] = [];
                    const param = m.params.findIndex(p => p.name === v.name);
                    if (param >= 0) types.push(sig.paramTypes[param]);
                    for (const s of stmts) {
                        if (s.kind === 'assign' && s.target.kind === 'varRef' && s.target.name === v.name) {
                            types.push(this.inferExprCsType(s.value));
                        }
                        if (s.kind !== 'arrayDestructure') continue;
                        const index = s.targets.findIndex(t => t?.name === v.name);
                        if (index >= 0) {
                            const slot = this.parseCsTupleType(this.inferExprCsType(s.init))?.[index];
                            types.push(slot ?? this.irType(s.targets[index]!.type, { nullableValue: true, asParam: true }));
                        }
                    }
                    // A cache hit and every write-back use the same runtime class.
                    // The initial safeValue is erased; its TS narrowing is not a C# contract.
                    const key = init?.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method === 'safeValue'
                        && init.args.length === 2 ? init.args[1] : undefined;
                    if (init && key?.kind === 'strLit' && types.length && isHandle(types[0]) && types.every(t => t === types[0])
                        && stmts.some(s => s.kind === 'exprStmt' && s.expr.kind === 'methodCall' && s.expr.receiver.kind === 'thisRef'
                            && s.expr.args.some(a => a.kind === 'dictLit' && a.entries.some(e => e.key.kind === 'strLit' && e.key.value === key.value
                                && e.value.kind === 'varRef' && e.value.name === v.name)))) {
                        locals.set(init, types[0]);
                        const previous = this.cachedHandles.get(key.value);
                        this.cachedHandles.set(key.value, previous && previous !== types[0] ? 'object' : types[0]);
                        return types[0];
                    }
                    if (init && init.kind !== 'nullLit') types.push(this.inferExprCsType(init));
                    if (!types.length) return 'object';
                    const type = types.reduce((a, b) => this.commonTernaryType(a, b));
                    if (decl && (!init || init.kind === 'nullLit')) {
                        if (type === 'byte' || type === 'string') return `${type}?`;
                        return this.commonTernaryType(type, 'null');
                    }
                    if (init && type === 'Dictionary<string, object>') locals.set(init, type);
                    return type;
                };
                let result: string | undefined;
                if (unwrapTaskType(sig.returnCs) === 'IDictionary<string, object>') {
                    const concrete = values.filter(v => v.kind !== 'nullLit');
                    if (concrete.length && concrete.every(v => {
                        if (typeOf(v) === 'Dictionary<string, object>') return true;
                        if (v.kind === 'awaitExpr' && v.expr.kind === 'methodCall' && v.expr.receiver.kind === 'thisRef'
                            && v.expr.method === 'watch' && m.rawReturnTypeName === 'Promise<NullableDict>') return true;
                        // A union-typed endpoint is narrowed by the explicit Dict
                        // assertion at its only consumer, not by a later copy.
                        if (v.kind === 'cast' && v.targetType.kind === 'dict' && v.expr.kind === 'varRef') {
                            const ref = v.expr;
                            const decl = stmts.find(s => s.kind === 'varDecl' && s.name === ref.name);
                            if (decl?.kind === 'varDecl' && decl.isConst && decl.init?.kind === 'awaitExpr'
                                && decl.init.expr.kind === 'methodCall' && decl.init.expr.isImplicitApi
                                && this.payloadType(decl.init.expr, 'Dictionary<string, object>')) {
                                locals.set(decl.init, 'Dictionary<string, object>');
                                return true;
                            }
                        }
                        if (v.kind !== 'varRef') return false;
                        if (m.params.some(p => p.name === v.name && p.name === 'request' && p.type.kind === 'dict')) return true;
                        const decl = stmts.find(s => s.kind === 'varDecl' && s.name === v.name);
                        const init = decl?.kind === 'varDecl' && decl.isConst ? decl.init : undefined;
                        if (init?.kind !== 'ternary') return false;
                        const a = init.thenExpr, b = init.elseExpr;
                        return a.kind === 'methodCall' && a.receiver.kind === 'thisRef' && a.method === 'omit'
                            && a.args[0]?.kind === 'varRef' && b.kind === 'varRef' && a.args[0].name === b.name
                            && typeOf(b) === 'Dictionary<string, object>';
                    })) result = 'Dictionary<string, object>';
                } else if (unwrapTaskType(sig.returnCs) === 'object') {
                    const types = values.filter(v => v.kind !== 'nullLit').map(typeOf);
                    if (types.length) {
                        const joined = types.reduce((a, b) => this.commonTernaryType(a, b));
                        if (isDictCsType(joined) || isHandle(joined)) result = joined;
                        if (this.isWs && values.every(v => v.kind === 'awaitExpr' && v.expr.kind === 'methodCall'
                            && v.expr.receiver.kind === 'thisRef' && v.expr.method === 'watchMultiple') && this.resolvesTickerRow(cls, m)) {
                            result = 'Dictionary<string, object>';
                        }
                    } else if (sig.isAsync) {
                        // A side-effect-only wrapper can return null on both the
                        // fast path and after the final awaited dictionary operation.
                        const last = m.body[m.body.length - 2];
                        if (last?.kind === 'exprStmt' && last.expr.kind === 'awaitExpr'
                            && this.inferExprCsType(last.expr) === 'Dictionary<string, object>') result = 'Dictionary<string, object>';
                    }
                } else if (values.every(v => v.kind === 'arrayLit')) {
                    const arity = values[0].elements.length;
                    if (arity < 2 || values.some(v => v.elements.length !== arity || v.elements.some(el => el.spread))) continue;
                    const slots = values[0].elements.map((_, i) => values.map(v => typeOf(v.elements[i].expr)).reduce((a, b) => this.commonTernaryType(a, b)));
                    // Specialize only tagged records: a fixed-width discriminant
                    // followed by concrete payloads. Ordinary arrays stay lists.
                    // A declared numeric pair is a tuple only if every return
                    // supplies an actual C# number and a parameter dictionary.
                    const ret = m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
                    if (ret.kind === 'tuple' && arity === 2 && this.isNumericCsType(slots[0]) && isDictCsType(slots[1])) {
                        result = `(${slots.join(', ')})`;
                    } else if (['byte', 'byte?', 'bool', 'bool?'].includes(slots[0])
                        && slots.slice(1).every(t => t === 'string' || t === 'string?' || isDictCsType(t))) {
                        result = `(${slots.join(', ')})`;
                    }
                }
                if (!result) continue;
                sig.returnCs = sig.isAsync ? `Task<${result}>` : result;
                for (const [init, type] of locals) this.returnLocalTypes.set(init, type);
                pending.delete(m);
            }
        } while (pending.size < before);

    }

    private preservesListRows(call: Extract<IRExpr, { kind: 'methodCall' }>, rows?: string): boolean {
        if (call.receiver.kind !== 'thisRef' || !call.args.length) return false;
        if (rows && isStructListCsType(rows)) {
            // Ask the same overload resolver used when printing the call. In
            // particular, some filters accept only value-type row arguments.
            return this.collectionCallContract(call, rows)?.result === rows;
        }
        return call.method === 'sortBy' || (call.method.startsWith('filterBy') && this.selectBaseContract(call.method)?.params[0]?.type === 'IList<T>');
    }

    // Trace a typed result through the row-preserving overloads and single-use
    // locals. Rebinding the accumulator is safe only when every assignment
    // keeps the same element type, including the other half of a concatenation.
    private returnedListSource(value: IRExpr, rows?: string): IRExpr | undefined {
        const seen = new Set<IRExpr>();
        const struct = rows && isStructListCsType(rows);
        while (!seen.has(value)) {
            seen.add(value);
            if (value.kind === 'paren' || (value.kind === 'cast' && value.targetType.kind === 'array')) {
                value = value.expr;
            } else if (value.kind === 'methodCall' && (this.preservesListRows(value, rows)
                || (struct && rows && !BASE_FROM_HELPERS[rows] && value.receiver.kind === 'thisRef' && value.method === 'toArray' && value.args.length === 1))) {
                value = value.args[0];
            } else if (value.kind === 'varRef') {
                const flow = this.localFlow(value.name);
                if (!flow?.init || flow.slots.length) return;
                const name = value.name;
                if (flow.writes.length && !(struct && flow.init.kind === 'arrayLit' && flow.writes.every(w =>
                    w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.args[0]?.kind === 'varRef' && w.args[0].name === name
                    && (this.preservesListRows(w, rows) || (w.method === 'arrayConcat' && w.args.length === 2
                        && this.inferExprCsType(w.args[1]) === rows))))) return;
                if (!flow.reads.every(({ ref, parent }) => ref === value
                    || (struct && parent.kind === 'returnStmt' && parent.value === ref)
                    || (parent.kind === 'methodCall' && parent.args[0] === ref && flow.writes.includes(parent))
                    || (parent.kind === 'arrLen' && parent.target === ref)
                    || (flow.init?.kind === 'arrayLit' && parent.kind === 'arrPush' && parent.target === ref))) return;
                if (flow.init.kind === 'arrayLit') return value;
                value = flow.init;
            } else return value;
        }
    }

    // A keyed accumulator followed by toArray returns the values in insertion
    // order. Materialize each completed row on insertion, retaining replacement
    // by key and the existing typed lookup for reads of a previous row.
    private planRowMap(value: IRExpr, row: string): void {
        if (value.kind !== 'methodCall' || value.receiver.kind !== 'thisRef' || value.method !== 'toArray'
            || value.args.length !== 1 || value.args[0].kind !== 'varRef') return;
        const flow = this.localFlow(value.args[0].name);
        if (flow?.init?.kind !== 'dictLit' || flow.init.entries.length || flow.writes.length || flow.slots.length) return;
        let inserted = false;
        for (const { ref, parent } of flow.reads) {
            if (parent === value || (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
                && parent.method === 'safeValue' && parent.args.length === 2 && parent.args[0] === ref)) continue;
            if (parent.kind !== 'dictSet' || parent.target !== ref || parent.value.kind !== 'varRef') return;
            const item = this.localFlow(parent.value.name);
            if (item?.init?.kind !== 'dictLit' || item.writes.length || item.slots.length
                || !item.reads.every(r => r.ref === parent.value || (r.parent.kind === 'dictSet' && r.parent.target === r.ref
                    && r.parent.span && parent.span && r.parent.span.start < parent.span.start))) return;
            inserted = true;
        }
        if (inserted) this.returnLocalTypes.set(flow.init, `Dictionary<string, ${row}>`);
    }

    private planListReturns(cls: IRClass): void {
        // A List/Dict[] annotation alone doesn't establish the C# element type.
        // Carry the typed core's demand back to a synchronous helper, then prove
        // each insertion before specializing its signature and empty accumulator.
        const requested = new Set<string>();
        const methods = new Map(cls.methods.map(m => [m.name, m]));
        const plan = (m: IRMethod, rows: string, specialize: boolean) => {
            this.currentMethod = m;
            this.currentMethodReturnCs = this.classMethodSignatures.get(m.name)!.returnCs;
            this.localUses = undefined;
            const stmts = [...this.bodyStatements(m.body)];
            const returns = stmts.filter(s => s.kind === 'returnStmt');
            if (specialize && returns.length !== 1) return;
            for (const stmt of returns) {
                const element = isStructListCsType(rows);
                if (element && !specialize && !BASE_TO_HELPERS[rows] && stmt.value) this.planRowMap(stmt.value, element);
                const source = stmt.value && this.returnedListSource(stmt.value, rows);
                if (source?.kind === 'methodCall' && source.receiver.kind === 'thisRef' && !specialize && rows === DICT_ROWS) {
                    requested.add(source.method);
                    continue;
                }
                if (source?.kind !== 'varRef') continue;
                const flow = this.localFlow(source.name)!;
                if (flow.init?.kind !== 'arrayLit' || flow.init.elements.length) continue;
                const items = flow.reads.flatMap(({ parent }) => parent.kind === 'arrPush' ? [parent.item] : []);
                const rowLocals = new Set<IRExpr>();
                const inputs = new Set<IRExpr>();
                const producers = new Set<MethodSignature>();
                const fits = (item: IRExpr): boolean => {
                    if (rows === 'List<Int64>') {
                        return item.kind === 'varRef' && item.type.kind === 'int' && stmts.some(s => s.kind === 'forRange' && s.varName === item.name
                            && [...this.bodyStatements(s.body)].some(t => t.kind === 'exprStmt' && t.expr.kind === 'arrPush' && t.expr.item === item));
                    }
                    let value = item;
                    if (item.kind === 'varRef') {
                        const local = this.localFlow(item.name);
                        if (!local?.init || local.writes.length || local.slots.length) return false;
                        value = local.init;
                        // A named Dict row read from Dict[] already requires an
                        // element cast on raw JSON lists. Bind the concrete row
                        // here; direct pushes from erased arrays stay untyped.
                        if (rows === DICT_ROWS && value.kind === 'arrGet' && value.type.kind === 'dict' && item.type.kind === 'dict'
                            && value.target.type.kind === 'array' && value.target.type.elem.kind === 'dict') {
                            rowLocals.add(value);
                            return true;
                        }
                    }
                    if (element && value.kind === 'arrGet') {
                        // The planner runs before locals are in scope. Follow
                        // an indexed copy to its parser, or back to the inner
                        // accumulator of a hand-written filter/reverse loop.
                        const input = this.returnedListSource(value.target, rows);
                        if (!input) return false;
                        if (this.inferExprCsType(input) === rows) return true;
                        if (input.kind !== 'varRef' || item.kind !== 'varRef') return false;
                        const inner = this.localFlow(input.name)!;
                        if (inner.init?.kind !== 'arrayLit' || inner.init.elements.length || inputs.has(inner.init) || inner.init === flow.init) return false;
                        if (!this.localFlow(item.name)!.reads.every(({ ref, parent }) => ref === item
                            || (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.method === 'safeString'
                                && parent.args[0] === ref && parent.args[1]?.kind === 'strLit' && this.structField(element, parent.args[1].value)))) return false;
                        inputs.add(inner.init);
                        const pushes = inner.reads.flatMap(({ parent }) => parent.kind === 'arrPush' ? [parent.item] : []);
                        return pushes.length > 0 && pushes.every(fits);
                    }
                    const actual = this.inferExprCsType(value);
                    if (element) return actual === element || (isDictCsType(actual) && !BASE_TO_HELPERS[element]);
                    if (value !== item) rowLocals.add(value);
                    if (actual === 'Dictionary<string, object>') return true;
                    if (value.kind !== 'methodCall' || value.receiver.kind !== 'thisRef') return false;
                    const producer = methods.get(value.method);
                    const sig = this.classMethodSignatures.get(value.method);
                    if (!producer || !sig || sig.isOverride || sig.returnCs !== 'IDictionary<string, object>') return false;
                    const results = [...this.bodyStatements(producer.body)].filter(s => s.kind === 'returnStmt');
                    if (!results.length || !results.every(s => s.value?.kind === 'dictLit')) return false;
                    producers.add(sig);
                    return true;
                };
                if ((!items.length && !flow.writes.length) || !items.every(fits)) continue;
                for (const sig of producers) sig.returnCs = 'Dictionary<string, object>';
                for (const init of rowLocals) this.returnLocalTypes.set(init, 'Dictionary<string, object>');
                for (const init of inputs) this.returnLocalTypes.set(init, rows);
                this.returnLocalTypes.set(flow.init, rows);
                if (specialize) this.classMethodSignatures.get(m.name)!.returnCs = rows;
            }
        };
        for (const m of cls.methods) {
            const type = unwrapTaskType(this.classMethodSignatures.get(m.name)!.returnCs);
            // An existing concrete return already supplies the row contract.
            // Reuse the insertion proof for these accumulators too; no signature
            // change is needed, and sortBy/filterBy* infer T from the input list.
            if (type === DICT_ROWS || isStructListCsType(type)) plan(m, type, false);
        }
        for (const m of cls.methods) {
            const sig = this.classMethodSignatures.get(m.name)!;
            if (sig.isOverride || sig.returnCs !== 'List<object>' || m.returnType.kind !== 'array') continue;
            const elem = m.returnType.elem;
            if (requested.has(m.name)) plan(m, DICT_ROWS, true);
            else if (elem.kind === 'struct' && this.baseContracts?.structFields.has(`ccxt.${elem.name}`)) plan(m, `List<ccxt.${elem.name}>`, true);
            else if (elem.kind === 'float' || elem.kind === 'int') plan(m, 'List<Int64>', true);
        }
        this.currentMethod = null;
        this.currentMethodReturnCs = 'object';
        this.localUses = undefined;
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
        if (superClass && superClass !== 'Exchange' && superClass !== 'PredictionExchange' && !EXCHANGE_SUBCLASS_NAMES.has(superClass)) {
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
        this.planMethods(cls);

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
            const parentRaw = cls.superClass ?? 'Exchange';
            const parentCs = parentRaw === 'Exchange'
                ? (EXCHANGE_SUBCLASS_BASES[cls.name] ?? 'Exchange')
                : parentRaw;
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

    private printArguments(args: string[], level = this.scopes.length + 1): string {
        const flat = args.join(', ');
        if (!this.multiline || args.length < 2 || flat.length <= 280 || flat.includes('\n')) return flat;
        const indent = indentOf(level + 1, this.indentUnit);
        const rows: string[] = [];
        let row = '';
        for (const arg of args) {
            if (row && indent.length + row.length + arg.length + 2 > 120) {
                rows.push(row);
                row = '';
            }
            row += (row ? ', ' : '') + arg;
        }
        rows.push(row);
        return `\n${indent}${rows.join(',\n' + indent)}`;
    }

    protected printMethod(m: IRMethod, lines: string[]): void {
        const ind = this.indentUnit;
        const bodyInd = indentOf(2, this.indentUnit);

        this.printLeadingComments(m.comments, ind, lines);

        const sig = this.classMethodSignatures.get(m.name)!;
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

        // Async without await still needs to capture exceptions in the Task.
        // The library explicitly allows CS1998 for these methods.
        const mods: string[] = ['public'];
        if (sig.isAsync) {
            mods.push('async');
        }
        mods.push(sig.isOverride ? 'override' : 'virtual');

        lines.push(`${ind}${mods.join(' ')} ${sig.returnCs} ${sig.csName}${sig.typeParams ?? ''}(${this.printArguments(paramStrs, 1)})`);
        lines.push(`${ind}{`);

        for (const dl of defaultInitLines) {
            lines.push(dl);
        }

        for (const stmt of m.body) {
            this.printStmt(stmt, 2, lines);
        }

        lines.push(`${ind}}`);
        this.popScope();
        this.currentMethod = null;
    }

    private printLeadingComments(comments: IRComments | undefined, ind: string, lines: string[]): void {
        if (!comments?.leading) return;
        for (const c of comments.leading) {
            this.printComment(c, ind, lines);
        }
    }

    private printComment(c: IRComment, ind: string, lines: string[]): void {
        if (c.kind === 'line') {
            // The IR carries the original comment delimiters.
            lines.push(`${ind}${c.text}`);
        } else if (c.kind === 'jsdoc' || c.kind === 'block') {
            const raw = c.text.split('\n');
            for (const line of raw) {
                lines.push(`${ind}${line.trimStart()}`);
            }
        }
    }

    // -----------------------------------------------------------------------
    // Statement emission (exhaustive switch with assertNever)
    // -----------------------------------------------------------------------

    protected printStmt(stmt: IRStmt, level: number, lines: string[]): void {
        stmt = this.payloadConsumers.get(stmt) ?? stmt;
        const ind = indentOf(level, this.indentUnit);
        this.printLeadingComments(stmt.comments, ind, lines);

        switch (stmt.kind) {
        case 'varDecl': {
            const csName = csharpIdent(stmt.name);
            const promiseList = this.promiseListVars.get(stmt);
            if (promiseList) {
                this.printPromiseList(stmt, promiseList, ind, lines);
                return;
            }
            if (stmt.init !== undefined && stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll') {
                const batch = this.promiseBatch(stmt.init.expr.arg, ind, lines);
                // Nested collections have matching safeList<T>/arraysConcat<T>
                // overloads; preserve their element type across the await.
                if (batch.element?.startsWith('List<') && (isStructListCsType(batch.element) || batch.element === DICT_ROWS || batch.element === 'List<string>')) {
                    const nested = `List<${batch.element}>`;
                    this.defineVar(csName, nested);
                    lines.push(`${ind}${nested} ${csName} = new ${nested}(await ${batch.join});`);
                    return;
                }
                const awaited = this.promiseResult(batch, ind, lines, csName);
                this.defineVar(csName, 'List<object>');
                if (awaited !== csName) lines.push(`${ind}List<object> ${csName} = ${awaited};`);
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
                if (declType === 'double?' && this.hasBoxedNumericWrite(stmt.name)) declType = 'object';
                if (this.currentMethod?.name === 'sign' && stmt.name === 'bodyRequest' && this.lookupVar('parameters') === 'object') declType = 'object';
                if (isDictCsType(declType)) {
                    const row = this.returnedStructSeed(stmt);
                    if (row) {
                        this.defineVar(csName, row);
                        lines.push(`${ind}${row} ${csName};`);
                        return;
                    }
                    declType = this.awaitedSeedType(stmt.name) ?? declType;
                }
                if (isDictCsType(declType)) declType = this.indexedStructSeed(stmt.name) ?? this.returnedDictionary(stmt.name) ?? declType;
                // A TS assertion does not parse a wire row. Retain the raw list until parseTrades.
                if (declType === 'List<ccxt.Trade>' && this.localFlow(stmt.name)?.reads.some(({ parent }) => parent.kind === 'methodCall' && parent.method === 'parseTrades')) declType = 'List<object>';
                const seed = this.localFlow(stmt.name);
                // A parser's concrete row type is stronger evidence than a TS dictionary annotation.
                if (isDictCsType(declType) && seed?.writes.length && !seed.slots.length && seed.writes.every(w =>
                    w.kind === 'methodCall' && this.inferExprCsType(w) === 'List<object>')) declType = 'List<object>';
                if (declType === 'string' && seed?.writes.some(w => w.kind === 'methodCall' && w.method === 'safeValue')
                    && this.onlyPayloadReads(seed)) declType = 'object';
                if (seed?.reads.some(({ parent }) => parent.kind === 'typeCheck' && parent.check === 'isArray')) {
                    // JSON objects and arrays both implement ICollection. A
                    // mixed endpoint must reach the array guard intact, without
                    // narrowing every branch to the annotated dictionary.
                    if (seed.writes.length && !seed.slots.length && seed.writes.every(w => w.kind === 'awaitExpr' && w.expr.kind === 'methodCall'
                        && w.expr.isImplicitApi && isDictCsType(this.inferExprCsType(w))) && seed.reads.some(({ ref, parent }) =>
                        parent.kind === 'methodCall' && parent.method === 'safeList' && parent.args[0] === ref && parent.args[1]?.kind === 'strLit')) {
                        for (const w of seed.writes) if (w.kind === 'awaitExpr') this.mixedEndpoints.add(w.expr);
                        declType = 'System.Collections.ICollection';
                    } else if (isDictCsType(declType)) declType = 'object';
                }
                if (stmt.name === 'response' && isDictCsType(declType) && seed?.reads.some(({ parent }) =>
                    parent.kind === 'methodCall' && parent.method === 'safeDict' && parent.args[1]?.kind === 'intLit')) declType = 'object';
                // A never-written null in a payload is just a missing field,
                // not an object variable (or a guess at the field's type).
                if (declType === 'object' && stmt.varType.kind === 'null') {
                    const flow = this.localFlow(stmt.name);
                    if (flow && !flow.writes.length && !flow.slots.length && flow.reads.length
                        && flow.reads.every(({ parent, ref }) => parent.kind === 'dictLit' && parent.entries.some(e => e.value === ref))) {
                        for (const { ref } of flow.reads) this.nullPayloads.add(ref);
                        return;
                    }
                }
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
            let declType = this.returnLocalTypes.get(stmt.init) ?? this.wsLocalType(stmt.name, stmt.init) ?? this.chooseLocalVarType(stmt.varType, initCsType, stmt.isConst, stmt.rawTypeName, stmt.name);
            // Dictionary value types are invariant: allocate the buckets with
            // the parser's value type, not a map of boxes cast on return.
            if (stmt.isConst && stmt.init.kind === 'dictLit' && !stmt.init.entries.length
                && unwrapTaskType(this.currentMethodReturnCs) === LIST_BUCKETS
                && this.localFlow(stmt.name)?.reads.some(({ parent }) => parent.kind === 'returnStmt')) declType = LIST_BUCKETS;
            // A response guarded as a list and also read as an envelope must
            // reach the guard before NarrowResponse<T> commits to either shape.
            if (stmt.isConst && isDictCsType(initCsType) && stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'methodCall' && stmt.init.expr.isImplicitApi) {
                const reads = this.localFlow(stmt.name)?.reads;
                if (reads?.some(({ parent }) => parent.kind === 'typeCheck' && parent.check === 'isArray')
                    && reads.some(({ parent, ref }) => parent.kind === 'methodCall' && parent.method === 'safeList' && parent.args[0] === ref && parent.args[1]?.kind === 'strLit')
                    && reads.some(({ parent, ref }) => parent.kind === 'assign' && parent.value === ref && isArrayIRType(ref.type))) {
                    this.mixedEndpoints.add(stmt.init.expr);
                    declType = 'System.Collections.ICollection';
                }
            }
            // Preserve a wire number's actual Int64-or-double box when it is
            // only forwarded to another object slot. Parsing it as double
            // loses the exact integer and can turn absence into zero.
            if (declType === 'double?' && (initCsType === 'object' || this.hasBoxedNumericWrite(stmt.name))) declType = 'object';
            if (stmt.isConst && initCsType === 'object' && this.isNumericCsType(declType)
                && (stmt.init.kind === 'ternary' || (stmt.init.kind === 'methodCall'
                    && stmt.init.receiver.kind === 'thisRef' && stmt.init.method === 'parseToNumeric'))) declType = 'object';
            if (declType === 'object' && initCsType === 'Int64' && stmt.init.kind === 'methodCall' && stmt.init.method === 'sum') {
                const flow = this.localFlow(stmt.name);
                if (flow && !flow.slots.length && flow.writes.every(w => w.kind === 'mathBinary' && this.inferExprCsType(w) === 'Int64')) declType = initCsType;
            }
            if (initCsType === DICT_ROWS && unwrapTaskType(this.currentMethodReturnCs) === DICT_ROWS) {
                const flow = this.localFlow(stmt.name);
                if (flow && !flow.writes.length && !flow.slots.length && flow.reads.every(({ ref, parent }) => parent.kind === 'returnStmt'
                    || parent.kind === 'arrGet' || parent.kind === 'arrLen' || (parent.kind === 'methodCall' && parent.args[0] === ref
                        && this.preservesListRows(parent)))) declType = initCsType;
            }
            if (stmt.isConst && stmt.init.kind === 'arrGet' && initCsType === 'Int64') declType = initCsType;
            if (declType === 'object' && initCsType === 'object') {
                const read = this.projectedLocalRead(stmt.name, stmt.init);
                if (read) {
                    this.defineVar(csName, read.type);
                    lines.push(`${ind}${read.type} ${csName} = ${read.code};`);
                    return;
                }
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
            if (stmt.init.kind === 'arrayLit' && !stmt.init.elements.length) {
                const rows = unwrapTaskType(this.currentMethodReturnCs);
                const flow = this.localFlow(stmt.name);
                // Materialize a row at its sole insertion site, not after a
                // filter that already accepts IList<T>. Do not retype raw rows
                // used by other parsers or mutated through aliases.
                if (flow && !flow.writes.length && !flow.slots.length && flow.reads.some(({ parent }) => parent.kind === 'arrPush')
                    && (rows === 'List<string>' || rows === 'List<ccxt.OHLCV>' || (rows === 'List<ccxt.Transaction>' && this.currentMethod?.params.some(p => this.lookupVar(csharpIdent(p.name)) === rows)))
                    && flow.reads.every(({ ref, parent }) => (parent.kind === 'arrPush' && parent.target === ref)
                        || (parent.kind === 'returnStmt' && parent.value === ref)
                        || (parent.kind === 'methodCall' && parent.method === 'filterBySinceLimit' && parent.args[0] === ref))) declType = rows;
            }
            if (stmt.init.kind === 'arrayLit' && !stmt.init.elements.length && this.localFlow(stmt.name)?.reads.some(({ parent, ref }) =>
                parent.kind === 'methodCall' && parent.method === 'filterByArrayADLRanks' && parent.args[0] === ref)) declType = 'List<ccxt.ADL>';
            // A mutable TS any may replace a grouping string with a priority-fee
            // object. Stringifying the later dictionary loses the wire shape.
            if (!stmt.isConst && declType === 'string' && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'dictLit' || w.kind === 'arrayLit')) declType = 'object';
            if (!stmt.isConst && stmt.init.kind === 'intLit' && declType === 'Int64?') {
                // Lowering narrows an integer seed before it sees later fractional writes.
                const flow = this.localFlow(stmt.name);
                if (flow) {
                    this.pushScope();
                    try {
                        this.defineVar(csName, 'Int64?');
                        for (const write of flow.writes) {
                            if (write.kind === 'methodCall' && write.method === 'sum'
                                && write.args.some(a => a.kind === 'methodCall' && a.method.startsWith('safeNumber'))) {
                                if (declType === 'Int64?') declType = 'double';
                                continue;
                            }
                            const wt = this.writeExprCsType(write);
                            if (wt === 'double' || wt === 'double?') {
                                declType = 'double?';
                            }
                        }
                        if (declType === 'Int64?') {
                            for (const { ref, parent } of flow.reads) {
                                if (parent.kind === 'compoundAssign' && parent.target === ref) {
                                    const vt = this.writeExprCsType(parent.value);
                                    if (parent.op === 'div' || vt === 'double' || vt === 'double?') {
                                        declType = 'double?';
                                        break;
                                    }
                                }
                            }
                        }
                    } finally {
                        this.popScope();
                    }
                }
            }
            if (!stmt.isConst && isDictCsType(declType) && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'arrayLit')) declType = 'object';
            if (!stmt.isConst && initCsType === 'Dictionary<string, object>' && declType === 'IDictionary<string, object>') {
                declType = this.returnedDictionary(stmt.name) ?? declType;
            }
            if (!stmt.isConst && initCsType.startsWith('ccxt.pro.ArrayCache') && this.localFlow(stmt.name)?.writes.some(w => w.kind === 'arrayLit')) declType = 'IList<object>';
            if (!stmt.isConst && initCsType === 'List<object>' && (declType === 'object' || declType === 'List<object>')) {
                const flow = this.localFlow(stmt.name);
                if (flow && flow.writes.length && !flow.slots.length) {
                    const writes = flow.writes.map(w => w.kind === 'varRef' && !this.lookupVar(csharpIdent(w.name))
                        ? 'object' : this.inferExprCsType(w));
                    // A union annotation on [] need not erase a list when every
                    // endpoint is already List<object>. An interface write, in
                    // contrast, must preserve the identity of the input list.
                    if (declType === 'object' && writes.every(t => t === 'List<object>')) declType = 'List<object>';
                    if (declType === 'List<object>' && writes.some(t => t === 'IList<object>' || t === 'object')) declType = 'IList<object>';
                }
                if (this.guardedLists.has(stmt)) declType = 'IList<object>';
            }
            if (this.currentMethod?.name === 'sign' && initCsType === 'object' && stmt.init.kind === 'methodCall' && stmt.init.method === 'omit') declType = 'object';
            if (initCsType === 'object' && (isDictCsType(declType) || isListCsType(declType) || declType === 'string')) {
                const method = this.currentMethod?.name;
                // A safe read through an alias or conditional does not prove the wire shape.
                const flow = this.localFlow(stmt.name);
                if (isDictCsType(declType) && flow && this.onlyPayloadReads(flow)
                    && (stmt.init.kind === 'varRef' || stmt.init.kind === 'ternary' || stmt.init.kind === 'paren' || stmt.init.kind === 'nullishCoalesce')) declType = 'object';
                // A guarded safe* read in just one branch cannot prove the shape
                // of a payload shared between spot, swap or acknowledgement paths.
                if ((stmt.init.kind === 'methodCall' && stmt.init.method === 'safeValue' && this.localFlow(stmt.name)?.reads.some(({ parent, ref }) => this.selfFallback(parent, ref)))
                    || (this.isContainerUnion(stmt.init) && this.localFlow(stmt.name)?.reads.some(({ parent, ref }) =>
                        parent.kind === 'typeCheck' || this.selfFallback(parent, ref)))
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
            if (declType === 'object' && initCsType === 'object' && stmt.isConst && stmt.init.kind === 'awaitExpr'
                && this.fusePayload(stmt.name, stmt.init)) return;
            const rhs = this.coerceExpr(stmt.init, declType, this.returnLocalTypes.get(stmt.init) ?? initCsType);
            this.defineVar(csName, declType);
            lines.push(`${ind}${declType} ${csName} = ${rhs};`);
            if (this.isWs && (declType === 'ccxt.Ticker' || declType === 'ccxt.Position')) {
                this.bindWsPayload(stmt.name, declType, ind, lines);
            }
            return;
        }
        case 'arrayDestructure': {
            if (stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll') {
                const batch = this.promiseBatch(stmt.init.expr.arg, ind, lines);
                const fixed = batch.slots?.every(slot => !slot.optional) ? batch.slots : undefined;
                let values: string | undefined;
                if (batch.element) {
                    values = this.nextTemp('_whenAll');
                    lines.push(`${ind}${batch.element}[] ${values} = await ${batch.join};`);
                } else if (fixed) {
                    lines.push(`${ind}await ${batch.join};`);
                } else {
                    values = this.promiseResult(batch, ind, lines);
                }
                for (let i = 0; i < stmt.targets.length; i++) {
                    const tgt = stmt.targets[i];
                    if (tgt === null) continue;
                    const csName = csharpIdent(tgt.name);
                    const slot = fixed?.[i];
                    const hasResult = slot && slot.task !== 'Task';
                    const src = batch.element ?? (hasResult ? unwrapTaskType(slot.task) : 'object');
                    const itemExpr = fixed ? (hasResult ? `${slot.name}.Result` : 'null') : `${values}[${i}]`;
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, src, existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        let declType = this.chooseLocalVarType(tgt.type, src, stmt.isConst);
                        if (declType === 'object') declType = this.slotType(stmt.init, i, tgt.name) ?? declType;
                        const coerced = this.coerceRaw(itemExpr, src, declType);
                        this.defineVar(csName, declType);
                        lines.push(`${ind}${declType} ${csName} = ${coerced};`);
                    }
                }
                return;
            }
            const init = this.tupleInitializer(stmt);
            const initCsType = this.inferExprCsType(init);
            const tupleElems = this.parseCsTupleType(initCsType);
            if (tupleElems !== null) {
                const initCode = this.printExpr(init);
                const slots = tupleElems.map((src, i) => {
                    const tgt = stmt.targets[i];
                    if (!tgt) return null;
                    const name = csharpIdent(tgt.name);
                    const declared = this.lookupVar(name);
                    const existing = declared !== undefined;
                    let type = declared ?? this.tupleTargetType(init, tgt, i);
                    if (!existing && (type === 'object' || (stmt.isConst && this.isNumericCsType(src) && this.isNumericCsType(type)))) type = src;
                    if (!existing) this.defineVar(name, type);
                    return { src, type, binding: existing ? name : `${type} ${name}` };
                });
                // C# 10 allows assignments and declarations in the same deconstruction.
                if (slots.every(s => !s || s.type === s.src || s.type === `${s.src}?`
                    || (s.src === 'string?' && s.type === 'string') || (s.type === 'IDictionary<string, object>' && isDictCsType(s.src)))) {
                    lines.push(`${ind}(${slots.map(s => s?.binding ?? '_').join(', ')}) = ${initCode};`);
                } else {
                    const tmp = this.nextTemp('_tuple');
                    lines.push(`${ind}${initCsType} ${tmp} = ${initCode};`);
                    slots.forEach((s, i) => {
                        if (s) lines.push(`${ind}${s.binding} = ${this.coerceRaw(`${tmp}.Item${i + 1}`, s.src, s.type)};`);
                    });
                }
            } else {
                const tmpName = this.nextTemp('_tuple');
                const list = initCsType === 'List<string>' ? initCsType : 'IList<object>';
                const element = list === 'List<string>' ? 'string' : 'object';
                const initCode = this.coerceExpr(init, list, initCsType);
                lines.push(`${ind}${list} ${tmpName} = ${initCode};`);
                for (let i = 0; i < stmt.targets.length; i++) {
                    const tgt = stmt.targets[i];
                    if (tgt === null) continue;
                    const csName = csharpIdent(tgt.name);
                    const itemExpr = `${tmpName}[${i}]`;
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, element, existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        let declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
                        if (declType === 'object') declType = this.slotType(stmt.init, i, tgt.name) ?? declType;
                        const coerced = this.coerceRaw(itemExpr, element, declType);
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
                lines.push(`${ind}await ${this.promiseBatch(paArg, ind, lines).join};`);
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
            if (stmt.expr.kind === 'dictDelete' && this.isUrlTable(stmt.expr.target)) lines.push(`${ind}this.RefreshUrlsViews();`);
            return;
        }
        case 'returnStmt': {
            const rawRet = unwrapTaskType(this.currentMethodReturnCs);
            const returned = stmt.value?.kind === 'awaitExpr' ? stmt.value.expr : stmt.value;
            if (this.currentMethodIsAsync && returned?.kind === 'promiseAll') {
                const batch = this.promiseBatch(returned.arg, ind, lines);
                if (rawRet === 'Task' || rawRet === 'void') {
                    lines.push(`${ind}await ${batch.join};`, `${ind}return;`);
                } else if (batch.element && rawRet === `List<${batch.element}>`) {
                    lines.push(`${ind}return new ${rawRet}(await ${batch.join});`);
                } else {
                    const values = this.promiseResult(batch, ind, lines);
                    lines.push(`${ind}return ${this.coerceRaw(values, 'List<object>', rawRet)};`);
                }
                return;
            }
            if (rawRet === 'void' || rawRet === 'Task') {
                lines.push(`${ind}return;`);
                return;
            }
            if (stmt.value === undefined) {
                const zero = isValueCsType(rawRet) || isStructCsType(rawRet) ? `default(${rawRet})` : 'null';
                lines.push(`${ind}return ${zero};`);
                return;
            }
            const valType = this.inferExprCsType(stmt.value);
            if (rawRet === 'List<ccxt.Position>' && isDictCsType(valType) && stmt.value.kind === 'varRef'
                && this.positionPayload === 'Dictionary<string, object>' && this.localFlow(stmt.value.name)?.init?.kind === 'awaitExpr') {
                lines.push(`${ind}return new ${rawRet}() { new ccxt.Position(${this.printExpr(stmt.value)}) };`);
                return;
            }
            const element = isStructListCsType(rawRet);
            // An unparsed endpoint array contains JSON dictionaries, never boxed
            // structs. Build the public result directly from this one raw read.
            const wire = stmt.value.kind === 'methodCall' && stmt.value.receiver.kind === 'thisRef' && stmt.value.method === 'toArray'
                ? stmt.value.args[0] : stmt.value;
            if (element && !BASE_TO_HELPERS[rawRet] && wire?.kind === 'methodCall' && wire.receiver.kind === 'thisRef'
                && wire.method === 'safeList' && wire.args[2]?.kind === 'arrayLit' && !wire.args[2].elements.length
                && wire.args[0].kind === 'varRef' && this.isEndpointResult(wire.args[0].name)) {
                const data = this.nextTemp('_data');
                const result = this.nextTemp('_result');
                const index = this.nextTemp('_i');
                lines.push(`${ind}List<object> ${data} = ${this.printExpr(wire)};`);
                lines.push(`${ind}${rawRet} ${result} = new ${rawRet}(${data}.Count);`);
                lines.push(`${ind}for (int ${index} = 0; ${index} < ${data}.Count; ${index}++)`, `${ind}{`);
                lines.push(`${ind}${this.indentUnit}${result}.Add(new ${element}(${data}[${index}]));`);
                lines.push(`${ind}}`, `${ind}return ${result};`);
                return;
            }
            // Returning a promise in JS implicitly waits for its result. Apply
            // conversions to the value, never to the Task or state machine.
            if (this.currentMethodIsAsync && stmt.value.kind === 'methodCall' && stmt.value.receiver.kind === 'thisRef' && valType.startsWith('Task<')) {
                lines.push(`${ind}return ${this.coerceRaw(`(await ${this.printExpr(stmt.value)})`, unwrapTaskType(valType), rawRet)};`);
                return;
            }
            if (rawRet === 'ccxt.pro.IOrderBook' && stmt.value.kind === 'methodCall' && stmt.value.method === 'limit'
                && (this.currentMethod?.name === 'watchOrderBook' || this.currentMethod?.name === 'watchOrderBookForSymbols')) {
                lines.push(`${ind}return ${this.printExpr(stmt.value)}.Copy();`);
                return;
            }
            const coerced = this.coerceExpr(stmt.value, rawRet, valType);
            lines.push(`${ind}return ${coerced};`);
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

    private isEndpointResult(name: string): boolean {
        const flow = this.localFlow(name);
        return !!flow && !flow.writes.length && !flow.slots.length && flow.init?.kind === 'awaitExpr'
            && flow.init.expr.kind === 'methodCall' && !!flow.init.expr.isImplicitApi;
    }

    private printIfStmt(stmt: Extract<IRStmt, { kind: 'ifStmt' }>, level: number, isElseIf: boolean, lines: string[]): void {
        const ind = indentOf(level, this.indentUnit);
        // Unlike object-valued endpoints, a sealed scalar or a collection
        // cannot hold JSON text. Keep the surviving block's scope intact.
        const cond = stmt.cond;
        if (cond.kind === 'typeCheck' && cond.check === 'isString' && cond.target.kind === 'varRef') {
            const type = this.inferExprCsType(cond.target);
            if (isListCsType(type) || isDictCsType(type) || isStructCsType(type) || isValueCsType(type) || isNullableValueCsType(type)) {
                const live = cond.negated ? stmt.thenBody : stmt.elseBody;
                if (live?.length) {
                    if (isElseIf) lines.push(`${ind}else`);
                    lines.push(`${ind}{`);
                    this.pushScope();
                    for (const s of live) this.printStmt(s, level + 1, lines);
                    this.popScope();
                    lines.push(`${ind}}`);
                }
                return;
            }
        }
        // Bind only the immediately guarded copy. Later reads may have been
        // reassigned and must not see the pattern variable from this branch.
        const first = stmt.thenBody[0];
        let rows: string | undefined;
        let listView: VarScope['listView'];
        if (cond.kind === 'typeCheck' && cond.check === 'isArray' && !cond.negated && cond.target.kind === 'varRef') {
            // Generic lists are invariant. Use a branch-local non-generic view
            // for length and index reads, retaining the original value for calls.
            if (this.classMethodSignatures.get(this.currentMethod!.name)?.polymorphicListParam === cond.target.name) {
                listView = { target: this.printExpr(cond.target), name: this.nextTemp('_list') };
            } else if (first?.kind === 'assign' && first.target.kind === 'varRef' && this.inferExprCsType(first.target) === 'IList<object>') {
                let value = first.value;
                while (value.kind === 'paren' || (value.kind === 'cast' && value.targetType.kind === 'array')) value = value.expr;
                if (value.kind === 'varRef' && value.name === cond.target.name) rows = this.nextTemp('_rows');
            }
        }
        const condCode = listView ? `${listView.target} is System.Collections.IList ${listView.name}`
            : rows && cond.kind === 'typeCheck' ? `${this.printExpr(cond.target)} is IList<object> ${rows}` : this.printBoolExpr(cond);
        const prefix = isElseIf ? `${ind}else if` : `${ind}if`;
        lines.push(`${prefix} (${condCode})`);
        lines.push(`${ind}{`);
        this.pushScope();
        if (listView) this.scopes[this.scopes.length - 1].listView = listView;
        for (const s of stmt.thenBody) {
            if (rows && s === first && s.kind === 'assign') {
                const bodyInd = indentOf(level + 1, this.indentUnit);
                this.printLeadingComments(s.comments, bodyInd, lines);
                lines.push(`${bodyInd}${this.printExpr(s.target)} = ${rows};`);
            } else this.printStmt(s, level + 1, lines);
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

    // Both branches select the same row, either by position or by indexBy.
    // A TS `as Dict` does not make an Account castable to IDictionary.
    private indexedStructSeed(name: string): string | undefined {
        const flow = this.localFlow(name);
        if (!flow || flow.slots.length || !flow.reads.length || !flow.writes.some(w => w.kind === 'arrGet')) return undefined;
        let row: string | undefined;
        for (let write of flow.writes) {
            if (write.kind === 'cast' && write.targetType.kind === 'dict') write = write.expr;
            let type: string | undefined;
            if (write.kind === 'arrGet') type = this.inferExprCsType(write);
            else if (write.kind === 'methodCall' && write.receiver.kind === 'thisRef' && write.method === 'safeDict'
                && write.args.length === 2 && write.args[0].kind === 'varRef') {
                const index = this.localFlow(write.args[0].name);
                if (!index || index.writes.length || index.slots.length || index.init?.kind !== 'methodCall'
                    || index.init.receiver.kind !== 'thisRef' || index.init.method !== 'indexBy') return undefined;
                type = /^Dictionary<string, (ccxt\.\w+)>$/.exec(this.inferExprCsType(index.init))?.[1];
            }
            if (!type || !this.baseContracts?.structFields.has(type) || (row && type !== row)) return undefined;
            row = type;
        }
        if (row && flow.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.args[0] === ref && parent.args[1] && this.fieldRead(ref, parent.args[1], `${row}?`, parent.method, parent.args[2]))) return `${row}?`;
        return undefined;
    }

    private printStructWrite(target: IRExpr, key: IRExpr, value: IRExpr, valueType?: string): string | undefined {
        // `(parsed as Dict)['fees']` has the same storage as `parsed['fees']`.
        while (target.kind === 'paren' || (target.kind === 'cast' && target.targetType.kind === 'dict')) {
            target = target.expr;
        }
        if (target.kind !== 'varRef') return undefined;
        const type = this.inferExprCsType(target);
        const field = key.kind === 'strLit' ? this.structField(type, key.value) : undefined;
        if (!field || key.kind !== 'strLit') {
            const wrapper = this.baseContracts?.wrappers.get(type);
            if (!wrapper) return undefined;
            const index = this.coerceExpr(key, 'string');
            return `${this.printExpr(target)}.${wrapper.field}[${index}] = ${this.coerceExpr(value, wrapper.valType, valueType)}`;
        }
        const fieldType = field.type;
        const lhs = `${this.printExpr(target)}.${field.name}`;
        const src = valueType ?? this.inferExprCsType(value);
        if (src === 'null') return `${lhs} = default(${fieldType})`;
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
            if (isStructCsType(varType) && value.kind === 'cast' && value.targetType.kind === 'dict'
                && `${this.inferExprCsType(value.expr)}?` === varType) {
                lines.push(`${ind}${csName} = ${this.printExpr(value.expr)};`);
                return;
            }
            if ((varType === 'List<Task>' || varType.startsWith('List<Task<')) && value.kind === 'arrayLit') {
                lines.push(`${ind}${csName} = ${this.promiseArray(varType, this.promiseItems(value))};`);
                return;
            }
            if (value.kind === 'awaitExpr' && value.expr.kind === 'promiseAll') {
                const batch = this.promiseBatch(value.expr.arg, ind, lines);
                const awaited = this.promiseResult(batch, ind, lines);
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
                        lines.push(`${ind}foreach (var _rk in ${ksCode}) { if (_rk != null) ${clientCode}.subscriptions.Remove(_rk.ToString()); }`);
                    } else {
                        const kCode = this.coerceExpr(keyArg, 'string');
                        lines.push(`${ind}${clientCode}.subscriptions.Remove(${kCode});`);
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
            if (this.isUrlTable(target)) lines.push(`${ind}this.RefreshUrlsViews();`);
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
            if (this.isUrlTable(target.target)) lines.push(`${ind}this.RefreshUrlsViews();`);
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

    protected printExpr(expr: IRExpr, expectedCsType?: string, feeTiers = false): string {
        if ((expr.kind === 'arrLen' || expr.kind === 'arrGet') && expr.target.kind === 'varRef') {
            const target = csharpIdent(expr.target.name);
            for (let i = this.scopes.length - 1; i >= 0; i--) {
                const { vars, listView } = this.scopes[i];
                if (vars.has(target)) break;
                if (listView?.target === target) {
                    return expr.kind === 'arrLen' ? `${listView.name}.Count` : `${listView.name}[${this.coerceExpr(expr.index, 'int')}]`;
                }
            }
        }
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
            const elems = expr.elements.map(({ expr: item }) => {
                if (feeTiers && item.kind === 'methodCall' && item.receiver.kind === 'thisRef' && item.method === 'parseNumber'
                    && item.args.length === 1 && item.args[0].kind === 'strLit' && /^-?\d+(\.\d+)?$/.test(item.args[0].value)) {
                    const number = item.args[0].value;
                    return number.includes('.') ? number : `${number}.0`;
                }
                return feeTiers ? this.printExpr(item, undefined, true) : this.printPayload(item);
            });
            return `new List<object>() { ${elems.join(', ')} }`;
        }
        case 'dictLit': {
            if (expr.entries.length === 0) {
                if (expectedCsType && (expectedCsType === LIST_BUCKETS || structMapValue(expectedCsType))) return `new ${expectedCsType}()`;
                return 'new Dictionary<string, object>() {}';
            }
            const parts: string[] = [];
            for (const entry of expr.entries) {
                const k = this.coerceExpr(entry.key, 'string');
                const tiers = feeTiers || (this.currentMethod?.name === 'describe' && entry.key.kind === 'strLit' && entry.key.value === 'tiers');
                const v = tiers ? this.printExpr(entry.value, undefined, true) : this.printPayload(entry.value);
                parts.push(`{ ${k}, ${v} }`);
            }
            if (this.multiline && (parts.length > 1 || parts[0].includes('\n'))) {
                const ind = indentOf(this.scopes.length + 1, this.indentUnit);
                const entries = parts.map(part => ind + this.indentUnit + part.split('\n').join('\n' + this.indentUnit));
                return `new Dictionary<string, object>() {\n${entries.join(',\n')}\n${ind}}`;
            }
            return `new Dictionary<string, object>() { ${parts.join(', ')} }`;
        }
        case 'varRef': {
            if (this.nullPayloads.has(expr)) return 'null';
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
                    const clsSig = this.classMethodSignatures.get(expr.prop) ?? this.inheritedMethods.get(expr.prop);
                    const baseContract = this.selectBaseContract(expr.prop);
                    const methodName = clsSig?.csName ?? baseContract?.csName ?? csharpIdent(expr.prop);
                    // A callback passed to spawn has no contextual type argument.
                    return `this.${methodName}${this.genericWatches.has(expr.prop) ? '<object>' : ''}`;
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
            const lhs = { kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.type } as const;
            const rhs = this.coerceExpr(expr.value, this.inferExprCsType(lhs));
            return `(${this.printExpr(lhs)} = ${rhs})`;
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
            const nonNull = this.isProvenNonNullList(expr.target);
            if (tt === 'IReadOnlyList<object>') {
                const raw = this.printExpr(expr.target);
                return nonNull ? `(${raw}).Count` : `((${raw})?.Count ?? 0)`;
            }
            if (tt === 'byte[]') {
                const raw = this.printExpr(expr.target);
                return nonNull ? `(${raw}).Length` : `((${raw})?.Length ?? 0)`;
            }
            const t = this.printListTarget(expr.target);
            return nonNull ? `(${t}).Count` : `((${t})?.Count ?? 0)`;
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
            const read = this.indexRead(expr.target, expr.key, tgtType);
            if (read) return read.render();
            const keyCode = this.coerceExpr(expr.key, 'string');
            if (tgtType === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>' || tgtType === 'Dictionary<string, List<ccxt.OHLCV>>') {
                return this.printSafeDictLookup(this.printExpr(expr.target), expr.key, keyCode);
            }
            // Typed dictionaries: this.ohlcvs[symbol], this.clients[url], this.markets_by_id[id], etc.
            if (tgtType === LIST_BUCKETS || tgtType === 'IDictionary<string, IDictionary<string, object>>'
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
            if (tt !== DICT_ROWS && this.returnLocalTypes.get(expr) === 'Dictionary<string, object>') {
                return `((Dictionary<string, object>)${a}[${idx}])`;
            }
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
            const slot = this.inferExprCsType({ kind: 'arrGet', target: expr.target, index: expr.index, type: expr.type });
            const v = this.coerceExpr(expr.value, slot);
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
            if (tgtType === LIST_BUCKETS || tgtType.startsWith('IDictionary<') || isDictCsType(tgtType) || tgtType.startsWith('OwnedTable<')) {
                // A nested lookup (e.g. ohlcvs[symbol]) binds its own out
                // variables, and must not be evaluated twice in one scope.
                if (expr.target.kind === 'dictGet' || expr.target.kind === 'methodCall') {
                    const map = this.nextTemp('_map');
                    const key = this.nextTemp('_key');
                    return `(${d} is { } ${map} && (${k}) is string ${key} && ${map}.ContainsKey(${key}))`;
                }
                if (expr.key.kind === 'strLit') {
                    return `(${d} != null && ${d}.ContainsKey(${k}))`;
                }
                if (this.repeatableKey(expr.key)) {
                    return `(${d} != null && ${k} != null && ${d}.ContainsKey(${k}))`;
                }
                const tmpK = this.nextTemp('_hk');
                return `(${d} != null && (${k}) is { } ${tmpK} && ${d}.ContainsKey(${tmpK}))`;
            }
            // Some inherited signatures intentionally expose object (including
            // string-or-row responses). A non-map must fail the test, not throw.
            const wrapper = this.baseContracts?.wrappers.get(tgtType);
            const map = wrapper ? `(${d}).${wrapper.field}` : `(${d} as IDictionary<string, object>)`;
            if (expr.key.kind === 'strLit') return `(${map}?.ContainsKey(${k}) == true)`;
            if (this.repeatableKey(expr.key)) return `(${k} != null && ${map}?.ContainsKey(${k}) == true)`;
            const key = this.nextTemp('_key');
            return `((${k}) is { } ${key} && ${map}?.ContainsKey(${key}) == true)`;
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
            if (tt === 'string' || tt === 'string?') return t;
            if (expr.target.kind === 'nullLit') return '((object)null).ToString()';
            return this.isSimpleTarget(expr.target) || expr.target.kind === 'methodCall' ? `${t}.ToString()` : `(${t}).ToString()`;
        }
        case 'arrPush': {
            const arrT = this.inferExprCsType(expr.target);
            const a = this.printListTarget(expr.target);
            if (arrT === 'List<Task>' || arrT.startsWith('List<Task<')) {
                const slot = this.promisePushNames.get(expr.item);
                return `${a}.Add(${slot ? `${slot} = ` : ''}${this.printExpr(expr.item)})`;
            }
            const structElem = arrT === 'List<string>' ? 'string' : isStructListCsType(arrT);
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
            const view = this.dictionaryView(expr.target);
            if (view) return `new List<object>(${view}?.Keys ?? Array.Empty<string>())`;
            const type = this.inferExprCsType(expr.target);
            const wrapper = this.baseContracts?.wrappers.get(type);
            if (wrapper) {
                const dict = this.nextTemp('_keys');
                return `((${this.printExpr(expr.target)}).${wrapper.field} is { } ${dict} ? new List<object>(${dict}.Keys) : new List<object>())`;
            }
            if (this.baseContracts?.structFields.has(type) && BASE_FROM_HELPERS[type]) {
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
            const a = this.printPayload(expr.arg);
            return `this.json(${a})`;
        }
        case 'promiseAll': {
            const batch = this.promiseBatch(expr.arg, '', []);
            if (!batch.element) throw new Error(`C# ${this.className}.${this.currentMethod?.name}: mixed Promise.all requires statement lowering`);
            return batch.join;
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
            const literal = this.integerText(expr.arg);
            return literal === undefined ? `this.parseToInt(${this.printExpr(expr.arg)})` : `${literal}L`;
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
            if (this.multiline && l.length + r.length > 200) {
                const ind = indentOf(this.scopes.length + 2, this.indentUnit);
                return `(${l} ${op}\n${ind}${r.split('\n').join('\n' + this.indentUnit)})`;
            }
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
            return `await ${this.printExpr(expr.expr, expectedCsType)}`;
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
                // TS aliases like OHLCV = number[] erase the row in a cast. The
                // injected pagination delegate still proves the concrete List<T>.
                if (isStructListCsType(srcT)) return this.printExpr(expr.expr);
                const elem = unwrapNullable(expr.targetType.elem);
                if (elem.kind !== 'struct' && (srcT === 'List<object>' || srcT === 'IList<object>')) {
                    return this.printExpr(expr.expr);
                }
                if (elem.kind !== 'struct' && (srcT === 'object' || srcT === 'System.Collections.ICollection')) {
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

    private repeatableKey(key: IRExpr): boolean {
        while (key.kind === 'cast' || key.kind === 'paren') key = key.expr;
        return this.isSimpleTarget(key) || (key.kind === 'arrGet' && key.target.kind === 'varRef'
            && (key.index.kind === 'intLit' || key.index.kind === 'varRef') && isListCsType(this.inferExprCsType(key.target)));
    }

    private printSafeDictLookup(dictCode: string, keyExpr: IRExpr, keyCode: string): string {
        if (keyExpr.kind === 'strLit') {
            return `(${dictCode} != null && ${dictCode}.ContainsKey(${keyCode}) ? ${dictCode}[${keyCode}] : null)`;
        }
        if (this.repeatableKey(keyExpr)) {
            return `(${dictCode} != null && ${keyCode} != null && ${dictCode}.ContainsKey(${keyCode}) ? ${dictCode}[${keyCode}] : null)`;
        }
        const tmpK = this.nextTemp('_k');
        return `(${dictCode} != null && (${keyCode}) is { } ${tmpK} && ${dictCode}.ContainsKey(${tmpK}) ? ${dictCode}[${tmpK}] : null)`;
    }

    private integerText(expr: IRExpr): number | undefined {
        if (expr.kind !== 'strLit' || !/^[+-]?\d+$/.test(expr.value)) return undefined;
        const value = Number(expr.value);
        return Number.isSafeInteger(value) ? value : undefined;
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
        // An override may expose a required scalar even when the source tests
        // it for absence. Lift only at that boundary, without boxing it.
        if (isValueCsType(type)) return `${negated ? '' : '!'}((${type}?)${code}).HasValue`;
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
            const wrapper = this.baseContracts?.wrappers.get(this.inferExprCsType(expr.target));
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
            // Constant patterns compare the actual box, not reference identity.
            if (lt === 'object' || rt === 'object') {
                const literal = lt === 'object' ? expr.right : expr.left;
                const value = lt === 'object' ? expr.left : expr.right;
                if (literal.kind === 'boolLit' || literal.kind === 'strLit') {
                    return `(${this.printExpr(value)} is ${expr.op === 'neq' ? 'not ' : ''}${this.printExpr(literal)})`;
                }
            }
            if ((lt === 'bool' || lt === 'bool?') && (rt === 'bool' || rt === 'bool?')) {
                return `(${this.printExpr(expr.left)} ${csOp} ${this.printExpr(expr.right)})`;
            }
            if (lt === 'object' || rt === 'object') {
                const lStr = lt === 'string' || lt === 'string?' || (lt === 'object' && unwrapNullable(expr.left.type).kind === 'string');
                const rStr = rt === 'string' || rt === 'string?' || (rt === 'object' && unwrapNullable(expr.right.type).kind === 'string');
                if (lStr && rStr) {
                    const lCode = lt === 'object' ? this.coerceExpr(expr.left, 'string', lt) : this.printExpr(expr.left);
                    const rCode = rt === 'object' ? this.coerceExpr(expr.right, 'string', rt) : this.printExpr(expr.right);
                    return `(${lCode} ${csOp} ${rCode})`;
                }
                const lBool = lt === 'bool' || lt === 'bool?' || (lt === 'object' && unwrapNullable(expr.left.type).kind === 'bool');
                const rBool = rt === 'bool' || rt === 'bool?' || (rt === 'object' && unwrapNullable(expr.right.type).kind === 'bool');
                if (lBool && rBool) {
                    const lCode = lt === 'object' ? this.coerceExpr(expr.left, 'bool?', lt) : this.printExpr(expr.left);
                    const rCode = rt === 'object' ? this.coerceExpr(expr.right, 'bool?', rt) : this.printExpr(expr.right);
                    return `(${lCode} ${csOp} ${rCode})`;
                }
            }
            if (this.isNumericCsType(lt) && this.isNumericCsType(rt)) {
                const numT = (lt.startsWith('double') || rt.startsWith('double')) ? 'double?' : 'Int64?';
                if (!isNullableValueCsType(lt) && !isNullableValueCsType(rt)) {
                    const baseT = numT.slice(0, -1);
                    return `(${this.coerceExpr(expr.left, baseT, lt)} ${csOp} ${this.coerceExpr(expr.right, baseT, rt)})`;
                }
                return `(${this.coerceExpr(expr.left, numT, lt)} ${csOp} ${this.coerceExpr(expr.right, numT, rt)})`;
            }
            if (lt === 'object' || rt === 'object') throw new Error(`C# ${this.currentMethod?.name}: equality needs a typed operand (${lt}, ${rt})`);
            return `(${this.printExpr(expr.left)} ${csOp} ${this.printExpr(expr.right)})`;
        }

        // Relational: <, <=, >, >=
        if ((lt === 'string' || lt === 'string?') && (rt === 'string' || rt === 'string?')) {
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right);
            return `(String.CompareOrdinal(${l}, ${r}) ${csOp} 0)`;
        }
        // Lifted relational operators return false for a missing operand.
        // Coalescing to zero here would change both ordering and presence.
        const useDouble = lt === 'double' || lt === 'double?' || rt === 'double' || rt === 'double?';
        const lifted = lt === 'Int64?' || rt === 'Int64?' || lt === 'double?' || rt === 'double?';
        const targetNum = (useDouble ? 'double' : 'Int64') + (lifted ? '?' : '');
        const operand = (value: IRExpr, type: string) => {
            if (lifted && type === 'object' && useDouble) return `this.parseNumber(${this.printExpr(value)})`;
            return this.coerceExpr(value, targetNum, type);
        };
        return `(${operand(expr.left, lt)} ${csOp} ${operand(expr.right, rt)})`;
    }

    private arithmeticType(expr: Extract<IRExpr, { kind: 'arith' }>, lt: string, rt: string): string {
        if (expr.op === 'div' || expr.op === 'pow') return 'double';
        // Keep division floating point, but scale an integral bucket index
        // as Int64 so the product retains its exact box in heterogeneous rows.
        if (expr.op === 'mul' && expr.right) {
            const floor = isIntegralCsType(rt) ? expr.left : isIntegralCsType(lt) ? expr.right : undefined;
            if (floor?.kind === 'mathUnary' && floor.op === 'floor') return 'Int64';
        }
        return lt.startsWith('double') || rt.startsWith('double') ? 'double' : 'Int64';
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
        const target = this.arithmeticType(expr, lt, rt);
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
        if (t === 'object' && expr.kind === 'dictGet' && unwrapNullable(expr.type).kind === 'bool') {
            return `(${code} is true)`;
        }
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
        throw new Error(`C# ${this.currentMethod?.name}: truthiness needs a typed operand (${t}: ${code})`);
    }

    // -----------------------------------------------------------------------
    // Call & construction emission
    // -----------------------------------------------------------------------

    private isUrlTable(expr: IRExpr): boolean {
        while (expr.kind === 'cast' || expr.kind === 'paren' || expr.kind === 'dictGet') expr = expr.kind === 'dictGet' ? expr.target : expr.expr;
        return expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.prop === 'urls';
    }

    private isUrlsApi(expr: IRExpr): boolean {
        while (expr.kind === 'cast' || expr.kind === 'paren') expr = expr.expr;
        return expr.kind === 'dictGet' && expr.target.kind === 'propGet' && expr.target.target.kind === 'thisRef'
            && expr.target.prop === 'urls' && expr.key.kind === 'strLit' && expr.key.value === 'api';
    }

    // urlsApi values can be strings OR section dictionaries. Use the latter
    // view only when the consumer asks for another dictionary lookup.
    private indexRead(source: IRExpr, key: IRExpr, type: string, method?: string, fallback?: IRExpr) {
        const dict = 'IDictionary<string, object>';
        const missing = (target: string) => fallback ? this.coerceExpr(fallback, target) : 'null';
        if ((type === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>' && method === 'safeDict'
            && (!fallback || (fallback.kind === 'dictLit' && !fallback.entries.length)))
            || (type === 'Dictionary<string, List<ccxt.OHLCV>>' && method === 'safeList'
            && (!fallback || (fallback.kind === 'arrayLit' && !fallback.elements.length)))) {
            const value = type.slice('Dictionary<string, '.length, -1);
            return { type: value, render: () => this.tableRead(this.printExpr(source), key, fallback ? `new ${value}()` : 'null', value) };
        }
        if (source.kind === 'propGet' && source.target.kind === 'thisRef' && source.prop === 'urls'
            && key.kind === 'strLit' && key.value === 'api' && (!method || method === 'safeDict' || method === 'safeValue')) {
            return { type: dict, render: () => fallback ? `(this.urlsApi ?? ${missing(dict)})` : 'this.urlsApi' };
        }
        if (method === 'safeDict' && this.isUrlsApi(source)) {
            return { type: dict, render: () => this.tableRead('this.urlsApiSections', key, missing(dict)) };
        }
        if (method === 'safeValue' && this.isUrlTable(source)) {
            return { type: 'object', render: () => {
                const table = this.printExpr(source);
                return this.tableRead(isDictCsType(type) ? table : `(${table} as ${dict})`, key, missing('object'), undefined, true);
            } };
        }
        if (!method && source.kind === 'dictGet' && this.isUrlsApi(source.target)) {
            return { type: 'object', render: () => this.tableRead(this.tableRead('this.urlsApiSections', source.key), key) };
        }
        if (!method && this.isUrlsApi(source)) {
            return { type: 'object', render: () => this.tableRead('this.urlsApi', key) };
        }
        if (source.kind === 'propGet' && (source.prop === 'futures' || source.prop === 'subscriptions')
            && this.inferExprCsType(source.target) === 'WebSocketClient') {
            if (source.prop === 'futures') {
                if (!method || method === 'safeValue') {
                    const future = 'ccxt.BaseExchange.Future';
                    return { type: future, render: () => {
                        const read = `${this.printExpr(source.target)}.getFuture(${this.coerceExpr(key, 'string')})`;
                        return fallback ? `(${read} ?? ${missing(future)})` : read;
                    } };
                }
            } else {
                // Subscriptions are heterogeneous. Use the client's atomic read
                // for raw values; keep safeDict for unproven dictionary rows.
                const read = () => `${this.printExpr(source.target)}.getSubscription(${this.coerceExpr(key, 'string')})`;
                if (!method || method === 'safeValue') {
                    return { type: 'object', render: () => fallback ? `(${read()} ?? ${missing('object')})` : read() };
                }
                if (method === 'safeBool' && fallback?.kind === 'boolLit' && !fallback.value) {
                    return { type: 'bool', render: () => `(${read()} is true)` };
                }
            }
        }
        if (source.kind === 'propGet' && source.target.kind === 'thisRef' && source.prop === 'ohlcvs'
            && (!method || method === 'safeDict' || method === 'safeValue')) {
            return { type: dict, render: () => this.tableRead('this.ohlcvs', key, missing(dict)) };
        }
        const rows = source.kind === 'dictGet' ? source.target
            : source.kind === 'methodCall' && source.receiver.kind === 'thisRef' && source.method === 'safeDict' ? source.args[0] : undefined;
        if (rows?.kind === 'propGet' && rows.target.kind === 'thisRef' && rows.prop === 'ohlcvs' && (!method || method === 'safeValue')) {
            const cache = 'ccxt.pro.ArrayCacheByTimestamp';
            return { type: cache, render: () => this.tableRead(this.printExpr(source), key, missing(cache), cache) };
        }
        return this.fieldRead(source, key, type, method, fallback) ?? this.wrapperRead(source, key, type, method, fallback);
    }

    private structField(type: string, key: string) {
        const owner = type.replace(/\?$/, '');
        return this.baseContracts?.structFields.get(owner.startsWith('ccxt.') ? owner : `ccxt.${owner}`)?.get(key);
    }

    // Keep the receiver and key single-evaluation, even for nested maps and
    // concurrent/actor-owned tables. A missing row is not an indexer exception.
    private tableRead(table: string, key: IRExpr, missing = 'null', asType?: string, skipEmpty = false): string {
        const item = this.nextTemp('_item');
        const k = key.kind === 'strLit' ? this.printExpr(key) : this.nextTemp('_key');
        const guard = key.kind === 'strLit' ? '' : `(${this.coerceExpr(key, 'string')}) is string ${k} && `;
        const found = asType ? this.nextTemp('_found') : item;
        const check = asType ? ` && ${item} is ${asType} ${found}` : skipEmpty ? ` && ${item} is not (null or "")` : '';
        return `(${guard}${table}?.TryGetValue(${k}, out var ${item}) == true${check} ? ${found} : ${missing})`;
    }

    // Both struct and tuple string slots are statically typed. Preserve
    // safeString's empty-string default without evaluating the producer twice.
    private nonEmptyString(access: string, fallback: string): string {
        const text = this.nextTemp('_text');
        return `(${access} is { Length: > 0 } ${text} ? ${text} : ${fallback})`;
    }

    private fieldRead(source: IRExpr, key: IRExpr, type: string, method?: string, fallback?: IRExpr, row?: () => string) {
        if (key.kind !== 'strLit') return undefined;
        const field = this.structField(type, key.value);
        if (!field) return undefined;
        const nullable = type.endsWith('?');
        const member = nullable && isValueCsType(field.type) ? `${field.type}?` : field.type;
        const numericString = method === 'safeString' && this.isNumericCsType(member);
        const stringRead = member === 'string' && (method === 'safeString' || method === 'safeValue');
        const sequence = method === 'safeList' && member.startsWith('IEnumerable<');
        if (method && method !== 'safeValue' && !stringRead && !numericString
            && !(method === 'safeInteger' && member === 'Int64?')
            && !(method === 'safeNumber' && member === 'double?')
            && !(method === 'safeBool' && (member === 'bool?' || member === 'bool'))
            && !(method === 'safeDict' && (isDictCsType(member) || isStructCsType(member)))
            && !(method === 'safeList' && (isListCsType(member) || sequence))) return undefined;
        const result = numericString ? 'string' : sequence ? `List${member.slice('IEnumerable'.length)}` : member;
        const hasDefault = fallback && fallback.kind !== 'nullLit';
        // A missing child maps to the literal default, not to the dictionary
        // representation of a default struct (which adds keys with null values).
        if (hasDefault && method === 'safeDict' && isStructCsType(member) && isDictCsType(this.inferExprCsType(fallback))) return undefined;
        if (hasDefault && method === 'safeValue') {
            const other = this.inferExprCsType(fallback);
            if (other !== result && `${other}?` !== result && !(other === 'int' && result === 'Int64?')
                && !(isDictCsType(other) && isDictCsType(result))) return undefined;
        }
        const resultType = hasDefault && isDictCsType(result) ? 'IDictionary<string, object>' : result;
        return { type: resultType, render: () => {
            const name = row ? row() : this.printExpr(source);
            const access = `${source.kind === 'varRef' ? name : `(${name})`}${nullable ? '?.' : '.'}${field.name}`;
            let other = hasDefault ? this.coerceExpr(fallback, resultType) : 'null';
            if (hasDefault && resultType.endsWith('?') && this.inferExprCsType(fallback) !== resultType) other = `(${resultType})${other}`;
            if (stringRead) return this.nonEmptyString(access, other);
            const value = numericString ? `${access}?.ToString(System.Globalization.CultureInfo.InvariantCulture)`
                : sequence ? `${access}?.ToList()` : access;
            return hasDefault && !isValueCsType(result) ? `(${value} ?? ${other})` : value;
        } };
    }

    private wrapperRead(source: IRExpr, key: IRExpr, type: string, method?: string, fallback?: IRExpr) {
        if (method && !['safeDict', 'safeValue', 'safeList'].includes(method)) return undefined;
        const wrapper = this.baseContracts?.wrappers.get(type);
        const value = wrapper?.valType ?? structMapValue(type);
        if (!value || (method === 'safeList' && !isListCsType(value)) || (method === 'safeDict' && isListCsType(value))) return undefined;
        // A declared member (info, timestamp, etc.) is never a symbol lookup.
        if (key.kind === 'strLit' && this.structField(type, key.value)) return undefined;
        return { type: value, render: () => {
            const row = this.printExpr(source);
            const table = wrapper ? `(${row}).${wrapper.field}` : `(${row})`;
            const missing = !fallback || fallback.kind === 'nullLit' ? `default(${value})` : this.coerceExpr(fallback, value);
            if (!wrapper && source.kind === 'varRef' && key.kind === 'varRef' && this.inferExprCsType(key) === 'string') {
                const k = this.printExpr(key);
                const item = this.nextTemp('_item');
                return `(${k} != null && ${row}?.TryGetValue(${k}, out var ${item}) == true ? ${item} : ${missing})`;
            }
            return this.tableRead(table, key, missing);
        } };
    }

    // At typed core boundaries the backing value may be a struct or tuple, not
    // the IDictionary/IList consumed by Exchange.SafeMethods. Match the same
    // contract when inferring the call's result and when printing the access.
    private typedRead(expr: Extract<IRExpr, { kind: 'methodCall' }>, memberOnly = false): { type: string; render: () => string } | undefined {
        const [source, key, fallback] = expr.args;
        if (!source || !key || (!expr.method.startsWith('safe') && expr.method !== 'extend')) return undefined;
        if (expr.method === 'extend' && source.kind === 'dictLit' && !source.entries.length && !fallback) {
            const result = this.inferExprCsType(key);
            if (result === 'ccxt.DepositAddresses' || result === 'ccxt.LedgerEntry') return { type: result, render: () => this.printExpr(key) };
        }
        const type = this.inferExprCsType(source);
        // A nested safeDict(list, i) used only to access a member does not
        // need a dictionary adapter even when the row has no public From*.
        if (source.kind === 'methodCall' && source.receiver.kind === 'thisRef' && source.method === 'safeDict'
            && isDictCsType(type) && key.kind === 'strLit' && source.args[0]?.kind === 'varRef') {
            const row = this.typedRead(source, true);
            if (row && isStructCsType(row.type)) {
                const read = this.fieldRead(source, key, row.type, expr.method, fallback, row.render);
                if (read) return read;
            }
        }
        if (type.startsWith('(')) {
            const index = this.extractConstInt(key);
            const elem = index === null ? undefined : this.parseCsTupleType(type)?.[index];
            const stringRead = expr.method === 'safeString' && (elem === 'string' || elem === 'string?' || elem === 'object');
            if (index !== null && elem && (stringRead || (expr.method === 'safeList' && isListCsType(elem))
                || (expr.method === 'safeDict' && isDictCsType(elem)) || (expr.method === 'safeBool' && elem === 'bool?'))) {
                return { type: stringRead ? 'string?' : elem, render: () => {
                    const item = `${source.kind === 'varRef' ? this.printExpr(source) : `(${this.printExpr(source)})`}.Item${index + 1}`;
                    if (stringRead) return `ccxt.BaseExchange.SafeStringValue(${item}${fallback ? ', ' + this.printExpr(fallback) : ''})`;
                    return fallback ? `(${item} ?? ${this.coerceExpr(fallback, elem)})` : item;
                } };
            }
        }
        const element = isStructListCsType(type);
        if (expr.method === 'safeDict' && source.kind === 'varRef' && (key.kind === 'varRef' || key.kind === 'intLit' || key.kind === 'arith')
            && element && this.baseContracts?.structFields.has(element) && (memberOnly || unwrapTaskType(this.currentMethodReturnCs) === element
                || !BASE_FROM_HELPERS[type] || BASE_FROM_HELPERS[element])) {
            return { type: element, render: () => {
                const list = this.printExpr(source);
                const index = this.coerceExpr(key, 'Int64');
                const idx = key.kind === 'arith' ? this.nextTemp('_index') : index;
                const guard = key.kind === 'arith' ? `(${index}) is var ${idx} && ` : '';
                const missing = !fallback || fallback.kind === 'nullLit' ? `default(${element})` : this.coerceExpr(fallback, element);
                if (key.kind === 'intLit' && key.value >= 0 && key.value <= 2147483647) {
                    return `(${list} != null && ${key.value} < ${list}.Count ? ${list}[${key.value}] : ${missing})`;
                }
                return `(${guard}${list} != null && ${idx} >= 0 && ${idx} < ${list}.Count ? ${list}[(int)${idx}] : ${missing})`;
            } };
        }
        return this.indexRead(source, key, type, expr.method, fallback);
    }

    private isPureShapeKey(expr: IRExpr, depth = 0): boolean {
        if (depth > 4) return false;
        switch (expr.kind) {
        case 'strLit':
        case 'intLit':
        case 'varRef':
            return true;
        case 'paren':
            return this.isPureShapeKey(expr.expr, depth + 1);
        case 'propGet':
            return expr.target.kind === 'thisRef';
        case 'strConcat':
            return this.isPureShapeKey(expr.left, depth + 1) && this.isPureShapeKey(expr.right, depth + 1);
        case 'numAdd':
            return this.isPureShapeKey(expr.left, depth + 1) && this.isPureShapeKey(expr.right, depth + 1);
        case 'arith':
            return expr.op !== 'div' && expr.op !== 'mod' && expr.op !== 'pow'
                && this.isPureShapeKey(expr.left, depth + 1)
                && (!expr.right || this.isPureShapeKey(expr.right, depth + 1));
        case 'dictGet':
            return this.isPureShapeKey(expr.target, depth + 1) && this.isPureShapeKey(expr.key, depth + 1);
        default:
            return false;
        }
    }

    private isPureShapeFallback(expr: IRExpr, depth = 0): boolean {
        if (depth > 4) return false;
        switch (expr.kind) {
        case 'nullLit':
        case 'boolLit':
        case 'intLit':
        case 'floatLit':
        case 'strLit':
        case 'varRef':
        case 'thisRef':
            return true;
        case 'paren':
            return this.isPureShapeFallback(expr.expr, depth + 1);
        case 'propGet':
            return expr.target.kind === 'thisRef';
        case 'dictLit':
            return expr.entries.every(e => this.isPureShapeFallback(e.key, depth + 1) && this.isPureShapeFallback(e.value, depth + 1));
        case 'arrayLit':
            return expr.elements.every(e => !e.spread && this.isPureShapeFallback(e.expr, depth + 1));
        case 'dictGet':
            return this.isPureShapeFallback(expr.target, depth + 1) && this.isPureShapeFallback(expr.key, depth + 1);
        case 'methodCall':
            return depth < 2 && expr.receiver.kind === 'thisRef'
                && (expr.method === 'safeBool' || expr.method === 'safeDict' || expr.method === 'safeList')
                && expr.args.every(a => this.isPureShapeFallback(a, depth + 1));
        default:
            return false;
        }
    }

    private isObjectListCsType(csType: string): boolean {
        return csType === 'List<object>' || csType === 'IList<object>' || csType === 'IReadOnlyList<object>'
            || (csType.startsWith('ccxt.pro.ArrayCache') && !csType.includes('<'));
    }

    private nativeShapeRead(expr: Extract<IRExpr, { kind: 'methodCall' }>): { type: string; render: () => string } | undefined {
        if (expr.receiver.kind !== 'thisRef') return undefined;
        const m = expr.method;
        if (m !== 'safeBool' && m !== 'safeDict' && m !== 'safeList') return undefined;
        if (expr.args.length < 2 || expr.args.length > 3) return undefined;
        if (this.currentMethod?.name === m) return undefined;
        if (!this.isBaseClass && (this.classMethodSignatures.has(m) || this.inheritedMethods.has(m))) return undefined;

        const [source, key, fallback] = expr.args;
        // client.futures is OwnedTable<Future>, not IDictionary<string, object>.
        if (source.kind === 'propGet' && source.prop === 'futures' && this.inferExprCsType(source.target) === 'WebSocketClient') {
            return undefined;
        }
        if (!this.isPureShapeKey(key)) return undefined;
        if (fallback && !this.isPureShapeFallback(fallback)) return undefined;

        const srcView = this.dictionaryView(source);
        const srcType = srcView ? 'IDictionary<string, object>' : this.inferExprCsType(source);
        const keyType = this.inferExprCsType(key);
        const isStrKey = keyType === 'string' || keyType === 'string?';
        const isNonNumericStrLit = key.kind === 'strLit' && !/^[+-]?\d+$/.test(key.value);

        type LookupPlan =
            | { kind: 'dict'; srcView?: string; objectReceiver: boolean }
            | { kind: 'list'; keyKind: 'intLit'; intVal: number }
            | { kind: 'list'; keyKind: 'int' | 'Int64' | 'Int64?' };

        let plan: LookupPlan | undefined;
        if (isDictCsType(srcType) && isStrKey) {
            plan = { kind: 'dict', srcView, objectReceiver: false };
        } else if (srcType === 'object' && isNonNumericStrLit && !(m !== 'safeBool' && key.value === 'info')) {
            plan = { kind: 'dict', objectReceiver: true };
        } else if (this.isObjectListCsType(srcType)) {
            const constInt = this.extractConstInt(key);
            if (constInt !== null) {
                if (constInt < 0 || constInt > 2147483647) return undefined;
                plan = { kind: 'list', keyKind: 'intLit', intVal: constInt };
            } else if (keyType === 'int' || keyType === 'Int64' || keyType === 'Int64?') {
                plan = { kind: 'list', keyKind: keyType };
            }
        }
        if (!plan) return undefined;

        const buildLookup = (): { cond: string; val: string } => {
            if (plan!.kind === 'dict') {
                if (plan!.objectReceiver) {
                    const srcCode = this.printExpr(source);
                    const wrapped = this.isSimpleTarget(source) ? srcCode : `(${srcCode})`;
                    const d = this.nextTemp('_m');
                    const v = this.nextTemp('_v');
                    return {
                        cond: `${wrapped} is IDictionary<string, object> ${d} && ${d}.TryGetValue(${this.printExpr(key)}, out var ${v})`,
                        val: v,
                    };
                }
                const srcSimple = plan!.srcView !== undefined || this.isSimpleTarget(source);
                const srcCode = plan!.srcView ?? this.printExpr(source);
                if (srcSimple) {
                    if (key.kind === 'strLit') {
                        const v = this.nextTemp('_v');
                        return { cond: `${srcCode} != null && ${srcCode}.TryGetValue(${this.printExpr(key)}, out var ${v})`, val: v };
                    }
                    if (this.isSimpleTarget(key)) {
                        const kCode = this.printExpr(key);
                        const v = this.nextTemp('_v');
                        return { cond: `${srcCode} != null && ${kCode} != null && ${srcCode}.TryGetValue(${kCode}, out var ${v})`, val: v };
                    }
                    const kExpr = this.printExpr(key);
                    const kTemp = this.nextTemp('_k');
                    const v = this.nextTemp('_v');
                    return { cond: `${srcCode} != null && (${kExpr}) is { } ${kTemp} && ${srcCode}.TryGetValue(${kTemp}, out var ${v})`, val: v };
                }
                if (key.kind === 'strLit') {
                    const v = this.nextTemp('_v');
                    const recv = source.kind === 'propGet' && source.target.kind === 'varRef' ? srcCode : `(${srcCode})`;
                    return { cond: `${recv}?.TryGetValue(${this.printExpr(key)}, out var ${v}) == true`, val: v };
                }
                const d = this.nextTemp('_m');
                if (this.isSimpleTarget(key)) {
                    const kCode = this.printExpr(key);
                    const v = this.nextTemp('_v');
                    return { cond: `(${srcCode}) is { } ${d} && ${kCode} != null && ${d}.TryGetValue(${kCode}, out var ${v})`, val: v };
                }
                const kExpr = this.printExpr(key);
                const kTemp = this.nextTemp('_k');
                const v = this.nextTemp('_v');
                return { cond: `(${srcCode}) is { } ${d} && (${kExpr}) is { } ${kTemp} && ${d}.TryGetValue(${kTemp}, out var ${v})`, val: v };
            }
            // List lookup
            const srcSimple = this.isSimpleTarget(source);
            const srcCode = this.printExpr(source);
            const lName = srcSimple ? srcCode : this.nextTemp('_arr');
            const srcCond = srcSimple ? `${lName} != null` : `(${srcCode}) is { } ${lName}`;
            if (plan!.keyKind === 'intLit') {
                const n = plan!.intVal;
                return { cond: `${srcCond} && ${n} < ${lName}.Count`, val: `${lName}[${n}]` };
            }
            if (plan!.keyKind === 'Int64?') {
                const kExpr = this.printExpr(key);
                const idx = this.nextTemp('_idx');
                return { cond: `${srcCond} && (${kExpr}) is Int64 ${idx} && ${idx} >= 0 && ${idx} < ${lName}.Count`, val: `${lName}[(int)${idx}]` };
            }
            const castIdx = plan!.keyKind === 'Int64' ? '(int)' : '';
            if (this.isSimpleTarget(key)) {
                const kCode = this.printExpr(key);
                return { cond: `${srcCond} && ${kCode} >= 0 && ${kCode} < ${lName}.Count`, val: `${lName}[${castIdx}${kCode}]` };
            }
            const kExpr = this.printExpr(key);
            const idx = this.nextTemp('_idx');
            return { cond: `${srcCond} && (${kExpr}) is var ${idx} && ${idx} >= 0 && ${idx} < ${lName}.Count`, val: `${lName}[${castIdx}${idx}]` };
        };

        if (m === 'safeBool') {
            if (fallback?.kind === 'boolLit') {
                const defBool = fallback.value;
                return {
                    type: 'bool',
                    render: () => {
                        const { cond, val } = buildLookup();
                        return defBool ? `(!(${cond} && ${val} is false))` : `(${cond} && ${val} is true)`;
                    },
                };
            }
            if (!fallback || fallback.kind === 'nullLit') {
                return {
                    type: 'bool?',
                    render: () => {
                        const { cond, val } = buildLookup();
                        return `(${cond} ? ${val} as bool? : null)`;
                    },
                };
            }
            const defType = this.inferExprCsType(fallback);
            if (defType === 'bool') {
                return {
                    type: 'bool',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const b = this.nextTemp('_b');
                        return `(${cond} && ${val} is bool ${b} ? ${b} : ${this.printExpr(fallback)})`;
                    },
                };
            }
            if (defType === 'bool?') {
                return {
                    type: 'bool?',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const b = this.nextTemp('_b');
                        return `(${cond} && ${val} is bool ${b} ? (bool?)${b} : ${this.printExpr(fallback)})`;
                    },
                };
            }
            return undefined;
        }

        if (m === 'safeDict') {
            if (!fallback || fallback.kind === 'nullLit') {
                return {
                    type: 'IDictionary<string, object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        return `(${cond} ? ${val} as IDictionary<string, object> : null)`;
                    },
                };
            }
            const defView = this.dictionaryView(fallback);
            const defType = defView ? 'IDictionary<string, object>' : this.inferExprCsType(fallback);
            if (isDictCsType(defType)) {
                return {
                    type: 'IDictionary<string, object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const d = this.nextTemp('_d');
                        const defCode = defView ?? this.printExpr(fallback);
                        return `(${cond} && ${val} is IDictionary<string, object> ${d} ? ${d} : ${defCode})`;
                    },
                };
            }
            if (defType === 'object') {
                return {
                    type: 'IDictionary<string, object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const d = this.nextTemp('_d');
                        const rawDef = this.printExpr(fallback);
                        const defCode = this.isSimpleTarget(fallback) ? `${rawDef} as IDictionary<string, object>` : `(${rawDef}) as IDictionary<string, object>`;
                        return `(${cond} && ${val} is IDictionary<string, object> ${d} ? ${d} : ${defCode})`;
                    },
                };
            }
            return undefined;
        }

        if (m === 'safeList') {
            if (!fallback || fallback.kind === 'nullLit') {
                return {
                    type: 'List<object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        return `(${cond} ? ${val} as List<object> : null)`;
                    },
                };
            }
            const defType = this.inferExprCsType(fallback);
            if (defType === 'List<object>') {
                return {
                    type: 'List<object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const l = this.nextTemp('_l');
                        return `(${cond} && ${val} is List<object> ${l} ? ${l} : ${this.printExpr(fallback)})`;
                    },
                };
            }
            if (defType === 'IList<object>' || defType === 'object') {
                return {
                    type: 'List<object>',
                    render: () => {
                        const { cond, val } = buildLookup();
                        const l = this.nextTemp('_l');
                        const rawDef = this.printExpr(fallback);
                        const defCode = this.isSimpleTarget(fallback) ? `${rawDef} as List<object>` : `(${rawDef}) as List<object>`;
                        return `(${cond} && ${val} is List<object> ${l} ? ${l} : ${defCode})`;
                    },
                };
            }
            return undefined;
        }

        return undefined;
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
    private collectionCallContract(expr: Extract<IRExpr, { kind: 'methodCall' }>, inputType?: string):
        { input: 'direct' | 'list' | 'array'; result: string } | undefined {
        const m = expr.method;
        if (m === 'arraysConcat' && expr.args.length === 1) {
            const type = inputType ?? this.inferExprCsType(expr.args[0]);
            if (type.startsWith('List<List<')) return { input: 'direct', result: type.slice(5, -1) };
        }
        if ((!m.startsWith('filterBy') && m !== 'sortBy' && m !== 'indexBy') || !expr.args.length) return undefined;
        const src = inputType ?? this.inferExprCsType(expr.args[0]);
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
            // watchMany multiplexes several streams and returns [] before the
            // markets load. The tickers channel resolves this.tickers; the map
            // overload also treats a missing snapshot as an empty collection.
            if (arg.kind === 'awaitExpr' && arg.expr.kind === 'methodCall' && arg.expr.method === 'watchMany'
                && this.currentMethod?.name === 'watchTickers') return `((${this.printExpr(arg)}) as IDictionary<string, object>)`;
            throw new Error(`C# ${this.className}.${this.currentMethod?.name}: unresolved collection payload ${this.printExpr(arg)}`);
        }
        if (src.startsWith('IList<') && BASE_FROM_HELPERS[src.slice(1)]) {
            return `${BASE_FROM_HELPERS[src.slice(1)]}((${this.printExpr(arg)})?.ToList())`;
        }
        if (src === 'null' || arg.type.kind === 'null') return '((IList<object>)null)';
        return this.coerceExpr(arg, 'IList<object>', src);
    }

    private optionContract(expr: Extract<IRExpr, { kind: 'methodCall' }>, expected?: string) {
        if (expr.method !== 'handleOption' || expr.receiver.kind !== 'thisRef' || !expr.args[1]) return;
        const fallback = expr.args[2];
        const type = expected && expected !== 'object' ? expected : fallback && this.inferExprCsType(fallback);
        if (!type) return;
        if (type === 'bool' || type === 'bool?') return { method: 'handleOptionBool', type: 'bool?' };
        if (type === 'string' || type === 'string?') return { method: 'handleOptionString', type: 'string?' };
        if (type === 'Int64' || type === 'Int64?' || type === 'int') return { method: 'handleOptionInteger', type: 'Int64?' };
        if (isDictCsType(type)) return { method: 'handleOptionDict', type: 'IDictionary<string, object>' };
        if (type === 'List<object>' || type === 'IList<object>') return { method: 'handleOptionList', type: 'List<object>' };
    }

    // T names the value on the wire, not the struct returned by a public core.
    // Struct construction, cache snapshots and other conversions stay outside await.
    private payloadType(expr: Extract<IRExpr, { kind: 'methodCall' }>, expected = 'object'): string | undefined {
        if (expr.receiver.kind !== 'thisRef') return;
        if (this.listEndpoints.has(expr)) return 'List<object>';
        if (this.mixedEndpoints.has(expr)) return 'System.Collections.ICollection';
        if (this.genericWatches.has(expr.method)) {
            const batch = this.cacheBatches.get(expr);
            if (batch) return batch;
            // These handlers resolve parsed dictionaries (including FromPosition
            // for the initial position event). watch<T> only casts the payload;
            // construct the public struct after the await, not inside the cast.
            if ((expected === 'ccxt.FundingRate' && this.currentMethod?.name === 'watchFundingRate')
                || (expected === 'ccxt.Position' && this.currentMethod?.name === 'watchPosition')
                || (expected === 'ccxt.TradingFees' && this.currentMethod?.name === 'fetchTradingFeesWs')) return 'IDictionary<string, object>';
            if (expected === 'T' || expected.startsWith('ccxt.pro.') || isDictCsType(expected)
                || expected === 'IList<object>' || expected === 'List<object>' || expected === 'string' || expected === 'bool') return expected;
            return 'object';
        }
        if (expr.isImplicitApi && this.implicitApiReturns.get(expr.method) === 'Task<object>') {
            if (isDictCsType(expected)) return 'Dictionary<string, object>';
            if (expected === 'List<object>' || expected === 'IList<object>') return 'List<object>';
        }
    }

    private printMethodCall(expr: Extract<IRExpr, { kind: 'methodCall' }>, expectedCsType?: string): string {
        const m = expr.method;
        const recv = expr.receiver;

        // Calls on `this`
        if (recv.kind === 'thisRef') {
            // parseNumber with no fallback returns a nullable double unchanged.
            if (m === 'parseNumber' && expr.args.length === 1 && this.inferExprCsType(expr.args[0]) === 'double?') return this.printExpr(expr.args[0]);
            if (m === 'parseToInt' && expr.args.length === 1) {
                const arg = expr.args[0];
                const type = this.inferExprCsType(arg);
                if (type === 'Int64?' && arg.kind === 'methodCall' && arg.receiver.kind === 'thisRef'
                    && /^(?:safeInteger(?:2|N)?|handleOption|handleOptionInteger)$/.test(arg.method)) return this.printExpr(arg);
                if (type === 'int') return arg.kind === 'intLit' ? this.printExpr(arg, 'Int64') : `((Int64)${this.printExpr(arg)})`;
            }
            const option = this.optionContract(expr, expectedCsType);
            if (option) {
                const args = expr.args.map((a, i) => i === 1 ? this.coerceExpr(a, 'string') : this.printExpr(a));
                return `this.${option.method}(${args.join(', ')})`;
            }
            if (m === 'sum' && expr.args.length === 2) {
                const left = this.inferExprCsType(expr.args[0]);
                const right = this.inferExprCsType(expr.args[1]);
                // Select sum(double, double?) instead of the object overload
                // for a nullable left operand and a floating-point pair.
                if ((left === 'double?' && this.isNumericCsType(right)) || (left === 'Int64?' && right.startsWith('double'))) {
                    return `this.sum(${this.coerceExpr(expr.args[0], 'double')}, ${this.printExpr(expr.args[1])})`;
                }
                // A proven integral parameter still promotes to double here.
                if (left === 'double' && (right === 'double?' || right === 'double' || (right === 'Int64' && expr.args[1].kind === 'varRef'))) {
                    const [a, b] = expr.args.map(x => this.printExpr(x));
                    return `(${a} + ${right === 'double?' ? `(${b} ?? 0.0)` : b})`;
                }
            }
            const typedRead = this.typedRead(expr);
            if (typedRead) return typedRead.render();
            const shapeRead = this.nativeShapeRead(expr);
            if (shapeRead) return shapeRead.render();
            if (m === 'safeValue') {
                const wsType = this.returnLocalTypes.get(expr) ?? this.wsExprType(expr);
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
                if (arg.kind === 'jsonParse' || (arg.kind === 'awaitExpr' && arg.expr.kind === 'methodCall' && this.payloadType(arg.expr, 'IList<object>'))) {
                    return this.printExpr(arg, 'IList<object>');
                }
                const argCode = this.printExpr(arg);
                const row = structMapValue(argT);
                if (row && isStructCsType(row)) return `new List<${row}>(${argCode}.Values)`;
                if (isStructListCsType(argT) !== null) {
                    const helper = BASE_FROM_HELPERS[argT];
                    return helper ? `${helper}(${argCode})` : argCode;
                }
                if (isListCsType(argT) || argT === 'IReadOnlyList<object>' || argT.includes('ArrayCache')) {
                    return argCode;
                }
                if (isDictCsType(argT) || argT.startsWith('IDictionary<')) {
                    if (this.isSimpleTarget(arg)) {
                        return `(${argCode} == null ? null : new List<object>(${argCode}.Values))`;
                    }
                    const tmpD = this.nextTemp('_tad');
                    return `((${argCode}) is IDictionary<string, object> ${tmpD} ? new List<object>(${tmpD}.Values) : null)`;
                }
                throw new Error(`C# ${this.currentMethod?.name}: toArray needs a collection producer for ${argCode} (${argT})`);
            }
            // Special case: this.spawn(fn, ...args) -> this.spawn(fn, new object[] { ...args })
            if (m === 'spawn' && expr.args.length >= 1) {
                const fnCode = this.printExpr(expr.args[0]);
                if (expr.args.length === 1) {
                    return `this.spawn(${fnCode})`;
                }
                const rest = expr.args.slice(1).map((a) => this.printPayload(a));
                return `this.spawn(${fnCode}, new object[] { ${rest.join(', ')} })`;
            }
            // Special case: this.delay(timeout, fn, ...args) -> this.delay(timeout, fn, new object[] { ...args })
            if (m === 'delay' && expr.args.length >= 2) {
                const timeoutCode = this.printExpr(expr.args[0]);
                const fnCode = this.printExpr(expr.args[1]);
                if (expr.args.length === 2) {
                    return `this.delay(${timeoutCode}, ${fnCode})`;
                }
                const rest = expr.args.slice(2).map((a) => this.printPayload(a));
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
            const ownSig = this.classMethodSignatures.get(m) ?? this.inheritedMethods.get(m);
            const baseList = this.getBaseVirtuals().get(m);
            const singleBase = baseList && baseList.length === 1 ? baseList[0] : undefined;
            const baseContract = singleBase ?? this.selectBaseContract(m);
            const web = m === 'fetchWebEndpoint' ? this.webEndpointContract(expr) : undefined;
            const collection = this.collectionCallContract(expr);
            const fallback = expr.calleeSig?.isAsync ? this.coreName(m) : csharpIdent(m);
            const csMethodName = web?.name ?? ownSig?.csName ?? baseContract?.csName ?? fallback;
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
                } else if (expectedParamT === 'object' && ownSig && BASE_FROM_HELPERS[this.inferExprCsType(arg)]) {
                    printedArgs.push(this.printPayload(arg));
                } else if (expectedParamT !== undefined && expectedParamT !== 'object') {
                    printedArgs.push(this.coerceExpr(arg, expectedParamT));
                } else {
                    printedArgs.push(this.printCallArgForBase(m, i, arg));
                }
            }
            // SafeValue(Order, ...) doesn't expose status. Filter the typed Order list
            // directly instead of round-tripping through FromOrderList/ToOrderList.
            if (m === 'filterBy' && collection?.result === 'List<ccxt.Order>' && expr.args.length === 3
                && expr.args[1]?.kind === 'strLit' && expr.args[1].value === 'status') {
                return `this.filterOrdersByStatus(${printedArgs[0]}, ${printedArgs[2]})`;
            }
            const payload = this.payloadType(expr, expectedCsType);
            if (payload && expr.isImplicitApi) {
                return `this.callAsync<${payload}>(${[escapeCSharpString(m), ...printedArgs].join(', ')})`;
            }
            return `this.${csMethodName}${payload ? `<${payload}>` : ''}(${this.printArguments(printedArgs)})`;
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
                if (this.wsPayloads.has(arg)) {
                    argCode = this.wsPayloads.get(arg)!;
                } else if (isStructCsType(argT)) {
                    argCode = this.wireValue(argT, argCode);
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
                    const batch = this.cacheBatches.get(a);
                    if (batch) {
                        // Resolving a whole live cache is different from resolving
                        // a fresh batch. Snapshot it on its owning receive loop.
                        if (this.inferExprCsType(a) === `ccxt.pro.ArrayCache<${isStructListCsType(batch)}>`)
                            return `new ${batch}(${this.printExpr(a)})`;
                        return this.coerceExpr(a, batch);
                    }
                    const payload = this.wsPayloads.get(a);
                    if (payload) return payload;
                    const at = this.inferExprCsType(a);
                    const ac = this.printExpr(a);
                    if (isStructCsType(at) || isStructListCsType(at) !== null) {
                        return this.wireValue(at, ac);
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
    private wireValue(type: string, value: string): string {
        const helper = BASE_FROM_HELPERS[type];
        if (!helper) throw new Error(`C# ${this.currentMethod?.name}: no wire adapter for ${type}`);
        return `${helper}(${value})`;
    }

    private printPayload(arg: IRExpr): string {
        const shared = this.wsPayloads.get(arg);
        if (shared) return shared;
        const type = this.inferExprCsType(arg);
        const helper = BASE_FROM_HELPERS[type];
        if (helper && BASE_TO_HELPERS[type] && arg.kind === 'cast') {
            const source = this.inferExprCsType(arg.expr);
            if (isDictCsType(source) || source === 'List<object>' || source === 'IList<object>') return this.printExpr(arg.expr);
        }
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
            return this.wireValue(argType, this.printExpr(arg));
        }
        // Safe* methods on Ticker struct or typed List<Struct> (SafeValueN expects IDictionary / IList<object>)
        if (methodName.startsWith('safe') && argIdx === 0) {
            if (argType === 'ccxt.Ticker') {
                return `ccxt.BaseExchange.FromTicker(${this.printExpr(arg)})`;
            }
            if (isStructListCsType(argType) !== null) {
                const fh = BASE_FROM_HELPERS[argType];
                const raw = this.printExpr(arg);
                if (fh) return `${fh}(${raw})`;
                throw new Error(`C# ${this.currentMethod?.name}: ${methodName} requires a typed reader on ${argType}`);
            }
        }
        // Safe* methods key argument (usually string or IList<object>, keep string/object clean)
        if (methodName === 'parseMarkets' || methodName === 'parseTrades' || methodName === 'parseOrders'
            || methodName === 'parsePositions' || methodName === 'parseOHLCVs' || methodName === 'parseTransactions'
            || methodName === 'parseLedger' || methodName === 'parseTransfers' || methodName === 'parseConversions'
            || methodName === 'parseLeverageTiers' || methodName === 'parseCurrencies' || methodName === 'parseTickers') {
            if (argIdx === 0 && isStructListCsType(argType) !== null) return this.wireValue(argType, this.printExpr(arg));
        }
        // safeOrder/safeTrade/safeTicker/safeBalance accept IDictionary<string, object> or object
        if ((methodName === 'safeOrder' || methodName === 'safeTrade' || methodName === 'safeTicker' || methodName === 'safeBalance') && argIdx === 0) {
            if (isStructCsType(argType)) return this.wireValue(argType, this.printExpr(arg));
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
        // A generic collection overload can consume List<T> directly; only erase individual rows here.
        return isStructCsType(argType) ? this.printPayload(arg) : this.printExpr(arg);
    }

    private printSuperCall(expr: Extract<IRExpr, { kind: 'superCall' }>): string {
        const baseContract = this.selectBaseContract(expr.method);
        const parent = this.inheritedMethods.get(expr.method);
        const csName = parent?.csName ?? baseContract?.csName ?? this.coreName(expr.method);
        const args = expr.args.map((a, i) => {
            const pt = parent?.paramTypes[i] ?? baseContract?.params[i]?.type;
            return pt && pt !== 'object' ? this.coerceExpr(a, pt) : this.printPayload(a);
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
        const args = expr.args.map((a) => this.printPayload(a));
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

    // A ticker may be published to a cache, a batch and a pending client at
    // once. Share the dictionary at those boundaries only, keeping native
    // field reads on the original. Never reuse it across a write or escape.
    private readonly wsPayloads = new WeakMap<IRExpr, string>();

    private bindWsPayload(name: string, type: string, ind: string, lines: string[]): void {
        const flow = this.localFlow(name);
        if (!flow || flow.writes.length || flow.slots.length) return;
        const uses: IRExpr[] = [];
        for (const { ref, parent } of flow.reads) {
            if (parent.kind === 'methodCall' && parent.args[0] === ref) {
                if (parent.receiver.kind === 'thisRef' && parent.method.startsWith('safe')) continue;
                if (parent.method !== 'resolve' && parent.method !== 'append') return;
            } else if (parent.kind !== 'dictSet' || parent.value !== ref) {
                return;
            }
            uses.push(ref);
        }
        if (uses.length < 2) return;
        const payload = this.nextTemp('_payload');
        lines.push(`${ind}Dictionary<string, object> ${payload} = ${BASE_FROM_HELPERS[type]}(${csharpIdent(name)});`);
        for (const ref of uses) this.wsPayloads.set(ref, payload);
    }

    // The order cache stores FromOrder dictionaries, including a FromFee
    // dictionary or null. Preserve the guard before constructing the field.
    private cachedStructField(name: string, key: string): string | undefined {
        const flow = this.localFlow(name);
        if (!flow || flow.writes.length || flow.slots.length || flow.reads.length !== 2 || flow.next?.kind !== 'ifStmt') return;
        const { cond, thenBody } = flow.next;
        if (cond.kind !== 'compare' || cond.op !== 'neq' || cond.left.kind !== 'varRef' || cond.left.name !== name
            || cond.right.kind !== 'nullLit' || thenBody.length !== 1 || thenBody[0].kind !== 'exprStmt') return;
        const write = thenBody[0].expr;
        if (write.kind !== 'dictSet' || write.target.kind !== 'varRef' || write.key.kind !== 'strLit' || write.key.value !== key
            || write.value.kind !== 'varRef' || write.value.name !== name) return;
        return this.structField(this.inferExprCsType(write.target), key)?.type;
    }

    private wsLocalType(name: string, init: IRExpr): string | undefined {
        if (!this.isWs && !this.isPrediction) return undefined;
        // Object.keys followed exclusively by dynamic reads needs the whole
        // record. Project it at the boundary, not on every loop iteration.
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method.startsWith('parse')) {
            const flow = this.localFlow(name);
            if (flow && !flow.writes.length && !flow.slots.length && flow.reads.some(({ parent }) => parent.kind === 'dictKeys')
                && flow.reads.every(({ parent, ref }) => parent.kind === 'dictKeys'
                    || (parent.kind === 'dictGet' && parent.target === ref && parent.key.kind !== 'strLit'))) {
                const type = this.inferExprCsType(init);
                if (isStructCsType(type) && BASE_FROM_HELPERS[type] && !this.baseContracts?.wrappers.has(type)) return 'Dictionary<string, object>';
            }
        }
        // A self-validation write does not change the resolved candle cache.
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method === 'requireValue'
            && init.args[0]?.kind === 'varRef' && init.args[0].name === name && this.currentMethod?.name === 'watchOHLCV'
            && this.localFlow(name)?.reads.some(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver === ref && parent.method === 'getLimit')) {
            return 'ccxt.pro.ArrayCacheByTimestamp';
        }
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
                if (flow?.writes.length && flow.writes.every(v => isDictCsType(this.inferExprCsType(v)))
                    && this.useType(name, flow) === 'IDictionary<string, object>') return 'IDictionary<string, object>';
            }
            if (init.args.length === 2 && source?.kind === 'varRef' && init.args[1]?.kind === 'strLit' && isDictCsType(this.inferExprCsType(source))) {
                const field = this.cachedStructField(name, init.args[1].value);
                if (field === 'ccxt.Fee?') {
                    this.returnLocalTypes.set(init, 'Dictionary<string, object>');
                    return 'Dictionary<string, object>';
                }
            }
            // The negotiation URL table holds spawn() futures, not Task<string>.
            if (name === 'future' && source?.kind === 'varRef' && source.name === 'urls') return 'ccxt.BaseExchange.Future';
            if (name === 'liquidations' && source?.kind === 'varRef' && source.name === 'caches') return THIS_FIELD_CS_TYPES.liquidations;
        }
        if (init.kind === 'awaitExpr') {
            const call = init.expr;
            const result = this.inferExprCsType(call);
            // Merging all currencies into the mutable WS balance needs the
            // full dictionary, including info and the aggregate maps. The
            // value-type Balance rows alone cannot be mutated by safeBalance.
            if (this.isWs && result === 'Task<ccxt.Balances>' && this.localFlow(name)?.reads.some(({ parent }) => parent.kind === 'dictKeys')) {
                return 'Dictionary<string, object>';
            }
            // Position snapshots feed mutable ArrayCacheBySymbolBySide rows.
            // The cache needs a dictionary (including side) for mergeInto;
            // adapt the indexed snapshot once, not once per read and append.
            if (this.isWs && result === 'Task<List<ccxt.Position>>' && call.kind === 'methodCall' && call.method === 'fetchPositions') {
                const flow = this.localFlow(name);
                if (flow && !flow.writes.length && !flow.slots.length && flow.reads.every(({ parent, ref }) =>
                    ((parent.kind === 'arrLen' || parent.kind === 'arrGet') && parent.target === ref)
                    || (parent.kind === 'methodCall' && parent.method === 'safeDict' && parent.args[0] === ref))) return 'List<object>';
            }
            const future = result === 'ccxt.BaseExchange.Future';
            const watch = result === 'Task<object>' && call.kind === 'methodCall' && call.receiver.kind === 'thisRef'
                && (call.method.startsWith('watch') || call.method.startsWith('subscribe'));
            if (future || watch) {
                if (future && call.kind === 'methodCall' && call.args[0]?.kind === 'strLit' && call.args[0].value === 'tickers'
                    && this.currentMethod?.name === 'watchTickers') return 'IDictionary<string, object>';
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

    protected inferExprCsType(expr: IRExpr): string {
        const wsType = this.returnLocalTypes.get(expr) ?? this.wsExprType(expr);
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
            return expr.radix !== undefined || this.integerText(expr.arg) !== undefined ? 'Int64' : 'Int64?';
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
            if (tgtT === 'BaseExchange' && Object.hasOwn(THIS_FIELD_CS_TYPES, expr.prop)) return THIS_FIELD_CS_TYPES[expr.prop];
            if (tgtT === 'WebSocketClient') {
                if (expr.prop === 'subscriptions' || expr.prop === 'futures' || expr.prop === 'rejections') return 'IDictionary<string, object>';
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
            const lt = this.inferExprCsType(expr.left);
            const rt = expr.right ? this.inferExprCsType(expr.right) : 'Int64';
            return this.arithmeticType(expr, lt, rt);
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
            const read = this.indexRead(expr.target, expr.key, tgtT);
            if (read) return read.type;
            if (tgtT === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>') return 'Dictionary<string, List<ccxt.OHLCV>>';
            if (tgtT === 'Dictionary<string, List<ccxt.OHLCV>>') return 'List<ccxt.OHLCV>';
            if (tgtT === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
            if (tgtT === 'IDictionary<string, List<object>>') return 'List<object>';
            if (tgtT === LIST_BUCKETS) return 'IList<object>';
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
            if (tgtT === DICT_ROWS) return 'Dictionary<string, object>';
            if (tgtT.startsWith('List<List<')) return tgtT.slice(5, -1);
            if (isInt64ListCsType(tgtT)) return 'Int64';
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
                const option = this.optionContract(expr);
                if (option) return option.type;
                const typedRead = this.typedRead(expr);
                if (typedRead) return typedRead.type;
                const shapeRead = this.nativeShapeRead(expr);
                if (shapeRead) return shapeRead.type;

                if (expr.method === 'toArray' && expr.args[0]) {
                    const list = this.inferExprCsType(expr.args[0]);
                    const row = structMapValue(list);
                    if (row && isStructCsType(row)) return `List<${row}>`;
                    if (isStructListCsType(list) !== null && !BASE_FROM_HELPERS[list]) return list;
                    if (list === 'List<object>' || list === 'IReadOnlyList<object>') return list;
                }
                if (expr.method === 'arraySlice' && expr.args.length === 3 && this.inferExprCsType(expr.args[0]) === 'byte[]') return 'byte[]';
                if (expr.method === 'arraySlice' && expr.args.length) {
                    const source = this.inferExprCsType(expr.args[0]);
                    if (source === 'List<object>' || source === 'IList<object>') return 'List<object>';
                }
                if (expr.method === 'convertToBigInt' || expr.method === 'modPow') return 'System.Numerics.BigInteger';
                if (expr.method === 'microseconds') return 'Int64';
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
                        if (this.isNumericCsType(a) && this.isNumericCsType(b)) return 'double';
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
                if (this.genericWatches.has(expr.method)) return 'Task<object>';
                const pair = dictionaryPair(expr.method);
                if (pair && expr.args.length && isDictCsType(this.inferExprCsType(expr.args[0]))) return pair;
                const ownSig = this.classMethodSignatures.get(expr.method) ?? this.inheritedMethods.get(expr.method);
                if (ownSig !== undefined) return ownSig.returnCs;
                const baseContract = this.selectBaseContract(expr.method);
                if (baseContract !== undefined) return baseContract.returnType;
                const baseRet = baseTupleReturn(expr.method) ?? BASE_METHOD_CS_RETURN[expr.method];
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
                const core = expr.calleeSig?.isAsync ? this.typedCoreType(expr.method) : undefined;
                if (core) return `Task<${core}>`;


            }
            const recvT = this.inferExprCsType(expr.receiver);
            if (expr.method === 'limit' && recvT === 'ccxt.pro.IOrderBook') return 'ccxt.pro.IOrderBook';
            if (expr.method === 'getLimit' && recvT.includes('ArrayCache')) return 'Int64?';
            if (expr.method === 'reduce' && recvT === 'Precise') return 'Precise';
            if (expr.method === 'toString' && recvT === 'Precise') return 'string';
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'superCall': {
            const parent = this.inheritedMethods.get(expr.method);
            if (parent) return parent.returnCs;
            const baseContract = this.selectBaseContract(expr.method);
            if (baseContract !== undefined) return baseContract.returnType;
            const core = this.typedCoreType(expr.method);
            if (core) return `Task<${core}>`;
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
                if (isStructListCsType(srcT)) return srcT;
                if (elem.kind !== 'struct' && (srcT === 'List<object>' || srcT === 'IList<object>')) {
                    return srcT;
                }
                if (elem.kind !== 'struct' && (srcT === 'object' || srcT === 'System.Collections.ICollection')) {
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

    // A polymorphic response may have to stay boxed until its normalizer
    // (e.g. infoList/extend). Fuse an adjacent, single-use await into that
    // consumer rather than imposing a speculative cast on the transport.
    // Walk only the first unconditionally evaluated operand of each call;
    // never move the await into a branch, or past another operation.
    private fusePayload(name: string, init: IRExpr): boolean {
        const flow = this.localFlow(name);
        if (!flow?.next || flow.init !== init || flow.reads.length !== 1 || flow.writes.length || flow.slots.length) return false;
        const ref = flow.reads[0].ref;
        const replace = (value: IRExpr): IRExpr | undefined => {
            if (value === ref) return init;
            if (value.kind === 'awaitExpr' || value.kind === 'paren') {
                const expr = replace(value.expr);
                if (expr) return { ...value, expr };
            }
            if (value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && value.args.length) {
                const first = value.args[0];
                const index = first.kind === 'dictLit' && !first.entries.length && value.args.length > 1 ? 1 : 0;
                const arg = replace(value.args[index]);
                if (arg) return { ...value, args: value.args.map((x, i) => i === index ? arg : x) };
            }
            return undefined;
        };
        const next = flow.next;
        if (next.kind === 'varDecl' && next.init) {
            const value = replace(next.init);
            if (value) this.payloadConsumers.set(next, { ...next, init: value });
        } else if (next.kind === 'returnStmt' && next.value) {
            const value = replace(next.value);
            if (value) this.payloadConsumers.set(next, { ...next, value });
        }
        return this.payloadConsumers.has(next);
    }

    // Collect evidence once, and only for methods containing an erased local.
    // Do not mix sibling block declarations that happen to have the same name.
    protected localFlow(name: string): LocalFlow | undefined {
        if (!this.localUses) {
            const cached = this.currentMethod ? this.methodLocalUses.get(this.currentMethod) : undefined;
            if (cached) {
                this.localUses = cached;
            } else {
                const locals = new Map<string, LocalFlow>();
                const get = (n: string): LocalFlow => {
                    let flow = locals.get(n);
                    if (!flow) {
                        flow = { reads: [], writes: [], slots: [], declarations: 0 };
                        locals.set(n, flow);
                    }
                    return flow;
                };
                const visitBlock = (stmts: readonly IRStmt[], parent?: IRNode): void => {
                    for (let i = 0; i < stmts.length; i++) {
                        const item = stmts[i];
                        const next = stmts[i + 1];
                        if (item.kind === 'varDecl') get(item.name).next = next;
                        // A shared transport slot may hold a dictionary in one
                        // arm and be immediately consumed as rows in another.
                        // Choose the wire contract at that invocation only.
                        if (item.kind === 'assign' && item.target.kind === 'varRef' && item.value.kind === 'awaitExpr'
                            && item.value.expr.kind === 'methodCall' && item.value.expr.isImplicitApi
                            && this.implicitApiReturns.get(item.value.expr.method) === 'Task<Dictionary<string, object>>'
                            && next?.kind === 'assign' && next.target.kind === 'varRef' && next.value.kind === 'cast'
                            && next.value.targetType.kind === 'array' && next.value.targetType.elem.kind === 'dict'
                            && next.value.expr.kind === 'varRef' && next.value.expr.name === item.target.name) {
                            this.listEndpoints.add(item.value.expr);
                        }
                        if (item.kind === 'varDecl' && next?.kind === 'ifStmt' && next.cond.kind === 'typeCheck' && next.cond.check === 'isArray'
                            && next.thenBody[0]?.kind === 'assign' && next.thenBody[0].target.kind === 'varRef' && next.thenBody[0].target.name === item.name) {
                            this.guardedLists.add(item);
                        }
                        visitNode(item, parent);
                    }
                };
                const visitNode = (node: IRNode, parent?: IRNode): void => {
                    if (node.kind === 'varRef') {
                        if (parent) {
                            const flow = get(node.name);
                            if (parent.kind === 'assign' && parent.target === node) flow.writes.push(parent.value);
                            else flow.reads.push({ ref: node, parent });
                        }
                        return;
                    }
                    // Array elements and dictionary entries are wrappers, not IR
                    // nodes. Keep the actual consumer for singleton projections.
                    if (node.kind === 'arrayLit') {
                        if (parent) this.literalConsumers.set(node, parent);
                        for (let i = 0; i < node.elements.length; i++) visitNode(node.elements[i].expr, node);
                        return;
                    }
                    if (node.kind === 'dictLit') {
                        if (parent) this.literalConsumers.set(node, parent);
                        for (let i = 0; i < node.entries.length; i++) {
                            const entry = node.entries[i];
                            visitNode(entry.key, node);
                            visitNode(entry.value, node);
                        }
                        return;
                    }
                    if (node.kind === 'varDecl') {
                        const flow = get(node.name);
                        flow.declarations++;
                        flow.init = node.init;
                        if (node.init) visitNode(node.init, node);
                        return;
                    }
                    if (node.kind === 'arrayDestructure') {
                        for (let index = 0; index < node.targets.length; index++) {
                            const slot = node.targets[index];
                            if (slot) get(slot.name).slots.push({ expr: node.init, index });
                        }
                        visitNode(node.init, node);
                        return;
                    }
                    switch (node.kind) {
                    case 'ifStmt':
                        visitNode(node.cond, node);
                        visitBlock(node.thenBody, node);
                        if (node.elseBody) visitBlock(node.elseBody, node);
                        return;
                    case 'forRange':
                        visitNode(node.start, node);
                        visitNode(node.end, node);
                        visitNode(node.step, node);
                        visitBlock(node.body, node);
                        return;
                    case 'forLoop':
                        if (node.init) visitNode(node.init, node);
                        if (node.cond) visitNode(node.cond, node);
                        if (node.update) visitNode(node.update, node);
                        visitBlock(node.body, node);
                        return;
                    case 'forOf':
                        visitNode(node.iterable, node);
                        visitBlock(node.body, node);
                        return;
                    case 'forIn':
                        visitNode(node.object, node);
                        visitBlock(node.body, node);
                        return;
                    case 'whileStmt':
                        visitNode(node.cond, node);
                        visitBlock(node.body, node);
                        return;
                    case 'switchStmt':
                        visitNode(node.discr, node);
                        for (let i = 0; i < node.cases.length; i++) {
                            const c = node.cases[i];
                            if (c.test) visitNode(c.test, node);
                            visitBlock(c.body, node);
                        }
                        return;
                    case 'tryStmt':
                        if (node.catchVar && node.catchBody) {
                            for (let i = 0; i < node.catchBody.length; i++) {
                                const stmt = node.catchBody[i];
                                if (stmt.kind === 'assign' && stmt.value.kind === 'varRef' && stmt.value.name === node.catchVar) this.caughtExceptions.add(stmt.value);
                            }
                        }
                        visitBlock(node.tryBody, node);
                        if (node.catchBody) visitBlock(node.catchBody, node);
                        if (node.finallyBody) visitBlock(node.finallyBody, node);
                        return;
                    case 'blockStmt':
                        visitBlock(node.body, node);
                        return;
                    case 'lambda':
                        for (let i = 0; i < node.params.length; i++) {
                            const def = node.params[i].defaultValue;
                            if (def) visitNode(def, node);
                        }
                        if (Array.isArray(node.body)) visitBlock(node.body, node);
                        else visitNode(node.body, node);
                        return;
                    default: {
                        const prevP = curParent;
                        curParent = node;
                        forEachIRChild(node, visitCur);
                        curParent = prevP;
                    }
                    }
                };
                let curParent: IRNode | undefined;
                const visitCur = (child: IRNode): void => visitNode(child, curParent);
                if (this.currentMethod?.body) visitBlock(this.currentMethod.body, undefined);
                this.localUses = locals;
                if (this.currentMethod) this.methodLocalUses.set(this.currentMethod, locals);
            }
        }
        const flow = this.localUses.get(name);
        return flow && flow.declarations <= 1 ? flow : undefined;
    }

    private valueReads(flow: LocalFlow) {
        return flow.reads.filter(({ parent }) => !(parent.kind === 'compare' && (parent.left.kind === 'nullLit' || parent.right.kind === 'nullLit'))
            && !(parent.kind === 'typeCheck' && parent.check === 'isNull'));
    }

    private onlyPayloadReads(flow: LocalFlow): boolean {
        return this.valueReads(flow).every(({ ref, parent }) =>
            (parent.kind === 'dictLit' && parent.entries.some(e => e.value === ref)) || parent.kind === 'jsonStringify'
            || (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === ref
                && (parent.method === 'json' || /^safe(?:String|Integer|Number|Bool|Dict|List|Value|Timestamp|Float)/.test(parent.method))));
    }

    private tupleTargetType(init: IRExpr, target: { name: string; type: IRType }, index: number): string {
        const type = this.irType(target.type, { nullableValue: true, asParam: true });
        if (index !== 0 || init.kind !== 'methodCall' || !/^handleOptionAndParams2?$/.test(init.method)) return type;
        // A fallback doesn't constrain an option used as a table key.
        const reads = this.localFlow(target.name)?.reads;
        if (type === 'double?' || (reads?.length && reads.every(({ ref, parent }) => parent.kind === 'methodCall'
            && parent.receiver.kind === 'thisRef' && parent.method.startsWith('safe') && parent.args[1] === ref
            && isDictCsType(this.inferExprCsType(parent.args[0]))))) return 'object';
        return type;
    }

    private tupleInitializer({ init, targets, isConst }: Extract<IRStmt, { kind: 'arrayDestructure' }>): IRExpr {
        if (init.kind !== 'methodCall' || init.receiver.kind !== 'thisRef') return init;
        if (this.getBaseReturns().get(init.method) === 'List<object>') {
            // Some runtime helpers expose a list for compatibility and an internal tuple for destructuring.
            const method = `${init.method}Typed`;
            if (this.getBaseReturns().get(method)?.startsWith('(')) return { ...init, method };
        }
        const first = targets[0];
        if (!first || init.method !== 'handleOptionAndParams' || init.args[2]?.kind !== 'strLit') return init;
        // A string destination would otherwise cast the unchecked option at the call site.
        const target = this.lookupVar(csharpIdent(first.name)) ?? this.tupleTargetType(init, first, 0);
        if ((target === 'string' || target === 'string?') && isDictCsType(this.inferExprCsType(init.args[0]))) {
            return { ...init, method: 'handleOptionStringAndParams' };
        }
        if (!isConst || init.args.length !== 3) return init;
        const flow = this.localFlow(first.name);
        if (!flow || flow.writes.length || flow.slots.length !== 1 || flow.declarations) return init;
        const values = this.valueReads(flow);
        if (!values.length || values.length === flow.reads.length) return init;
        if (values.every(({ ref, parent }) => {
            if (parent.kind !== 'arrayLit' || parent.elements.length !== 1 || parent.elements[0].expr !== ref || parent.elements[0].spread) return false;
            const call = this.literalConsumers.get(parent);
            return call?.kind === 'methodCall' && call.receiver.kind === 'thisRef' && call.method === 'safeBool' && call.args[0] === parent
                && this.extractConstInt(call.args[1]) === 0;
        })) return { ...init, method: 'handleOptionBoolAndParams' };
        if (!values.every(({ ref, parent }) => parent.kind === 'methodCall'
            && parent.receiver.kind === 'thisRef' && this.classMethodSignatures.get(parent.method)?.paramTypes[parent.args.indexOf(ref)] === 'Int64')) return init;
        return { ...init, method: 'handleOptionIntegerAndParams' };
    }

    private slotType(expr: IRExpr, index: number, name: string): string | undefined {
        const type = this.inferExprCsType(expr);
        if (type === 'List<string>') return 'string';
        const tuple = this.parseCsTupleType(type);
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
        return undefined;
    }

    private isContainerUnion(value: IRExpr): boolean {
        return value.kind === 'awaitExpr' && value.type.kind === 'union'
            && value.type.members.some(isArrayIRType) && value.type.members.some(isDictIRType);
    }

    // safeList(x, key, x as any) unwraps either a response envelope or an
    // already-bare list. Neither the key nor the erased cast proves a dict.
    private selfFallback(parent: IRExpr | IRStmt, ref: IRExpr): boolean {
        return ref.kind === 'varRef' && parent.kind === 'methodCall' && parent.method.startsWith('safe')
            && parent.args[0] === ref && parent.args.slice(2).some(arg => {
                while (arg.kind === 'cast' || arg.kind === 'paren') arg = arg.expr;
                return arg.kind === 'varRef' && arg.name === ref.name;
            });
    }

    // A Dict annotation can hide a definite assignment of the same value
    // struct in both branches. FromTyped has no adapter for such rows. Keep
    // the struct through the return, including a write-only field overlay.
    private returnedStructSeed(stmt: Extract<IRStmt, { kind: 'varDecl' }>): string | undefined {
        const row = unwrapTaskType(this.currentMethodReturnCs);
        if (!this.baseContracts?.structFields.has(row) || BASE_FROM_HELPERS[row]) return;
        const body = this.currentMethod!.body;
        const index = body.indexOf(stmt);
        const branch = body[index + 1];
        const ret = body[body.length - 1];
        if (index < 0 || branch?.kind !== 'ifStmt' || !branch.elseBody || ret.kind !== 'returnStmt'
            || ret.value?.kind !== 'cast' || ret.value.targetType.kind !== 'struct' || `ccxt.${ret.value.targetType.name}` !== row) return;
        const flow = this.localFlow(stmt.name);
        if (!flow || flow.writes.length !== 2 || flow.slots.length || flow.reads.length !== 1) return;
        for (const arm of [branch.thenBody, branch.elseBody]) {
            const write = arm[0];
            if (arm.length !== 1 || write.kind !== 'assign' || write.target.kind !== 'varRef' || write.target.name !== stmt.name
                || write.value.kind !== 'awaitExpr' || this.inferExprCsType(write.value) !== row) return;
        }
        const value = ret.value.expr;
        const source = flow.reads[0].ref;
        if (value === source) return row;
        if (value.kind !== 'methodCall' || value.receiver.kind !== 'thisRef' || value.method !== 'extend'
            || value.args.length !== 2 || value.args[0] !== source || value.args[1].kind !== 'varRef') return;
        const overlay = value.args[1];
        const patch = this.localFlow(overlay.name);
        const decl = body.find(s => s.kind === 'varDecl' && s.name === overlay.name);
        if (!patch || patch.writes.length || patch.slots.length || decl?.kind !== 'varDecl' || body.indexOf(decl) <= index + 1
            || decl.init?.kind !== 'dictLit' || decl.init.entries.length) return;
        // Copy the value at the overlay's declaration. Existing guarded writes
        // then address native fields; omitted keys retain their original values.
        if (!patch.reads.every(({ parent, ref }) => ref === overlay || (parent.kind === 'dictSet' && parent.target === ref
            && parent.key.kind === 'strLit' && this.structField(row, parent.key.value)?.type === this.inferExprCsType(parent.value)))) return;
        this.payloadConsumers.set(decl, { ...decl, init: source });
        this.payloadConsumers.set(ret, { ...ret, value: overlay });
        return row;
    }

    // Preserve the concrete local through a null seed or tuple unpacking when
    // every producer is concrete. A safeDict or an argument is only IDictionary.
    private returnedDictionary(name: string): string | undefined {
        const flow = this.localFlow(name);
        const dict = 'Dictionary<string, object>';
        if (!flow || !(flow.writes.length || flow.slots.length)) return;
        const result = unwrapTaskType(this.currentMethodReturnCs);
        if (result !== dict && !result.startsWith(`(${dict},`)) return;
        if (!flow.writes.every(w => w.kind === 'dictLit' || w.kind === 'nullLit'
            || (w.kind === 'awaitExpr' && this.inferExprCsType(w) === dict)
            || (w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.method === 'omit' && w.args[0]?.kind === 'varRef' && w.args[0].name === name))) return;
        if (flow.slots.every(s => this.parseCsTupleType(this.inferExprCsType(s.expr))?.[s.index] === dict)) return dict;
    }

    // NullableDict can be a transport annotation rather than a payload
    // guarantee. Join endpoint results before choosing callAsync<T>: mixed
    // results and parsers accepting both wire shapes must not force a Dict.
    private awaitedSeedType(name: string): string | undefined {
        const flow = this.localFlow(name);
        if (!flow?.writes.length || !flow.writes.every(w => w.kind === 'awaitExpr')) return;
        if (flow.writes.some(w => this.listEndpoints.has(w.expr))) {
            if (!flow.slots.length && flow.writes.every(w => this.listEndpoints.has(w.expr) || isDictCsType(this.inferExprCsType(w)))) {
                return 'System.Collections.ICollection';
            }
            return 'object';
        }
        const types = flow.writes.map(w => this.inferExprCsType(w));
        const use = this.useType(name, flow);
        if (!flow.slots.length && types.every(t => t === 'Dictionary<string, object>')
            && flow.reads.some(({ parent }) => parent.kind === 'dictSet' && parent.key.kind === 'strLit' && parent.key.value === 'info')) return types[0];
        if (types.every(t => t === 'List<object>' || (t === 'object' && use === 'IList<object>'))) return 'List<object>';
        if (types.some(isListCsType) && types.some(t => !isListCsType(t))) return 'object';
        if (!flow.writes.some(w => this.isContainerUnion(w))) return;
        if (types.some(isListCsType) || flow.reads.some(({ ref, parent }) => this.selfFallback(parent, ref))) return 'object';
        if (!use && flow.reads.some(({ ref, parent }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.args[0] === ref && this.selectBaseContract(parent.method)?.params[0]?.type === 'object')) return 'object';
    }

    private seedType(name: string, declared: string): string {
        const flow = this.localFlow(name);
        if (!flow) return declared;
        if (declared === 'object' && !flow.writes.length && !flow.slots.length && flow.init?.kind === 'nullLit') {
            if (flow.reads.some(({ ref, parent }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
                && parent.method === 'iso8601' && parent.args[0] === ref)) return 'Int64?';
            if (flow.reads.length && flow.reads.every(({ ref, parent }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
                && parent.method === 'watch' && parent.args[2] === ref)) return 'Dictionary<string, object>';
        }
        // The second slot carries the remaining request bag. Its name is
        // immaterial, and omitting more keys does not change its shape.
        if (declared === 'object' && flow.slots.length && this.useType(name, flow) === 'IDictionary<string, object>'
            && flow.slots.every(({ expr, index }) => index === 1 && (isDictCsType(this.slotType(expr, index, name) ?? '')
                || (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && /^handle(?:\w+AndParams2?|PostOnly|Param\w+)$/.test(expr.method))))
            && flow.writes.every(w => w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.method === 'omit'
                && w.args[0]?.kind === 'varRef' && w.args[0].name === name)) return 'IDictionary<string, object>';
        const types = flow.writes.filter(v => v.kind !== 'nullLit').map(v => this.wsLocalType(name, v) ?? this.inferExprCsType(v));
        if (declared === 'object' && !flow.slots.length && types.length) {
            if (flow.writes.every(w => this.caughtExceptions.has(w) || (w.kind === 'newExpr' && CCXT_ERROR_CLASSES.has(w.className)))) return 'Exception';
            // requireValue<T> validates a previously assigned cache and returns
            // the same T. It contributes no independent type to the join.
            if (types.includes('ccxt.pro.ArrayCache') && flow.writes.every((w, i) => types[i] === 'ccxt.pro.ArrayCache'
                || (w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.method === 'requireValue' && w.args[0]?.kind === 'varRef'
                    && w.args[0].name === name)) && flow.reads.some(({ ref, parent }) => parent.kind === 'methodCall' && parent.receiver === ref
                        && parent.method === 'getLimit')) return 'ccxt.pro.ArrayCache';
            if (types.includes('Dictionary<string, object>') && this.useType(name, flow) === 'IDictionary<string, object>'
                && flow.writes.every(w => w.kind === 'awaitExpr' && w.expr.kind === 'methodCall' && w.expr.receiver.kind === 'thisRef'
                    && (this.genericWatches.has(w.expr.method) || this.inferExprCsType(w) === 'Dictionary<string, object>'))) return 'Dictionary<string, object>';
        }
        if (!flow.slots.length && types.includes('List<object>') && flow.writes.every(w => this.inferExprCsType(w) === 'List<object>'
            || (w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.method === 'parseJson' && w.args[0]?.kind === 'varRef' && w.args[0].name === name))
            && flow.reads.some(({ parent }) => parent.kind === 'methodCall' && parent.method === 'toArray')) return 'List<object>';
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
                if (p.receiver.kind === 'thisRef' && p.method === 'extend' && p.args.includes(ref)) hints.add(dict);
                if (p.args[0] !== ref || p.receiver.kind !== 'thisRef') continue;
                if (/^safe(?:String|Integer|Number|Bool|Dict|List|Value|Timestamp|Float)/.test(p.method)) {
                    if (p.args[1]?.kind === 'strLit') hints.add(dict);
                    if (p.args[1]?.kind === 'intLit') hints.add(list);
                }
                if (['watch', 'watchMultiple', 'unWatch', 'client', 'clientForUrl'].includes(p.method)) hints.add('string');
                if (['filterBySinceLimit', 'filterBySymbolSinceLimit', 'filterBySymbolsSinceLimit', 'filterByValueSinceLimit', 'filterByCurrencySinceLimit'].includes(p.method)) hints.add(list);
            }
        }
        if (hints.has('ccxt.pro.BaseCache')) hints.delete(list);
        if (hints.size === 1) return hints.values().next().value;
        if (hints.size === 0 && (this.isWs || this.isPrediction) && name === 'url') return 'string';
        return undefined;
    }

    // Narrow the producer, not an arbitrary boxed value. Null checks do not
    // constrain the payload, and a conflicting write or use vetoes the read.
    private projectedLocalRead(name: string, init: IRExpr): { type: string; code: string } | undefined {
        const flow = this.localFlow(name);
        if (!flow || flow.slots.length) return;
        if (init.kind === 'dictGet' && this.isUrlsApi(init.target) && flow.writes.length
            && flow.writes.every(w => w.kind === 'dictGet' || this.inferExprCsType(w).startsWith('string'))
            && flow.reads.length && flow.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
                && parent.method === 'implodeHostname' && parent.args[0] === ref)) {
            return { type: 'string?', code: `this.safeString(this.urlsApi, ${this.printExpr(init.key)})` };
        }
        if (flow.writes.length) return;
        const uses = this.valueReads(flow);
        if (!uses.length) return;
        const dict = 'IDictionary<string, object>';
        const list = 'List<object>';
        if (init.kind === 'dictGet') {
            if (uses.every(({ parent }) => parent.kind === 'staticCall' && parent.className === 'Precise' && parent.method.startsWith('string'))) {
                return { type: 'string?', code: `this.safeString(${this.printExpr(init.target)}, ${this.printExpr(init.key)})` };
            }
            // Only a live order book has IOrderBookSide objects; a REST book
            // contains ordinary list rows under the same two keys.
            if (init.target.kind === 'varRef' && init.key.kind === 'strLit' && ['asks', 'bids'].includes(init.key.value)) {
                const book = this.localFlow(init.target.name);
                const table = book?.init?.kind === 'methodCall' && book.init.method === 'safeDict' ? book.init.args[0] : undefined;
                if (book && !book.writes.length && !book.slots.length && table?.kind === 'propGet' && table.target.kind === 'thisRef' && table.prop === 'orderbooks') {
                    const type = 'ccxt.pro.IOrderBookSide';
                    return { type, code: `this.safeValue<${type}>(${this.printExpr(init.target)}, ${this.printExpr(init.key)})` };
                }
            }
        }
        if (init.kind === 'arrGet' && init.target.kind === 'varRef' && init.index.kind === 'intLit') {
            const batch = this.localFlow(init.target.name);
            if (batch?.init?.kind === 'awaitExpr' && batch.init.expr.kind === 'promiseAll' && !batch.writes.length && !batch.slots.length
                && uses.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === ref
                    && parent.args.length === 1 && isDictCsType(this.inferExprCsType(parent)) && /Dict$/.test(parent.method))) {
                return { type: dict, code: `this.safeDict(${this.printExpr(init.target)}, ${this.printExpr(init.index)})` };
            }
        }
        if (init.kind !== 'methodCall' || init.receiver.kind !== 'thisRef') return;
        const [source, key] = init.args;
        // parseToNumeric returns a boxed Int64 or double, or null. A common
        // value-type reference preserves the box (and large integer precision).
        if (this.boxedNumberMethods.has(init.method) && init.type.kind === 'nullable' && init.type.inner.kind === 'float'
            && uses.every(({ parent, ref }) => parent.kind === 'dictLit' && parent.entries.some(e => e.value === ref))) {
            return { type: 'System.ValueType', code: `((System.ValueType)${this.printExpr(init)})` };
        }
        if (init.method === 'safeValue2' && init.args.length === 3 && uses.every(({ ref, parent }) => parent.kind === 'methodCall'
            && parent.receiver.kind === 'thisRef' && /^(?:price|amount|cost|fee)ToPrecision$/.test(parent.method) && parent.args[1] === ref)) {
            return { type: 'string?', code: this.printExpr({ ...init, method: 'safeString2' }) };
        }
        if (init.method === 'sum' && init.args.length === 2 && source.kind === 'intLit' && key.kind === 'dictGet'
            && uses.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
                && parent.method === 'intToBase16' && parent.args[0] === ref)) {
            const integer = `this.safeInteger(${this.printExpr(key.target)}, ${this.printExpr(key.key)})`;
            return { type: 'Int64', code: `this.sum(${this.printExpr(source, 'Int64')}, ${integer})` };
        }
        if (init.method !== 'safeValue' || init.args.length !== 2) return;
        if (source.kind === 'propGet' && source.prop === 'subscriptions' && this.inferExprCsType(source.target) === 'WebSocketClient'
            && key.kind === 'varRef' && uses.length < flow.reads.length && uses.every(({ parent }) => parent.kind === 'returnStmt')) {
            const hash = this.localFlow(key.name);
            if (hash?.init?.kind === 'strLit' && !hash.writes.length && !hash.slots.length
                && hash.reads.some(({ parent, ref }) => parent.kind === 'methodCall' && parent.method === 'safeValue' && parent.args[1] === ref
                    && parent.args[0].kind === 'propGet' && parent.args[0].prop === 'futures')
                && hash.reads.some(({ parent }) => parent.kind === 'methodCall' && parent.method === 'watch' && parent.args.length === 4
                    && parent.args[1].kind === 'varRef' && parent.args[1].name === key.name && parent.args[3].kind === 'varRef' && parent.args[3].name === key.name)) {
                return { type: 'bool?', code: this.printExpr({ ...init, method: 'safeBool' }) };
            }
        }
        const handle = key.kind === 'strLit' && this.cachedHandles.get(key.value);
        if (handle && handle !== 'object' && uses.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.args[0] === ref && this.getBaseReturns().has(parent.method))) {
            return { type: handle, code: `this.safeValue<${handle}>(${this.printExpr(source)}, ${this.printExpr(key)})` };
        }
        if (uses.every(({ parent, ref }) => (parent.kind === 'assign' && parent.value === ref && isDictCsType(this.inferExprCsType(parent.target)))
            || (parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef' && parent.args[0] === ref && parent.args[1]?.kind === 'strLit'
                && /^safe(?:List|String|Dict|Number|Integer|Bool)$/.test(parent.method) && !this.selfFallback(parent, ref)))) {
            return { type: dict, code: this.printExpr({ ...init, method: 'safeDict' }) };
        }
        if (uses.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && ((parent.method === 'inArray' && parent.args[1] === ref)
                || this.classMethodSignatures.get(parent.method)?.paramTypes[parent.args.indexOf(ref)] === 'IList<object>'))) {
            return { type: list, code: this.printExpr({ ...init, method: 'safeList' }) };
        }
        if (uses.some(({ ref, parent }) => parent.kind === 'methodCall' && parent.receiver.kind === 'thisRef'
            && parent.method === 'numberToString' && parent.args[0] === ref)
            && uses.every(({ parent }) => parent.kind === 'dictLit' || (parent.kind === 'methodCall' && parent.method === 'numberToString'))) {
            return { type: 'double?', code: this.printExpr({ ...init, method: 'safeNumber' }) };
        }
    }

    private erasedLocalType(name: string, init: IRExpr): string | undefined {
        const flow = this.localFlow(name);
        if (!flow) return undefined;
        if (init.kind === 'jsonParse' || (init.kind === 'methodCall' && init.receiver.kind === 'thisRef' && init.method === 'parseJson')) {
            if (!flow.writes.length && !flow.slots.length && flow.reads.some(({ ref, parent }) => parent.kind === 'assign'
                && parent.value === ref && parent.target.kind === 'varRef' && isListCsType(this.inferExprCsType(parent.target)))
                && flow.reads.every(({ parent }) => parent.kind === 'assign' || parent.kind === 'compare' || (parent.kind === 'typeCheck' && parent.check === 'isNull'))) return 'List<object>';
        }
        if (init.kind === 'methodCall' && init.receiver.kind === 'thisRef') {
            if (init.method === 'handleOption' && init.args.length === 2 && !flow.slots.length) {
                const values = this.valueReads(flow);
                if (!flow.writes.length && values.length && values.every(({ ref, parent }) => parent.kind === 'methodCall'
                    && parent.receiver.kind === 'thisRef' && parent.method === 'parseToInt' && parent.args[0] === ref)) return 'Int64?';
                if (flow.writes.length && flow.writes.every(w => isDictCsType(this.inferExprCsType(w)))
                    && values.every(({ ref, parent }) => parent.kind === 'dictSet' && parent.value === ref)) return 'IDictionary<string, object>';
            }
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
            if (call.receiver.kind === 'thisRef' && !flow.writes.length && !flow.slots.length && flow.reads.length) {
                const result = unwrapTaskType(this.currentMethodReturnCs);
                const generic = this.genericWatches.has(call.method);
                if (this.isWs && (generic || /^(watch|subscribe)/.test(call.method))) {
                    const direct = flow.reads.every(({ parent }) => parent.kind === 'returnStmt');
                    if (generic && direct && result === 'List<ccxt.Liquidation>') return 'List<object>';
                    if (direct && result === 'List<ccxt.Position>') return generic ? (this.positionPayload ?? 'IList<object>') : 'IList<object>';
                    if (direct && result === 'ccxt.Tickers') return generic ? 'Dictionary<string, object>' : 'IDictionary<string, object>';
                    if (generic && result === 'ccxt.Ticker' && flow.reads.every(({ parent }) => parent.kind === 'cast'
                        && parent.targetType.kind === 'struct' && parent.targetType.name === 'Ticker')) return 'Dictionary<string, object>';
                    if (generic && result === 'ccxt.Tickers' && flow.reads.every(({ ref, parent }) => parent.kind === 'dictSet'
                        && parent.value === ref)) return 'Dictionary<string, object>';
                    if (generic && result === 'ccxt.OrderBook' && flow.reads.every(({ ref, parent }) => parent.kind === 'methodCall'
                        && parent.receiver.kind === 'thisRef' && parent.method === 'extend' && parent.args[0] === ref)) return 'Dictionary<string, object>';
                    if (generic && result === 'List<ccxt.Order>' && flow.reads.every(({ ref, parent }) => {
                        if (parent.kind === 'dictLit') return parent.entries.some(e => e.key.kind === 'strLit' && e.key.value === 'info' && e.value === ref);
                        if (parent.kind !== 'arrayLit' || parent.elements.length !== 1) return false;
                        const consumer = this.literalConsumers.get(parent);
                        return consumer?.kind === 'methodCall' && consumer.method === 'parseOrders' && consumer.args[0] === parent;
                    })) return 'Dictionary<string, object>';
                }
                if (flow.reads.every(({ parent, ref }) => {
                    if (parent.kind !== 'dictLit' || parent.entries.length !== 1 || parent.entries[0].value !== ref) return false;
                    const key = parent.entries[0].key;
                    const read = this.literalConsumers.get(parent);
                    return read?.kind === 'methodCall' && read.receiver.kind === 'thisRef' && read.method === 'safeDict' && read.args[0] === parent
                        && key.kind === 'strLit' && read.args[1]?.kind === 'strLit' && read.args[1].value === key.value;
                })) return call.isImplicitApi ? 'Dictionary<string, object>' : 'IDictionary<string, object>';
                // A dynamic endpoint wrapper with an explicit dictionary
                // fallback and exclusively string-indexed response reads.
                if (call.args.at(-1)?.kind === 'dictLit' && call.args.some(a => a.kind === 'strLit' && this.implicitApiReturns.get(a.value) === 'Task<Dictionary<string, object>>')
                    && flow.reads.every(({ parent, ref }) => parent.kind === 'methodCall' && parent.method.startsWith('safe') && parent.args[0] === ref
                        && parent.args[1] && (parent.args[1].type.kind === 'string' || this.inferExprCsType(parent.args[1]).startsWith('string')))) return 'IDictionary<string, object>';
            }
            if (this.isPrediction && call.method === 'ethRpc' && ['ensureErc20Allowance', 'fetchBalance', 'fetchErc20Name', 'approve'].includes(method)) return 'string';
            if (call.receiver.kind === 'thisRef' && (call.isImplicitApi || this.genericWatches.has(call.method))) {
                // A polymorphic transport can have multiple shapes even within
                // one method. Specialize only the result seen by this binding.
                const type = this.useType(name, flow);
                if (type && !flow.writes.length && !flow.slots.length) return type;
            }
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

    private hasBoxedNumericWrite(name: string): boolean {
        return this.localFlow(name)?.writes.some(w => w.kind === 'methodCall' && w.receiver.kind === 'thisRef' && w.method === 'parseToNumeric') ?? false;
    }

    private isProvenNonNullList(expr: IRExpr, seen = new Set<string>()): boolean {
        while (expr.kind === 'paren' || expr.kind === 'cast') expr = expr.expr;
        if (expr.kind === 'arrayLit' || expr.kind === 'strSplit' || expr.kind === 'arrConcat'
            || expr.kind === 'dictKeys' || expr.kind === 'dictValues' || expr.kind === 'newExpr') {
            return true;
        }
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef') {
            if ((expr.method === 'safeList' || expr.method === 'safeListN') && expr.args.length >= 3 && expr.args[2].kind !== 'nullLit') {
                return true;
            }
            if (expr.method === 'safeList2' && expr.args.length >= 4 && expr.args[3].kind !== 'nullLit') {
                return true;
            }
        }
        if (expr.kind === 'varRef' && !seen.has(expr.name)) {
            seen.add(expr.name);
            const flow = this.localFlow(expr.name);
            if (flow && flow.declarations === 1 && !flow.writes.length && !flow.slots.length && flow.init !== undefined) {
                return this.isProvenNonNullList(flow.init, seen);
            }
        }
        return false;
    }

    private isFreshLocalOrderBook(expr: IRExpr): boolean {
        while (expr.kind === 'paren' || expr.kind === 'cast') expr = expr.expr;
        const isFreshOrderBookCall = (e: IRExpr): boolean => {
            while (e.kind === 'paren' || e.kind === 'cast') e = e.expr;
            return e.kind === 'methodCall' && e.receiver.kind === 'thisRef' && e.method === 'orderBook';
        };
        if (isFreshOrderBookCall(expr)) return true;
        if (expr.kind !== 'varRef') return false;
        const flow = this.localFlow(expr.name);
        if (!flow || flow.declarations !== 1 || flow.writes.length || flow.slots.length || !flow.init) return false;
        if (!isFreshOrderBookCall(flow.init)) return false;
        return flow.reads.every(({ ref, parent }) =>
            parent.kind === 'returnStmt'
            || (parent.kind === 'methodCall' && parent.receiver === ref && (parent.method === 'limit' || parent.method === 'reset')));
    }

    private writeExprCsType(expr: IRExpr, seen = new Set<string>()): string {
        if (expr.kind === 'varRef') {
            const csName = csharpIdent(expr.name);
            const inScope = this.lookupVar(this.paramShadowMap.get(csName) ?? csName);
            if (inScope !== undefined) return inScope;
            if (!seen.has(expr.name)) {
                seen.add(expr.name);
                const flow = this.localFlow(expr.name);
                if (flow && flow.declarations === 1 && !flow.writes.length && !flow.slots.length && flow.init) {
                    return this.writeExprCsType(flow.init, seen);
                }
            }
            return this.irType(expr.type, { nullableValue: true });
        }
        if (expr.kind === 'paren') return this.writeExprCsType(expr.expr, seen);
        if (expr.kind === 'cast') {
            const innerT = this.writeExprCsType(expr.expr, seen);
            if (expr.targetType.kind === 'float' && isIntegralCsType(innerT)) return innerT;
            return this.inferExprCsType(expr);
        }
        return this.inferExprCsType(expr);
    }

    private hasOnlyIntegralWrites(name: string): boolean {
        const flow = this.localFlow(name);
        if (!flow || flow.slots.length) return false;
        // Check self-referential writes (n = n + 1) against the candidate,
        // not the generic TS number of the not-yet-declared local.
        this.pushScope();
        try {
            this.defineVar(csharpIdent(name), 'Int64?');
            // Compound assignments are recorded as reads. Division can
            // produce a fraction even when both inputs are integers.
            for (const { ref, parent } of flow.reads) {
                if (parent.kind === 'compoundAssign' && parent.target === ref
                    && (parent.op === 'div' || parent.op === 'strConcat' || !isIntegralCsType(this.writeExprCsType(parent.value)))) return false;
            }
            return flow.writes.every(w => w.kind === 'nullLit' || isIntegralCsType(this.writeExprCsType(w)));
        } finally {
            this.popScope();
        }
    }

    private chooseLocalVarType(varType: IRType, initCsType: string, isConst: boolean, rawTypeName?: string, name?: string): string {
        // If initializer is a known concrete C# type (struct, List<struct>, WS cache, Precise, ConcurrentDictionary, byte[], tuple), preserve it
        if (this.parseCsTupleType(initCsType) || initCsType.startsWith('Dictionary<string, ccxt.') || initCsType === 'ccxt.BaseExchange.Future'
            || initCsType === 'List<string>' || isInt64ListCsType(initCsType) || initCsType === 'byte[]' || initCsType === 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>'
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
        // TS number lowers to float even for an integral producer (including
        // readers with a default). Preserve its C# box and nullability; a
        // mutable binding also needs proof for every subsequent assignment.
        if ((fromIr === 'double' || fromIr === 'double?') && (initCsType === 'Int64' || initCsType === 'Int64?')) {
            if (isConst) {
                if (initCsType === 'Int64?' || fromIr === 'double?') return 'Int64?';
                // A selected overload can be non-nullable even when the source
                // checks for absence. Keep the comparison lifted in that case.
                const flow = name ? this.localFlow(name) : undefined;
                return flow && this.valueReads(flow).length !== flow.reads.length ? 'Int64?' : 'Int64';
            }
            if (name && this.hasOnlyIntegralWrites(name)) return 'Int64?';
        }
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
        if (initCsType === 'IList<object>' || initCsType === 'List<object>' || initCsType === 'IReadOnlyList<object>') {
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
        const parts = splitCSharpParamList(csType.slice(1, -1));
        return parts.length >= 2 ? parts : null;
    }

    // The writable currencies field accepts object. Its read-only dictionary
    // view also handles callers that supplied a non-map value.
    private dictionaryView(expr: IRExpr): string | undefined {
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.prop === 'currencies') return 'this.currenciesDict';
    }

    protected coerceExpr(expr: IRExpr, targetCsType: string, knownSrcType?: string): string {
        if (targetCsType === 'IDictionary<string, object>') {
            const view = this.dictionaryView(expr);
            if (view) return view;
            if (expr.kind === 'dictGet' && this.isUrlsApi(expr.target)) {
                return this.tableRead('this.urlsApiSections', expr.key);
            }
        }
        if (expr.kind === 'intLit' && (targetCsType === 'double' || targetCsType === 'double?') && Number.isSafeInteger(expr.value)) {
            return `${expr.value}.0`;
        }
        if (expr.kind === 'dictLit' && !expr.entries.length && this.baseContracts?.structFields.has(targetCsType)
            && !this.baseContracts.wrappers.has(targetCsType) && targetCsType !== 'ccxt.OHLCV') {
            return `new ${targetCsType}(${this.printExpr(expr)})`;
        }
        // Type assertions on a raw row/list need no conversion when the
        // destination already takes the original dictionary or collection.
        if (expr.kind === 'cast' && (isDictCsType(targetCsType) || targetCsType === 'IList<object>' || targetCsType === 'List<object>')) {
            const castType = this.inferExprCsType(expr);
            if (BASE_FROM_HELPERS[castType] && BASE_TO_HELPERS[castType]) {
                const input = this.inferExprCsType(expr.expr);
                if ((isDictCsType(input) && isDictCsType(targetCsType))
                    || ((input === 'List<object>' || input === 'IList<object>') && isListCsType(targetCsType))
                    || (input === 'object' && isDictCsType(targetCsType) && expr.expr.kind === 'awaitExpr'
                        && expr.expr.expr.kind === 'methodCall' && this.payloadType(expr.expr.expr, targetCsType) === targetCsType)) {
                    return this.coerceExpr(expr.expr, targetCsType, input);
                }
            }
        }
        if (targetCsType === LIST_BUCKETS && expr.kind === 'dictLit' && !expr.entries.length) return this.printExpr(expr, LIST_BUCKETS);
        if (targetCsType === 'Dictionary<string, object>' && expr.kind === 'cast') {
            let source = expr.expr;
            while (source.kind === 'cast' || source.kind === 'paren') source = source.expr;
            if (this.inferExprCsType(source) === targetCsType) return this.printExpr(source);
        }
        // The typed converter consumes the original rows. A TS cast on an
        // erased filter result must not first manufacture a List<object>.
        if (expr.kind === 'cast' && expr.targetType.kind === 'array' && isStructListCsType(targetCsType) && BASE_TO_HELPERS[targetCsType]
            && this.inferExprCsType(expr.expr) === 'object') return this.coerceExpr(expr.expr, targetCsType, 'object');
        if ((targetCsType === 'List<object>' || targetCsType === 'IList<object>')
            && (expr.kind === 'jsonParse' || (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'parseJson'))) {
            return this.printExpr(expr, targetCsType);
        }
        const contextual = expr.kind === 'awaitExpr' && expr.expr.kind === 'methodCall' ? this.payloadType(expr.expr, targetCsType)
            : expr.kind === 'methodCall' ? this.optionContract(expr, targetCsType)?.type : undefined;
        const srcType = contextual ?? knownSrcType ?? this.inferExprCsType(expr);
        // The base implementation returns an IList<Int64> element or null.
        if (targetCsType === 'double?' && srcType === 'object' && expr.kind === 'methodCall'
            && expr.receiver.kind === 'thisRef' && expr.method === 'findNearestCeiling') return `((Int64?)${this.printExpr(expr)})`;
        // Handle null literal or null-narrowed expression directly
        if (expr.kind === 'nullLit' || expr.type.kind === 'null') {
            if (isValueCsType(targetCsType) || isStructCsType(targetCsType)) {
                return `default(${targetCsType})`;
            }
            return 'null';
        }
        // Both arms are already coerced to the contextual type by printExpr.
        // Coercing the result again would apply ?? to non-nullable numerics.
        if (expr.kind === 'ternary') return this.printExpr(expr, targetCsType);
        if (expr.kind === 'paren') return `(${this.coerceExpr(expr.expr, targetCsType)})`;
        if (expr.kind === 'cast' && expr.targetType.kind === 'float' && (targetCsType === 'Int64' || targetCsType === 'Int64?')) {
            const inner = this.inferExprCsType(expr.expr);
            if (inner === 'Int64' || inner === 'Int64?') return this.coerceExpr(expr.expr, targetCsType, inner);
        }
        // The per-symbol snapshot future is settled with the populated
        // ArrayCache, unlike the live position hash which receives one row.
        if (targetCsType === 'ccxt.Position' && expr.kind === 'awaitExpr' && expr.expr.kind === 'methodCall'
            && expr.expr.method === 'future' && this.inferExprCsType(expr.expr.receiver) === 'WebSocketClient') {
            const hash = expr.expr.args[0];
            if (hash?.kind === 'strConcat' && hash.left.kind === 'strLit' && hash.left.value === 'fetchPositionSnapshot:') {
                return `new ccxt.Position(((ccxt.pro.ArrayCache)${this.printExpr(expr)}).Published[0])`;
            }
        }
        // OHLCV's constructor consumes a List<object>, never a boxed struct.
        if (targetCsType === 'ccxt.OHLCV') {
            if (expr.kind === 'arrayLit') return `new ccxt.OHLCV(${this.printExpr(expr)})`;
            if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'safeValue'
                && expr.args.length === 2 && expr.args[0].kind === 'varRef') {
                const table = this.localFlow(expr.args[0].name);
                if (table?.init?.kind === 'dictLit' && !table.init.entries.length && !table.writes.length && !table.slots.length
                    && table.reads.some(({ parent }) => parent.kind === 'dictSet')
                    && table.reads.every(({ parent, ref }) => parent === expr || ((parent.kind === 'dictGet' || parent.kind === 'dictHasKey'
                        || (parent.kind === 'dictSet' && parent.value.kind === 'arrayLit')) && parent.target === ref))) {
                    this.returnLocalTypes.set(expr, 'List<object>');
                    return `new ccxt.OHLCV(${this.printExpr(expr)})`;
                }
            }
        }
        if (expr.kind === 'cast' && expr.targetType.kind === 'array' && targetCsType === 'List<object>' && this.inferExprCsType(expr.expr) === 'List<object>') return this.printExpr(expr.expr);
        if (expr.kind === 'newExpr' && expr.className === 'ArrayCache' && targetCsType === THIS_FIELD_CS_TYPES.liquidations) {
            return this.printNewExpr(expr, targetCsType);
        }
        if (expr.kind === 'arrayLit') {
            if (isInt64ListCsType(targetCsType)) {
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
        if ((targetCsType === 'ccxt.OrderBook' || targetCsType === 'ccxt.PredictionOrderBook') && this.isFreshLocalOrderBook(expr)) {
            return `new ${targetCsType}(${this.printExpr(expr)})`;
        }
        const raw = this.printExpr(expr, targetCsType);
        return this.coerceRaw(raw, srcType, targetCsType);
    }

    protected coerceRaw(raw: string, srcType: string, targetCsType: string): string {
        const tgt = targetCsType.endsWith('?') && !isNullableValueCsType(targetCsType)
            ? targetCsType.slice(0, -1)
            : targetCsType;

        if (tgt === 'object') return BASE_FROM_HELPERS[srcType] ? this.wireValue(srcType, raw) : raw;
        // Both namespace spellings of a list row bind to the same typed converter.
        if (srcType === tgt || srcType === targetCsType
            || (BASE_TO_HELPERS[tgt] && BASE_TO_HELPERS[tgt] === BASE_TO_HELPERS[srcType])) {
            return raw;
        }
        if (srcType === 'null') {
            return (isValueCsType(tgt) || isStructCsType(tgt)) ? `default(${tgt})` : 'null';
        }

        if (tgt === 'System.Collections.ICollection' && (srcType === 'Dictionary<string, object>' || srcType === 'List<object>')) return raw;
        // Typed core struct / List<struct> conversions
        if (BASE_TO_HELPERS[tgt] !== undefined) {
            return `${BASE_TO_HELPERS[tgt]}(${raw})`;
        }
        if (tgt === 'List<ccxt.Liquidation>' && srcType === THIS_FIELD_CS_TYPES.liquidations) return raw;
        if (isStructCsType(tgt)) {
            const wrapper = this.baseContracts?.wrappers.get(tgt);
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
            throw new Error(`C# ${this.className}.${this.currentMethod?.name}: unproven ${srcType} -> ${tgt} struct payload`);
        }
        const targetStructElem = isStructListCsType(tgt);
        if (targetStructElem !== null) {
            throw new Error(`C# ${this.className}.${this.currentMethod?.name}: ${srcType} -> ${tgt} requires statement-level list conversion`);
        }

        // Struct or List<Struct> -> Dict or List<object>
        if (isDictCsType(tgt) && isStructCsType(srcType)) {
            const dictExpr = this.wireValue(srcType, raw);
            if (tgt === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
                return `new System.Collections.Concurrent.ConcurrentDictionary<string, object>(${dictExpr})`;
            }
            return dictExpr;
        }
        if ((tgt === 'IList<object>' || tgt === 'List<object>') && isStructListCsType(srcType) !== null) {
            const fh = BASE_FROM_HELPERS[srcType];
            if (fh !== undefined) return `${fh}(${raw})`;
            throw new Error(`C# ${this.currentMethod?.name}: ${srcType} requires a typed list consumer, got ${tgt}`);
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
            // JSON rows, dispatcher messages and forwarded request bags retain
            // their identity at a concrete Dictionary boundary.
            return `((Dictionary<string, object>)${raw})`;
        }
        if (tgt === 'Dictionary<string, object>' && srcType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            const tmpC = this.nextTemp('_cd');
            return `((${raw}) is System.Collections.Concurrent.ConcurrentDictionary<string, object> ${tmpC} ? new Dictionary<string, object>(${tmpC}) : null)`;
        }
        if (isDictCsType(tgt)) {
            if (tgt === 'Dictionary<string, object>') {
                // markets and markets_by_id store object slots. The public
                // market contract uses the base's nullable row lookup.
                if (srcType === 'object' && this.currentMethod?.name === 'market') return `ccxt.BaseExchange.ToDict(${raw})`;
                throw new Error(`C# ${this.currentMethod?.name}: expected a dictionary producer, got ${srcType} (${raw})`);
            }
            return `((IDictionary<string, object>)${raw})`;
        }

        // List / IList compatibility
        if (tgt === 'IList<object>' && (srcType === 'List<object>' || srcType === 'IList<object>' || srcType.includes('ArrayCache'))) {
            return raw;
        }
        if (tgt === 'List<object>' && srcType === 'IList<object>') return `(${raw})?.ToList()`;
        if (tgt === 'List<object>' && srcType.startsWith('ccxt.pro.ArrayCache') && !srcType.includes('<')) return raw;
        if (tgt === 'List<object>') throw new Error(`C# ${this.currentMethod?.name}: expected a list producer, got ${srcType} (${raw})`);
        if (tgt === 'IList<object>') return `((${tgt})${raw})`;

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
            if (srcType === 'string' || srcType === 'string?') {
                const value = this.nextTemp('_number');
                return `(double.TryParse(${raw}, System.Globalization.NumberStyles.Float | System.Globalization.NumberStyles.AllowThousands, System.Globalization.CultureInfo.InvariantCulture, out double ${value}) ? (double?)${value} : null)`;
            }
            throw new Error(`C# ${this.currentMethod?.name}: nullable number needs a numeric producer (${srcType}: ${raw})`);
        }
        if (tgt === 'bool') {
            if (srcType === 'bool?') return `(${raw} == true)`;
            if (this.isNumericCsType(srcType)) return `(${raw} != 0)`;
            // A missing dict key yields null. Unbox through Nullable<bool>
            // before applying the nonnullable flag's false default.
            return `(((bool?)${raw}) == true)`;
        }
        if (tgt === 'bool?') {
            if (srcType === 'bool') return raw;
            if (isValueCsType(srcType)) return `((bool?)(${raw} != 0))`;
            if (srcType === 'Int64?') {
                const tmp = this.nextTemp('_bi');
                return `((${raw}) is Int64 ${tmp} ? (bool?)(${tmp} != 0L) : (bool?)null)`;
            }
            if (srcType === 'double?') {
                const tmp = this.nextTemp('_bd');
                return `((${raw}) is double ${tmp} ? (bool?)(${tmp} != 0.0 && !Double.IsNaN(${tmp})) : (bool?)null)`;
            }
            return `((bool?)${raw})`;
        }
        if (tgt === 'string') {
            if (srcType === 'string' || srcType === 'string?') return raw;
            if (srcType === 'object') return `((string)${raw})`;
            return `(${raw}).ToString()`;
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
        if (t === LIST_BUCKETS || structMapValue(t) || isDictCsType(t) || t.startsWith('IDictionary<') || t === 'ccxt.pro.IOrderBook') {
            return code;
        }
        return `((IDictionary<string, object>)${code})`;
    }

    private printListTarget(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        const code = this.printExpr(expr);
        if (isListCsType(t) || t.startsWith('IReadOnlyList<') || t.includes('ArrayCache')) {
            return code;
        }
        return `((IList<object>)${code})`;
    }

    private inferDictValueCsType(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        if (t === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
        if (t === 'IDictionary<string, List<object>>') return 'List<object>';
        if (t === LIST_BUCKETS) return 'IList<object>';
        const row = structMapValue(t);
        if (row) return row;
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
