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
// Base virtual method signature contracts (Exchange.TradingMethods / BaseMethods / WsBridge)
// ---------------------------------------------------------------------------

interface CSharpParamContract {
    readonly type: string;
    readonly defaultVal?: string;
}

interface CSharpMethodContract {
    readonly csName: string;
    readonly returnType: string;
    readonly isAsync: boolean;
    readonly params: readonly CSharpParamContract[];
}

const PARAMS_OPT: CSharpParamContract = { type: 'IDictionary<string, object>', defaultVal: 'null' };
const MARKET_OPT: CSharpParamContract = { type: 'IDictionary<string, object>', defaultVal: 'null' };
const CURRENCY_OPT: CSharpParamContract = { type: 'IDictionary<string, object>', defaultVal: 'null' };
const SYM_REQ: CSharpParamContract = { type: 'string' };
const SYM_OPT: CSharpParamContract = { type: 'string', defaultVal: 'null' };
const SYM_Q_REQ: CSharpParamContract = { type: 'string?' };
const SYM_Q_OPT: CSharpParamContract = { type: 'string?', defaultVal: 'null' };
const SYMS_OPT: CSharpParamContract = { type: 'IList<object>', defaultVal: 'null' };
const SINCE_OPT: CSharpParamContract = { type: 'Int64?', defaultVal: 'null' };
const LIMIT_OPT: CSharpParamContract = { type: 'Int64?', defaultVal: 'null' };
const TF_OPT: CSharpParamContract = { type: 'string', defaultVal: 'null' };
const DICT_REQ: CSharpParamContract = { type: 'IDictionary<string, object>' };
const OBJ_REQ: CSharpParamContract = { type: 'object' };

// Canonical base class virtual method contracts keyed by TS method name.
const BASE_METHOD_CONTRACTS: Record<string, CSharpMethodContract> = {
    // Core lifecycle & signing
    describe: { csName: 'describe', returnType: 'Dictionary<string, object>', isAsync: false, params: [] },
    nonce: { csName: 'nonce', returnType: 'Int64', isAsync: false, params: [] },
    setSandboxMode: { csName: 'setSandboxMode', returnType: 'void', isAsync: false, params: [{ type: 'bool?' }] },
    sign: {
        csName: 'sign',
        returnType: 'Dictionary<string, object>',
        isAsync: false,
        params: [
            { type: 'string' },
            { type: 'IList<object>' },
            { type: 'string' },
            { type: 'Dictionary<string, object>' },
        ],
    },
    handleErrors: {
        csName: 'handleErrors',
        returnType: 'bool?',
        isAsync: false,
        params: [
            { type: 'Int64?' },
            { type: 'string' },
            { type: 'string' },
            { type: 'string' },
            { type: 'IDictionary<string, object>' },
            { type: 'string' },
            { type: 'object' },
            { type: 'Dictionary<string, object>' },
            { type: 'string' },
        ],
    },
    // Base parse* virtuals (camelCase)
    parseMarket: { csName: 'parseMarket', returnType: 'Dictionary<string, object>', isAsync: false, params: [OBJ_REQ] },
    parseCurrency: { csName: 'parseCurrency', returnType: 'Dictionary<string, object>', isAsync: false, params: [OBJ_REQ] },
    parseTrade: { csName: 'parseTrade', returnType: 'ccxt.Trade', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseOrder: { csName: 'parseOrder', returnType: 'ccxt.Order', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseTicker: { csName: 'parseTicker', returnType: 'ccxt.Ticker', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseOHLCV: { csName: 'parseOHLCV', returnType: 'IList<object>', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parsePosition: { csName: 'parsePosition', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseLedgerEntry: { csName: 'parseLedgerEntry', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, CURRENCY_OPT] },
    parseTransfer: { csName: 'parseTransfer', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, CURRENCY_OPT] },
    parseTransaction: { csName: 'parseTransaction', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, CURRENCY_OPT] },
    parseBalance: { csName: 'parseBalance', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ] },
    parseFundingRate: { csName: 'parseFundingRate', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseFundingRateHistory: { csName: 'parseFundingRateHistory', returnType: 'Dictionary<string, object>', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseMarginModification: { csName: 'parseMarginModification', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseOpenInterest: { csName: 'parseOpenInterest', returnType: 'Dictionary<string, object>', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseConversion: { csName: 'parseConversion', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, CURRENCY_OPT, CURRENCY_OPT] },
    parseADLRank: { csName: 'parseADLRank', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, MARKET_OPT] },
    parseDepositAddress: { csName: 'parseDepositAddress', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ, { type: 'Dictionary<string, object>', defaultVal: 'null' }] },
    parseAccount: { csName: 'parseAccount', returnType: 'Dictionary<string, object>', isAsync: false, params: [DICT_REQ] },
    parseMarketLeverageTiers: { csName: 'parseMarketLeverageTiers', returnType: 'List<ccxt.LeverageTier>', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseWsTrade: { csName: 'parseWsTrade', returnType: 'ccxt.Trade', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseWsOrder: { csName: 'parseWsOrder', returnType: 'ccxt.Order', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    parseWsOHLCV: { csName: 'parseWsOHLCV', returnType: 'List<object>', isAsync: false, params: [OBJ_REQ, MARKET_OPT] },
    // WS base handlers & unWatch* (camelCase)
    handleMessage: { csName: 'handleMessage', returnType: 'void', isAsync: false, params: [{ type: 'WebSocketClient' }, DICT_REQ] },
    handleDelta: { csName: 'handleDelta', returnType: 'void', isAsync: false, params: [{ type: 'ccxt.pro.IOrderBookSide' }, OBJ_REQ] },
    handleDeltas: { csName: 'handleDeltas', returnType: 'void', isAsync: false, params: [{ type: 'ccxt.pro.IOrderBookSide' }, { type: 'IList<object>' }] },
    unWatchTrades: { csName: 'unWatchTrades', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_REQ, PARAMS_OPT] },
    unWatchOrderBook: { csName: 'unWatchOrderBook', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_REQ, PARAMS_OPT] },
    unWatchOHLCV: { csName: 'unWatchOHLCV', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_REQ, TF_OPT, PARAMS_OPT] },
    unWatchTicker: { csName: 'unWatchTicker', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_REQ, PARAMS_OPT] },
    unWatchOrders: { csName: 'unWatchOrders', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_OPT, PARAMS_OPT] },
    unWatchMyTrades: { csName: 'unWatchMyTrades', returnType: 'Task<object>', isAsync: true, params: [SYM_Q_OPT, PARAMS_OPT] },
    unWatchPositions: { csName: 'unWatchPositions', returnType: 'Task<object>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    fetchCurrencies: { csName: 'fetchCurrencies', returnType: 'Task<IDictionary<string, object>>', isAsync: true, params: [PARAMS_OPT] },
    // Unified async REST & WS typed cores (PascalCase)
    fetchTime: { csName: 'FetchTime', returnType: 'Task<Int64>', isAsync: true, params: [PARAMS_OPT] },
    fetchMarkets: { csName: 'FetchMarkets', returnType: 'Task<List<MarketInterface>>', isAsync: true, params: [PARAMS_OPT] },
    fetchTrades: { csName: 'FetchTrades', returnType: 'Task<List<ccxt.Trade>>', isAsync: true, params: [SYM_REQ, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchMyTrades: { csName: 'FetchMyTrades', returnType: 'Task<List<ccxt.Trade>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchOHLCV: { csName: 'FetchOHLCV', returnType: 'Task<List<ccxt.OHLCV>>', isAsync: true, params: [SYM_REQ, TF_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchOrderBook: { csName: 'FetchOrderBook', returnType: 'Task<ccxt.OrderBook>', isAsync: true, params: [SYM_REQ, LIMIT_OPT, PARAMS_OPT] },
    fetchTicker: { csName: 'FetchTicker', returnType: 'Task<ccxt.Ticker>', isAsync: true, params: [SYM_REQ, PARAMS_OPT] },
    fetchTickers: { csName: 'FetchTickers', returnType: 'Task<ccxt.Tickers>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    fetchOrder: { csName: 'FetchOrder', returnType: 'Task<ccxt.Order>', isAsync: true, params: [{ type: 'string' }, SYM_OPT, PARAMS_OPT] },
    fetchOrders: { csName: 'FetchOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchOpenOrders: { csName: 'FetchOpenOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchClosedOrders: { csName: 'FetchClosedOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    createOrder: { csName: 'CreateOrder', returnType: 'Task<ccxt.Order>', isAsync: true, params: [SYM_REQ, { type: 'string' }, { type: 'string' }, { type: 'double' }, { type: 'double?', defaultVal: 'null' }, PARAMS_OPT] },
    editOrder: { csName: 'EditOrder', returnType: 'Task<ccxt.Order>', isAsync: true, params: [{ type: 'string' }, SYM_REQ, { type: 'string' }, { type: 'string' }, { type: 'double?', defaultVal: 'null' }, { type: 'double?', defaultVal: 'null' }, PARAMS_OPT] },
    cancelOrder: { csName: 'CancelOrder', returnType: 'Task<ccxt.Order>', isAsync: true, params: [{ type: 'string' }, SYM_OPT, PARAMS_OPT] },
    cancelOrders: { csName: 'CancelOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [{ type: 'IList<object>' }, SYM_OPT, PARAMS_OPT] },
    cancelAllOrders: { csName: 'CancelAllOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [SYM_OPT, PARAMS_OPT] },
    fetchPosition: { csName: 'FetchPosition', returnType: 'Task<ccxt.Position>', isAsync: true, params: [SYM_REQ, PARAMS_OPT] },
    fetchPositions: { csName: 'FetchPositions', returnType: 'Task<List<ccxt.Position>>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    fetchPositionHistory: { csName: 'FetchPositionHistory', returnType: 'Task<List<ccxt.Position>>', isAsync: true, params: [SYM_REQ, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchPositionsADLRank: { csName: 'FetchPositionsADLRank', returnType: 'Task<List<ccxt.ADL>>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    fetchBalance: { csName: 'FetchBalance', returnType: 'Task<ccxt.Balances>', isAsync: true, params: [PARAMS_OPT] },
    fetchAccounts: { csName: 'FetchAccounts', returnType: 'Task<List<ccxt.Account>>', isAsync: true, params: [PARAMS_OPT] },
    fetchLedger: { csName: 'FetchLedger', returnType: 'Task<List<ccxt.LedgerEntry>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    transfer: { csName: 'Transfer', returnType: 'Task<ccxt.TransferEntry>', isAsync: true, params: [{ type: 'string' }, { type: 'double' }, { type: 'string' }, { type: 'string' }, PARAMS_OPT] },
    fetchTransfers: { csName: 'FetchTransfers', returnType: 'Task<List<ccxt.TransferEntry>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    withdraw: { csName: 'Withdraw', returnType: 'Task<ccxt.Transaction>', isAsync: true, params: [{ type: 'string' }, { type: 'double' }, { type: 'string' }, PARAMS_OPT] },
    fetchWithdrawals: { csName: 'FetchWithdrawals', returnType: 'Task<List<ccxt.Transaction>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchDeposits: { csName: 'FetchDeposits', returnType: 'Task<List<ccxt.Transaction>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchDepositsWithdrawals: { csName: 'FetchDepositsWithdrawals', returnType: 'Task<List<ccxt.Transaction>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchDepositAddress: { csName: 'FetchDepositAddress', returnType: 'Task<ccxt.DepositAddress>', isAsync: true, params: [{ type: 'string' }, PARAMS_OPT] },
    fetchFundingRate: { csName: 'FetchFundingRate', returnType: 'Task<ccxt.FundingRate>', isAsync: true, params: [SYM_REQ, PARAMS_OPT] },
    fetchFundingRateHistory: { csName: 'FetchFundingRateHistory', returnType: 'Task<List<ccxt.FundingRateHistory>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchFundingHistory: { csName: 'FetchFundingHistory', returnType: 'Task<List<ccxt.FundingHistory>>', isAsync: true, params: [SYM_Q_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    fetchLeverageTiers: { csName: 'FetchLeverageTiers', returnType: 'Task<ccxt.LeverageTiers>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    setLeverage: { csName: 'SetLeverage', returnType: 'Task<IDictionary<string, object>>', isAsync: true, params: [{ type: 'Int64' }, SYM_OPT, PARAMS_OPT] },
    setMargin: { csName: 'SetMargin', returnType: 'Task<ccxt.MarginModification>', isAsync: true, params: [SYM_REQ, { type: 'double' }, PARAMS_OPT] },
    setMarginMode: { csName: 'SetMarginMode', returnType: 'Task<IDictionary<string, object>>', isAsync: true, params: [{ type: 'string' }, SYM_OPT, PARAMS_OPT] },
    setPositionMode: { csName: 'SetPositionMode', returnType: 'Task<Dictionary<string, object>>', isAsync: true, params: [{ type: 'bool' }, SYM_OPT, PARAMS_OPT] },
    fetchOpenInterest: { csName: 'FetchOpenInterest', returnType: 'Task<ccxt.OpenInterest>', isAsync: true, params: [SYM_REQ, PARAMS_OPT] },
    fetchConvertQuote: { csName: 'FetchConvertQuote', returnType: 'Task<ccxt.Conversion>', isAsync: true, params: [{ type: 'string' }, { type: 'string' }, { type: 'double?', defaultVal: 'null' }, PARAMS_OPT] },
    createConvertTrade: { csName: 'CreateConvertTrade', returnType: 'Task<ccxt.Conversion>', isAsync: true, params: [{ type: 'string' }, { type: 'string' }, { type: 'string' }, { type: 'double?', defaultVal: 'null' }, PARAMS_OPT] },
    fetchConvertTradeHistory: { csName: 'FetchConvertTradeHistory', returnType: 'Task<List<ccxt.Conversion>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    // Pro watch* cores (PascalCase)
    watchTrades: { csName: 'WatchTrades', returnType: 'Task<List<ccxt.Trade>>', isAsync: true, params: [SYM_REQ, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    watchMyTrades: { csName: 'WatchMyTrades', returnType: 'Task<List<ccxt.Trade>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    watchOrderBook: { csName: 'WatchOrderBook', returnType: 'Task<ccxt.pro.IOrderBook>', isAsync: true, params: [SYM_REQ, LIMIT_OPT, PARAMS_OPT] },
    watchOHLCV: { csName: 'WatchOHLCV', returnType: 'Task<List<ccxt.OHLCV>>', isAsync: true, params: [SYM_REQ, TF_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
    watchBalance: { csName: 'WatchBalance', returnType: 'Task<ccxt.Balances>', isAsync: true, params: [PARAMS_OPT] },
    watchTicker: { csName: 'WatchTicker', returnType: 'Task<ccxt.Ticker>', isAsync: true, params: [SYM_REQ, PARAMS_OPT] },
    watchTickers: { csName: 'WatchTickers', returnType: 'Task<ccxt.Tickers>', isAsync: true, params: [SYMS_OPT, PARAMS_OPT] },
    watchOrders: { csName: 'WatchOrders', returnType: 'Task<List<ccxt.Order>>', isAsync: true, params: [SYM_OPT, SINCE_OPT, LIMIT_OPT, PARAMS_OPT] },
};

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
    arrayConcat: 'IList<object>',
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
    watch: 'object',
    watchMultiple: 'object',
    unWatch: 'object',
};

// BaseExchange.To* helpers that ACTUALLY exist in cs/ccxt/base/Exchange.TypedCores.cs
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

// Base Exchange fields with specific C# types
const THIS_FIELD_CS_TYPES: Record<string, string> = {
    id: 'string',
    name: 'string',
    hostname: 'string',
    apiKey: 'string',
    secret: 'string',
    password: 'string',
    uid: 'string',
    walletAddress: 'string',
    privateKey: 'string',
    markets: 'Dictionary<string, object>',
    markets_by_id: 'Dictionary<string, object>',
    currencies: 'object',
    currencies_by_id: 'Dictionary<string, object>',
    timeframes: 'Dictionary<string, object>',
    options: 'System.Collections.Concurrent.ConcurrentDictionary<string, object>',
    urls: 'IDictionary<string, object>',
    exceptions: 'IDictionary<string, object>',
    networkAliases: 'Dictionary<string, object>',
    fees: 'Dictionary<string, object>',
    precisionMode: 'int',
    paddingMode: 'int',
    rateLimit: 'Int64',
    enableRateLimit: 'bool',
    verbose: 'bool',
    // WS fields
    orderbooks: 'IDictionary<string, object>',
    trades: 'IDictionary<string, object>',
    ohlcvs: 'IDictionary<string, IDictionary<string, object>>',
    tickers: 'IDictionary<string, object>',
    orders: 'ccxt.pro.ArrayCache',
    myTrades: 'ccxt.pro.ArrayCache',
    balance: 'IDictionary<string, object>',
    positions: 'ccxt.pro.ArrayCacheBySymbolBySide',
    clients: 'IDictionary<string, WebSocketClient>',
    newUpdates: 'bool',
};

// ---------------------------------------------------------------------------
// Type conversion utilities
// ---------------------------------------------------------------------------

function isStructCsType(csType: string): boolean {
    return csType.startsWith('ccxt.') && !csType.startsWith('ccxt.pro.') && !csType.startsWith('ccxt.BaseExchange');
}

function isStructListCsType(csType: string): string | null {
    const m = /^List<((?:ccxt\.)?[A-Z][A-Za-z0-9_]*)>$/.exec(csType);
    return m ? m[1] : null;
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
        if (t.name === 'ArrayCacheBySymbolBySide') return 'ccxt.pro.ArrayCacheBySymbolBySide';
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

interface VarScope {
    readonly vars: Map<string, string>; // csVarName -> csType
}

export class CSharpPrinter implements IRPrinter {
    readonly lang = 'csharp' as const;

    private indentUnit = '    ';
    private isWs = false;
    private className = '';
    private scopes: VarScope[] = [];
    private currentMethod: IRMethod | null = null;
    private currentMethodReturnCs = 'object';
    private currentMethodIsAsync = false;
    private classMethodSignatures = new Map<string, { csName: string; returnCs: string; isAsync: boolean; paramTypes: string[] }>();
    private implicitApiReturns = new Map<string, string>();
    private tempCounter = 0;
    private paramShadowMap = new Map<string, string>(); // original param name -> shadowed local name when param has non-null default

    printModule(mod: IRModule, opts?: IRPrintOptions): string {
        this.indentUnit = opts?.indentUnit ?? '    ';
        this.isWs = mod.isWs;
        this.tempCounter = 0;

        const lines: string[] = [];
        const ns = opts?.namespace ?? (mod.isWs ? 'ccxt.pro' : 'ccxt');
        lines.push(`namespace ${ns};`);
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
        returnCs: string;
        isAsync: boolean;
        isOverride: boolean;
        paramTypes: string[];
        paramDefaults: Array<string | undefined>;
    } {
        const baseContract = BASE_METHOD_CONTRACTS[m.name];
        if (m.isOverride && baseContract !== undefined) {
            const paramTypes: string[] = [];
            const paramDefaults: Array<string | undefined> = [];
            for (let i = 0; i < m.params.length; i++) {
                const pc = baseContract.params[i];
                if (pc !== undefined) {
                    paramTypes.push(pc.type);
                    paramDefaults.push(pc.defaultVal);
                } else {
                    const p = m.params[i];
                    const pt = this.irType(p.type, { asParam: true, nullableValue: p.isOptional || p.defaultValue !== undefined, rawTypeName: p.rawTypeName });
                    paramTypes.push(pt);
                    paramDefaults.push(p.isOptional || p.defaultValue !== undefined ? 'null' : undefined);
                }
            }
            return {
                csName: baseContract.csName,
                returnCs: baseContract.returnType,
                isAsync: baseContract.isAsync,
                isOverride: true,
                paramTypes,
                paramDefaults,
            };
        }

        const isAsync = m.isAsync;
        const paramTypes: string[] = [];
        const paramDefaults: Array<string | undefined> = [];
        for (const p of m.params) {
            const isOpt = p.isOptional || p.defaultValue !== undefined;
            let pt = this.irType(p.type, { asParam: true, nullableValue: isOpt, rawTypeName: p.rawTypeName });
            // If a default value is null/undefined or a non-compile-time constant (like {}), use nullable/reference default = null
            let defVal: string | undefined;
            if (isOpt) {
                if (p.defaultValue === undefined || p.defaultValue.kind === 'nullLit') {
                    defVal = 'null';
                    if (pt === 'Int64') pt = 'Int64?';
                    if (pt === 'double') pt = 'double?';
                    if (pt === 'bool') pt = 'bool?';
                } else if (p.defaultValue.kind === 'boolLit') {
                    defVal = p.defaultValue.value ? 'true' : 'false';
                } else if (p.defaultValue.kind === 'intLit') {
                    defVal = String(p.defaultValue.value);
                } else if (p.defaultValue.kind === 'floatLit') {
                    defVal = String(p.defaultValue.value);
                } else if (p.defaultValue.kind === 'strLit') {
                    defVal = escapeCSharpString(p.defaultValue.value);
                } else {
                    // Non-constant default (e.g. {}, [], expression): pass = null and initialize inside body
                    defVal = 'null';
                    if (pt === 'Int64') pt = 'Int64?';
                    if (pt === 'double') pt = 'double?';
                    if (pt === 'bool') pt = 'bool?';
                }
            }
            paramTypes.push(pt);
            paramDefaults.push(defVal);
        }

        // Own method return type
        let retType = m.returnType;
        if (isAsync && retType.kind === 'promise') {
            retType = retType.inner;
        }
        let innerCs = this.irType(retType, { nullableValue: true, rawTypeName: m.rawReturnTypeName });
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

    private loadImplicitApiReturns(exchangeId: string): void {
        this.implicitApiReturns.clear();
        const apiPath = path.resolve(process.cwd(), 'cs', 'ccxt', 'api', `${exchangeId}.cs`);
        if (!fs.existsSync(apiPath)) return;
        const src = fs.readFileSync(apiPath, 'utf8');
        const re = /public\s+async\s+(Task<(?:Dictionary<string, object>|List<object>|object)>)\s+(\w+)\s*\(/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(src)) !== null) {
            this.implicitApiReturns.set(match[2], match[1]);
        }
    }

    private printClass(cls: IRClass, mod: IRModule, lines: string[]): void {
        this.className = cls.name;
        this.classMethodSignatures.clear();
        const apiExchangeId = mod.isWs && cls.superClass?.endsWith('Rest') ? cls.superClass.slice(0, -4) : cls.name;
        this.loadImplicitApiReturns(apiExchangeId);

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
                : (parentRaw === 'Exchange' ? 'Exchange' : `ccxt.${parentRaw}`);
            lines.push(`public partial class ${cls.name} { public ${cls.name}(object args = null) : base(args) { } }`);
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
        this.currentMethodReturnCs = sig.returnCs;
        this.currentMethodIsAsync = sig.isAsync;
        this.paramShadowMap.clear();
        this.scopes = [];
        this.pushScope();

        // Build parameter list and track default initializations needed in body
        const paramStrs: string[] = [];
        const defaultInitLines: string[] = [];

        for (let i = 0; i < m.params.length; i++) {
            const p = m.params[i];
            const csParamName = csharpIdent(p.name);
            const csParamType = sig.paramTypes[i];
            const csDef = sig.paramDefaults[i];
            paramStrs.push(csDef !== undefined ? `${csParamType} ${csParamName} = ${csDef}` : `${csParamType} ${csParamName}`);
            this.defineVar(csParamName, csParamType);

            // Check if TS default differs from C# compile-time default
            if (p.defaultValue !== undefined) {
                const dv = p.defaultValue;
                if (dv.kind === 'dictLit' && dv.entries.length === 0 && csDef === 'null') {
                    defaultInitLines.push(`${bodyInd}${csParamName} ??= new Dictionary<string, object>();`);
                } else if (dv.kind === 'arrayLit' && csDef === 'null') {
                    const arrCode = this.printExpr(dv, 'IList<object>');
                    defaultInitLines.push(`${bodyInd}${csParamName} ??= ${arrCode};`);
                } else if (csDef === 'null' && dv.kind !== 'nullLit') {
                    // Non-null default (e.g. timeframe = '1m' on FetchOHLCV where base default is null)
                    const valCode = this.printExpr(dv, csParamType);
                    if (csParamType === 'string' || csParamType === 'Int64?' || csParamType === 'double?' || csParamType === 'bool?' || isDictCsType(csParamType) || isListCsType(csParamType)) {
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

        lines.push(`${ind}${mods.join(' ')} ${sig.returnCs} ${sig.csName}(${paramStrs.join(', ')})`);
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
            if (stmt.init === undefined || stmt.init.kind === 'nullLit') {
                let declType = this.irType(stmt.varType, { nullableValue: true, asParam: true, rawTypeName: stmt.rawTypeName });
                if (isStructCsType(declType)) {
                    declType = 'object';
                }
                this.defineVar(csName, declType);
                lines.push(`${ind}${declType} ${csName} = null;`);
                return;
            }
            const initCsType = this.inferExprCsType(stmt.init);
            if (stmt.isConst && (initCsType === 'Task' || initCsType.startsWith('Task<'))) {
                const rhs = this.printExpr(stmt.init);
                this.defineVar(csName, initCsType);
                lines.push(`${ind}var ${csName} = ${rhs};`);
                return;
            }
            const declType = this.chooseLocalVarType(stmt.varType, initCsType, stmt.isConst, stmt.rawTypeName);
            const rhs = this.coerceExpr(stmt.init, declType, initCsType);
            this.defineVar(csName, declType);
            lines.push(`${ind}${declType} ${csName} = ${rhs};`);
            return;
        }
        case 'arrayDestructure': {
            // Native Task.WhenAll lowering for `const [a, b] = await Promise.all([t1, t2])` (zero Func<> lambda)
            if (stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll' && stmt.init.expr.arg.kind === 'arrayLit') {
                const elems = stmt.init.expr.arg.elements;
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
                    const itemExpr = i < taskNames.length ? `${taskNames[i]}.Result` : 'null';
                    if (this.hasVarInScope(csName)) {
                        const existingType = this.lookupVar(csName)!;
                        const coerced = this.coerceRaw(itemExpr, elemSrcType, existingType);
                        lines.push(`${ind}${csName} = ${coerced};`);
                    } else {
                        const declType = this.chooseLocalVarType(tgt.type, elemSrcType, stmt.isConst);
                        const coerced = this.coerceRaw(itemExpr, elemSrcType, declType);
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
                lines.push(`${ind}var ${tmpName} = ${initCode};`);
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
                        const declType = this.irType(tgt.type, { nullableValue: true, asParam: true });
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

    private printAssignStmt(target: IRExpr, value: IRExpr, ind: string, lines: string[]): void {
        const valType = this.inferExprCsType(value);
        if (target.kind === 'varRef') {
            const csName = csharpIdent(target.name);
            const varType = this.lookupVar(csName) ?? 'object';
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
            const dictCode = this.printDictTarget(target.target);
            const keyCode = this.coerceExpr(target.key, 'string');
            // Special typed WS dictionary values (e.g. this.orderbooks[symbol] = IOrderBook, this.trades[symbol] = ArrayCache)
            const elemType = this.inferDictValueCsType(target.target);
            const rhs = this.coerceExpr(value, elemType, valType);
            lines.push(`${ind}${dictCode}[${keyCode}] = ${rhs};`);
            return;
        }
        if (target.kind === 'arrGet') {
            const arrCode = this.printListTarget(target.target);
            const idxCode = this.coerceExpr(target.index, 'int');
            const rhs = this.printExpr(value);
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
                let v = this.printExpr(entry.value);
                if (entry.value.kind === 'propGet' && entry.value.target.kind === 'thisRef' && entry.value.isMethodRef) {
                    v = this.wrapMethodGroupAsDelegate(entry.value.prop, v);
                }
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
                    const baseContract = BASE_METHOD_CONTRACTS[expr.prop];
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
            // Typed WS dictionaries: this.ohlcvs[symbol], this.clients[url], etc.
            if (tgtType === 'IDictionary<string, IDictionary<string, object>>' || tgtType === 'IDictionary<string, ccxt.pro.IOrderBook>' || tgtType === 'IDictionary<string, ccxt.pro.ArrayCache>' || tgtType === 'IDictionary<string, WebSocketClient>') {
                const d = this.printExpr(expr.target);
                return `(${d}.ContainsKey(${keyCode}) ? ${d}[${keyCode}] : null)`;
            }
            if (tgtType === 'ccxt.pro.IOrderBook') {
                const d = this.printExpr(expr.target);
                return `${d}[${keyCode}]`;
            }
            if (isDictCsType(tgtType) && this.isSimpleTarget(expr.target)) {
                const d = this.printExpr(expr.target);
                return `(${d}.ContainsKey(${keyCode}) ? ${d}[${keyCode}] : null)`;
            }
            const d = this.printExpr(expr.target);
            return `this.safeValue(${d}, ${keyCode})`;
        }
        case 'arrGet': {
            const tt = this.inferExprCsType(expr.target);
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
            if (tgtType === 'IDictionary<string, IDictionary<string, object>>' || tgtType === 'IDictionary<string, ccxt.pro.IOrderBook>' || tgtType === 'IDictionary<string, ccxt.pro.ArrayCache>' || tgtType === 'IDictionary<string, WebSocketClient>' || isDictCsType(tgtType) || tgtType === 'OwnedTable<object>') {
                const d = this.printExpr(expr.target);
                return `(${d} != null && ${d}.ContainsKey(${k}))`;
            }
            const d = this.printExpr(expr.target);
            return `(((object)(${d})) switch { IDictionary<string, object> _dk => _dk.ContainsKey(${k}), _ => false })`;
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
            const structElem = isStructListCsType(arrT);
            const item = structElem !== null ? this.coerceExpr(expr.item, structElem) : this.printExpr(expr.item);
            return `${a}.Add(${item})`;
        }
        case 'arrPop': {
            const a = this.printListTarget(expr.target);
            return `((Func<IList<object>, object>)(_l => { var _v = _l[_l.Count - 1]; _l.RemoveAt(_l.Count - 1); return _v; }))(${a})`;
        }
        case 'arrShift': {
            const a = this.printListTarget(expr.target);
            return `((Func<IList<object>, object>)(_l => { var _v = _l[0]; _l.RemoveAt(0); return _v; }))(${a})`;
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
            return `${d}.Remove(${k})`;
        }
        case 'jsonParse': {
            const a = this.coerceExpr(expr.arg, 'string');
            return `JsonHelper.Deserialize(${a})`;
        }
        case 'jsonStringify': {
            const a = this.printExpr(expr.arg);
            return `this.json(${a})`;
        }
        case 'promiseAll': {
            if (expr.arg.kind === 'arrayLit') {
                const elems = expr.arg.elements;
                const decls: string[] = [];
                const names: string[] = [];
                const results: string[] = [];
                for (let i = 0; i < elems.length; i++) {
                    const n = `_pt${i}`;
                    const et = this.inferExprCsType(elems[i].expr);
                    decls.push(`var ${n} = ${this.printExpr(elems[i].expr)};`);
                    names.push(n);
                    results.push(et === 'Task' ? 'null' : `${n}.Result`);
                }
                return `((Func<Task<IList<object>>>)(async () => { ${decls.join(' ')} await Task.WhenAll(${names.join(', ')}); return new List<object>() { ${results.join(', ')} }; }))()`;
            }
            const a = this.printExpr(expr.arg);
            return `((Func<Task<IList<object>>>)(async () => { var _tasks = ((IList<object>)${a}).Cast<Task>().ToList(); await Task.WhenAll(_tasks); return _tasks.Select(_t => _t.GetType().GetProperty("Result")?.GetValue(_t)).ToList(); }))()`;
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
            const a = this.printExpr(expr.arg);
            return `(((object)(${a})) switch { Int64 or int => true, double _ni => (_ni % 1) == 0, _ => false })`;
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
            return this.printMethodCall(expr);
        case 'superCall':
            return this.printSuperCall(expr);
        case 'staticCall':
            return this.printStaticCall(expr);
        case 'funcCall':
            return this.printFuncCall(expr);
        case 'dynamicCall':
            return this.printDynamicCall(expr);
        case 'newExpr':
            return this.printNewExpr(expr);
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
            if (expr.targetType.kind === 'dict' && expr.targetType.value.kind === 'struct' && expr.targetType.value.name === 'Balance') {
                return this.printExpr(expr.expr);
            }
            const targetT = this.irType(expr.targetType, { nullableValue: true });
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

    private extractConstInt(expr: IRExpr): number | null {
        if (expr.kind === 'intLit') return expr.value;
        if (expr.kind === 'arith' && expr.op === 'neg' && expr.left.kind === 'intLit') return -expr.left.value;
        return null;
    }

    private printStringSlice(s: string, start: IRExpr, end?: IRExpr, isSimple = false): string {
        const stConst = this.extractConstInt(start);
        const st = this.coerceExpr(start, 'int');
        if (end === undefined) {
            if (stConst !== null && stConst >= 0) {
                return `(${s}).Substring(${stConst})`;
            }
            if (stConst !== null && stConst < 0 && isSimple) {
                const n = -stConst;
                return `((${s}).Length > ${n} ? (${s}).Substring((${s}).Length - ${n}) : (${s}))`;
            }
            return `((Func<string, int, string>)((_s, _i) => { if (_i < 0) _i = Math.Max(0, _s.Length + _i); return _i >= _s.Length ? "" : _s.Substring(_i); }))(${s}, ${st})`;
        }
        const enConst = this.extractConstInt(end);
        const en = this.coerceExpr(end, 'int');
        if (stConst !== null && stConst >= 0 && enConst !== null && enConst >= stConst) {
            return `(${s}).Substring(${stConst}, ${enConst - stConst})`;
        }
        return `((Func<string, int, int, string>)((_s, _a, _b) => { if (_a < 0) _a = Math.Max(0, _s.Length + _a); if (_b < 0) _b = Math.Max(0, _s.Length + _b); if (_a > _s.Length) _a = _s.Length; if (_b > _s.Length) _b = _s.Length; return _b <= _a ? "" : _s.Substring(_a, _b - _a); }))(${s}, ${st}, ${en})`;
    }

    private printArraySlice(a: string, start: IRExpr, end?: IRExpr): string {
        const st = this.coerceExpr(start, 'int');
        if (end === undefined) {
            return `((Func<IList<object>, int, IList<object>>)((_a, _i) => { if (_i < 0) _i = Math.Max(0, _a.Count + _i); if (_i >= _a.Count) return new List<object>(); return new List<object>(_a).GetRange(_i, _a.Count - _i); }))(${a}, ${st})`;
        }
        const en = this.coerceExpr(end, 'int');
        return `((Func<IList<object>, int, int, IList<object>>)((_a, _s, _e) => { if (_s < 0) _s = Math.Max(0, _a.Count + _s); if (_e < 0) _e = Math.Max(0, _a.Count + _e); if (_s > _a.Count) _s = _a.Count; if (_e > _a.Count) _e = _a.Count; return _e <= _s ? new List<object>() : new List<object>(_a).GetRange(_s, _e - _s); }))(${a}, ${st}, ${en})`;
    }

    private printBytesSlice(b: string, start: IRExpr, end?: IRExpr): string {
        const st = this.coerceExpr(start, 'int');
        if (end === undefined) {
            return `((Func<byte[], int, byte[]>)((_b, _i) => { if (_i < 0) _i = Math.Max(0, _b.Length + _i); if (_i >= _b.Length) return Array.Empty<byte>(); var _r = new byte[_b.Length - _i]; Array.Copy(_b, _i, _r, 0, _r.Length); return _r; }))(${b}, ${st})`;
        }
        const en = this.coerceExpr(end, 'int');
        return `((Func<byte[], int, int, byte[]>)((_b, _s, _e) => { if (_s < 0) _s = Math.Max(0, _b.Length + _s); if (_e < 0) _e = Math.Max(0, _b.Length + _e); if (_s > _b.Length) _s = _b.Length; if (_e > _b.Length) _e = _b.Length; if (_e <= _s) return Array.Empty<byte>(); var _r = new byte[_e - _s]; Array.Copy(_b, _s, _r, 0, _r.Length); return _r; }))(${b}, ${st}, ${en})`;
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
        case 'isDict':
            checkExpr = `((${t}) is IDictionary<string, object>)`;
            break;
        case 'isNull':
            checkExpr = `((${t}) == null)`;
            break;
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
            const otherT = isNullR ? lt : rt;
            const otherCode = this.printExpr(other);
            if (isValueCsType(otherT) || isStructCsType(otherT)) {
                // Non-nullable value/struct can never be null; avoid CS0472/CS8073
                return expr.op === 'eq' ? 'false' : 'true';
            }
            return `(${otherCode} ${csOp} null)`;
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
            return `((${code}) switch { null => false, var _nz => _nz != 0 })`;
        }
        if (isDictCsType(t) || isListCsType(t) || t === 'byte[]' || t.startsWith('ccxt.pro.') || t === 'WebSocketClient' || t.startsWith('IDictionary<')) {
            return `(${code} != null)`;
        }
        if (isStructCsType(t)) {
            return 'true';
        }
        // Fallback for `object`: JS truthiness (null/false/0/""/NaN are falsy), single evaluation
        return `(((object)(${code})) switch { null => false, bool _b => _b, int _i => _i != 0, Int64 _l => _l != 0L, double _d => _d != 0.0 && !Double.IsNaN(_d), string _s => _s.Length > 0, _ => true })`;
    }

    // -----------------------------------------------------------------------
    // Call & construction emission
    // -----------------------------------------------------------------------

    private wrapMethodGroupAsDelegate(propName: string, methodExpr: string): string {
        const sig = this.classMethodSignatures.get(propName);
        if (sig !== undefined) {
            const ret = sig.returnCs;
            if (ret === 'void') {
                return sig.paramTypes.length === 0
                    ? `new Action(${methodExpr})`
                    : `new Action<${sig.paramTypes.join(', ')}>(${methodExpr})`;
            }
            const typeArgs = [...sig.paramTypes, ret];
            return `new Func<${typeArgs.join(', ')}>(${methodExpr})`;
        }
        const base = BASE_METHOD_CONTRACTS[propName];
        if (base !== undefined) {
            const pTypes = base.params.map((p) => p.type);
            if (base.returnType === 'void') {
                return pTypes.length === 0
                    ? `new Action(${methodExpr})`
                    : `new Action<${pTypes.join(', ')}>(${methodExpr})`;
            }
            return `new Func<${[...pTypes, base.returnType].join(', ')}>(${methodExpr})`;
        }
        return methodExpr;
    }

    private printMethodCall(expr: Extract<IRExpr, { kind: 'methodCall' }>): string {
        const m = expr.method;
        const recv = expr.receiver;

        // Calls on `this`
        if (recv.kind === 'thisRef') {
            // Special case: this.encode(str) -> UTF8 byte[] (no instance encode() on C# Exchange)
            if (m === 'encode' && expr.args.length >= 1) {
                const argCode = this.coerceExpr(expr.args[0], 'string');
                return `System.Text.Encoding.UTF8.GetBytes((${argCode}) ?? "")`;
            }
            // Special case: fetchPaginatedCallDynamic in TS omits the C# PagedEndpoint<T> delegate arg
            if (m === 'fetchPaginatedCallDynamic' && expr.args.length >= 1 && expr.args[0].kind === 'strLit') {
                const hasDelegateArg = expr.args.length >= 2 && expr.args[1].kind === 'propGet' && expr.args[1].target.kind === 'thisRef';
                if (!hasDelegateArg) {
                    const targetMethod = expr.args[0].value;
                    const targetSig = this.classMethodSignatures.get(targetMethod) ?? BASE_METHOD_CONTRACTS[targetMethod];
                    const csEndpoint = targetSig?.csName ?? csharpIdent(targetMethod);
                    const printedArgs: string[] = [
                        this.printExpr(expr.args[0]),
                        `this.${csEndpoint}`,
                    ];
                    for (let i = 1; i < expr.args.length; i++) {
                        printedArgs.push(this.printExpr(expr.args[i]));
                    }
                    return `this.fetchPaginatedCallDynamic(${printedArgs.join(', ')})`;
                }
            }
            // Special case: this.extend / this.omit / this.keysort / etc. need struct->dict conversion if given a struct
            const ownSig = this.classMethodSignatures.get(m);
            const baseContract = BASE_METHOD_CONTRACTS[m];
            const csMethodName = ownSig?.csName ?? baseContract?.csName ?? csharpIdent(m);
            const paramTypes = ownSig?.paramTypes ?? baseContract?.params.map((p) => p.type);

            const printedArgs: string[] = [];
            for (let i = 0; i < expr.args.length; i++) {
                const arg = expr.args[i];
                const expectedParamT = paramTypes?.[i];
                if (expectedParamT !== undefined) {
                    printedArgs.push(this.coerceExpr(arg, expectedParamT));
                } else {
                    printedArgs.push(this.printCallArgForBase(m, i, arg));
                }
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
                if (isStructCsType(argT)) {
                    const fromHelper = BASE_FROM_HELPERS[argT];
                    argCode = fromHelper ? `${fromHelper}(${argCode})` : `ccxt.BaseExchange.FromTyped(${argCode})`;
                }
                const castRecv = recvType.includes('ArrayCache') ? recvCode : `((ccxt.pro.ArrayCache)${recvCode})`;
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
            const args = expr.args.map((a) => this.printExpr(a));
            return `${castRecv}.${m}(${args.join(', ')})`;
        }

        // ArrayCache.getLimit(symbol, limit)
        if (m === 'getLimit' && (recvType.includes('ArrayCache') || recvType === 'object')) {
            const castRecv = recvType.includes('ArrayCache') ? recvCode : `((ccxt.pro.ArrayCache)${recvCode})`;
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

    private printCallArgForBase(methodName: string, argIdx: number, arg: IRExpr): string {
        const argType = this.inferExprCsType(arg);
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
                return fh ? `${fh}(${raw})` : `(${raw}).Select(_x => ccxt.BaseExchange.FromTyped(_x)).ToList()`;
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
        // filterBy* / sortBy / indexBy / groupBy on struct lists: BaseExchange overloads handle IList<object> or generic List<T>
        if ((methodName === 'filterBySymbolSinceLimit' || methodName === 'filterBySinceLimit' || methodName === 'filterByValueSinceLimit'
            || methodName === 'filterBySymbolsSinceLimit' || methodName === 'filterBySymbol' || methodName === 'sortBy')
            && argIdx === 0 && isStructListCsType(argType) !== null) {
            return this.printExpr(arg);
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
        if (methodName === 'fetchPaginatedCallDynamic' && argIdx === 1 && arg.kind === 'propGet' && arg.target.kind === 'thisRef') {
            const clsSig = this.classMethodSignatures.get(arg.prop);
            const baseContract = BASE_METHOD_CONTRACTS[arg.prop];
            const csName = clsSig?.csName ?? baseContract?.csName ?? csharpIdent(arg.prop);
            return `this.${csName}`;
        }
        // If passing a method ref as an argument to any other method, wrap as Delegate
        if (arg.kind === 'propGet' && arg.target.kind === 'thisRef' && arg.isMethodRef) {
            const raw = this.printExpr(arg);
            return this.wrapMethodGroupAsDelegate(arg.prop, raw);
        }
        return this.printExpr(arg);
    }

    private printSuperCall(expr: Extract<IRExpr, { kind: 'superCall' }>): string {
        const baseContract = BASE_METHOD_CONTRACTS[expr.method];
        const csName = baseContract?.csName ?? csharpIdent(expr.method);
        const args = expr.args.map((a, i) => {
            const pt = baseContract?.params[i]?.type;
            return pt ? this.coerceExpr(a, pt) : this.printExpr(a);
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

    private printNewExpr(expr: Extract<IRExpr, { kind: 'newExpr' }>): string {
        const cls = expr.className;
        if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheBySymbolBySide') {
            const args = expr.args.map((a) => this.printExpr(a));
            return `new ccxt.pro.${cls}(${args.join(', ')})`;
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

    private inferExprCsType(expr: IRExpr): string {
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
            if (tgtT === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
            if (tgtT === 'IDictionary<string, ccxt.pro.IOrderBook>') return 'ccxt.pro.IOrderBook';
            if (tgtT === 'IDictionary<string, ccxt.pro.ArrayCache>') return 'ccxt.pro.ArrayCache';
            if (tgtT === 'IDictionary<string, WebSocketClient>') return 'WebSocketClient';
            return 'object';
        }
        case 'arrGet': {
            const tgtT = this.inferExprCsType(expr.target);
            if (tgtT === 'byte[]') return 'int';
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
                if (expr.method === 'parseToInt' && expr.args.length >= 1) {
                    const a0 = this.inferExprCsType(expr.args[0]);
                    if (a0 === 'Int64' || a0 === 'int' || a0 === 'double') {
                        return 'Int64';
                    }
                    return 'Int64?';
                }
                if (expr.method === 'fetchPaginatedCallDynamic' && expr.args.length >= 1 && expr.args[0].kind === 'strLit') {
                    const targetMethod = expr.args[0].value;
                    const targetContract = BASE_METHOD_CONTRACTS[targetMethod];
                    if (targetContract !== undefined) return targetContract.returnType;
                    const targetOwn = this.classMethodSignatures.get(targetMethod);
                    if (targetOwn !== undefined) return targetOwn.returnCs;
                }
                const ownSig = this.classMethodSignatures.get(expr.method);
                if (ownSig !== undefined) return ownSig.returnCs;
                const baseContract = BASE_METHOD_CONTRACTS[expr.method];
                if (baseContract !== undefined) return baseContract.returnType;
                const baseRet = BASE_METHOD_CS_RETURN[expr.method];
                if (baseRet !== undefined) {
                    return expr.calleeSig?.isAsync ? `Task<${baseRet}>` : baseRet;
                }
                if (expr.isImplicitApi) {
                    return this.implicitApiReturns.get(expr.method) ?? 'Task<object>';
                }
                if (expr.method === 'filterByArray' && expr.args.length === 3) return 'Dictionary<string, object>';
                if (expr.method === 'filterBySymbolSinceLimit' || expr.method === 'filterBySinceLimit' || expr.method === 'filterByValueSinceLimit' || expr.method === 'sortBy' || expr.method === 'filterBy') {
                    const a0 = expr.args[0] ? this.inferExprCsType(expr.args[0]) : 'object';
                    if (isStructListCsType(a0) !== null) return a0;
                    return 'List<object>';
                }
                if (expr.method === 'filterBySymbolsSinceLimit' || expr.method === 'filterBySymbol') {
                    const a0 = expr.args[0] ? this.inferExprCsType(expr.args[0]) : 'object';
                    if (isStructListCsType(a0) !== null) return a0;
                    return 'IList<object>';
                }
                if (expr.method === 'filterByArrayPositions') {
                    const a0 = expr.args[0] ? this.inferExprCsType(expr.args[0]) : 'object';
                    if (isStructListCsType(a0) !== null) return a0;
                    return 'IList<object>';
                }
                if (expr.method === 'sum') {
                    if (expr.args.length === 2) {
                        const a0 = this.inferExprCsType(expr.args[0]);
                        const a1 = this.inferExprCsType(expr.args[1]);
                        if ((a0 === 'Int64' || a0 === 'Int64?' || a0 === 'int') && (a1 === 'Int64' || a1 === 'Int64?' || a1 === 'int')) {
                            return 'Int64';
                        }
                        if (a0 === 'double' && (a1 === 'double' || a1 === 'double?' || a1 === 'Int64' || a1 === 'int')) {
                            return 'double';
                        }
                    }
                    return 'object';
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
            const baseContract = BASE_METHOD_CONTRACTS[expr.method];
            if (baseContract !== undefined) return baseContract.returnType;
            return BASE_METHOD_CS_RETURN[expr.method] ?? this.irType(expr.type, { nullableValue: true });
        }
        case 'staticCall': {
            if (expr.className === 'Precise') return 'string';
            return this.irType(expr.type, { nullableValue: true });
        }
        case 'funcCall':
            return this.irType(expr.type, { nullableValue: true });
        case 'newExpr': {
            const cls = expr.className;
            if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheBySymbolBySide') {
                return `ccxt.pro.${cls}`;
            }
            if (cls === 'Precise') return 'Precise';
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

    private chooseLocalVarType(varType: IRType, initCsType: string, isConst: boolean, rawTypeName?: string): string {
        // If initializer is a known concrete C# type (struct, List<struct>, WS cache, Precise, ConcurrentDictionary, byte[], tuple), preserve it
        if (initCsType === 'Precise' || initCsType === 'WebSocketClient' || initCsType.startsWith('ccxt.pro.') || initCsType === 'byte[]' || initCsType === 'Delegate') {
            return initCsType;
        }
        if (initCsType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            return 'System.Collections.Concurrent.ConcurrentDictionary<string, object>';
        }
        if (isStructCsType(initCsType) || isStructListCsType(initCsType) !== null) {
            return initCsType;
        }
        if (initCsType === 'IDictionary<string, IDictionary<string, object>>' || initCsType === 'IDictionary<string, ccxt.pro.IOrderBook>' || initCsType === 'IDictionary<string, ccxt.pro.ArrayCache>' || initCsType === 'IDictionary<string, WebSocketClient>') {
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
        // Handle arrayLit when target is a typed struct list (e.g. `return [ this.safeOrder({...}) ]`)
        if (expr.kind === 'arrayLit') {
            const structElem = isStructListCsType(targetCsType);
            if (structElem !== null) {
                if (expr.elements.length === 0) {
                    return `new List<${structElem}>()`;
                }
                const items = expr.elements.map((el) => this.coerceExpr(el.expr, structElem));
                return `new List<${structElem}>() { ${items.join(', ')} }`;
            }
        }
        // Handle method group ref when target is Delegate
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef' && expr.isMethodRef && (targetCsType === 'Delegate' || targetCsType === 'object')) {
            return this.wrapMethodGroupAsDelegate(expr.prop, this.printExpr(expr));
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
        if (isStructCsType(tgt)) {
            if (isDictCsType(srcType)) {
                return `new ${tgt}(${raw})`;
            }
            return `(((${raw}) is ${tgt} _st) ? _st : new ${tgt}(${raw}))`;
        }
        const targetStructElem = isStructListCsType(tgt);
        if (targetStructElem !== null) {
            const listExpr = isListCsType(srcType) ? raw : `((IList<object>)${raw})`;
            return `(${listExpr}).Select(_item => _item is ${targetStructElem} _typed ? _typed : new ${targetStructElem}(_item)).ToList()`;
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
            return `(((object)(${raw})) switch { null => null, System.Collections.Concurrent.ConcurrentDictionary<string, object> _cd => _cd, IDictionary<string, object> _id => new System.Collections.Concurrent.ConcurrentDictionary<string, object>(_id), var _o => new System.Collections.Concurrent.ConcurrentDictionary<string, object>((IDictionary<string, object>)_o) })`;
        }

        // Dictionary / IDictionary compatibility
        if (tgt === 'IDictionary<string, object>' && isDictCsType(srcType)) {
            return raw;
        }
        if (tgt === 'Dictionary<string, object>' && srcType === 'IDictionary<string, object>') {
            return `(((object)(${raw})) switch { Dictionary<string, object> _d => _d, IDictionary<string, object> _id => new Dictionary<string, object>(_id), _ => null })`;
        }
        if (tgt === 'Dictionary<string, object>' && srcType === 'System.Collections.Concurrent.ConcurrentDictionary<string, object>') {
            return `((${raw}) switch { null => null, var _cd => new Dictionary<string, object>(_cd) })`;
        }
        if (isDictCsType(tgt)) {
            if (tgt === 'Dictionary<string, object>') {
                return `(((object)(${raw})) switch { null => null, Dictionary<string, object> _d => _d, IDictionary<string, object> _id => new Dictionary<string, object>(_id), var _o => (Dictionary<string, object>)_o })`;
            }
            return `((IDictionary<string, object>)${raw})`;
        }

        // List / IList compatibility
        if (tgt === 'IList<object>' && (srcType === 'List<object>' || srcType === 'IList<object>')) {
            return raw;
        }
        if (tgt === 'List<object>' && srcType === 'IList<object>') {
            return `(((object)(${raw})) switch { List<object> _l => _l, IList<object> _il => new List<object>(_il), _ => null })`;
        }
        if (tgt === 'IList<object>' || tgt === 'List<object>') {
            if (tgt === 'List<object>') {
                return `(((object)(${raw})) switch { null => null, List<object> _l => _l, IList<object> _il => new List<object>(_il), var _o => (List<object>)_o })`;
            }
            return `((${tgt})${raw})`;
        }

        // Numeric & bool coercions (single-evaluation switch expressions)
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
            return `(((object)(${raw})) switch { null => (bool?)null, var _v => Convert.ToBoolean(_v) })`;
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
        if (isDictCsType(t) || t === 'IDictionary<string, IDictionary<string, object>>' || t === 'IDictionary<string, ccxt.pro.IOrderBook>' || t === 'IDictionary<string, ccxt.pro.ArrayCache>' || t === 'IDictionary<string, WebSocketClient>' || t === 'ccxt.pro.IOrderBook') {
            return code;
        }
        return `((IDictionary<string, object>)${code})`;
    }

    private printListTarget(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        const code = this.printExpr(expr);
        if (isListCsType(t)) {
            return code;
        }
        return `((IList<object>)${code})`;
    }

    private inferDictValueCsType(expr: IRExpr): string {
        const t = this.inferExprCsType(expr);
        if (t === 'IDictionary<string, IDictionary<string, object>>') return 'IDictionary<string, object>';
        if (t === 'IDictionary<string, ccxt.pro.IOrderBook>') return 'ccxt.pro.IOrderBook';
        if (t === 'IDictionary<string, ccxt.pro.ArrayCache>') return 'ccxt.pro.ArrayCache';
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
