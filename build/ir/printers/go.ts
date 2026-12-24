// Thin Go printer over the shared TS6 Typed IR.
// Pure exhaustive switches over IRStmt and IRExpr with zero regex post-passes,
// zero ast-transpiler calls, and zero forbidden runtime helpers.

import {
    assertNever,
    isNullableType,
    unwrapNullable,
    type IRClass,
    type IRComment,
    type IRComments,
    type IRDictEntry,
    type IRExpr,
    type IRMethod,
    type IRModule,
    type IRParam,
    type IRResolvedSig,
    type IRStmt,
    type IRType,
} from '../types.js';
import {
    type IRPrinter,
    type IRPrintOptions,
    splitCommentLines,
} from '../printer.js';
import { everyIRNode } from '../walk.js';
import { GoLocals } from './go/locals.js';
import { collectionReadUse } from './go/reads.js';
import { GoSignatureFacts } from './go/signatures.js';
import { outcomeInfo, projectChannel, structRead, structStringField, structUse } from './go/structs.js';
import { decodedPayload, marketRead, readOnlyMarket } from './go/market.js';
import { GoDispatch, dispatchLookup } from './go/dispatch.js';
import { GoViews, inlineUrlString, isUrlsApi, readOnlyTable, refreshAfterWrite, requestIdCounter, singleTickerTable, tableWriters, viewedTables } from './go/views.js';
import { readFileSync } from 'node:fs';

// The runtime shares this channel contract with the generated base classes.
const channelTypes: Readonly<Record<string, string>> = JSON.parse(readFileSync(new URL('../../go-chan-tables.json', import.meta.url), 'utf8')).async;

// ---------------------------------------------------------------------------
// Go Naming, Reserved Words, Escaping, and Formatting Helpers
// ---------------------------------------------------------------------------

// BaseExchange stores these as Go strings, with "" as the absent value.
const GO_STRING_FIELDS = new Set([
    'id', 'version', 'hostname', 'url', 'apiKey', 'secret', 'password', 'uid',
    'accountId', 'login', 'twofa', 'token', 'walletAddress', 'privateKey',
]);

const GO_RESERVED_WORDS = new Set<string>([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
    'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
    'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
]);

function safeGoName(name: string): string {
    // A local named error would hide the predeclared type in later declarations.
    if (name === 'error' || GO_RESERVED_WORDS.has(name)) {
        return `${name}Var`;
    }
    return name;
}

function capitalize(name: string): string {
    if (!name) {
        return name;
    }
    return name[0].toUpperCase() + name.slice(1);
}

function lowerFirst(name: string): string {
    if (!name) {
        return name;
    }
    return name[0].toLowerCase() + name.slice(1);
}

function escapeGoString(value: string): string {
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
        } else if (code < 0x20 || code === 0x7f) {
            out += '\\x' + code.toString(16).padStart(2, '0');
        } else {
            out += ch;
        }
    }
    return `"${out}"`;
}

// ---------------------------------------------------------------------------
// Go Struct Return Types & Converters
// ---------------------------------------------------------------------------

interface GoStructConv {
    goType: string;
    fromMap?: string;
    toMap?: string;
    listFromList?: string;
    listToList?: string;
    fromList?: string;
    toList?: string;
    newFn?: string;
}

const GO_STRUCT_CONVS: Record<string, GoStructConv> = {
    Account: { goType: 'Account', fromMap: 'AccountFromMap', toMap: 'AccountToMap', listFromList: 'AccountsFromList', listToList: 'AccountsToList', newFn: 'NewAccount' },
    ADL: { goType: 'ADL', fromMap: 'ADLFromMap', toMap: 'ADLToMap', listFromList: 'ADLsFromList', listToList: 'ADLsToList', newFn: 'NewADL' },
    Balance: { goType: 'Balance', fromMap: 'BalanceFromMap', newFn: 'NewBalance' },
    Balances: { goType: 'Balances', fromMap: 'BalancesFromMap', toMap: 'BalancesToMap', newFn: 'NewBalances' },
    BorrowInterest: { goType: 'BorrowInterest', fromMap: 'BorrowInterestFromMap', toMap: 'BorrowInterestToMap', listFromList: 'BorrowInterestsFromList', listToList: 'BorrowInterestsToList', newFn: 'NewBorrowInterest' },
    Conversion: { goType: 'Conversion', fromMap: 'ConversionFromMap', toMap: 'ConversionToMap', listFromList: 'ConversionsFromList', listToList: 'ConversionsToList', newFn: 'NewConversion' },
    Currency: { goType: 'Currency', fromMap: 'CurrencyFromMap', toMap: 'CurrencyToMap', newFn: 'NewCurrency' },
    CurrencyInterface: { goType: 'Currency', fromMap: 'CurrencyFromMap', toMap: 'CurrencyToMap', newFn: 'NewCurrency' },
    Currencies: { goType: 'Currencies', fromMap: 'CurrenciesFromMap', toMap: 'CurrenciesToMap', newFn: 'NewCurrencies' },
    CrossBorrowRate: { goType: 'CrossBorrowRate', fromMap: 'CrossBorrowRateFromMap', toMap: 'CrossBorrowRateToMap' },
    IsolatedBorrowRate: { goType: 'IsolatedBorrowRate', fromMap: 'IsolatedBorrowRateFromMap', toMap: 'IsolatedBorrowRateToMap' },
    DepositAddress: { goType: 'DepositAddress', fromMap: 'DepositAddressFromMap', toMap: 'DepositAddressToMap', listFromList: 'DepositAddressesFromList', listToList: 'DepositAddressesToList', newFn: 'NewDepositAddress' },
    DepositWithdrawFee: { goType: 'DepositWithdrawFee', fromMap: 'DepositWithdrawFeeFromMap', toMap: 'DepositWithdrawFeeToMap' },
    FundingHistory: { goType: 'FundingHistory', fromMap: 'FundingHistoryFromMap', toMap: 'FundingHistoryToMap', listFromList: 'FundingHistoriesFromList', listToList: 'FundingHistoriesToList', newFn: 'NewFundingHistory' },
    FundingRate: { goType: 'FundingRate', fromMap: 'FundingRateFromMap', toMap: 'FundingRateToMap', newFn: 'NewFundingRate' },
    FundingRateHistory: { goType: 'FundingRateHistory', fromMap: 'FundingRateHistoryFromMap', toMap: 'FundingRateHistoryToMap', listFromList: 'FundingRateHistoriesFromList', listToList: 'FundingRateHistoriesToList', newFn: 'NewFundingRateHistory' },
    FundingRates: { goType: 'FundingRates', newFn: 'NewFundingRates' },
    Greeks: { goType: 'Greeks', fromMap: 'GreeksFromMap', toMap: 'GreeksToMap', newFn: 'NewGreeks' },
    LedgerEntry: { goType: 'LedgerEntry', fromMap: 'LedgerEntryFromMap', toMap: 'LedgerEntryToMap', listFromList: 'LedgerEntriesFromList', listToList: 'LedgerEntriesToList', newFn: 'NewLedgerEntry' },
    Leverage: { goType: 'Leverage', fromMap: 'LeverageFromMap', toMap: 'LeverageToMap', newFn: 'NewLeverage' },
    LeverageTier: { goType: 'LeverageTier', fromMap: 'LeverageTierFromMap', toMap: 'LeverageTierToMap', listFromList: 'LeverageTiersFromList', listToList: 'LeverageTiersToList' },
    LeverageTiers: { goType: 'LeverageTiers', fromMap: 'LeverageTiersFromMap', toMap: 'LeverageTiersToMap', newFn: 'NewLeverageTiers' },
    Liquidation: { goType: 'Liquidation', fromMap: 'LiquidationFromMap', toMap: 'LiquidationToMap', listFromList: 'LiquidationsFromList', listToList: 'LiquidationsToList', newFn: 'NewLiquidation' },
    LongShortRatio: { goType: 'LongShortRatio', fromMap: 'LongShortRatioFromMap', toMap: 'LongShortRatioToMap', listFromList: 'LongShortRatiosFromList', listToList: 'LongShortRatiosToList', newFn: 'NewLongShortRatio' },
    MarginMode: { goType: 'MarginMode', fromMap: 'MarginModeFromMap', toMap: 'MarginModeToMap', newFn: 'NewMarginMode' },
    MarginModification: { goType: 'MarginModification', fromMap: 'MarginModificationFromMap', toMap: 'MarginModificationToMap', listFromList: 'MarginModificationsFromList', listToList: 'MarginModificationsToList', newFn: 'NewMarginModification' },
    MarginLoan: { goType: 'MarginLoan', fromMap: 'MarginLoanFromMap' },
    OrderBookL3: { goType: 'OrderBookL3', fromMap: 'OrderBookL3FromMap', toMap: 'OrderBookL3ToMap' },
    Status: { goType: 'Status', fromMap: 'StatusFromMap', toMap: 'StatusToMap' },
    PositionModeInfo: { goType: 'PositionModeInfo', fromMap: 'PositionModeInfoFromMap' },
    PredictionTicker: { goType: 'PredictionTicker', fromMap: 'PredictionTickerFromMap' },
    PredictionTradingFee: { goType: 'PredictionTradingFee', fromMap: 'PredictionTradingFeeFromMap' },
    PredictionOrderBook: { goType: 'PredictionOrderBook', fromMap: 'PredictionOrderBookFromMap', toMap: 'PredictionOrderBookToMap' },
    PredictionOpenInterest: { goType: 'PredictionOpenInterest', fromMap: 'PredictionOpenInterestFromMap' },
    PredictionOutcome: { goType: 'PredictionOutcome', fromMap: 'PredictionOutcomeFromMap', toMap: 'PredictionOutcomeToMap' },
    ...Object.fromEntries(['PredictionOrder', 'PredictionTrade', 'PredictionPosition', 'PredictionSettlement', 'PredictionEvent'].map(goType => [goType, {
        goType, fromMap: `${goType}FromMap`, toMap: `${goType}ToMap`, listFromList: `${goType}sFromList`, listToList: `${goType}sToList`,
    }])),
    Market: { goType: 'MarketInterface', fromMap: 'MarketInterfaceFromMap', toMap: 'MarketInterfaceToMap', listFromList: 'MarketInterfacesFromList', listToList: 'MarketInterfacesToList', newFn: 'NewMarketInterface' },
    MarketInterface: { goType: 'MarketInterface', fromMap: 'MarketInterfaceFromMap', toMap: 'MarketInterfaceToMap', listFromList: 'MarketInterfacesFromList', listToList: 'MarketInterfacesToList', newFn: 'NewMarketInterface' },
    OHLCV: { goType: 'OHLCV', fromList: 'OHLCVFromList', toList: 'OHLCVToList', listFromList: 'OHLCVsFromList', listToList: 'OHLCVsToList', newFn: 'NewOHLCV' },
    OpenInterest: { goType: 'OpenInterest', fromMap: 'OpenInterestFromMap', toMap: 'OpenInterestToMap', listFromList: 'OpenInterestsFromList', listToList: 'OpenInterestsToList', newFn: 'NewOpenInterest' },
    Option: { goType: 'Option', fromMap: 'OptionFromMap', toMap: 'OptionToMap', newFn: 'NewOption' },
    Order: { goType: 'Order', fromMap: 'OrderFromMap', toMap: 'OrderToMap', listFromList: 'OrdersFromList', listToList: 'OrdersToList', newFn: 'NewOrder' },
    OrderBook: { goType: 'OrderBook', fromMap: 'OrderBookFromMap', toMap: 'OrderBookToMap', newFn: 'NewOrderBook' },
    Position: { goType: 'Position', fromMap: 'PositionFromMap', toMap: 'PositionToMap', listFromList: 'PositionsFromList', listToList: 'PositionsToList', newFn: 'NewPosition' },
    Ticker: { goType: 'Ticker', fromMap: 'TickerFromMap', toMap: 'TickerToMap', listFromList: 'TickersFromList', listToList: 'TickersToList', newFn: 'NewTicker' },
    Tickers: { goType: 'Tickers', newFn: 'NewTickers' },
    Trade: { goType: 'Trade', fromMap: 'TradeFromMap', toMap: 'TradeToMap', listFromList: 'TradesFromList', listToList: 'TradesToList', newFn: 'NewTrade' },
    TradingFeeInterface: { goType: 'TradingFeeInterface', fromMap: 'TradingFeeInterfaceFromMap', toMap: 'TradingFeeInterfaceToMap', newFn: 'NewTradingFeeInterface' },
    Transaction: { goType: 'Transaction', fromMap: 'TransactionFromMap', toMap: 'TransactionToMap', listFromList: 'TransactionsFromList', listToList: 'TransactionsToList', newFn: 'NewTransaction' },
    TransferEntry: { goType: 'TransferEntry', fromMap: 'TransferEntryFromMap', toMap: 'TransferEntryToMap', listFromList: 'TransferEntriesFromList', listToList: 'TransferEntriesToList', newFn: 'NewTransferEntry' },
};

// BaseExchange *sync.Map fields (accessed via SafeMap* helpers / .Store)
const GO_SYNC_MAP_FIELDS = new Set<string>([
    'options',
    ...viewedTables,
    'balance',
    'fundingRates',
]);

// BaseExchange SyncMap[V] typed WS cache fields (accessed via .Get / .Store / .ToMap / .Delete)
// Note: Orders, MyTrades, Positions are plain WsArrayCache fields on BaseExchange, NOT SyncMap.
const GO_TYPED_SYNC_MAP_FIELDS: Record<string, string> = {
    tickers: 'Ticker',
    orderbooks: 'OrderBookInterface',
    trades: 'WsArrayCache',
    ohlcvs: 'map[string]any',
    bidsasks: 'Ticker',
    positionsByType: 'WsArrayCache',
};

// BaseExchange plain WsArrayCache fields
const GO_WS_CACHE_FIELDS = new Set<string>([
    'orders',
    'myTrades',
    'positions',
    'triggerOrders',
    'liquidations',
    'myLiquidations',
]);

// Methods on BaseExchange whose Go interface signature uses concrete params instead of optionalArgs ...any
const GO_CONCRETE_PARAM_METHODS: Record<string, { params: Array<{ name: string; goType: string }>; ret: string }> = {
    loadMarkets: {
        params: [{ name: 'reload', goType: 'bool' }, { name: 'params', goType: 'map[string]any' }],
        ret: 'map[string]any',
    },
    loadAccounts: {
        params: [{ name: 'reload', goType: 'bool' }, { name: 'params', goType: 'map[string]any' }],
        ret: '[]Account',
    },
    fetchTrades: {
        params: [
            { name: 'symbol', goType: 'string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]Trade',
    },
    fetchOrders: {
        params: [
            { name: 'symbol', goType: '*string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]Order',
    },
    fetchOpenOrders: {
        params: [
            { name: 'symbol', goType: '*string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]Order',
    },
    fetchClosedOrders: {
        params: [
            { name: 'symbol', goType: '*string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]Order',
    },
    fetchMyTrades: {
        params: [
            { name: 'symbol', goType: '*string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]Trade',
    },
    fetchOHLCV: {
        params: [
            { name: 'symbol', goType: 'string' },
            { name: 'timeframe', goType: '*string' },
            { name: 'since', goType: '*int64' },
            { name: 'limit', goType: '*int64' },
            { name: 'params', goType: 'map[string]any' },
        ],
        ret: '[]OHLCV',
    },
};

// Methods whose Go return type in exchange_interface.go / BaseExchange overrides TS return type
const GO_METHOD_RETURN_OVERRIDES: Record<string, string> = {
    describe: 'map[string]any',
    sign: 'map[string]any',
    nonce: 'int64',
    setSandboxMode: '',
    handleErrors: '*bool',
    handleDelta: '',
    handleMessage: '',
    onError: '',
    onClose: '',
    onConnected: '',
    parseMarket: 'map[string]any',
    parseDepositAddress: 'DepositAddress',
    parseTradingFee: 'TradingFeeInterface',
    parseLeverage: 'Leverage',
    parseMarginMode: 'MarginMode',
    parseGreeks: 'Greeks',
    parseBorrowInterest: 'BorrowInterest',
    parseOption: 'Option',
    getExtendedStringToFelt: '*string',
    getExtendedDomainHash: '*string',
    parseDepositWithdrawFee: 'map[string]any',
    parseDepositWithdrawFees: 'map[string]any',
    // These synchronous producers erase their binary or dictionary result
    // in TS, but the Go consumers use the concrete result directly.
    orderMessage: '[]byte',
    actionHash: '[]byte',
    getOutcomeBySlugAndLabel: 'map[string]any',
    outcomeForToken: 'map[string]any',
    getCacheIndex: 'int64',
    ping: 'any',
    parseCurrency: 'map[string]any',
    parseTrade: 'Trade',
    parseWsTrade: 'map[string]any',
    parseOHLCV: 'OHLCV',
    parseWsOHLCV: 'OHLCV',
    parseOrder: 'Order',
    parseTicker: 'Ticker',
    parsePosition: 'Position',
    parseLedgerEntry: 'LedgerEntry',
    parseTransfer: 'TransferEntry',
    parseTransaction: 'Transaction',
    parseFundingRate: 'FundingRate',
    parseFundingRateHistory: 'FundingRateHistory',
    parseMarginModification: 'map[string]any',
    parseMarketLeverageTiers: '[]any',
    parseOpenInterest: 'OpenInterest',
    parseLongShortRatio: 'LongShortRatio',
    parseConversion: 'Conversion',
    parseADLRank: 'map[string]any',
    fetchCurrencies: 'map[string]any',
    fetchMarkets: '[]MarketInterface',
    fetchTime: '*int64',
    fetchBalance: 'Balances',
    fetchOrderBook: 'OrderBook',
    fetchTicker: 'Ticker',
    fetchTickers: 'map[string]Ticker',
    fetchOrder: 'Order',
    createOrder: 'Order',
    editOrder: 'Order',
    cancelOrder: 'Order',
    cancelOrders: '[]Order',
    cancelAllOrders: '[]Order',
    fetchPosition: 'Position',
    fetchPositions: '[]Position',
    fetchPositionHistory: '[]Position',
    fetchLedger: '[]LedgerEntry',
    transfer: 'TransferEntry',
    fetchTransfers: '[]TransferEntry',
    withdraw: 'Transaction',
    fetchWithdrawals: '[]Transaction',
    fetchDeposits: '[]Transaction',
    fetchDepositsWithdrawals: '[]Transaction',
    fetchAccounts: '[]Account',
    fetchDepositAddress: 'DepositAddress',
    fetchFundingHistory: '[]FundingHistory',
    fetchFundingRate: 'FundingRate',
    fetchFundingRateHistory: '[]FundingRateHistory',
    setMargin: 'MarginModification',
    setMarginMode: 'map[string]any',
    setPositionMode: 'map[string]any',
    setLeverage: 'map[string]any',
    fetchLeverageTiers: 'LeverageTiers',
    fetchOpenInterest: 'OpenInterest',
    fetchPaymentMethods: '[]map[string]any',
    fetchConvertQuote: 'Conversion',
    createConvertTrade: 'Conversion',
    fetchConvertTradeHistory: '[]Conversion',
    fetchPositionsADLRank: '[]ADL',
    watchBalance: 'Balances',
    watchTicker: 'Ticker',
    watchTickers: 'map[string]Ticker',
    watchTrades: '[]Trade',
    watchOrderBook: 'OrderBookInterface',
    watchOHLCV: '[]OHLCV',
    unWatchTrades: 'bool',
    unWatchOrderBook: 'bool',
    unWatchOHLCV: 'bool',
    watchMyTrades: '[]Trade',
    watchOrders: '[]Order',
};

// Error classes whose Go constructor takes (args ...any) error
const GO_STDLIB_IMPORTS_ORDER = [
    'encoding/json',
    'fmt',
    'math',
    'slices',
    'strconv',
    'strings',
    'sync',
    'time',
];

class GoImportTracker {
    private stdlib = new Set<string>();
    private thirdParty = new Map<string, string>(); // path -> alias (or '')

    useStd(pkg: string): void {
        this.stdlib.add(pkg);
    }

    usePkg(pkgPath: string, alias = ''): void {
        this.thirdParty.set(pkgPath, alias);
    }

    render(): string {
        const std = Array.from(this.stdlib).sort();
        const ext = Array.from(this.thirdParty.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        if (std.length === 0 && ext.length === 0) {
            return '';
        }
        if (std.length + ext.length === 1) {
            if (std.length === 1) {
                return `import "${std[0]}"\n`;
            }
            const [p, alias] = ext[0];
            return alias ? `import ${alias} "${p}"\n` : `import "${p}"\n`;
        }
        const lines: string[] = ['import ('];
        for (const s of std) {
            lines.push(`\t"${s}"`);
        }
        if (std.length > 0 && ext.length > 0) {
            lines.push('');
        }
        for (const [p, alias] of ext) {
            lines.push(alias ? `\t${alias} "${p}"` : `\t"${p}"`);
        }
        lines.push(')');
        return lines.join('\n') + '\n';
    }
}

// ---------------------------------------------------------------------------
// BaseExchange Method Return Types & Signature Tables
// ---------------------------------------------------------------------------

// Known Go return types of BaseExchange methods (unqualified — prefixed with ccxt. in Pro)
const BASE_METHOD_GO_RET: Record<string, string> = {
    // Safe* readers
    safeString: '*string',
    safeString2: '*string',
    safeStringN: '*string',
    safeStringLower: '*string',
    safeStringLower2: '*string',
    safeStringLowerN: '*string',
    safeStringUpper: '*string',
    safeStringUpper2: '*string',
    safeStringUpperN: '*string',
    safeInteger: '*int64',
    safeInteger2: '*int64',
    safeIntegerN: '*int64',
    safeIntegerProduct: '*int64',
    safeIntegerProduct2: '*int64',
    safeIntegerProductN: '*int64',
    safeTimestamp: '*int64',
    safeTimestamp2: '*int64',
    safeTimestampN: '*int64',
    safeNumber: '*float64',
    safeNumber2: '*float64',
    safeNumberN: '*float64',
    safeFloat: '*float64',
    safeFloat2: '*float64',
    safeFloatN: '*float64',
    safeBool: '*bool',
    safeBool2: '*bool',
    safeBoolN: '*bool',
    safeDict: 'any',
    safeDict2: 'any',
    safeDictN: 'any',
    safeList: 'any',
    safeList2: 'any',
    safeListN: 'any',
    safeValue: 'any',
    safeValue2: 'any',
    safeValueN: 'any',
    // Market / currency / symbol helpers
    market: 'map[string]any',
    safeMarket: 'map[string]any',
    safeMarketStructure: 'map[string]any',
    marketId: '*string',
    marketIds: '[]string',
    symbol: 'string',
    safeSymbol: '*string',
    currency: 'map[string]any',
    safeCurrency: 'map[string]any',
    safeCurrencyStructure: 'map[string]any',
    safeCurrencyCode: '*string',
    commonCurrencyCode: '*string',
    marketCodes: '[]any',
    isLeveragedCurrency: 'bool',
    selectNetworkKeyFromNetworks: '*string',
    convertTypeToAccount: 'string',
    mergeBalanceAccount: 'map[string]any',
    assignDefaultDepositWithdrawFees: 'map[string]any',
    currencyId: 'any',
    // Common utilities
    extend: 'map[string]any',
    deepExtend: 'map[string]any',
    omit: 'any',
    omitDict: 'map[string]any',
    keysort: 'map[string]any',
    sort: '[]any',
    indexBy: 'map[string]any',
    groupBy: 'map[string]any',
    filterBy: '[]any',
    getListFromObjectValues: '[]any',
    filterOutByArray: 'any',
    sortBy: '[]any',
    sortBy2: '[]any',
    arrayConcat: '[]any',
    extractParams: '[]any',
    implodeParams: 'string',
    implodeHostname: 'string',
    urlencode: 'string',
    urlencodeWithArrayRepeat: 'string',
    rawencode: 'string',
    json: 'string',
    parseJson: 'any',
    uuid: 'string',
    uuid16: 'string',
    uuid22: 'string',
    uuid5: 'string',
    hmac: 'string',
    hash: 'any',
    jwt: 'string',
    stringToBase64: 'string',
    base64ToBinary: '[]byte',
    binaryToBase64: 'string',
    base16ToBinary: '[]byte',
    binaryToBase16: 'string',
    stringToBinary: '[]byte',
    binaryToString: 'string',
    binaryConcat: '[]byte',
    binaryLength: 'int',
    removeRepeatedTradesFromArray: '[]any',
    lighterCreateClient: 'LighterSigner',
    lighterGenerateApiKey: '[]string',
    encode: 'string',
    decode: 'string',
    ethAbiEncode: 'any',
    lighterCreateAuthToken: 'any',
    costToPredictionPrecision: 'any',
    amountToPredictionPrecision: 'any',
    priceToPredictionPrecision: 'any',
    rlpEncodeList: 'string',
    buildOHLCVC: '[][]any',
    // Numbers / precision / time
    numberToString: '*string',
    parseNumber: '*float64',
    parseToNumeric: 'any',
    parseToInt: 'int64',
    randNumber: 'int64',
    nonce: 'int64',
    sum: 'any',
    isPostOnly: 'bool',
    account: 'map[string]any',
    marketSymbols: '[]string',
    networkCodeToId: '*string',
    networkIdToCode: '*string',
    checkRequiredArgument: '',
    extendExchangeOptions: '',
    lockId: '',
    unlockId: '',
    parsePrecision: '*string',
    precisionFromString: 'int',
    priceToPrecision: '*string',
    amountToPrecision: '*string',
    costToPrecision: '*string',
    currencyToPrecision: '*string',
    feeToPrecision: '*string',
    isRoundNumber: 'bool',
    findNearestCeiling: 'any',
    decimalToPrecision: 'string',
    milliseconds: 'int64',
    seconds: 'int64',
    microseconds: 'int64',
    iso8601: '*string',
    parse8601: '*int64',
    parseDate: 'any',
    convertExpireDate: '*string',
    ymd: 'string',
    ymdhms: 'string',
    yyyymmdd: 'string',
    yymmdd: 'string',
    parseTimeframe: 'int64',
    findTimeframe: '*string',
    roundTimeframe: 'int64',
    // Parsers / filters
    parseBalance: 'map[string]any',
    safeBalance: 'any',
    parseOrderBook: 'map[string]any',
    parseBidsAsks: '[][]float64',
    parseTrades: '[]any',
    parseOrders: '[]any',
    parseOHLCVs: '[]any',
    convertTradingViewToOHLCV: '[]any',
    parseDepositAddresses: '[]any',
    parseBorrowRateHistory: '[]any',
    parseOpenInterests: 'map[string]any',
    parseLiquidations: '[]any',
    parseTickers: 'map[string]any',
    parsePositions: '[]any',
    parseTransactions: '[]any',
    parseTransfers: '[]any',
    parseLedger: '[]any',
    parseFundingRates: 'map[string]any',
    parseFundingRateHistories: '[]any',
    parseLeverageTiers: 'map[string]any',
    parseADLRanks: '[]any',
    parseMarkets: '[]any',
    parseCurrencies: 'map[string]any',
    parseADLRank: 'map[string]any',
    parseConversion: 'Conversion',
    parseConversions: '[]any',
    parseFundingRate: 'FundingRate',
    parseMarginModification: 'map[string]any',
    parseOHLCV: 'OHLCV',
    parseOpenInterest: 'OpenInterest',
    parseOrder: 'Order',
    parseOrderBookBidAsk: '[]any',
    parsePosition: 'Position',
    parseTicker: 'Ticker',
    parseTrade: 'Trade',
    parseTransaction: 'Transaction',
    parseTransfer: 'TransferEntry',
    safeTicker: 'Ticker',
    safeOrder: 'Order',
    safeTrade: 'Trade',
    safePosition: 'Position',
    safeLedgerEntry: 'LedgerEntry',
    safeOpenInterest: 'OpenInterest',
    filterBySymbol: '[]any',
    filterBySymbolSinceLimit: '[]any',
    filterByCurrencySinceLimit: '[]any',
    filterBySinceLimit: '[]any',
    filterByArray: 'any',
    filterByArrayPositions: '[]any',
    filterByArrayADLRanks: '[]any',
    filterByArrayTickers: 'map[string]any',
    filterByValueSinceLimit: '[]any',
    // WS helpers
    orderBook: 'OrderBookInterface',
    client: 'ClientInterface',
    filterTickersBySymbol: 'map[string]Ticker',
    handleDelta: '',
    handleDeltas: '',
    handleOrderBookMessage: '',
    cleanUnsubscription: '',
    cleanCache: '',
    checkRequiredCredentials: 'bool',
    checkAddress: '*string',
    throwBroadlyMatchedException: '',
    throwExactlyMatchedException: '',
    // Async base methods (value type inside AsyncResult[T])
    loadMarkets: 'map[string]any',
    loadAccounts: '[]Account',
    fetch2: 'any',
    watch: 'any',
    watchMultiple: 'any',
    fetchPaginatedCallDynamic: '[]any',
    fetchPaginatedCallCursor: '[]any',
    fetchPaginatedCallDeterministic: '[]any',
    fetch: 'any',
    // Dydx / crypto helpers
    signDydxTx: 'any',
    encodeDydxTxForSimulation: 'any',
    encodeDydxTxRaw: 'any',
    retrieveDydxCredentials: 'any',
    toDydxLong: 'any',
    ethEncodeStructuredData: '[]uint8',
    loadDydxProtos: 'bool',
    cosmosSign: 'string',
    eddsa: 'string',
    ecdsa: 'map[string]any',
    rsa: 'string',
    crc32: 'int64',
    readFile: 'string',
    convertToBigInt: '*string',
    modPow: 'any',
    retrieveStarkAccount: 'any',
    starknetEncodeStructuredData: 'any',
    starknetSign: 'any',
    extendedStarknetSign: 'any',
    keccak: 'string',
    // String helpers
    capitalize: 'string',
    omitZero: '*string',
    inArray: 'bool',
    isEmpty: 'bool',
    // Handle* tuple-returning helpers handled specially
};

// Exchange-specific Go base classes embedding Exchange (go/v4/exchange_exchanges.go),
// mirroring ts/src/base/exchanges/.
const EXCHANGE_BASE_CLASSES: Record<string, string> = {
    Paradex: 'StarknetExchange',
    Extended: 'StarknetExchange',
    Apex: 'ZklinkExchange',
    Dydx: 'DydxExchange',
    Mexc: 'MexcExchange',
};

// Tuple-returning BaseExchange methods -> Go return element types
const BASE_TUPLE_METHODS: Record<string, string[]> = {
    handleMarketTypeAndParams: ['*string', 'map[string]any'],
    handleSubTypeAndParams: ['*string', 'map[string]any'],
    handleMarginModeAndParams: ['*string', 'map[string]any'],
    handleOptionAndParams: ['any', 'map[string]any'],
    handleOptionAndParams2: ['any', 'map[string]any'],
    handleOptionStringAndParams: ['*string', 'map[string]any'],
    handleOptionStringAndParams2: ['*string', 'map[string]any'],
    handleOptionIntegerAndParams: ['int64', 'map[string]any'],
    handleOptionBoolAndParams: ['bool', 'map[string]any'],
    handleOptionBoolAndParams2: ['bool', 'map[string]any'],
    handlePostOnly: ['bool', 'map[string]any'],
    handleParamString: ['*string', 'map[string]any'],
    handleParamString2: ['*string', 'map[string]any'],
    handleParamInteger: ['*int64', 'map[string]any'],
    handleParamInteger2: ['*int64', 'map[string]any'],
    handleParamBool: ['*bool', 'map[string]any'],
    handleParamBool2: ['*bool', 'map[string]any'],
    handleParamFloat: ['*float64', 'map[string]any'],
    handleUntilOption: ['map[string]any', 'map[string]any'],
    handleNetworkCodeAndParams: ['*string', 'map[string]any'],
    handlePublicAddress: ['*string', 'map[string]any'],
    handleMaxEntriesPerRequestUids: ['*int64', 'map[string]any'],
    handleProductTypeAndParams: ['*string', 'map[string]any'],
    handleDirectionAndParams: ['*string', 'map[string]any'],
    encodeDydxTxForSigning: ['string', 'map[string]any'],
};

// Known Go typed-wrapper methods that live in exchange_typed_interface.go / exchange_wrappers.go
// and should get synchronous wrapper methods on the exchange struct.
const WRAPPER_EXCLUDE_METHODS = new Set<string>([
    'describe',
    'sign',
    'nonce',
    'init',
    'setSandboxMode',
    'handleErrors',
    'handleMessage',
    'handleDelta',
    'onError',
    'onClose',
    'onConnected',
    'authenticate',
    'subscribe',
    'subscribePublic',
    'subscribePrivate',
    'subscribeMultiple',
    'unSubscribe',
    'unSubscribePublic',
    'loadMarkets',
    'estimateTxFee',
    'fetchSpotMarkets',
    'fetchSwapMarkets',
    'fetchMarketsByType',
    'createOrderRequest',
    'editOrderRequest',
    'cancelOrdersRequest',
    'cancelAllOrdersRequest',
    'createContractOrder',
    'createSpotOrder',
    'createSwapOrder',
    'createVault',
    'fetch',
    'fetchCurrenciesWs',
    'fetchMarketsWs',
    'fetchOrderBookHelper',
    'fetchPortfolioDetails',
    'loadMarketsHelper',
    'loadOrderBook',
    'unWatch',
    'unWatchChannel',
    'unWatchMultiple',
    'unWatchPrivate',
    'watch',
    'watchMany',
    'watchMultiple',
    'watchPublic',
    'watchPrivate',
    'watchMultiTickerHelper',
    'watchMultipleSubscription',
]);

// Wrapper return type conversion when AsyncResult[T] differs from sync wrapper return type
const WRAPPER_RETURN_MAP: Record<string, { syncType: string; wrapExpr: (val: string, p: string) => string }> = {
    fetchCurrencies: {
        syncType: 'Currencies',
        wrapExpr: (v, p) => `${p}NewCurrencies(${v})`,
    },
    fetchTickers: {
        syncType: 'Tickers',
        wrapExpr: (v, p) => `${p}Tickers{Tickers: ${v}}`,
    },
    watchTickers: {
        syncType: 'Tickers',
        wrapExpr: (v, p) => `${p}Tickers{Tickers: ${v}}`,
    },
    watchOrderBook: {
        syncType: 'OrderBook',
        wrapExpr: (v, p) => `${p}NewOrderBookFromWs(${v})`,
    },
    unWatchTrades: {
        syncType: 'any',
        wrapExpr: (v) => v,
    },
    unWatchOrderBook: {
        syncType: 'any',
        wrapExpr: (v) => v,
    },
    unWatchOHLCV: {
        syncType: 'any',
        wrapExpr: (v) => v,
    },
};

// ---------------------------------------------------------------------------
// Go Type Formatting & Classification Utilities
// ---------------------------------------------------------------------------

function isGoPointerType(goType: string): boolean {
    return goType.startsWith('*') && !goType.startsWith('*Ws') && !goType.startsWith('*ccxt.Ws') && !goType.startsWith('*Precise') && !goType.startsWith('*ccxt.Precise') && !goType.startsWith('*Future') && !goType.startsWith('*ccxt.Future');
}

function isGoScalarPointer(goType: string): boolean {
    return goType === '*string' || goType === '*int64' || goType === '*float64' || goType === '*bool';
}

function derefScalarGoType(goType: string): string {
    if (isGoScalarPointer(goType)) {
        return goType.slice(1);
    }
    return goType;
}

function isGoNumericType(goType: string): boolean {
    return goType === 'int64' || goType === 'float64' || goType === 'int';
}

function isGoNillableType(goType: string): boolean {
    const u = stripPkgPrefix(goType);
    return (
        goType === 'any'
        || goType.startsWith('*')
        || goType.startsWith('[]')
        || goType.startsWith('map[')
        || goType.startsWith('<-chan')
        || goType.startsWith('chan ')
        || ['ClientInterface', 'OrderBookInterface', 'ArrayCacheInterface'].includes(u)
        || u === 'LighterSigner' // alias for *client.TxClient
        || u === 'WsArrayCache'
        || u === 'IOrderBookSide'
    );
}

function goZeroValue(goType: string): string {
    if (goType === 'string') return '""';
    if (goType === 'int64' || goType === 'int' || goType === 'float64') return '0';
    if (goType === 'bool') return 'false';
    if (isGoNillableType(goType)) {
        return 'nil';
    }
    return `${goType}{}`;
}

function qualifyType(goType: string, pkgPrefix: string): string {
    if (!pkgPrefix || !goType) {
        return goType;
    }
    if (goType === 'string' || goType === 'int64' || goType === 'int' || goType === 'float64' || goType === 'bool' || goType === 'any' || goType === '[]byte' || goType === 'error') {
        return goType;
    }
    if (goType.startsWith('*')) {
        const inner = goType.slice(1);
        const q = qualifyType(inner, pkgPrefix);
        return `*${q}`;
    }
    if (goType.startsWith('[]')) {
        return `[]${qualifyType(goType.slice(2), pkgPrefix)}`;
    }
    if (goType.startsWith('map[string]')) {
        return `map[string]${qualifyType(goType.slice('map[string]'.length), pkgPrefix)}`;
    }
    if (goType.startsWith('ccxt.')) {
        return goType;
    }
    return `${pkgPrefix}${goType}`;
}

function stripPkgPrefix(goType: string): string {
    return goType.replace(/\bccxt\./g, '');
}

function mapPairSlots(goType: string): [string, string] | undefined {
    const type = stripPkgPrefix(goType);
    if (type.startsWith('MapPair[') && type.endsWith(']')) return [type.slice('MapPair['.length, -1), 'map[string]any'];
}

// ---------------------------------------------------------------------------
// Method Signature Planning & Go Emitter Context
// ---------------------------------------------------------------------------

interface GoParamPlan {
    tsName: string;
    goName: string;
    goType: string; // qualified Go type
    wrapperType?: string; // required public value passed by address to a nullable core
    isOptional: boolean;
    defaultExpr?: IRExpr;
    optIndex: number; // index inside optionalArgs (-1 if required or concrete param)
}

interface GoMethodSig {
    tsName: string;
    goName: string; // e.g. FetchTradesAsync or ParseTrade
    bodyGoName: string; // e.g. fetchTradesBody (only for async)
    isAsync: boolean;
    isConcreteParams: boolean;
    params: GoParamPlan[];
    requiredCount: number;
    hasOptionalArgs: boolean;
    retGoType: string; // inner T for async (AsyncResult[T]), or direct return type for sync ('' for void)
    tupleRetTypes?: string[]; // when sync method returns multiple Go values (tuple)
}

// Go's tabwriter measures columns in runes, but go/printer measures key sizes
// in UTF-8 bytes when deciding where to start a new alignment group.
function goColumnWidth(text: string): number {
    return Array.from(text).length;
}

// Match Go 1.27 go/printer's log2ish/exp2ish alignment heuristic.
function goLog2ish(x: number): number {
    if (x <= 0) return -Infinity;
    let e = 0;
    let f = x;
    while (f >= 1) {
        f *= 0.5;
        e++;
    }
    while (f < 0.5) {
        f *= 2;
        e--;
    }
    return e + 2 * (f - 1);
}

function goExp2ish(x: number): number {
    const n = Math.floor(x);
    return (1 + (x - n)) * Math.pow(2, n);
}

// Align keyed composite literal lines run-by-run to match gofmt exact spacing.
function alignGoKeyedLines(entries: Array<{ keyText: string; valText: string; leadingComments?: string[]; trailingComment?: string }>, indent: string): string[] {
    const out: string[] = [];
    // In gofmt, alignment runs break at comments or multi-line values.
    let i = 0;
    while (i < entries.length) {
        const e0 = entries[i];
        if (e0.valText.includes('\n')) {
            if (e0.leadingComments) {
                for (const c of e0.leadingComments) {
                    out.push(`${indent}${c}`);
                }
            }
            const trail = e0.trailingComment ? ` ${e0.trailingComment}` : '';
            out.push(`${indent}${e0.keyText}: ${e0.valText},${trail}`);
            i++;
            continue;
        }
        const start = i;
        let prevSize = 0;
        let logSum = 0;
        let maxKeyLen = 0;
        while (i < entries.length) {
            const e = entries[i];
            if (e.valText.includes('\n') || (i > start && e.leadingComments?.length)) {
                break;
            }
            // go/printer.exprList keeps short keys together. Around long keys,
            // break when the size is far from the run's geometric mean.
            const size = Buffer.byteLength(e.keyText);
            if (i > start && (prevSize > 40 || size > 40)) {
                const ratio = size / goExp2ish(logSum / (i - start));
                if (ratio * 2.5 <= 1 || ratio >= 2.5) {
                    break;
                }
            }
            prevSize = size;
            logSum += goLog2ish(size);
            maxKeyLen = Math.max(maxKeyLen, goColumnWidth(e.keyText));
            i++;
        }
        for (let j = start; j < i; j++) {
            const e = entries[j];
            if (e.leadingComments) {
                for (const c of e.leadingComments) {
                    out.push(`${indent}${c}`);
                }
            }
            const pad = ' '.repeat(maxKeyLen - goColumnWidth(e.keyText) + 1);
            const trail = e.trailingComment ? ` ${e.trailingComment}` : '';
            out.push(`${indent}${e.keyText}:${pad}${e.valText},${trail}`);
        }
    }
    return out;
}

export { GoEmitCtx, GoImportTracker, emitMethod, emitExpr, emitSafeBoolRead, emitArgsForSig, coerceGoExpr, capitalize, safeGoName, BASE_METHOD_GO_RET, type GoMethodSig, type GoExprResult };

class GoEmitCtx {
    readonly isWs: boolean;
    readonly pkgPrefix: string;
    readonly className: string;
    readonly superClass: string;
    // A base module can have multiple receivers in one Go package. Keep
    // their scopes separate while collecting imports for the whole file.
    readonly imports: GoImportTracker;
    baseExpr?(expr: IRExpr, expected?: string): GoExprResult | undefined;
    baseStmt?(stmt: IRStmt, indent: string): string[] | undefined;
    readonly ownMethods = new Map<string, IRMethod>();
    readonly ownSigs = new Map<string, GoMethodSig>();
    readonly signatureFacts: GoSignatureFacts;
    private readonly inheritedSigs = new WeakMap<IRResolvedSig, GoMethodSig>();

    // Per-method mutable state
    private varScopes: Array<Map<string, string>> = [];
    private localMethod?: IRMethod;
    private localAnalysis?: GoLocals;
    private readonly localsCache = new Map<IRMethod, GoLocals>();
    dispatch?: GoDispatch;
    readonly watchPayloads = new WeakMap<IRExpr, 'map[string]any' | '[]any'>();
    readonly tickerResults = new WeakSet<IRStmt>();
    readonly views = new GoViews();
    readonly tickerSymbols = new WeakMap<IRExpr, string>();
    readonly promiseSlices = new WeakMap<IRExpr, string>();
    readonly promisePushes = new WeakMap<IRExpr, PromiseTask>();
    readonly mixedPromises = new WeakMap<IRExpr, PromiseTask[]>();
    destructuredCall?: IRExpr;
    boundBoolDecl?: Extract<IRStmt, { kind: 'varDecl' }>;
    private declaredInMethod = new Set<string>();
    private tmpCounter = 0;
    private awaitCounter = 0;
    inAsyncBody = false;
    currentRetGoType = '';
    currentTupleRetTypes?: string[];
    pendingStmts: string[] = [];
    currentIndent = '\t';
    inTryDepth = 0;
    tryReturnStack: Array<{ returnedVar: string; valVar?: string; tupleVars?: string[] }> = [];
    exprDepth = 1;

    withExprDepth<T>(depth: number, fn: () => T): T {
        const prev = this.exprDepth;
        this.exprDepth = depth;
        try {
            return fn();
        } finally {
            this.exprDepth = prev;
        }
    }

    readonly isPrediction: boolean;
    readonly parentExchange: boolean;
    readonly restImports: Map<string, string>;

    constructor(mod: IRModule, cls: IRClass, readonly apiChannels?: ReadonlyMap<string, string>, baseImports?: GoImportTracker) {
        this.imports = baseImports ?? new GoImportTracker();
        this.isWs = mod.isWs;
        this.isPrediction = mod.isPrediction;
        this.pkgPrefix = !baseImports && (mod.isWs || mod.isPrediction) ? 'ccxt.' : '';
        this.className = capitalize(cls.name);
        this.superClass = capitalize(cls.superClass ?? 'Exchange');
        this.parentExchange = mod.isWs ? cls.superClass !== `${cls.name}Rest` : !mod.metadata.superClassIsExchangeBase && !mod.isPrediction;
        this.restImports = new Map(mod.metadata.restExchangeImports.map(({ localName, exchangeId }) => [localName, capitalize(exchangeId)]));
        if (this.pkgPrefix && (!this.isWs || !this.parentExchange || this.restImports.size > 0 || cls.methods.some(method => method.isAsync || method.returnType.kind === 'promise'))) {
            this.imports.usePkg('github.com/ccxt/ccxt/go/v4', 'ccxt');
        }
        this.signatureFacts = new GoSignatureFacts(cls.methods, name => this.channelType(name), name => BASE_METHOD_GO_RET[name]);
        for (const method of cls.methods) {
            // Promise-returning delegates need the same ABI as async overrides.
            const m = !method.isAsync && method.returnType.kind === 'promise' ? { ...method, isAsync: true } : method;
            this.ownMethods.set(m.name, m);
            this.ownSigs.set(m.name, this.planMethodSig(m));
        }
        if (this.isWs) {
            let mutated = false;
            for (const caller of this.ownMethods.values()) {
                const callerLocals = new GoLocals(this, caller);
                this.localsCache.set(caller, callerLocals);
                for (const [name, index] of callerLocals.rawSymbolCalls()) {
                    const callee = this.ownMethods.get(name);
                    const param = this.ownSigs.get(name)?.params[index];
                    if (!callee || callee.isOverride || callee.baseDeclaringClass || param?.goType !== '[]string' || param.isOptional
                        || param.tsName !== 'symbols' || param.wrapperType) continue;
                    let calleeLocals = this.localsCache.get(callee);
                    if (!calleeLocals) {
                        calleeLocals = new GoLocals(this, callee);
                        this.localsCache.set(callee, calleeLocals);
                    }
                    const nextType = calleeLocals.symbolListInput(param.tsName);
                    if (nextType) {
                        param.goType = nextType;
                        mutated = true;
                    }
                }
            }
            if (mutated) this.localsCache.clear();
        }
    }

    channelType(name: string, owner = this.className): string | undefined {
        const method = capitalize(name);
        if (method === 'SignIn') return 'any';
        const tier = this.isPrediction ? channelTypes[`Prediction.${method}`] ?? channelTypes[method] : undefined;
        const type = tier ?? channelTypes[`${owner}.${method}`] ?? channelTypes[method];
        return type?.endsWith('?') ? type.slice(0, -1) : type;
    }

    // The resolved declaration is available even when only the Pro file is
    // printed. Plan it like the REST definition, not the narrowed call type.
    inheritedSig(call: Extract<IRExpr, { kind: 'methodCall' }>): GoMethodSig | undefined {
        const sig = call.calleeSig;
        if (!sig?.declaringClass || call.isImplicitApi || Object.prototype.hasOwnProperty.call(BASE_METHOD_GO_RET, call.method)) return undefined;
        if (sig.declaringClass === 'Exchange' || sig.declaringClass === 'BaseExchange') {
            // These base methods use the declared IR signature verbatim.
            if (call.method !== 'isTriggerOrder' && call.method !== 'orderbookChecksumMessage') return undefined;
        }
        const cached = this.inheritedSigs.get(sig);
        if (cached?.tsName === call.method) return cached;
        const plan = this.planMethodSig({
            name: call.method,
            params: sig.params,
            returnType: sig.returnType,
            rawReturnTypeName: sig.rawReturnTypeName,
            isAsync: sig.isAsync || sig.returnType.kind === 'promise',
        }, capitalize(sig.declaringClass));
        this.inheritedSigs.set(sig, plan);
        return plan;
    }

    q(goType: string): string {
        return qualifyType(goType, this.pkgPrefix);
    }

    resetMethodState(sig: GoMethodSig): void {
        this.localMethod = this.ownMethods.get(sig.tsName);
        this.localAnalysis = undefined;
        this.dispatch = undefined;
        this.varScopes = [new Map<string, string>()];
        this.declaredInMethod = new Set<string>();
        this.tmpCounter = 0;
        this.awaitCounter = 0;
        this.inAsyncBody = sig.isAsync;
        this.currentRetGoType = sig.retGoType;
        this.currentTupleRetTypes = sig.tupleRetTypes;
        this.pendingStmts = [];
        this.currentIndent = '\t';
        this.inTryDepth = 0;
        this.tryReturnStack = [];
        this.exprDepth = 1;
    }

    pushScope(): void {
        this.varScopes.push(new Map<string, string>());
    }

    popScope(): void {
        if (this.varScopes.length > 1) {
            this.varScopes.pop();
        }
    }

    declareVar(tsName: string, goType: string): string {
        const goName = safeGoName(tsName);
        this.varScopes[this.varScopes.length - 1].set(tsName, goType);
        this.declaredInMethod.add(goName);
        return goName;
    }

    lookupVarType(tsName: string): string | undefined {
        for (let i = this.varScopes.length - 1; i >= 0; i--) {
            const found = this.varScopes[i].get(tsName);
            if (found !== undefined) {
                return found;
            }
        }
        return undefined;
    }

    get isDescribe(): boolean {
        return this.localMethod?.name === 'describe';
    }

    isMethodTail(stmt: IRStmt): boolean {
        return this.localMethod?.body.at(-1) === stmt;
    }

    get locals(): GoLocals | undefined {
        if (!this.localMethod) return undefined;
        if (this.localAnalysis) return this.localAnalysis;
        let cached = this.localsCache.get(this.localMethod);
        if (!cached) {
            cached = new GoLocals(this, this.localMethod);
            this.localsCache.set(this.localMethod, cached);
        }
        this.localAnalysis = cached;
        return cached;
    }

    planLoop(loop: Extract<IRStmt, { kind: 'forRange' }>): void {
        const end = loop.end;
        if (this.localMethod && end.kind === 'arrLen' && end.target.kind === 'varRef'
            && this.lookupVarType(end.target.name)?.startsWith('[]')) this.views.planLoop(loop, this.localMethod);
    }

    isDecodedPayload(name: string): boolean {
        return !!this.localMethod && decodedPayload(this.localMethod, name, this.isWs);
    }

    // SafeValue (including HandleOption's final read) unboxes scalar pointers,
    // just like JSON decoding. A string type guard needs only the value form
    // when every write has that property. Reject ambiguous/shadowed bindings.
    hasPlainScalarWrites(name: string): boolean {
        if (!this.localMethod || this.localMethod.params.some(p => p.name === name)) return false;
        let declared = false;
        const plain = (value?: IRExpr): boolean => {
            if (!value || value.kind === 'nullLit' || value.kind === 'jsonParse') return true;
            if (value.kind === 'awaitExpr') {
                const call = value.expr;
                return call.kind === 'methodCall' && call.receiver.kind === 'thisRef' && (call.isImplicitApi
                    || (call.method === 'fetch2' && !this.ownSigs.has(call.method)));
            }
            return value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && !this.ownSigs.has(value.method)
                && ['safeValue', 'safeValue2', 'safeValueN', 'handleOption', 'parseJson'].includes(value.method);
        };
        const ok = everyIRNode(this.localMethod.body, (n) => {
            if (n.kind === 'varDecl' && n.name === name) {
                if (declared || !plain(n.init)) return false;
                declared = true;
            }
            if (n.kind === 'assign' || n.kind === 'compoundAssign' || n.kind === 'update') {
                const target = n.kind === 'update' ? n.operand : n.target;
                if (target.kind === 'varRef' && target.name === name && (n.kind !== 'assign' || !plain(n.value))) return false;
            }
            if (('varName' in n && n.varName === name) || ('targets' in n && n.targets.some(t => t?.name === name))
                || (n.kind === 'tryStmt' && n.catchVar === name) || (n.kind === 'lambda' && n.params.some(p => p.name === name))) return false;
            return true;
        });
        return ok && declared;
    }

    // Narrow only the immediate receive. A subscription kept as a promise,
    // a live cache (getLimit), or a book must retain its original carrier.
    planWatchReceive(stmt: IRStmt): void {
        if (stmt.kind !== 'returnStmt' && stmt.kind !== 'varDecl' && stmt.kind !== 'arrayDestructure') return;
        const value = stmt.kind === 'returnStmt' ? stmt.value : stmt.init;
        const awaited = value?.kind === 'cast' ? value.expr : value;
        if (awaited?.kind !== 'awaitExpr' || awaited.expr.kind !== 'methodCall') return;
        const call = awaited.expr;
        if (call.receiver.kind !== 'thisRef' || (call.method !== 'watch' && call.method !== 'watchMultiple')) return;
        let target = this.currentRetGoType;
        if (stmt.kind === 'arrayDestructure') target = '[]any';
        if (stmt.kind === 'varDecl') {
            if (!stmt.isConst || stmt.isMutated || this.locals?.checksShape(stmt)) return;
            const inferred = this.locals?.infer(stmt, awaited);
            if (inferred === this.q('ArrayCacheInterface') || inferred === this.q('WsArrayCache') || inferred === this.q('OrderBookInterface')) return;
            target = this.irTypeToGo(stmt.varType, { structAsMap: true });
            if (target === 'any') target = inferred ?? 'any';
            // Even a single-order request can use a list resolver. Require
            // a dictionary-response handler before narrowing to an envelope.
            if (target === 'map[string]any' && (this.currentRetGoType === this.q('[]Order') || this.currentRetGoType === this.q('Order'))
                && !this.ownMethods.has('handleWsPost') && !this.ownMethods.has('handleWsSendtxApi')) return;
            if (target === this.q('Balances') || target === this.q('Ticker')) target = 'map[string]any';
        } else if ((target === this.q('FundingRate') && this.localMethod?.name === 'watchFundingRate')
            || (target === this.q('Ticker') && (call.method === 'watch' || this.localMethod?.name === 'watchMarkPrice'))) {
            // A single ticker is resolved as a dictionary even when it came
            // from the typed ticker cache (see client.resolve below).
            target = 'map[string]any';
        }
        if (target.startsWith('[]')) this.watchPayloads.set(call, '[]any');
        else if (target === 'map[string]any') this.watchPayloads.set(call, target);
    }

    localCallType(call: Extract<IRExpr, { kind: 'methodCall' }>, slot?: number): string | undefined {
        if (call.isImplicitApi && slot === undefined) {
            // Prefer the actual endpoint payload. Standalone IR runs omit the
            // channel table, but definite string endpoints still return string.
            const inner = call.type.kind === 'promise' ? call.type.inner : call.type;
            if (inner.kind === 'string' && !this.apiChannels?.has(capitalize(call.method))) return 'string';
            const channel = promiseChannel(this, call);
            return channel && channel.slice(channel.indexOf('[') + 1, -1);
        }
        const sig = this.ownSigs.get(call.method) ?? this.inheritedSig(call);
        if (slot !== undefined) {
            if (sig) return (sig.tupleRetTypes ?? mapPairSlots(sig.retGoType))?.[slot];
            if (slot === 0 && nullableIntegerOption(call, this.locals)) return '*int64';
            if (slot === 0 && nullableBoolOption(call, this.locals)) return '*bool';
            if (slot === 0 && stringOptionMethod(this, call)) return '*string';
            const type = BASE_TUPLE_METHODS[call.method]?.[slot];
            return type && this.q(type);
        }
        if (sig) return sig.retGoType;
        const type = BASE_METHOD_GO_RET[call.method] ?? GO_METHOD_RETURN_OVERRIDES[call.method];
        return type === undefined ? undefined : this.q(type);
    }

    marketSnapshot(stmt: Extract<IRStmt, { kind: 'varDecl' }>): boolean {
        return !!this.localMethod && !this.ownSigs.has('safeString') && !this.ownSigs.has('safeBool')
            && readOnlyMarket(this.localMethod, stmt);
    }

    decodedValue(call: Extract<IRExpr, { kind: 'methodCall' }>): GoExprResult | undefined {
        const [obj, key, fallback] = call.args;
        if (!this.localMethod || obj?.kind !== 'varRef' || key?.kind !== 'strLit' || call.args.length > 3
            || this.lookupVarType(obj.name) !== 'map[string]any') return;
        if (fallback && fallback.kind !== 'nullLit' && !(fallback.kind === 'arrayLit' && !fallback.elements.length)
            && !(fallback.kind === 'dictLit' && !fallback.entries.length)) return;
        if (!decodedPayload(this.localMethod, obj.name, this.isWs)) return;
        const value = this.nextTmp('field');
        const defaultCode = fallback?.kind === 'arrayLit' ? '[]any{}' : fallback?.kind === 'dictLit' ? 'map[string]any{}' : 'nil';
        // On decoded maps, SafeValue skips empty strings but retains 0/false.
        this.hoist(`${value} := ${safeGoName(obj.name)}[${escapeGoString(key.value)}]`);
        this.hoist(`if ${defaultCode === 'nil' ? '' : `${value} == nil || `}${value} == "" {`);
        this.hoist(`\t${value} = ${defaultCode}`);
        this.hoist('}');
        return { code: value, goType: 'any' };
    }

    coerceLocal(value: GoExprResult, type: string): string {
        if (type === '*float64' && value.floatPtrCode) return value.floatPtrCode;
        if (type === '*int64' && value.intPtrCode) return value.intPtrCode;
        // A nullable local holds a snapshot of a scalar, not an alias of a
        // mutable source variable (e.g. an account ID reused as a symbol).
        if (isGoScalarPointer(type) && type.slice(1) === value.goType && isSimpleIdentOrField(value.code)) {
            const copy = this.nextTmp('ptr');
            this.hoist(`var ${copy} ${value.goType} = ${value.code}`);
            return `&${copy}`;
        }
        if (type === this.q('ArrayCacheInterface') && value.goType === 'any' && value.code !== 'nil') {
            return `${this.pkgPrefix}AsArrayCache(${value.code})`;
        }
        // The list builders accept raw rows and cache objects. Asserting []any
        // first would lose cache-backed results from a websocket stream.
        if (value.goType === 'any' && value.code !== 'nil' && type.startsWith('[]')) {
            const conv = GO_STRUCT_CONVS[stripPkgPrefix(type.slice(2))];
            if (conv?.listFromList) return `${this.pkgPrefix}${conv.listFromList}(${value.code})`;
        }
        return coerceValue(this, value, type);
    }

    inferredLocalGuard(expr: IRExpr): string | undefined {
        // StructDictFromMap excludes the metadata key even for a map row.
        const symbol = this.tickerSymbols.get(expr);
        if (symbol) return `${symbol} != nil && *${symbol} != "info"`;
        const guard = this.localAnalysis?.guard(expr);
        if (!guard || expr.kind !== 'compare') return undefined;
        const name = safeGoName(guard.ref.name);
        if (guard.presence) return expr.op === 'eq' ? `!${name}` : name;
        const absent = this.lookupVarType(guard.ref.name) === 'int' ? '0' : 'nil';
        return `${name} ${expr.op === 'eq' ? '==' : '!='} ${absent}`;
    }

    // Closed WS tables need neither bound functions nor adapters for handlers
    // with an unused result, optional arguments or different message types.
    localDispatchTable(stmt: Extract<IRStmt, { kind: 'varDecl' }>): GoExprResult | undefined {
        if (!this.isWs || !this.localMethod || !stmt.isConst || stmt.init?.kind !== 'dictLit' || !stmt.init.entries.length
            || (!this.dispatch && !stmt.init.entries.some(e => e.value.kind === 'propGet' && e.value.isMethodRef))) return undefined;
        const dispatch = this.dispatch ??= new GoDispatch(this.localMethod, this.ownSigs, this.q('ClientInterface'));
        const simple = stmt.init.entries.every(({ key, value, spread }) => !spread && key.kind === 'strLit'
            && value.kind === 'propGet' && value.isMethodRef && value.target.kind === 'thisRef'
            && dispatch.accepts(value.prop, 2, 'map[string]any')) && this.locals?.dispatchTable(stmt);
        if (!simple && !dispatch.joined(stmt)) return undefined;
        const entries = [];
        for (const { key, value, comments } of stmt.init.entries) {
            if (key.kind !== 'strLit') return undefined;
            const valText = value.kind === 'propGet' ? String(dispatch.id(value.prop)) : emitExpr(this, value).code;
            entries.push({ keyText: escapeGoString(key.value), valText, leadingComments: formatLeadingComments(comments), trailingComment: formatTrailingComment(comments) });
        }
        const goType = 'map[string]int';
        const lines = alignGoKeyedLines(entries, `${this.currentIndent}\t`);
        return { code: `${goType}{\n${lines.join('\n')}\n${this.currentIndent}}`, goType };
    }

    // A lookup into a closed table returns zero on a miss. For declarations,
    // bind the final local directly. Reassignments use a fresh zeroed result
    // so a missing key cannot leave the previous handler selected.
    wsHandlerLookup(expr: IRExpr, dest?: string, trail = ''): GoExprResult | undefined {
        if (!this.dispatch) return undefined;
        const lookup = dispatchLookup(expr);
        if (!lookup || this.lookupVarType(lookup.table.name) !== 'map[string]int') return undefined;
        const table = safeGoName(lookup.table.name);
        const keys = lookup.keys.map(key => {
            const arg = emitExpr(this, key);
            const ptr = arg.goType !== 'string';
            let code = arg.code;
            if ((key.kind !== 'strLit' && key.kind !== 'varRef') || (ptr && arg.goType !== '*string')) {
                code = this.nextTmp('key');
                this.hoist(`${code} := ${coerceGoExpr(this, arg.code, arg.goType, ptr ? '*string' : 'string')}`);
            }
            return { code, ptr };
        });
        if (keys.length === 1 && !keys[0].ptr) {
            const code = `${table}[${keys[0].code}]`;
            if (dest) this.hoist(`var ${dest} int = ${code}${trail}`);
            return { code: dest ?? code, goType: 'int' };
        }
        const value = dest ?? this.nextTmp('handler');
        this.hoist(`var ${value} int${trail}`);
        for (const [i, { code, ptr }] of keys.entries()) {
            const guards = [];
            if (i) guards.push(`${value} == 0`);
            if (ptr) guards.push(`${code} != nil`);
            if (guards.length) this.hoist(`if ${guards.join(' && ')} {`);
            this.hoist(`${guards.length ? '\t' : ''}${value} = ${table}[${ptr ? '*' : ''}${code}]`);
            if (guards.length) this.hoist('}');
        }
        return { code: value, goType: 'int' };
    }

    wsHandlerSeed(stmt: Extract<IRStmt, { kind: 'varDecl' }>): boolean {
        if (!this.isWs || !this.localMethod || !stmt.isMutated) return false;
        if (stmt.init && stmt.init.kind !== 'nullLit' && !(stmt.init.kind === 'propGet' && stmt.init.isMethodRef)) return false;
        const dispatch = this.dispatch ??= new GoDispatch(this.localMethod, this.ownSigs, this.q('ClientInterface'));
        return dispatch.joined(stmt);
    }

    // SafeValue and SafeDict cannot read a native map of structs. A singular
    // watch returning one row from a plural watch already has the desired Go
    // type, including its zero value for a missing key. Only use that default
    // for a direct return: other uses may need to distinguish a missing row.
    wsTableLookup(call: Extract<IRExpr, { kind: 'methodCall' }>): GoExprResult | undefined {
        const [obj, key] = call.args;
        if (!this.isWs || obj?.kind !== 'varRef') return undefined;
        const tableType = this.lookupVarType(obj.name);
        if (!tableType?.startsWith('map[string]')) return undefined;
        const goType = tableType.slice('map[string]'.length);
        if (goType === 'int') return this.wsHandlerLookup(call);
        if (call.args.length !== 2 || !this.inAsyncBody || goType !== this.currentRetGoType
            || (goType !== this.q('Ticker') && goType !== this.q('FundingRate'))) return undefined;
        const directReturn = this.localMethod?.body.some(s => {
            if (s.kind !== 'returnStmt') return false;
            return s.value === call || (s.value?.kind === 'cast' && s.value.expr === call
                && this.irTypeToGo(s.value.targetType, { structAsMap: false }) === goType);
        });
        if (!directReturn) return undefined;
        const table = emitExpr(this, obj);
        const k = emitExpr(this, key);
        if (k.goType === 'string') return { code: `${table.code}[${k.code}]`, goType };
        const ptr = this.nextTmp('key');
        const value = this.nextTmp('row');
        this.hoist(`${ptr} := ${coerceGoExpr(this, k.code, k.goType, '*string')}`);
        this.hoist(`var ${value} ${goType}`);
        this.hoist(`if ${ptr} != nil {`);
        this.hoist(`\t${value} = ${table.code}[*${ptr}]`);
        this.hoist('}');
        return { code: value, goType };
    }

    wsRoutingInitializer(stmt: Extract<IRStmt, { kind: 'varDecl' }>, expr: IRExpr): GoExprResult | undefined {
        // Subscription metadata is held in memory, not JSON-decoded. Its
        // routing keys may be []string or []any, even in the same handler.
        // Preserve SafeList's fallback and read it only once, including `as List`.
        const read = expr.kind === 'cast' && expr.targetType.kind === 'array' ? expr.expr : expr;
        if (read.kind !== 'methodCall' || read.receiver.kind !== 'thisRef' || read.method !== 'safeList'
            || read.args[0]?.kind !== 'varRef' || read.args[1]?.kind !== 'strLit') return undefined;
        const field = read.args[1].value;
        if ((field === 'symbols' && read.args[0].name === 'subscription')
            || ['messageHashes', 'subMessageHashes', 'unsubMessageHashes', 'subscribeHashes'].includes(field)) {
            const reads = !this.ownSigs.has('safeString') && !this.ownSigs.has('safeList') && (this.locals?.stringReads(stmt, true)
                || field === 'symbols' && this.locals?.rawListConsumer(stmt, (name, index) => this.ownSigs.get(name)?.params[index]?.goType === '[]any') && 'indexed');
            if (reads) {
                const args = emitBaseCallArgs(this, read.method, read.args);
                const raw = `this.SafeList(${args.join(', ')})`;
                if (reads === 'scalar') return { code: raw, goType: 'any' };
                if (field !== 'symbols') {
                    const hashes = routingStrings(this, read);
                    if (hashes) return hashes;
                }
                return stringListCells(this, raw);
            }
            const route = emitSafeCollectionRead(this, read, true);
            if (route) return route;
            const value = emitExpr(this, read);
            return { code: coerceGoExpr(this, value.code, value.goType, '[]string'), goType: '[]string' };
        }
        return undefined;
    }

    localInitializer(stmt: Extract<IRStmt, { kind: 'varDecl' }>, expr: IRExpr): GoExprResult {
        if (expr.kind === 'dictLit' && this.currentRetGoType === '[]string' && !this.ownSigs.has('safeList') && this.locals?.literalStringTable(stmt)) {
            return emitDictLit(this, expr, emitExpr, false, true);
        }
        if (expr.kind === 'arrGet' && this.locals?.stringSlots.has(expr)) {
            const [source, key] = this.withExprDepth(2, () => [emitExpr(this, expr.target), emitExpr(this, expr.index)]);
            return { code: `this.SafeString(${source.code}, ${key.code})`, goType: '*string' };
        }
        // Splitting on a nonempty delimiter always yields at least one cell.
        if (this.isWs && stmt.isConst && expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'safeString'
            && expr.args.length === 2 && expr.args[0].kind === 'varRef' && this.lookupVarType(expr.args[0].name) === '[]string'
            && expr.args[1].kind === 'intLit' && expr.args[1].value === 0 && !this.ownSigs.has(expr.method) && this.locals?.firstSplitCell(expr.args[0])) {
            const first = this.nextTmp('first');
            this.hoist(`${first} := ${safeGoName(expr.args[0].name)}[0]`);
            return { code: `&${first}`, goType: '*string' };
        }
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'safeValue' && expr.args.length === 2) {
            const table = expr.args[0];
            if (subscriptionOwner(this, table) && !this.ownSigs.has('safeValue')
                && stmt.varType.kind === 'any' && this.locals?.infer(stmt, expr) === 'map[string]any') {
                return emitExpr(this, { ...expr, method: 'safeDict' });
            }
            const use = this.locals?.dispatchUse(stmt);
            const targets = use && this.dispatch?.calls.get(use);
            if (use && targets?.size) {
                const types = new Set([...targets].map(name => this.ownSigs.get(name)?.params[2]?.goType));
                if (types.size === 1 && types.has('map[string]any') && subscriptionOwner(this, expr.args[0])) {
                    return emitExpr(this, { ...expr, method: 'safeDict' });
                }
                if (types.size === 1 && types.has('[]any')) {
                    const init = emitExpr(this, expr);
                    if (init.goType !== 'any') return init;
                    const ok = this.nextTmp('ok');
                    this.hoist(`${safeGoName(stmt.name)}, ${ok} := ${init.code}.([]any)`);
                    this.localDispatchChecks.set(use, ok);
                    return { code: safeGoName(stmt.name), goType: '[]any', boundRead: true };
                }
            }
        }
        if (stmt.isConst && !stmt.isMutated && (expr.kind === 'dictGet' || expr.kind === 'propGet')) {
            const table = exceptionTableView(expr);
            if (table && this.locals?.exceptionTable(stmt)) return table;
        }
        if (expr.kind === 'methodCall' && this.views.cacheTargets.has(expr)) {
            const { row } = copyTimeframes(this, expr.args[1], true);
            return { code: row, goType: 'map[string]any' };
        }
        const path = this.views.urlReads.get(expr);
        if (path && expr.kind === 'methodCall') return emitUrlRead(this, expr, path);
        if (expr.kind === 'ternary' && (this.isWs || this.isPrediction) && stmt.varType.kind === 'any'
            && this.locals?.infer(stmt, expr) === 'string' && this.views.urlChoice(expr)) return emitExpr(this, expr);
        if (expr.kind === 'dictGet' && (isUrlsApi(expr) || isUrlsApi(expr.target)
            || (expr.target.kind === 'dictGet' && isUrlsApi(expr.target.target))
            || !!subscriptionOwner(this, expr.target))) {
            const type = stmt.varType.kind === 'any' ? this.locals?.infer(stmt, expr) : this.irTypeToGo(stmt.varType, { structAsMap: true });
            if (type === 'map[string]any') return emitDictGet(this, expr, type);
            if ((this.isWs || this.isPrediction) && stmt.isConst && !stmt.isMutated && stmt.varType.kind === 'any' && type === 'string') {
                return emitDictGet(this, expr, '*string');
            }
        }
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef' && viewedTables.has(expr.prop) && this.localMethod
            && stmt.isConst && readOnlyTable(this.localMethod, stmt.name)) {
            return { code: `${this.pkgPrefix}SafeMapView(this.${capitalize(expr.prop)})`, goType: 'map[string]any' };
        }
        if (this.tickerResults.has(stmt)) return { code: `${this.currentRetGoType}{}`, goType: this.currentRetGoType };
        if (this.isWs && stmt.isConst && !stmt.isMutated) {
            const route = this.wsRoutingInitializer(stmt, expr);
            if (route) return route;
        }
        // A subscription reused by `return await` stores the Future itself,
        // unlike a subscription that stores an already resolved payload.
        if (this.isWs && expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'safeValue' && expr.args.length === 2
            && this.localMethod?.body.includes(stmt)
            && this.localMethod.body.some(s => s.kind === 'returnStmt' && s.value?.kind === 'awaitExpr' && s.value.expr.kind === 'varRef' && s.value.expr.name === stmt.name)) {
            const sub = subscriptionOwner(this, expr.args[0]);
            if (sub) {
                const client = emitExpr(this, sub.target);
                return { code: `${client.code}.SubscriptionFuture(${emitStringVal(this, expr.args[1])})`, goType: this.q('*Future') };
            }
        }
        if (expr.kind === 'dictLit') return this.localDispatchTable(stmt) ?? emitExpr(this, expr);
        // A fee schedule is a tree of plain dictionaries. When the consumer
        // already requires a map, a miss at any depth yields the same nil map.
        if (expr.kind === 'methodCall' && expr.method === 'safeValue' && !this.ownSigs.has('safeValue')
            && stmt.varType.kind === 'any' && this.locals?.infer(stmt, expr) === 'map[string]any') {
            // Cached order fees are stored as dictionaries. The map projection
            // already rejects missing and empty scalar fields.
            const [row, field] = expr.args;
            if (this.isWs && expr.receiver.kind === 'thisRef' && expr.args.length === 2 && row.kind === 'varRef'
                && this.lookupVarType(row.name) === 'map[string]any' && field.kind === 'strLit' && field.value === 'fee') {
                return { code: `${safeGoName(row.name)}[${escapeGoString(field.value)}]`, goType: 'any' };
            }
            const keys: string[] = [];
            let root: IRExpr = expr;
            while (root.kind === 'methodCall' && root.method === 'safeValue' && root.receiver.kind === 'thisRef'
                && root.args.length === 2 && root.args[1].kind === 'strLit' && !/^[+-]?\d+$/.test(root.args[1].value)) {
                keys.push(escapeGoString(root.args[1].value));
                root = root.args[0];
            }
            if (root.kind === 'propGet' && root.target.kind === 'thisRef' && root.prop === 'fees') {
                let code = 'this.Fees';
                for (const key of keys.reverse()) {
                    const row = this.nextTmp('fees');
                    this.hoist(`${row}, _ := ${code}[${key}].(map[string]any)`);
                    code = row;
                }
                return { code, goType: 'map[string]any' };
            }
        }
        // A flow-narrowed numeric read can still have a map-typed Go receiver.
        // Use the ordinary string-key lookup, not a slice assertion on a map.
        if (expr.kind === 'arrGet' && expr.target.kind === 'varRef' && this.lookupVarType(expr.target.name) === 'map[string]any') {
            return emitDictGet(this, { kind: 'dictGet', target: expr.target, key: expr.index, type: expr.type });
        }
        // A runtime shape test can observe the original frame through nested fallback aliases.
        if (expr.kind === 'ternary' && this.locals?.checksShape(stmt)) {
            return emitTernary(this, this.locals.frameChoice(stmt, expr), !stmt.isMutated && this.lookupVarType(stmt.name) === undefined ? safeGoName(stmt.name) : undefined);
        }
        if (expr.kind === 'ternary' && stmt.isConst && this.lookupVarType(stmt.name) === undefined
            && isGoNumericType(derefScalarGoType(this.irTypeToGo(stmt.varType))) && this.locals?.precisionInput(expr)) {
            return emitTernary(this, expr, safeGoName(stmt.name));
        }
        // TS can report `number` for `condition ? count : optionalCount`
        // even though the binding is nullable. Choose the nullable temporary
        // before coercing its arms; boxing the result after *limit is too late.
        if (expr.kind === 'ternary' && stmt.varType.kind === 'nullable'
            && (stmt.varType.inner.kind === 'int' || stmt.varType.inner.kind === 'float')
            && (expr.type.kind === 'int' || expr.type.kind === 'float')) {
            return emitTernary(this, { ...expr, type: stmt.varType });
        }
        if (expr.kind === 'ternary' && this.locals?.integerTextChoice(stmt)) {
            const text = (arm: IRExpr): IRExpr => arm.kind === 'intLit' ? { kind: 'strLit', value: String(arm.value), type: { kind: 'string' } } : arm;
            return emitTernary(this, { ...expr, type: { kind: 'string' }, thenExpr: text(expr.thenExpr), elseExpr: text(expr.elseExpr) });
        }
        if (expr.kind === 'ternary' && this.irTypeToGo(expr.type, { structAsMap: true }) === 'any') {
            // Put the expected shape on the temporary as well as the final
            // local. Coercion stays inside the selected arm of the ternary.
            const expected = this.irTypeToGo(stmt.varType, { structAsMap: true });
            const inferred = expected === 'any' ? this.locals?.infer(stmt, expr) : expected;
            let type: IRType | undefined;
            if (inferred === 'map[string]any') type = { kind: 'dict', value: { kind: 'any' } };
            if (inferred === '[]any') type = { kind: 'array', elem: { kind: 'any' } };
            if (inferred === 'string') type = { kind: 'string' };
            if (inferred === this.q('WsArrayCache')) type = { kind: 'class', name: 'ArrayCache' };
            if (type) return emitExpr(this, { ...expr, type });
        }
        // Both stored tuples and inline tuple readers need one value. Evaluate
        // the producer once and leave the reader's default handling intact.
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && (expr.method === 'safeString' || expr.method === 'safeDict')
            && expr.args[0]?.kind === 'methodCall' && expr.args[0].receiver.kind === 'thisRef'
            && (this.ownSigs.get(expr.args[0].method) ?? this.inheritedSig(expr.args[0]))?.tupleRetTypes) {
            const tuple = this.localInitializer(stmt, expr.args[0]);
            const name = this.nextTmp('tuple');
            this.hoist(`${name} := ${tuple.code}`);
            return emitExpr(this, { ...expr, args: [{ kind: 'varRef', name, type: expr.args[0].type }, ...expr.args.slice(1)] });
        }
        // Keep the option reader's pointer for a Str binding rather than
        // dereferencing it and taking the address of a second temporary.
        const stringOption = expr.kind === 'methodCall' && expr.method === 'handleOption'
            && expr.receiver.kind === 'thisRef' && this.irTypeToGo(stmt.varType) === '*string';
        const isSafeBoolInit = expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(expr.method);
        const initExpected = stringOption ? '*string'
            : isSafeBoolInit && this.locals?.checksNull(stmt) ? '*bool'
            : isSafeBoolInit && this.locals?.checksShape(stmt) ? 'any'
            : undefined;
        const declGo = isSafeBoolInit ? this.irTypeToGo(stmt.varType, { structAsMap: true }) : undefined;
        const bindBool = isSafeBoolInit && stmt.isConst && !stmt.isMutated && !this.locals?.checksShape(stmt)
            && this.lookupVarType(stmt.name) === undefined && (declGo === '*bool' || declGo === 'bool' || declGo === 'any');
        const prevBound = this.boundBoolDecl;
        if (bindBool) this.boundBoolDecl = stmt;
        let emittedInit: GoExprResult;
        try {
            emittedInit = emitExpr(this, expr, initExpected);
        } finally {
            this.boundBoolDecl = prevBound;
        }
        const init = this.packTuple(emittedInit);
        // Prediction IDs can come from decoded JSON ([]any), a forwarded
        // SafeString ([]any of *string), or a caller's native []string.
        if (this.isPrediction && init.goType === 'any' && stmt.varType.kind === 'array' && stmt.varType.elem.kind === 'string'
            && expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'safeList') {
            return { code: coerceGoExpr(this, init.code, init.goType, '[]string'), goType: '[]string' };
        }
        if (init.goType === 'any' && expr.kind === 'awaitExpr' && !this.locals?.checksShape(stmt) && expr.expr.kind === 'methodCall') {
            const call = expr.expr;
            if (call.isImplicitApi && this.localCallType(call) === 'string') return { code: init.code, goType: 'string' };
            // These base signing channels carry AsyncResult[string] despite the erased TS result.
            if (call.receiver.kind === 'thisRef' && !this.ownSigs.has(call.method)
                && (call.method === 'getZKContractSignatureObj' || call.method === 'getZKTransferSignatureObj')) return { code: init.code, goType: 'string' };
        }
        if (init.goType === 'any' && expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef'
            && (expr.method === 'safeValue' || expr.method === 'safeValue2' || expr.method === 'safeValueN'
                || expr.method === 'safeList' && expr.args.length === 2 && !this.ownSigs.has(expr.method)) && this.locals?.presenceOnly(stmt)) {
            return { code: `${init.code} != nil`, goType: 'bool' };
        }
        return init;
    }

    readonly localDispatchChecks = new WeakMap<IRExpr, string>();

    unpackCall(expr: IRExpr): GoExprResult {
        // Parentheses around a call do not change its result arity.
        const original = expr;
        while (expr.kind === 'paren') expr = expr.expr;
        if (expr.kind !== 'methodCall') return emitExpr(this, original);
        const previous = this.destructuredCall;
        this.destructuredCall = expr;
        try {
            return emitExpr(this, expr);
        } finally {
            this.destructuredCall = previous;
        }
    }

    packTuple(init: GoExprResult): GoExprResult {
        if (init.goType.startsWith('tuple:')) {
            const types = init.goType.slice('tuple:'.length).split(',');
            const names = types.map(() => this.nextTmp('slot'));
            this.hoist(`${names.join(', ')} := ${init.code}`);
            const items = names.map((n, i) => types[i] === '*bool' ? unwrapBoolPtrForAny(this, { code: n, goType: '*bool' }) : n);
            return { code: `[]any{${items.join(', ')}}`, goType: '[]any' };
        }
        return init;
    }

    isDeclaredInCurrentScope(tsName: string): boolean {
        return this.varScopes[this.varScopes.length - 1].has(tsName);
    }

    nextTmp(prefix = 'tmp'): string {
        this.tmpCounter++;
        const candidate = `${prefix}${this.tmpCounter}`;
        return this.declaredInMethod.has(candidate) ? `${candidate}_` : candidate;
    }

    nextAwaitVar(): string {
        const name = this.awaitCounter === 0 ? 'r' : `r${this.awaitCounter}`;
        this.awaitCounter++;
        return name;
    }

    hoist(stmtLine: string): void {
        this.pendingStmts.push(stmtLine);
    }

    drainPending(indent: string): string[] {
        if (this.pendingStmts.length === 0) {
            return [];
        }
        const out = this.pendingStmts.map((line) => {
            if (line === '') return '';
            return `${indent}${line}`;
        });
        this.pendingStmts = [];
        return out;
    }

    // Convert an IRType into its idiomatic Go type (qualified with ccxt. in Pro)
    irTypeToGo(t: IRType, opts?: { structAsMap?: boolean; preferAnyForStruct?: boolean }): string {
        const structAsMap = opts?.structAsMap ?? false;
        switch (t.kind) {
        case 'string':
            return 'string';
        case 'int':
            return 'int64';
        case 'float':
            return 'float64';
        case 'bool':
            return 'bool';
        case 'bytes':
            return '[]byte';
        case 'void':
        case 'never':
            return '';
        case 'null':
            return 'any';
        case 'nullable': {
            const inner = t.inner;
            if (inner.kind === 'string') return '*string';
            if (inner.kind === 'int') return '*int64';
            if (inner.kind === 'float') return '*float64';
            if (inner.kind === 'bool') return '*bool';
            return this.irTypeToGo(inner, opts);
        }
        case 'array': {
            const elem = t.elem;
            if (elem.kind === 'string') return '[]string';
            if (elem.kind === 'int') return '[]int64';
            if (elem.kind === 'float') return '[]float64';
            if (elem.kind === 'dict') return '[]any';
            if (elem.kind === 'struct') {
                if (structAsMap) return '[]any';
                const conv = GO_STRUCT_CONVS[elem.name];
                if (conv) return `[]${this.q(conv.goType)}`;
            }
            if (elem.kind === 'array' && elem.elem.kind === 'float') {
                return '[][]float64';
            }
            return '[]any';
        }
        case 'tuple':
            return '[]any';
        case 'dict': {
            if (t.value.kind === 'string') return 'map[string]any';
            if (t.value.kind === 'struct' && !structAsMap) {
                const conv = GO_STRUCT_CONVS[t.value.name];
                if (conv) return `map[string]${this.q(conv.goType)}`;
            }
            return 'map[string]any';
        }
        case 'struct': {
            if (structAsMap) {
                return 'map[string]any';
            }
            if (t.name === 'Dictionary' || t.name === 'Dict') {
                return 'map[string]any';
            }
            const conv = GO_STRUCT_CONVS[t.name];
            if (conv) {
                return this.q(conv.goType);
            }
            return 'map[string]any';
        }
        case 'class': {
            if (t.name === 'Client') return this.q('ClientInterface');
            if (t.name === 'OrderBook') {
                if (this.isWs) return this.q('OrderBookInterface');
                return structAsMap ? 'map[string]any' : this.q('OrderBook');
            }
            if (t.name === 'WsOrderBook' || t.name === 'IndexedOrderBook' || t.name === 'CountedOrderBook') {
                return this.q('OrderBookInterface');
            }
            if (t.name === 'ArrayCache' || t.name === 'ArrayCacheByTimestamp' || t.name === 'ArrayCacheBySymbolById' || t.name === 'ArrayCacheBySymbolBySide') {
                return this.q('WsArrayCache');
            }
            if (t.name === 'Precise') return `*${this.q('PreciseStruct')}`;
            if (t.name === 'OrderBookSide' || t.name === 'Bids' || t.name === 'Asks') return this.q('IOrderBookSide');
            return 'any';
        }
        case 'promise':
            return this.irTypeToGo(t.inner, opts);
        case 'union': {
            const nonNull = t.members.filter((m) => m.kind !== 'null');
            const hasNull = nonNull.length < t.members.length;
            if (nonNull.length === 1) {
                const single = nonNull[0];
                return hasNull ? this.irTypeToGo({ kind: 'nullable', inner: single }, opts) : this.irTypeToGo(single, opts);
            }
            if (nonNull.every((m) => m.kind === 'string')) {
                return hasNull ? '*string' : 'string';
            }
            if (nonNull.every((m) => m.kind === 'int' || m.kind === 'float')) {
                return hasNull ? '*float64' : 'float64';
            }
            if (nonNull.every((m) => m.kind === 'dict' || m.kind === 'struct')) {
                return 'map[string]any';
            }
            return 'any';
        }
        case 'any':
            return 'any';
        default:
            return assertNever(t, 'irTypeToGo');
        }
    }

    planMethodSig(m: Pick<IRMethod, 'name' | 'params' | 'returnType' | 'rawReturnTypeName' | 'isAsync'>, owner = this.className): GoMethodSig {
        const concrete = GO_CONCRETE_PARAM_METHODS[m.name];
        if (concrete && m.isAsync) {
            const params: GoParamPlan[] = concrete.params.map((cp, idx) => ({
                tsName: m.params[idx]?.name ?? cp.name,
                goName: safeGoName(m.params[idx]?.name ?? cp.name),
                goType: this.q(cp.goType),
                isOptional: false,
                defaultExpr: m.params[idx]?.defaultValue,
                optIndex: -1,
            }));
            return {
                tsName: m.name,
                goName: `${capitalize(m.name)}Async`,
                bodyGoName: `${lowerFirst(m.name)}Body`,
                isAsync: true,
                isConcreteParams: true,
                params,
                requiredCount: params.length,
                hasOptionalArgs: false,
                retGoType: this.q(this.channelType(m.name, owner) ?? concrete.ret),
            };
        }

        // Special exact signatures required by BaseExchange / ExchangeInterface
        if (m.name === 'handleErrors') {
            const names = ['statusCode', 'statusText', 'url', 'method', 'responseHeaders', 'responseBody', 'response', 'requestHeaders', 'requestBody'];
            const types = ['int64', 'string', 'string', 'string', 'map[string]any', 'string', 'any', 'map[string]any', '*string'];
            const params: GoParamPlan[] = names.map((defName, idx) => ({
                tsName: m.params[idx]?.name ?? defName,
                goName: safeGoName(m.params[idx]?.name ?? defName),
                goType: types[idx],
                isOptional: false,
                optIndex: -1,
            }));
            return {
                tsName: m.name,
                goName: 'HandleErrors',
                bodyGoName: '',
                isAsync: false,
                isConcreteParams: true,
                params,
                requiredCount: params.length,
                hasOptionalArgs: false,
                retGoType: '*bool',
            };
        }

        if (m.name === 'handleDelta') {
            return {
                tsName: m.name,
                goName: 'HandleDelta',
                bodyGoName: '',
                isAsync: false,
                isConcreteParams: true,
                params: [
                    { tsName: m.params[0]?.name ?? 'bookside', goName: safeGoName(m.params[0]?.name ?? 'bookside'), goType: this.q('IOrderBookSide'), isOptional: false, optIndex: -1 },
                    { tsName: m.params[1]?.name ?? 'delta', goName: safeGoName(m.params[1]?.name ?? 'delta'), goType: 'any', isOptional: false, optIndex: -1 },
                ],
                requiredCount: 2,
                hasOptionalArgs: false,
                retGoType: '',
            };
        }

        if (m.name === 'handleMessage') {
            const msgType = m.params[1] && !this.signatureFacts.runtimeTested(m.params[1])
                ? this.irTypeToGo(m.params[1].type, { structAsMap: true }) : 'any';
            return {
                tsName: m.name,
                goName: 'HandleMessage',
                bodyGoName: '',
                isAsync: false,
                isConcreteParams: true,
                params: [
                    { tsName: m.params[0]?.name ?? 'client', goName: safeGoName(m.params[0]?.name ?? 'client'), goType: this.q('ClientInterface'), isOptional: false, optIndex: -1 },
                    { tsName: m.params[1]?.name ?? 'message', goName: safeGoName(m.params[1]?.name ?? 'message'), goType: msgType === 'map[string]any' ? 'map[string]any' : 'any', isOptional: false, optIndex: -1 },
                ],
                requiredCount: 2,
                hasOptionalArgs: false,
                retGoType: '',
            };
        }

        if (m.name === 'onError' || m.name === 'onClose' || m.name === 'onConnected') {
            return {
                tsName: m.name,
                goName: capitalize(m.name),
                bodyGoName: '',
                isAsync: false,
                isConcreteParams: true,
                params: [
                    { tsName: m.params[0]?.name ?? 'client', goName: safeGoName(m.params[0]?.name ?? 'client'), goType: this.q('ClientInterface'), isOptional: false, optIndex: -1 },
                    { tsName: m.params[1]?.name ?? 'err', goName: safeGoName(m.params[1]?.name ?? 'err'), goType: 'any', isOptional: false, optIndex: -1 },
                ],
                requiredCount: 2,
                hasOptionalArgs: false,
                retGoType: '',
            };
        }

        // Determine required vs optionalArgs split
        const own = this.ownMethods.get(m.name);
        const hasWrapper = m.isAsync && !WRAPPER_EXCLUDE_METHODS.has(m.name) && !m.name.toLowerCase().includes('uta')
            && !(this.isWs && /Snapshot|Subscription|Cache/.test(m.name)) && WRAPPER_ALLOWED_PREFIXES.some(prefix => m.name.startsWith(prefix));
        const helper = !hasWrapper && this.signatureFacts.concreteHelper(m.name, m.params, own === m ? own : undefined);
        const firstOptIdx = helper ? -1 : m.params.findIndex((p) => p.isOptional || p.defaultValue !== undefined);
        const requiredCount = firstOptIdx === -1 ? m.params.length : firstOptIdx;
        const hasOptionalArgs = firstOptIdx !== -1;

        const params: GoParamPlan[] = m.params.map((p, idx) => {
            let planned = this.planParamGoType(m, p, idx);
            if (hasWrapper && this.signatureFacts.inputType(p) !== p.type) planned = 'any';
            if (helper && !this.signatureFacts.nullChecked(p)) {
                if (planned === '*bool' && (p.defaultValue?.kind === 'boolLit' || (p.isOptional && own !== m))) planned = 'bool';
                if (planned === '*int64' && p.defaultValue?.kind === 'intLit') planned = 'int64';
            }
            const wrapperType = own === m && m.isAsync && idx < requiredCount
                ? this.signatureFacts.wrapperType(own, idx, planned) : undefined;
            // Preserve nullable storage for direct TS calls. A consistently
            // integral argument or dictionary bag can use the same type on both sides.
            const goType = wrapperType && !isGoScalarPointer(planned) ? wrapperType : planned;
            return {
                tsName: p.name,
                goName: safeGoName(p.name),
                goType,
                wrapperType,
                isOptional: idx >= requiredCount,
                defaultExpr: p.defaultValue,
                optIndex: idx >= requiredCount ? idx - requiredCount : -1,
            };
        });

        // Return type
        let retGoType = '';
        let tupleRetTypes: string[] | undefined;
        const channel = m.isAsync ? this.channelType(m.name, owner) : undefined;
        // A scalar and its residual params travel together on a single
        // channel. Resolve the declared tuple on inherited calls as well;
        // the method name alone cannot distinguish a pair from a bool list.
        const rawRet = m.isAsync && m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
        const first = m.isAsync && (!channel || channel === '[]any') && rawRet.kind === 'tuple' && rawRet.elems.length === 2
            && rawRet.elems[1].kind === 'dict' && rawRet.elems[1].value.kind === 'any' ? rawRet.elems[0] : undefined;
        if (first && ['int', 'float', 'string', 'bool'].includes(unwrapNullable(first).kind)) {
            const valueType = isNullableType(first) ? 'any'
                : first.kind === 'float' && this.signatureFacts.integerReturn(m.name, m.rawReturnTypeName, 0) ? 'int64' : this.irTypeToGo(first);
            retGoType = this.q(`MapPair[${valueType}]`);
        } else if (hasWrapper && (!channel || channel === '[]any') && rawRet.kind === 'array' && rawRet.elem.kind === 'dict'
            && rawRet.elem.value.kind === 'any') {
            retGoType = '[]map[string]any';
        } else if (!channel && this.isWs && m.isAsync && own === m && rawRet.kind === 'any'
            && unsubscribeAck(own, name => this.ownSigs.get(name)?.retGoType ?? this.channelType(name))) {
            retGoType = 'bool';
        } else if (channel) {
            retGoType = this.q(channel);
        } else if (!m.isAsync && !this.pkgPrefix && m.name === 'getExceptionsByUrl') {
            retGoType = 'map[string]func(...any) error';
        } else if (Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, m.name)) {
            retGoType = this.q(GO_METHOD_RETURN_OVERRIDES[m.name]);
        } else if (!m.isAsync && rawRet.kind === 'struct' && GO_STRUCT_CONVS[rawRet.name]?.fromMap
            && ((m.name === `parse${rawRet.name}Row` && m.params[0]?.type.kind === 'array')
                || (rawRet.name === 'Ticker' && !this.isWs && (m.name === 'parseContractTicker' || m.name === 'parseTickerList')))) {
            retGoType = this.irTypeToGo(rawRet);
        } else {
            const resultType = (type: IRType, slot?: number) => !m.isAsync && type.kind === 'float'
                && this.signatureFacts.integerReturn(m.name, m.rawReturnTypeName, slot)
                ? 'int64' : this.irTypeToGo(type, { structAsMap: !m.isAsync });
            if (!m.isAsync && rawRet.kind === 'tuple') {
                tupleRetTypes = BASE_TUPLE_METHODS[m.name] ?? rawRet.elems.map(resultType);
                retGoType = `(${tupleRetTypes.join(', ')})`;
            } else {
                retGoType = resultType(rawRet);
            }
        }

        return {
            tsName: m.name,
            goName: m.isAsync ? `${capitalize(m.name)}Async` : capitalize(m.name),
            bodyGoName: m.isAsync ? `${lowerFirst(m.name)}Body` : '',
            isAsync: m.isAsync,
            isConcreteParams: helper,
            params,
            requiredCount,
            hasOptionalArgs,
            retGoType,
            tupleRetTypes,
        };
    }

    // Fixed string slots use the same empty-string absence convention as the ABI.
    bodyParamType(param: IRParam | undefined, type: string): string {
        if (type === 'string' && param?.type.kind === 'string' && !param.isOptional) return type;
        return param && this.signatureFacts.nullChecked(param) && isGoScalarPointer(`*${type}`) ? `*${type}` : type;
    }

    private planParamGoType(m: Pick<IRMethod, 'name' | 'isAsync' | 'params'>, p: IRParam, idx: number): string {
        // Override interface first-param types to match exchange_interface.go
        if (m.name === 'getCacheIndex') return idx === 0 ? 'map[string]any' : '[]any';
        if (m.name === 'handleDeltas') return idx === 0 ? this.q('IOrderBookSide') : '[]any';
        if (this.signatureFacts.runtimeTested(p)) return 'any';
        const payload = this.signatureFacts.payloadType(m.name, idx, p.type);
        if (payload) return payload;
        // Reflective AMM calls pass the required type and amount by value.
        // Optional prices and edit amounts remain nullable.
        if (this.isPrediction && !p.isOptional && !p.defaultValue && (m.name === 'fetchTradeQuote' || m.name === 'createAmmOrder')) {
            if (p.name === 'amount') return 'float64';
            if (m.name === 'createAmmOrder' && p.name === 'type') return 'string';
        }

        if (idx === 0) {
            if (this.isWs && m.name === 'stream') return 'string';
            if (m.name === 'parseTradingFees' && isNullableType(p.type)) return 'any';
            if (m.name === 'parseMarketLeverageTiers') return p.type.kind === 'array' ? '[]any' : 'any';
            if (p.rawTypeName === 'OrderRequest[]' || (p.type.kind === 'array' && /^(create|edit)OrdersRequest$/.test(m.name))) return '[]map[string]any';
            if (['parseMarginMode', 'parseOption', 'parseBorrowInterest', 'parseGreeks'].includes(m.name)) return 'map[string]any';
            if (['parseTrades', 'parseFundingRateHistory', 'parseDepositWithdrawFee'].includes(m.name)) return 'any';
            if (['parseDepositAddress', 'parseLeverage'].includes(m.name)) return 'map[string]any';
            if (['createOrders', 'createOrdersWs', 'createSpotOrders', 'createContractOrders', 'editOrders', 'cancelOrdersForSymbols'].includes(m.name)) return '[]map[string]any';
            if (['watchOHLCVForSymbols', 'unWatchOHLCVForSymbols'].includes(m.name)) return '[][]any';
            if (['watchTradesForSymbols', 'watchOrderBookForSymbols'].includes(m.name)) return '[]any';
            if (m.name === 'cancelAllOrdersAfter') return 'int64';
            if (m.name === 'ping') return this.q('ClientInterface');
            if (m.name === 'parseTrade' || m.name === 'parseOHLCV' || m.name === 'parseMarket' || m.name === 'parseCurrency' || m.name === 'parseOpenInterest' || m.name === 'parseConversion' || m.name === 'parseWsTrade') {
                return 'any';
            }
            if (m.name === 'parseOrder' || m.name === 'parseTicker' || m.name === 'parsePosition' || m.name === 'parseLedgerEntry' || m.name === 'parseTransfer' || m.name === 'parseTransaction' || m.name === 'parseFundingRate' || m.name === 'parseMarginModification' || m.name === 'parseADLRank') {
                return 'map[string]any';
            }
            if (m.name === 'setLeverage') {
                return 'int64';
            }
            if (m.name === 'setPositionMode') {
                return 'bool';
            }
        }
        // Market/Currency/Order/etc. parameters inside exchange methods are map[string]any in Go
        const baseType = p.type.kind === 'float' && this.signatureFacts.integerParam(m.name, p, idx)
            ? 'int64' : this.irTypeToGo(this.signatureFacts.inputType(p), { structAsMap: true });
        // Request builders are shared by REST and Pro. Order identity and
        // direction can be omitted by edits even when declared as strings;
        // the resolved declaration must give both tiers the same ABI.
        const orderInput = !m.isAsync && /^(?:create|edit|cancel).*OrderRequest$/.test(m.name)
            && m.params.some(arg => arg.name === 'symbol' && isNullableType(arg.type))
            && (p.name === 'id' ? !m.params.some(arg => arg.name === 'side' && !isNullableType(arg.type))
                : (p.rawTypeName === 'OrderType' || p.rawTypeName === 'OrderSide') && m.params.some(arg => arg.name === 'amount' && !arg.isOptional));
        if (isGoScalarPointer(`*${baseType}`) && (p.defaultValue?.kind === 'nullLit' || orderInput
            || ((p.isOptional || (!m.isAsync && (baseType !== 'string' || this.signatureFacts.hasCalls(m.name)))) && this.signatureFacts.nullChecked(p)))) return `*${baseType}`;
        return baseType;
    }
}

// ---------------------------------------------------------------------------
// Type Inference, Coercion, and Expression Emission (Part 1)
// ---------------------------------------------------------------------------

interface GoExprResult {
    code: string;
    goType: string;
    // Keep an indexed read available to the typed scalar readers. In particular
    // market fields may contain a pointer, a plain value or an absent entry.
    indexed?: { container: string; key: string; isDict?: boolean; isSlice?: boolean; indexKind?: 'intLit' | 'int64' };
    // Narrow a numeric producer directly, without parsing a boxed number.
    floatPtrCode?: string;
    intPtrCode?: string;
    sumType?: '*float64' | '*int64';
    // A native comma-ok or guarded collection read declared its own local.
    boundRead?: boolean;
    // Known dynamic element types for heterogeneous []any results.
    slotTypes?: string[];
    rawResponse?: string;
    orderBookCacheOwner?: string;
    // Last normalized operand of a logical chain, without re-emitting its effects.
    logicalTail?: string;
    // Alternate layout if a numeric conversion breaks a left-associative chain.
    compactCode?: string;
}

function isSimpleIdentOrField(code: string): boolean {
    return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(code);
}

// Select the typed pair only for string defaults. Options backed by numeric
// IDs or polymorphic settings still need the untyped first result.
function stringOptionMethod(ctx: GoEmitCtx, call: Extract<IRExpr, { kind: 'methodCall' }>): string | undefined {
    const second = call.method === 'handleOptionAndParams2';
    if (!second && call.method !== 'handleOptionAndParams') return;
    const fallback = call.args[second ? 4 : 3];
    if (fallback?.kind !== 'strLit' && !(fallback?.kind === 'varRef'
        && ['string', '*string'].includes(ctx.lookupVarType(fallback.name) ?? ''))) return;
    const method = second ? 'handleOptionStringAndParams2' : 'handleOptionStringAndParams';
    if (call.receiver.kind === 'thisRef' && !ctx.ownSigs.has(call.method) && !ctx.ownSigs.has(method)) return method;
}

function nullableBoolOption(call: Extract<IRExpr, { kind: 'methodCall' }>, locals?: GoLocals): boolean {
    const index = call.method === 'handleOptionBoolAndParams' ? 3 : call.method === 'handleOptionBoolAndParams2' ? 4 : -1;
    return index >= 0 && (!call.args[index] || call.args[index].kind === 'nullLit' || isNullableType(call.args[index].type) || !!locals?.checksFirstSlot(call));
}

function nullableIntegerOption(call: Extract<IRExpr, { kind: 'methodCall' }>, locals?: GoLocals): boolean {
    const index = call.method === 'handleOptionIntegerAndParams' ? 3 : call.method === 'handleOptionIntegerAndParams2' ? 4 : -1;
    if (index < 0) return false;
    const fallback = call.args[index];
    return !fallback || fallback.kind === 'nullLit' || isNullableType(fallback.type) || !!locals?.checksFirstSlot(call)
        || (call.type.kind === 'tuple' && isNullableType(call.type.elems[0]));
}

function stripOuterParens(code: string): string {
    let cur = code.trim();
    while (cur.startsWith('(') && cur.endsWith(')')) {
        let depth = 0;
        let inStr = false;
        let wrapsAll = true;
        for (let i = 0; i < cur.length; i++) {
            const ch = cur[i];
            if (inStr) {
                if (ch === '\\') {
                    i++;
                } else if (ch === '"') {
                    inStr = false;
                }
                continue;
            }
            if (ch === '"') {
                inStr = true;
                continue;
            }
            if (ch === '(') depth++;
            else if (ch === ')') depth--;
            if (depth === 0 && i < cur.length - 1) {
                wrapsAll = false;
                break;
            }
        }
        if (!wrapsAll) break;
        cur = cur.slice(1, -1).trim();
    }
    return cur;
}

function wrapParen(code: string): string {
    return `(${stripOuterParens(code)})`;
}

function formatGoBinOp(ctx: GoEmitCtx, op: string, prec: 4 | 5, left: string, right: string): string {
    // Mirror go/printer binaryExpr cutoff rule so emitted Go is gofmt-clean natively.
    let maxProblem = 0;
    const rTrim = right.trimStart();
    if (op === '/' && rTrim.startsWith('*')) {
        maxProblem = 5;
    } else if ((op === '+' && rTrim.startsWith('+')) || (op === '-' && rTrim.startsWith('-'))) {
        maxProblem = 4;
    } else if (op === '&' && (rTrim.startsWith('&') || rTrim.startsWith('^'))) {
        maxProblem = 5;
    }
    const cutoff = maxProblem > 0 ? maxProblem + 1 : (ctx.exprDepth <= 1 ? 6 : 4);
    return prec < cutoff ? `${left} ${op} ${right}` : `${left}${op}${right}`;
}

function formatGoNumericOp(ctx: GoEmitCtx, op: string, prec: 4 | 5, l: GoExprResult, r: GoExprResult, goType: string): GoExprResult {
    // The right operand determines whether an integer chain needs widening.
    // Keep both layouts until then: a * b * c versus float64(a*b) * c.
    // Never re-emit an operand: it may have hoisted statements.
    const left = l.goType === goType ? l.code : (l.compactCode ?? l.code);
    const lc = coerceGoExpr(ctx, left, l.goType, goType);
    const rc = coerceGoExpr(ctx, r.code, r.goType, goType);
    const code = formatGoBinOp(ctx, op, prec, lc, rc);
    if (goType === 'int64' && ctx.exprDepth === 1) {
        const compactCode = ctx.withExprDepth(2, () => formatGoBinOp(ctx, op, prec, l.compactCode ?? lc, rc));
        return { code, compactCode, goType };
    }
    return { code, goType };
}

function needsDeref(goType: string): boolean {
    return isGoScalarPointer(goType);
}

// Select a typed reader at the original lookup, not a second projection of
// its boxed result. The container and key expressions are each emitted once.
function coerceValue(ctx: GoEmitCtx, value: GoExprResult, dst: string): string {
    if (value.goType === 'any' && value.indexed) {
        const { container, key, isDict, isSlice, indexKind } = value.indexed;
        if (dst === 'string') return `*this.SafeString(${container}, ${key}, "")`;
        if (dst === '*string') return `this.SafeString(${container}, ${key})`;
        if (dst === 'bool') {
            if (isDict && !ctx.ownSigs.has('safeBool')) return `${container}[${key}] == true`;
            if (isSlice && indexKind && !ctx.ownSigs.has('safeBool')) {
                const bounds = indexKind === 'intLit' ? `${key} < len(${container})` : `${key} >= 0 && ${key} < int64(len(${container}))`;
                return `${bounds} && ${container}[${key}] == true`;
            }
            return `*this.SafeBool(${container}, ${key}, false)`;
        }
        if (dst === '*bool') {
            if (isDict && !ctx.ownSigs.has('safeBool')) {
                const flag = ctx.nextTmp('flag');
                ctx.hoist(`var ${flag} *bool`);
                ctx.hoist(`if v, ok := ${container}[${key}].(bool); ok {`);
                ctx.hoist(`\t${flag} = &v`);
                ctx.hoist('}');
                return flag;
            }
            if (isSlice && indexKind && !ctx.ownSigs.has('safeBool')) {
                const bounds = indexKind === 'intLit' ? `${key} < len(${container})` : `${key} >= 0 && ${key} < int64(len(${container}))`;
                const flag = ctx.nextTmp('flag');
                ctx.hoist(`var ${flag} *bool`);
                ctx.hoist(`if ${bounds} {`);
                ctx.hoist(`\tif v, ok := ${container}[${key}].(bool); ok {`);
                ctx.hoist(`\t\t${flag} = &v`);
                ctx.hoist('\t}');
                ctx.hoist('}');
                return flag;
            }
            return `this.SafeBool(${container}, ${key})`;
        }
        if (dst === '*int64') return `this.SafeInteger(${container}, ${key})`;
        if (dst === '*float64') return `this.SafeNumber(${container}, ${key})`;
    }
    return coerceGoExpr(ctx, value.code, value.goType, dst);
}

// Convert a Go expression from `srcType` to `dstType` cleanly.
function coerceGoExpr(ctx: GoEmitCtx, code: string, srcType: string, dstType: string): string {
    if (!dstType || dstType === 'any' || srcType === dstType) {
        return code;
    }
    if (code === 'nil') {
        if (isGoNillableType(dstType)) {
            return 'nil';
        }
        return goZeroValue(dstType);
    }
    const srcU = stripPkgPrefix(srcType);
    const dstU = stripPkgPrefix(dstType);
    if (srcU === 'string' && dstU === '[]byte') return `[]byte(${code})`;
    if (srcU === '[]byte' && dstU === 'string') return `string(${code})`;
    if (dstU === '[]any' && srcU === '[][]any') return `${ctx.pkgPrefix}AnyMatrixToList(${code})`;
    if (dstU === 'map[string]any' && srcU === 'map[string]PredictionOutcome') return `${ctx.pkgPrefix}PredictionOutcomeMapToMap(${code})`;
    if (srcU === dstU) {
        return code;
    }
    // Pointer -> value scalar
    if (isGoScalarPointer(srcType) && srcType.slice(1) === dstType) {
        return `*${wrapIfComplex(code)}`;
    }
    // Value scalar -> pointer scalar (hoist addressable temp if not addressable)
    if (isGoScalarPointer(dstType) && dstType.slice(1) === srcType) {
        if (/^[a-z_][A-Za-z0-9_]*$/.test(code) && code !== 'true' && code !== 'false' && code !== 'nil' && code !== 'iota') {
            return `&${code}`;
        }
        const tmp = ctx.nextTmp('ptr');
        ctx.hoist(`var ${tmp} ${srcType} = ${code}`);
        return `&${tmp}`;
    }
    // Numeric conversions: int64 <-> float64 <-> int and pointers
    if (srcType === 'int64' && dstType === 'float64') {
        return `float64(${code})`;
    }
    if (srcType === 'int' && dstType === 'int64') {
        return `int64(${code})`;
    }
    if (srcType === 'int' && dstType === 'float64') {
        return `float64(${code})`;
    }
    if (srcType === 'float64' && dstType === 'int64') {
        return `int64(${code})`;
    }
    if (srcType === 'int64' && dstType === 'int') {
        return `int(${code})`;
    }
    if (srcType === 'float64' && dstType === 'int') {
        return `int(${code})`;
    }
    if ((srcType === 'int' || srcType === 'int64' || srcType === 'float64') && (dstType === '*int64' || dstType === '*float64')) {
        const tmp = ctx.nextTmp(dstType === '*float64' ? 'f' : 'i');
        ctx.hoist(`${tmp} := ${dstType.slice(1)}(${code})`);
        return `&${tmp}`;
    }
    if (srcType === '*int64' && dstType === 'float64') {
        return `float64(*${wrapIfComplex(code)})`;
    }
    if (srcType === '*float64' && dstType === 'int64') {
        return `int64(*${wrapIfComplex(code)})`;
    }
    if ((srcType === '*int64' && dstType === '*float64') || (srcType === '*float64' && dstType === '*int64')) {
        const tmp = ctx.nextTmp(dstType === '*float64' ? 'fp' : 'ip');
        ctx.hoist(`var ${tmp} ${dstType}`);
        ctx.hoist(`if n := ${code}; n != nil {`);
        ctx.hoist(`\tv := ${dstType.slice(1)}(*n)`);
        ctx.hoist(`\t${tmp} = &v`);
        ctx.hoist(`}`);
        return tmp;
    }
    if (srcType === 'any' || srcType === '*string' || srcType === 'string') {
        // A missing nullable number must stay nil. ParseToInt has a sentinel
        // on failure, so reserve it for a required integer boundary.
        if (dstType === 'int64') return `this.ParseToInt(${code})`;
        if (dstType === '*int64') return coerceGoExpr(ctx, `this.ParseNumber(${code})`, '*float64', dstType);
        if (dstType === '*float64') return `this.ParseNumber(${code})`;
        if (dstType === 'float64') {
            // Both int64 and float64 boxes are legal. Only a required scalar
            // has a zero fallback; evaluate a potentially effectful box once.
            const tmp = ctx.nextTmp('f');
            ctx.hoist(`var ${tmp} float64`);
            ctx.hoist(`if n := this.ParseNumber(${code}); n != nil {`);
            ctx.hoist(`\t${tmp} = *n`);
            ctx.hoist('}');
            return tmp;
        }
    }
    // Struct <-> map[string]any conversions
    const p = ctx.pkgPrefix;
    if (dstU === 'map[string]any') {
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === srcU && conv.toMap) {
                return `${p}${conv.toMap}(${code})`;
            }
        }
    }
    if (srcU === 'map[string]any' || srcU === 'any') {
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === dstU) {
                if (conv.fromMap) {
                    return `${p}${conv.fromMap}(${code})`;
                }
                if (conv.newFn) {
                    return `${p}${conv.newFn}(${code})`;
                }
            }
        }
    }
    // OHLCV <-> []any
    if (dstU === 'OHLCV' && (srcU === '[]any' || srcU === 'any')) {
        if (srcU === '[]any') return `${p}OHLCVFromList(${code})`;
        return `${p}NewOHLCV(${code})`;
    }
    if (srcU === 'OHLCV' && dstU === '[]any') {
        return `${p}OHLCVToList(${code})`;
    }
    // Slice of structs <-> []any
    if (dstU === '[]map[string]any' && srcU.startsWith('[]')) {
        const row = GO_STRUCT_CONVS[srcU.slice(2)];
        if (row?.toMap) return `${p}StructSliceToMaps(${code}, ${p}${row.toMap})`;
    }
    if (dstU.startsWith('[]') && (srcU === '[]any' || srcU === 'any')) {
        const elemU = dstU.slice(2);
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === elemU && conv.listFromList) {
                // Struct list builders accept both caches and decoded rows.
                return `${p}${conv.listFromList}(${code})`;
            }
        }
    }
    // Native slice conversions use both len and range. Never evaluate an
    // expression that produced the slice twice (notably a method call).
    if (srcU === '[]string' && dstU === '[]any') return `${p}StringSliceToList(${code})`;
    if (dstU === '[]any' && ['[]int64', '[]float64'].includes(srcU) && !isSimpleIdentOrField(code)) {
        const source = ctx.nextTmp('items');
        ctx.hoist(`${source} := ${code}`);
        code = source;
    }
    if (srcU.startsWith('[]') && dstU === '[]any') {
        const elemU = srcU.slice(2);
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === elemU && conv.listToList) {
                return `${p}${conv.listToList}(${code})`;
            }
        }
        if (srcU === '[]map[string]any') {
            return `${p}MapSliceToList(${code})`;
        }
        // Generic slice -> []any
        if (srcU === '[]int64' || srcU === '[]float64') {
            const tmp = ctx.nextTmp('anySlice');
            ctx.hoist(`${tmp} := make([]any, len(${code}))`);
            ctx.hoist(`for i, v := range ${code} {`);
            ctx.hoist(`\t${tmp}[i] = v`);
            ctx.hoist(`}`);
            return tmp;
        }
    }
    // []any / any -> []map[string]any
    if (dstU === '[]map[string]any' && (srcU === '[]any' || srcU === 'any')) {
        return `${p}MapSliceFromList(${code})`;
    }
    // The channel contracts use dictionaries of structs. Base parsers return
    // dictionaries of raw rows, resolved by the corresponding runtime adapter.
    if (dstU.startsWith('map[string]') && (srcU === 'map[string]any' || srcU === 'any')) {
        const row = dstU.slice('map[string]'.length);
        if (['Ticker', 'FundingRate', 'OpenInterest', 'TradingFeeInterface', 'Leverage', 'MarginMode', 'IsolatedBorrowRate', 'LastPrice', 'DepositWithdrawFee', 'DepositAddress', 'CrossBorrowRate', 'Greeks', 'Option', 'OrderBook', 'PredictionTicker', 'PredictionOutcome', 'PredictionEvent'].includes(row)) {
            return `${p}${row}MapFromMap(${code})`;
        }
        if (row === 'map[string][]OHLCV') return `${p}OHLCVForSymbolsMapFromMap(${code})`;
    }

    // *sync.Map -> map[string]any
    if (srcType === '*sync.Map' && dstU === 'map[string]any') {
        return `${p}SafeMapToMap(${code})`;
    }
    // map[string]T -> map[string]any (e.g. map[string]Ticker -> map[string]any)
    if (dstU === 'map[string]any' && srcU.startsWith('map[string]')) {
        const row = srcU.slice('map[string]'.length);
        if (['Ticker', 'FundingRate', 'OpenInterest', 'TradingFeeInterface', 'Leverage', 'MarginMode', 'IsolatedBorrowRate', 'DepositWithdrawFee', 'DepositAddress', 'CrossBorrowRate', 'OrderBook', 'PredictionOutcome'].includes(row)) {
            return `${p}${row}MapToMap(${code})`;
        }
    }
    // The string-list adapter accepts native strings, JSON arrays and
    // optional string cells, without re-evaluating the producer.
    if ((srcU === '[]any' || srcU === 'any') && dstU === '[]string') return `${p}StringSliceFromList(${code})`;
    // From `any` to concrete type via type assertion
    if (srcType === 'any') {
        if (dstType === '*string') return `this.ForceString(${code})`;
        if (dstType === 'int') {
            return `int(this.ParseToInt(${code}))`;
        }
        if (dstType === 'bool') return `${code} == true`;
        if (dstType === '*bool') return `${p}SafeBoolPtr(${code})`;
        const tmp = ctx.nextTmp('v');
        ctx.hoist(`${tmp}, _ := ${code}.(${dstType})`);
        return tmp;
    }
    return code;
}

function wrapIfComplex(code: string): string {
    const inner = stripOuterParens(code);
    if (isSimpleIdentOrField(inner) || /^[A-Za-z_][A-Za-z0-9_.]*\([^()]*\)$/.test(inner)) {
        return inner;
    }
    return `(${inner})`;
}

// Some IR operands introduce extra Go syntax (a dereference or a nil guard).
// Read the existing Go binding so we can lay out its children before emission.
function hasScalarPointerBinding(ctx: GoEmitCtx, expr: IRExpr): boolean {
    if (expr.kind === 'varRef') {
        return isGoScalarPointer(ctx.lookupVarType(expr.name) ?? '');
    }
    if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef') {
        return isGoScalarPointer(ctx.ownSigs.get(expr.method)?.retGoType ?? BASE_METHOD_GO_RET[expr.method]);
    }
    return false;
}

function emitStringConcat(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'strConcat' }>, diagnostic = false): GoExprResult {
    const leftDepth = expr.left.kind === 'strConcat' ? ctx.exprDepth : ctx.exprDepth + 1;
    const l = ctx.withExprDepth(leftDepth, () => emitStringVal(ctx, expr.left, diagnostic));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.right, diagnostic));
    return { code: formatGoBinOp(ctx, '+', 4, l, r), goType: 'string' };
}

function emitStringVal(ctx: GoEmitCtx, expr: IRExpr, diagnostic = false): string {
    if (diagnostic && expr.kind === 'strConcat') return emitStringConcat(ctx, expr, true).code;
    let unwrapped: IRExpr = expr;
    while (unwrapped.kind === 'paren' || unwrapped.kind === 'cast') unwrapped = unwrapped.expr;
    if (unwrapped.kind === 'varRef') {
        const view = ctx.locals?.stringView(unwrapped);
        if (view) return `*${view}`;
    }
    // go/printer starts a fresh expression inside a pointer dereference.
    const r = hasScalarPointerBinding(ctx, expr) ? ctx.withExprDepth(1, () => emitExpr(ctx, expr)) : emitExpr(ctx, expr);
    if (r.goType === 'string') return r.code;
    if (r.goType === '*string') return `*${wrapIfComplex(r.code)}`;
    if (r.goType === 'int64') {
        ctx.imports.useStd('strconv');
        return `strconv.FormatInt(${r.code}, 10)`;
    }
    if (r.goType === 'int') {
        ctx.imports.useStd('strconv');
        return `strconv.Itoa(${r.code})`;
    }
    if (r.goType === 'float64') {
        ctx.imports.useStd('strconv');
        return `strconv.FormatFloat(${r.code}, 'f', -1, 64)`;
    }
    if (r.goType === '*int64') {
        ctx.imports.useStd('strconv');
        return `strconv.FormatInt(*${wrapIfComplex(r.code)}, 10)`;
    }
    if (r.goType === '*float64') {
        ctx.imports.useStd('strconv');
        return `strconv.FormatFloat(*${wrapIfComplex(r.code)}, 'f', -1, 64)`;
    }
    if (r.goType === 'any') {
        // An exception can be raised for a partially populated row. Use
        // the reader with an empty default for pointer or missing fields,
        // without adding a lookup helper on the normal subscription path.
        if (diagnostic && r.indexed) return coerceValue(ctx, r, 'string');
        const tmp = ctx.nextTmp('s');
        ctx.hoist(`${tmp}, _ := ${r.code}.(string)`);
        return tmp;
    }
    ctx.imports.useStd('fmt');
    return `fmt.Sprintf("%v", ${r.code})`;
}

function emitIntVal(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
    return coerceGoExpr(ctx, r.code, r.goType, 'int64');
}

function emitFloatVal(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
    return coerceGoExpr(ctx, r.code, r.goType, 'float64');
}

function emitBoolCond(ctx: GoEmitCtx, expr: IRExpr, nonNilLocal?: string): string {
    if (nonNilLocal) {
        if (expr.kind === 'paren') {
            const depth = expr.expr.kind === 'paren' ? ctx.exprDepth : Math.max(1, ctx.exprDepth - 1);
            return ctx.withExprDepth(depth, () => emitBoolCond(ctx, expr.expr, nonNilLocal));
        }
        if (expr.kind === 'compare') return emitCompare(ctx, expr, nonNilLocal).code;
        const test = expr.kind === 'truthy' ? expr.expr : expr;
        if (test.kind === 'varRef' && test.name === nonNilLocal && ctx.lookupVarType(test.name) === '*bool') {
            return `*${safeGoName(test.name)}`;
        }
    }
    if (expr.kind === 'logical' && expr.op === 'not') {
        const inner = emitBoolCond(ctx, expr.left);
        return `!(${stripOuterParens(inner)})`;
    }
    if (expr.kind === 'truthy') {
        return emitTruthiness(ctx, expr.expr);
    }
    return emitTruthiness(ctx, expr);
}

function emitTruthiness(ctx: GoEmitCtx, expr: IRExpr): string {
    const isBoolDictGet = expr.kind === 'dictGet' && unwrapNullable(expr.type).kind === 'bool';
    const isSafeBool = expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef'
        && /^safeBool[2N]?$/.test(expr.method) && !expr.isImplicitApi;
    const r = isBoolDictGet
        ? ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr))
        : emitExpr(ctx, expr, isSafeBool ? 'bool' : undefined);
    // SafeBool returns the boolean default on both a miss and a wrong-kind value.
    if (r.goType === '*bool' && expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef'
        && expr.method === 'safeBool' && !expr.isImplicitApi && !ctx.ownSigs.has(expr.method)
        && expr.args.length === 3 && expr.args[2].kind === 'boolLit') return `*${r.code}`;
    // Required or nullable boolean flags in a dictionary are stored as plain bool or nil.
    // A missing or nil field is false, not a dynamic truthiness conversion.
    if (unwrapNullable(expr.type).kind === 'bool' && r.goType === 'any' && r.indexed) {
        if (r.indexed.isDict && !ctx.ownSigs.has('safeBool')) {
            return `${r.indexed.container}[${r.indexed.key}] == true`;
        }
        if (r.indexed.isSlice && r.indexed.indexKind && !ctx.ownSigs.has('safeBool')) {
            const bounds = r.indexed.indexKind === 'intLit' ? `${r.indexed.key} < len(${r.indexed.container})` : `${r.indexed.key} >= 0 && ${r.indexed.key} < int64(len(${r.indexed.container}))`;
            return `${bounds} && ${r.indexed.container}[${r.indexed.key}] == true`;
        }
        return `*this.SafeBool(${r.indexed.container}, ${r.indexed.key}, false)`;
    }
    return truthyOfRendered(ctx, r.code, r.goType);
}

function truthyOfRendered(ctx: GoEmitCtx, code: string, goType: string): string {
    if (goType === 'bool') return code;
    if (goType === '*bool') {
        if (isSimpleIdentOrField(code)) {
            return `${code} != nil && *${code}`;
        }
        const tmp = ctx.nextTmp('b');
        ctx.hoist(`${tmp} := ${code}`);
        return `${tmp} != nil && *${tmp}`;
    }
    if (goType === 'string') return `${code} != ""`;
    if (goType === '*string') {
        if (isSimpleIdentOrField(code)) {
            return `${code} != nil && *${code} != ""`;
        }
        const tmp = ctx.nextTmp('s');
        ctx.hoist(`${tmp} := ${code}`);
        return `${tmp} != nil && *${tmp} != ""`;
    }
    if (goType === 'int64' || goType === 'int' || goType === 'float64') return `${code} != 0`;
    if (goType === '*int64' || goType === '*float64') {
        if (isSimpleIdentOrField(code)) {
            return `${code} != nil && *${code} != 0`;
        }
        const tmp = ctx.nextTmp('n');
        ctx.hoist(`${tmp} := ${code}`);
        return `${tmp} != nil && *${tmp} != 0`;
    }
    if (isGoNillableType(goType) && goType !== 'any') {
        return `${code} != nil`;
    }
    if (goType === 'any') {
        if (code === 'nil') return 'false';
        const value = ctx.nextTmp('value');
        const truth = ctx.nextTmp('truth');
        ctx.hoist(`${value} := ${code}`);
        ctx.hoist(`${truth} := ${value} != nil && ${value} != false && ${value} != "" && ${value} != int64(0) && ${value} != float64(0) && ${value} != 0`);
        for (const [type, condition] of [['bool', '*v'], ['string', '*v != ""'], ['int64', '*v != 0'], ['float64', '*v != 0']]) {
            ctx.hoist(`if v, ok := ${value}.(*${type}); ok {`);
            ctx.hoist(`\t${truth} = v != nil && ${condition}`);
            ctx.hoist('}');
        }
        return truth;
    }
    return `${code} != nil`;
}

// ---------------------------------------------------------------------------
// Expression Emission — Exhaustive Switch on IRExpr
// ---------------------------------------------------------------------------

function isSyncMapProp(expr: IRExpr): { prop: string; isTyped: boolean; valueGoType: string } | null {
    if (expr.kind === 'propGet' && expr.target.kind === 'thisRef') {
        if (GO_SYNC_MAP_FIELDS.has(expr.prop)) {
            return { prop: expr.prop, isTyped: false, valueGoType: 'any' };
        }
        if (Object.prototype.hasOwnProperty.call(GO_TYPED_SYNC_MAP_FIELDS, expr.prop)) {
            return { prop: expr.prop, isTyped: true, valueGoType: GO_TYPED_SYNC_MAP_FIELDS[expr.prop] };
        }
    }
    return null;
}

function subscriptionOwner(ctx: GoEmitCtx, expr: IRExpr): Extract<IRExpr, { kind: 'propGet' }> | undefined {
    const field = ctx.views.subscriptionTargets.get(expr) ?? expr;
    if (field.kind !== 'propGet' || field.prop !== 'subscriptions') return;
    if (field.target.kind === 'varRef') {
        return ctx.lookupVarType(field.target.name) === ctx.q('ClientInterface') ? field : undefined;
    }
    return (field.target.type.kind === 'class' && field.target.type.name === 'Client')
        || (field.target.type.kind === 'struct' && (field.target.type.name === 'default' || field.target.type.name === 'Client')) ? field : undefined;
}

function emitExpr(ctx: GoEmitCtx, expr: IRExpr, returnType?: string): GoExprResult {
    const base = ctx.baseExpr?.(expr, returnType);
    if (base) return base;
    const p = ctx.pkgPrefix;
    switch (expr.kind) {
    case 'strLit':
        return { code: escapeGoString(expr.value), goType: 'string' };
    case 'intLit':
        return { code: String(expr.value), goType: 'int64' };
    case 'floatLit': {
        const raw = expr.raw ?? String(expr.value);
        const lit = raw.includes('.') || raw.includes('e') || raw.includes('E') ? raw : `${raw}.0`;
        return { code: lit, goType: 'float64' };
    }
    case 'boolLit':
        return { code: expr.value ? 'true' : 'false', goType: 'bool' };
    case 'nullLit':
        if (ctx.dispatch?.constants.has(expr)) return { code: '0', goType: 'int' };
        return { code: 'nil', goType: 'any' };
    case 'arrayLit':
        return emitArrayLit(ctx, expr, returnType);
    case 'dictLit':
        return emitDictLit(ctx, expr, emitExpr, returnType === 'map[string]any');
    case 'varRef': {
        const alias = ctx.dispatch?.aliases.get(expr);
        if (alias) return { code: alias, goType: 'int' };
        if (expr.cryptoAlgo) {
            return { code: `${p}${capitalize(expr.cryptoAlgo)}`, goType: 'func() string' };
        }
        if (expr.isErrorClass) {
            return { code: `${p}${expr.name}`, goType: 'func(...any) error' };
        }
        if (expr.isClassOrConst) {
            if (expr.name === 'Precise') return { code: `${p}Precise`, goType: `*${p}PreciseStruct` };
            if (expr.name === 'TICK_SIZE' || expr.name === 'DECIMAL_PLACES' || expr.name === 'SIGNIFICANT_DIGITS' || expr.name === 'TRUNCATE' || expr.name === 'ROUND' || expr.name === 'ROUND_UP' || expr.name === 'ROUND_DOWN' || expr.name === 'NO_PADDING' || expr.name === 'PAD_WITH_ZERO') {
                return { code: `${p}${expr.name}`, goType: 'int' };
            }
            return { code: `${p}${expr.name}`, goType: 'any' };
        }
        const goName = safeGoName(expr.name);
        const scoped = ctx.lookupVarType(expr.name);
        const slice = ctx.locals?.sliceView(expr);
        if (slice) return { code: slice, goType: '[]any' };
        const projection = ctx.locals?.endpointViews.get(expr);
        if (projection) return { code: `${goName}.${projection === 'any' ? 'Raw' : 'Value'}`, goType: projection };
        if (scoped !== undefined) {
            return { code: goName, goType: scoped };
        }
        return { code: goName, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }
    case 'thisRef':
        return { code: 'this', goType: `*${ctx.className}` };
    case 'propGet': {
        if (expr.target.kind === 'thisRef') {
            if (expr.isMethodRef) {
                const id = ctx.dispatch?.constants.get(expr);
                if (id !== undefined) return { code: String(id), goType: 'int' };
                return { code: `this.${ctx.ownSigs.get(expr.prop)?.goName ?? capitalize(expr.prop)}`, goType: 'any' };
            }
            if (['symbols', 'codes', 'ids'].includes(expr.prop)) return { code: `this.${capitalize(expr.prop)}.Get()`, goType: '[]string' };
            if (GO_STRING_FIELDS.has(expr.prop)) return { code: `this.${capitalize(expr.prop)}`, goType: 'string' };
            if (expr.prop === 'last_http_response') return { code: 'this.Last_http_response', goType: '*string' };
            if (expr.prop === 'headers') return { code: 'this.Headers', goType: 'map[string]any' };
            if (expr.prop === 'clients') return { code: 'this.Clients', goType: ctx.q('map[string]*WSClient') };
            if (GO_WS_CACHE_FIELDS.has(expr.prop)) {
                return { code: `this.${capitalize(expr.prop)}`, goType: ctx.q('WsArrayCache') };
            }
            const syncInfo = isSyncMapProp(expr);
            if (syncInfo) {
                const field = capitalize(expr.prop);
                if (syncInfo.isTyped) {
                    return { code: `this.${field}.ToMap()`, goType: `map[string]${ctx.q(syncInfo.valueGoType)}` };
                }
                return { code: `this.${field}`, goType: '*sync.Map' };
            }
            if (expr.prop === 'urls') return { code: 'this.Urls', goType: 'map[string]any' };
            if (expr.prop === 'exceptions') return { code: 'this.Exceptions', goType: 'map[string]any' };
            if (expr.prop === 'timeframes') return { code: 'this.Timeframes', goType: 'map[string]any' };
            if (expr.prop === 'has') return { code: 'this.Has', goType: 'map[string]any' };
            if (expr.prop === 'precisionMode') return { code: 'this.PrecisionMode', goType: 'int' };
            if (expr.prop === 'newUpdates') return { code: 'this.NewUpdates', goType: 'bool' };
            if (expr.prop === 'rateLimit') return { code: 'this.RateLimit', goType: 'float64' };
            if (expr.prop === 'lastRestRequestTimestamp') return { code: 'this.LastRestRequestTimestamp', goType: 'int64' };
            const goField = capitalize(expr.prop);
            return { code: `this.${goField}`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
        }
        const tgt = emitExpr(ctx, expr.target);
        const tgtU = stripPkgPrefix(tgt.goType);
        // Client properties
        if (tgtU === 'ClientInterface') {
            if (expr.prop === 'url') return { code: `${tgt.code}.GetUrl()`, goType: 'string' };
            if (expr.prop === 'subscriptions') return { code: `${tgt.code}.SubscriptionsSnapshot()`, goType: 'map[string]any' };
            if (expr.prop === 'futures') return { code: `${tgt.code}.GetFutures()`, goType: `map[string]*${p}Future` };
            if (expr.prop === 'rejections') return { code: `${tgt.code}.GetRejections()`, goType: 'map[string]any' };
            if (expr.prop === 'lastPong') return { code: `${tgt.code}.GetLastPong()`, goType: '*int64' };
            if (expr.prop === 'keepAlive') return { code: `${tgt.code}.GetKeepAlive()`, goType: 'int64' };
            return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
        }
        // Precise properties
        if (tgtU === '*PreciseStruct') {
            if (expr.prop === 'decimals') return { code: `${tgt.code}.Decimals`, goType: 'int' };
            return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: 'any' };
        }
        if (tgtU === 'OrderBookInterface' && expr.prop === 'cache') {
            return { code: `${tgt.code}.GetCache()`, goType: '[]any', orderBookCacheOwner: tgt.code };
        }
        if (tgtU === 'WsArrayCache' && expr.prop === 'hashmap') {
            const index = ctx.nextTmp('bySymbol');
            const goType = 'map[string]map[string]any';
            const wrapper = ctx.views.cacheWrapper(ctx.locals?.cacheSource(expr.target), ctx.ownMethods);
            if (wrapper) {
                // BaseExchange can preseed a plain cache before the WS handler
                // installs its indexed wrapper. Both share the same backing map.
                const cache = expr.target.kind === 'varRef' ? tgt.code : ctx.nextTmp('cache');
                if (expr.target.kind !== 'varRef') ctx.hoist(`${cache} := ${tgt.code}`);
                const base = ctx.nextTmp('baseCache');
                ctx.hoist(`${base}, _ := ${cache}.(*${p}ArrayCache)`);
                ctx.hoist(`if indexed, _ := ${cache}.(*${p}${wrapper}); indexed != nil {`);
                ctx.hoist(`\t${base} = indexed.ArrayCache`);
                ctx.hoist('}');
                ctx.hoist(`var ${index} ${goType}`);
                ctx.hoist(`if ${base} != nil {`);
                ctx.hoist(`\t${index} = ${base}.Hashmap`);
                ctx.hoist('}');
            } else {
                ctx.hoist(`${index}, _ := this.SafeValue(${tgt.code}, "hashmap").(${goType})`);
            }
            return { code: index, goType };
        }
        if (tgtU === 'map[string]any') {
            return { code: `${tgt.code}[${escapeGoString(expr.prop)}]`, goType: 'any' };
        }
        return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }
    case 'propSet': {
        if (expr.target.kind === 'thisRef') {
            const syncInfo = isSyncMapProp({ kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.value.type });
            if (syncInfo) {
                const field = capitalize(expr.prop);
                // SafeMapReplace accepts the native map directly. Empty cache
                // initializers must remain non-nil, even on the first write.
                const rhs = expr.value;
                const baseCall = rhs.kind === 'methodCall' && rhs.receiver.kind === 'thisRef' && !rhs.isImplicitApi && !ctx.ownSigs.has(rhs.method);
                const empty = (rhs.kind === 'dictLit' && !rhs.entries.length)
                    || (baseCall && rhs.method === 'createSafeDictionary' && !rhs.args.length);
                const source = baseCall && rhs.method === 'mapToSafeMap' && rhs.args.length === 1 ? rhs.args[0] : rhs;
                const code = empty ? `map[string]${ctx.q(syncInfo.valueGoType)}{}` : emitExpr(ctx, source).code;
                return { code: syncInfo.isTyped ? `this.${field}.Replace(${code})` : `${p}SafeMapReplace(this.${field}, ${code})`, goType: '' };
            }
            const val = emitExpr(ctx, expr.value);
            if (expr.prop === 'token' || expr.prop === 'apiKey' || expr.prop === 'headers') {
                const type = expr.prop === 'headers' ? 'map[string]any' : 'string';
                return { code: `this.${capitalize(expr.prop)} = ${coerceGoExpr(ctx, val.code, val.goType, type)}`, goType: type };
            }
            if (GO_WS_CACHE_FIELDS.has(expr.prop)) {
                const dstT = ctx.q('WsArrayCache');
                return { code: `this.${capitalize(expr.prop)} = ${coerceGoExpr(ctx, val.code, val.goType, dstT)}`, goType: '' };
            }
            return { code: `this.${capitalize(expr.prop)} = ${val.code}`, goType: val.goType };
        }
        const tgt = emitExpr(ctx, expr.target);
        const tgtU = stripPkgPrefix(tgt.goType);
        // ClientInterface.subscriptions = ...
        if (tgtU === 'ClientInterface' && expr.prop === 'subscriptions') {
            if (expr.value.kind === 'methodCall' && expr.value.receiver.kind === 'thisRef' && expr.value.method === 'omit' && expr.value.args.length >= 2) {
                const keyRes = emitExpr(ctx, expr.value.args[1]);
                if (keyRes.goType.startsWith('[]')) {
                    ctx.hoist(`for _, subKey := range ${keyRes.code} {`);
                    ctx.hoist(`\t${tgt.code}.SubscriptionDel(subKey)`);
                    ctx.hoist(`}`);
                    return { code: '', goType: '' };
                }
                return { code: `${tgt.code}.SubscriptionDel(${keyRes.code})`, goType: '' };
            }
            const val = emitExpr(ctx, expr.value);
            const mapCode = val.goType.startsWith('map[') ? val.code : coerceGoExpr(ctx, val.code, val.goType, 'map[string]any');
            ctx.hoist(`for subK, subV := range ${mapCode} {`);
            ctx.hoist(`\t${tgt.code}.SubscriptionSet(subK, subV)`);
            ctx.hoist(`}`);
            return { code: '', goType: '' };
        }
        const val = emitExpr(ctx, expr.value);
        if (tgtU === 'ClientInterface' && expr.prop === 'lastPong') {
            return { code: `${tgt.code}.SetLastPong(${val.code})`, goType: '' };
        }
        if (tgtU === 'ClientInterface' && expr.prop === 'keepAlive') {
            return { code: `${tgt.code}.SetKeepAlive(${coerceGoExpr(ctx, val.code, val.goType, '*int64')})`, goType: '' };
        }
        if (tgtU === 'OrderBookInterface' && expr.prop === 'cache') {
            return { code: `${tgt.code}.SetCache(${val.code})`, goType: '' };
        }
        if (tgtU === '*PreciseStruct' && expr.prop === 'decimals') {
            return { code: `${tgt.code}.Decimals = ${coerceGoExpr(ctx, val.code, val.goType, 'int')}`, goType: 'int' };
        }
        if (tgtU === 'map[string]any') {
            return { code: `${tgt.code}[${escapeGoString(expr.prop)}] = ${val.code}`, goType: val.goType };
        }
        return { code: `${tgt.code}.${capitalize(expr.prop)} = ${val.code}`, goType: val.goType };
    }
    case 'strConcat':
        return emitStringConcat(ctx, expr);
    case 'numAdd':
        return emitNumAdd(ctx, expr.left, expr.right, expr.type);
    case 'strLen': {
        const s = emitStringVal(ctx, expr.target);
        return { code: `int64(len(${s}))`, goType: 'int64' };
    }
    case 'arrLen': {
        if (expr.target.kind === 'dictKeys' && expr.target.target.kind === 'varRef') {
            const target = expr.target.target;
            const type = ctx.lookupVarType(target.name);
            if (type === 'any' || type?.startsWith('map[string]')) return emitExpr(ctx, { ...expr, kind: 'dictLen', target });
        }
        const a = emitExpr(ctx, expr.target);
        const aU = stripPkgPrefix(a.goType);
        if (aU.startsWith('[]')) {
            return { code: `int64(len(${a.code}))`, goType: 'int64' };
        }
        if (aU === 'WsArrayCache' || aU === 'ArrayCacheInterface') {
            return { code: `int64(len(${a.code}.ToArray()))`, goType: 'int64' };
        }
        if (aU === 'IOrderBookSide') return { code: `int64(${a.code}.Len())`, goType: 'int64' };
        if (a.goType === 'any') {
            const tmp = ctx.nextTmp('arr');
            ctx.hoist(`${tmp}, _ := ${a.code}.([]any)`);
            return { code: `int64(len(${tmp}))`, goType: 'int64' };
        }
        return { code: `int64(len(${a.code}))`, goType: 'int64' };
    }
    case 'dictLen': {
        const syncInfo = isSyncMapProp(expr.target);
        if (syncInfo) {
            const field = capitalize(syncInfo.prop);
            if (syncInfo.isTyped) {
                return { code: `int64(this.${field}.Len())`, goType: 'int64' };
            }
            return { code: `int64(${p}SafeMapLen(this.${field}))`, goType: 'int64' };
        }
        const d = emitExpr(ctx, expr.target);
        if (d.goType === '*sync.Map') {
            return { code: `int64(${p}SafeMapLen(${d.code}))`, goType: 'int64' };
        }
        if (d.goType === 'any') {
            const tmp = ctx.nextTmp('m');
            ctx.hoist(`${tmp}, _ := ${d.code}.(map[string]any)`);
            return { code: `int64(len(${tmp}))`, goType: 'int64' };
        }
        return { code: `int64(len(${d.code}))`, goType: 'int64' };
    }
    case 'bytesLen': {
        const b = emitExpr(ctx, expr.target);
        const bCode = b.goType === '[]byte' ? b.code : coerceGoExpr(ctx, b.code, b.goType, '[]byte');
        return { code: `int64(len(${bCode}))`, goType: 'int64' };
    }
    case 'strSlice':
        return emitSliceOp(ctx, expr.target, expr.start, expr.end, 'string');
    case 'arrSlice':
        return emitSliceOp(ctx, expr.target, expr.start, expr.end, 'array');
    case 'bytesSlice':
        return emitSliceOp(ctx, expr.target, expr.start, expr.end, 'bytes');
    case 'dictGet':
        return emitDictGet(ctx, expr, ctx.views.urlStrings.has(expr) ? '*string' : returnType);
    case 'arrGet': {
        // A constant projection of a multi-result call is a destructuring,
        // not an index into a newly boxed slice. Retain the Go slot type.
        const index = expr.index.kind === 'intLit' ? expr.index.value : undefined;
        const result = ctx.withExprDepth(1, () => index === undefined ? emitExpr(ctx, expr.target) : ctx.unpackCall(expr.target));
        if (index !== undefined && result.goType.startsWith('tuple:')) {
            const types = result.goType.slice('tuple:'.length).split(',');
            if (types[index]) {
                const slot = ctx.nextTmp('slot');
                ctx.hoist(`${types.map((_, i) => i === index ? slot : '_').join(', ')} := ${result.code}`);
                return { code: slot, goType: types[index] };
            }
        }
        const arr = ctx.packTuple(result);
        const pair = mapPairSlots(arr.goType);
        if (pair && expr.index.kind === 'intLit' && (expr.index.value === 0 || expr.index.value === 1)) {
            return { code: `${arr.code}.${expr.index.value === 0 ? 'V' : 'P'}`, goType: pair[expr.index.value] };
        }
        const idx = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.index));
        const arrU = stripPkgPrefix(arr.goType);
        if (arrU === 'WsArrayCache' || arrU === 'ArrayCacheInterface') {
            return { code: `${arr.code}.ToArray()[${idx}]`, goType: 'any' };
        }
        if (arrU === 'IOrderBookSide') return { code: `${arr.code}.GetData()[${idx}]`, goType: '[]any' };
        const sliceIdxKind = expr.index.kind === 'intLit' && expr.index.value >= 0 ? 'intLit'
            : expr.index.kind === 'varRef' && ['int', 'int64'].includes(ctx.lookupVarType(expr.index.name) ?? '') && isSimpleIdentOrField(idx) ? 'int64'
            : undefined;
        if (arrU.startsWith('[]')) {
            const elemType = arr.goType.slice(2);
            const isSlice = elemType === 'any' && !!sliceIdxKind && isSimpleIdentOrField(arr.code);
            return { code: `${arr.code}[${idx}]`, goType: elemType, indexed: { container: arr.code, key: idx, isSlice, indexKind: sliceIdxKind } };
        }
        const tmp = ctx.nextTmp('arr');
        ctx.hoist(`${tmp}, _ := ${arr.code}.([]any)`);
        return { code: `${tmp}[${idx}]`, goType: 'any', indexed: { container: tmp, key: idx, isSlice: !!sliceIdxKind, indexKind: sliceIdxKind } };
    }
    case 'strGet': {
        const s = ctx.withExprDepth(1, () => emitStringVal(ctx, expr.target));
        const idx = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.index));
        const target = s.startsWith('*') ? `(${s})` : s;
        return { code: `string(${target}[${idx}])`, goType: 'string' };
    }
    case 'dictSet':
        return emitDictSet(ctx, expr);
    case 'arrSet': {
        const arr = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
        const idx = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.index));
        const val = emitExpr(ctx, expr.value);
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const coerced = coerceGoExpr(ctx, val.code, val.goType, elemType);
        return { code: `${arr.code}[${idx}] = ${coerced}`, goType: elemType };
    }
    case 'strIncludes': {
        ctx.imports.useStd('strings');
        const [s, q] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.search)]);
        return { code: `strings.Contains(${s}, ${q})`, goType: 'bool' };
    }
    case 'arrIncludes': {
        ctx.imports.useStd('slices');
        const [arr, item] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitExpr(ctx, expr.target), emitExpr(ctx, expr.item)]);
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const arrCode = arr.goType.startsWith('[]') ? arr.code : coerceGoExpr(ctx, arr.code, arr.goType, '[]any');
        const itemCode = coerceGoExpr(ctx, item.code, item.goType, elemType);
        return { code: `slices.Contains(${arrCode}, ${itemCode})`, goType: 'bool' };
    }
    case 'dictHasKey':
        return emitDictHasKey(ctx, expr);
    case 'strIndexOf': {
        ctx.imports.useStd('strings');
        const [s, q] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.search)]);
        return { code: `int64(strings.Index(${s}, ${q}))`, goType: 'int64' };
    }
    case 'arrIndexOf': {
        ctx.imports.useStd('slices');
        const [arr, item] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitExpr(ctx, expr.target), emitExpr(ctx, expr.item)]);
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const arrCode = arr.goType.startsWith('[]') ? arr.code : coerceGoExpr(ctx, arr.code, arr.goType, '[]any');
        const itemCode = coerceGoExpr(ctx, item.code, item.goType, elemType);
        return { code: `int64(slices.Index(${arrCode}, ${itemCode}))`, goType: 'int64' };
    }
    case 'strSplit': {
        ctx.imports.useStd('strings');
        const [s, sep] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.sep)]);
        return { code: `strings.Split(${s}, ${sep})`, goType: '[]string' };
    }
    case 'arrJoin': {
        if (ctx.locals?.stringJoins.has(expr)) {
            const list = emitExpr(ctx, expr.target);
            const sep = emitStringVal(ctx, expr.sep);
            const text = ctx.nextTmp('joined');
            const delimiter = ctx.nextTmp('separator');
            ctx.hoist(`var ${text}, ${delimiter} string`);
            ctx.hoist(`for i := range ${list.code} {`);
            ctx.hoist(`\tif part, ok := this.SafeValue(${list.code}, i).(string); ok {`);
            ctx.hoist(`\t\t${text} += ${delimiter} + part`);
            ctx.hoist(`\t\t${delimiter} = ${sep}`);
            ctx.hoist('\t}');
            ctx.hoist('}');
            return { code: text, goType: 'string' };
        }
        ctx.imports.useStd('strings');
        const arr = emitExpr(ctx, expr.target);
        const sep = emitStringVal(ctx, expr.sep);
        if (arr.goType === '[]string') {
            return { code: `strings.Join(${arr.code}, ${sep})`, goType: 'string' };
        }
        const tmp = ctx.nextTmp('parts');
        const srcArr = arr.goType.startsWith('[]') ? arr.code : coerceGoExpr(ctx, arr.code, arr.goType, '[]any');
        ctx.hoist(`${tmp} := make([]string, len(${srcArr}))`);
        ctx.hoist(`for i, v := range ${srcArr} {`);
        ctx.hoist(`\tif sp, ok := v.(*string); ok && sp != nil {`);
        ctx.hoist(`\t\t${tmp}[i] = *sp`);
        ctx.hoist(`\t} else if s, ok := v.(string); ok {`);
        ctx.hoist(`\t\t${tmp}[i] = s`);
        ctx.hoist(`\t} else if v != nil {`);
        ctx.imports.useStd('fmt');
        ctx.hoist(`\t\t${tmp}[i] = fmt.Sprintf("%v", v)`);
        ctx.hoist(`\t}`);
        ctx.hoist(`}`);
        return { code: `strings.Join(${tmp}, ${sep})`, goType: 'string' };
    }
    case 'strReplace': {
        ctx.imports.useStd('strings');
        const [s, oldS, newS] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.search), emitStringVal(ctx, expr.replacement)]);
        return { code: `strings.Replace(${s}, ${oldS}, ${newS}, 1)`, goType: 'string' };
    }
    case 'strReplaceAll': {
        ctx.imports.useStd('strings');
        const [s, oldS, newS] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.search), emitStringVal(ctx, expr.replacement)]);
        return { code: `strings.ReplaceAll(${s}, ${oldS}, ${newS})`, goType: 'string' };
    }
    case 'strTrim': {
        ctx.imports.useStd('strings');
        const s = emitStringVal(ctx, expr.target);
        return { code: `strings.TrimSpace(${s})`, goType: 'string' };
    }
    case 'strToLower': {
        ctx.imports.useStd('strings');
        const s = emitStringVal(ctx, expr.target);
        return { code: `strings.ToLower(${s})`, goType: 'string' };
    }
    case 'strToUpper': {
        ctx.imports.useStd('strings');
        const s = emitStringVal(ctx, expr.target);
        return { code: `strings.ToUpper(${s})`, goType: 'string' };
    }
    case 'strStartsWith': {
        ctx.imports.useStd('strings');
        const [s, pre] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.prefix)]);
        return { code: `strings.HasPrefix(${s}, ${pre})`, goType: 'bool' };
    }
    case 'strEndsWith': {
        ctx.imports.useStd('strings');
        const [s, suf] = ctx.withExprDepth(ctx.exprDepth + 1, () => [emitStringVal(ctx, expr.target), emitStringVal(ctx, expr.suffix)]);
        return { code: `strings.HasSuffix(${s}, ${suf})`, goType: 'bool' };
    }
    case 'strPadStart': {
        ctx.imports.useStd('strings');
        const s = ctx.withExprDepth(1, () => emitStringVal(ctx, expr.target));
        const n = ctx.withExprDepth(2, () => emitIntVal(ctx, expr.length));
        const ch = ctx.withExprDepth(3, () => emitStringVal(ctx, expr.padChar));
        const tmp = ctx.nextTmp('padded');
        ctx.hoist(`${tmp} := ${s}`);
        ctx.hoist(`if int64(len(${tmp})) < ${n} {`);
        ctx.hoist(`\t${tmp} = strings.Repeat(${ch}, int(${n}-int64(len(${tmp})))) + ${tmp}`);
        ctx.hoist(`}`);
        return { code: tmp, goType: 'string' };
    }
    case 'strPadEnd': {
        ctx.imports.useStd('strings');
        const s = ctx.withExprDepth(1, () => emitStringVal(ctx, expr.target));
        const n = ctx.withExprDepth(2, () => emitIntVal(ctx, expr.length));
        const ch = ctx.withExprDepth(3, () => emitStringVal(ctx, expr.padChar));
        const tmp = ctx.nextTmp('padded');
        ctx.hoist(`${tmp} := ${s}`);
        ctx.hoist(`if int64(len(${tmp})) < ${n} {`);
        ctx.hoist(`\t${tmp} = ${tmp} + strings.Repeat(${ch}, int(${n}-int64(len(${tmp}))))`);
        ctx.hoist(`}`);
        return { code: tmp, goType: 'string' };
    }
    case 'toString': {
        const t = emitExpr(ctx, expr.target);
        if (expr.radix) {
            ctx.imports.useStd('strconv');
            const rad = emitIntVal(ctx, expr.radix);
            const iv = t.goType === 'int64' ? t.code : coerceGoExpr(ctx, t.code, t.goType, 'int64');
            return { code: `strconv.FormatInt(${iv}, int(${rad}))`, goType: 'string' };
        }
        if (t.goType === 'string') return t;
        if (t.goType === '*string') return { code: `*${wrapIfComplex(t.code)}`, goType: 'string' };
        if (t.goType === 'int64') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.FormatInt(${t.code}, 10)`, goType: 'string' };
        }
        if (t.goType === 'int') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.Itoa(${t.code})`, goType: 'string' };
        }
        if (t.goType === 'float64') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.FormatFloat(${t.code}, 'f', -1, 64)`, goType: 'string' };
        }
        if (t.goType === 'bool') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.FormatBool(${t.code})`, goType: 'string' };
        }
        if (t.goType === '*int64') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.FormatInt(*${wrapIfComplex(t.code)}, 10)`, goType: 'string' };
        }
        if (t.goType === '*float64') {
            ctx.imports.useStd('strconv');
            return { code: `strconv.FormatFloat(*${wrapIfComplex(t.code)}, 'f', -1, 64)`, goType: 'string' };
        }
        if (stripPkgPrefix(t.goType) === '*PreciseStruct') {
            return { code: `${t.code}.String()`, goType: 'string' };
        }
        ctx.imports.useStd('fmt');
        return { code: `fmt.Sprintf("%v", ${t.code})`, goType: 'string' };
    }
    case 'arrPush': {
        const task = ctx.promisePushes.get(expr);
        if (task) {
            const target = task.optional ? task.code : `var ${task.code} ${task.goType}`;
            return { code: `${target} = ${emitExpr(ctx, expr.item).code}`, goType: '' };
        }
        const arr = emitExpr(ctx, expr.target);
        if (arr.orderBookCacheOwner) {
            const item = emitExpr(ctx, expr.item);
            return { code: `${arr.orderBookCacheOwner}.AppendCache(${coerceGoExpr(ctx, item.code, item.goType, 'map[string]any')})`, goType: '' };
        }
        const arrU = stripPkgPrefix(arr.goType);
        if (arrU === 'WsArrayCache' || arrU === 'ArrayCacheInterface') {
            const item = emitExpr(ctx, expr.item);
            return { code: `${arr.code}.Append(${item.code})`, goType: '' };
        }
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const isSafeBoolItem = elemType === 'any' && expr.item.kind === 'methodCall'
            && expr.item.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(expr.item.method);
        const item = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.item, isSafeBoolItem ? 'any' : undefined));
        // Base candle parsers feed numeric-index sorting and since/limit
        // filtering: the list must contain rows, not boxed OHLCV structs.
        const itemCode = elemType === 'any'
            ? ctx.baseExpr && item.goType === 'OHLCV' ? coerceValue(ctx, item, '[]any')
                : item.goType === '*bool' ? unwrapBoolPtrForAny(ctx, item, expr.item) : unwrapStructOrSliceForAny(ctx, item)
            : coerceValue(ctx, item, elemType);
        if (arr.goType === 'any' && expr.target.kind === 'dictGet') {
            const list = ctx.nextTmp('rows');
            ctx.hoist(`${list}, _ := ${arr.code}.([]any)`);
            return { code: `${arr.code} = append(${list}, ${itemCode})`, goType: '' };
        }
        return { code: `${arr.code} = append(${arr.code}, ${itemCode})`, goType: arr.goType };
    }
    case 'arrPop': {
        const arr = emitExpr(ctx, expr.target);
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const tmp = ctx.nextTmp('popped');
        ctx.hoist(`${tmp} := ${arr.code}[len(${arr.code})-1]`);
        ctx.hoist(`${arr.code} = ${arr.code}[:len(${arr.code})-1]`);
        return { code: tmp, goType: elemType };
    }
    case 'arrShift': {
        const arr = emitExpr(ctx, expr.target);
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const tmp = ctx.nextTmp('shifted');
        ctx.hoist(`${tmp} := ${arr.code}[0]`);
        ctx.hoist(`${arr.code} = ${arr.code}[1:]`);
        return { code: tmp, goType: elemType };
    }
    case 'arrReverse': {
        ctx.imports.useStd('slices');
        const arr = emitExpr(ctx, expr.target);
        ctx.hoist(`slices.Reverse(${arr.code})`);
        return arr;
    }
    case 'arrConcat': {
        const a = emitExpr(ctx, expr.target);
        const b = emitExpr(ctx, expr.other);
        const aType = a.goType.startsWith('[]') ? a.goType : '[]any';
        const aCode = a.goType.startsWith('[]') ? a.code : coerceGoExpr(ctx, a.code, a.goType, '[]any');
        const bCode = coerceGoExpr(ctx, b.code, b.goType, aType);
        const tmp = ctx.nextTmp('cat');
        ctx.hoist(`${tmp} := append(${aType}(nil), ${aCode}...)`);
        ctx.hoist(`${tmp} = append(${tmp}, ${bCode}...)`);
        return { code: tmp, goType: aType };
    }
    case 'dictKeys':
        return emitDictKeysOrValues(ctx, expr.target, 'keys');
    case 'dictValues':
        return emitDictKeysOrValues(ctx, expr.target, 'values');
    case 'dictDelete':
        return emitDictDelete(ctx, expr);
    case 'jsonParse': {
        // ParseJson accepts boxed and nullable inputs and preserves integral
        // JSON numbers instead of rounding them through float64.
        const input = emitExpr(ctx, expr.arg);
        return { code: `this.ParseJson(${input.code})`, goType: 'any' };
    }
    case 'jsonStringify': {
        const a = emitExpr(ctx, expr.arg);
        return { code: `this.Json(${a.code})`, goType: 'string' };
    }
    case 'promiseAll':
        return emitPromiseAll(ctx, expr);
    case 'mathUnary':
        return emitMathUnary(ctx, expr);
    case 'mathBinary':
        return emitMathBinary(ctx, expr);
    case 'parseInt': {
        // A complete decimal literal needs neither a runtime parser nor an
        // ignored error. Leave prefixes, non-decimal bases and overflow alone.
        if (expr.arg.kind === 'strLit' && (!expr.radix || (expr.radix.kind === 'intLit' && expr.radix.value === 10))
            && /^[+-]?\d+$/.test(expr.arg.value) && Number.isSafeInteger(Number(expr.arg.value))) {
            return { code: `int64(${Number(expr.arg.value)})`, goType: 'int64' };
        }
        ctx.imports.useStd('strconv');
        // A TS `as string` cannot make a missing reader result present. Match
        // ParseToInt's failure sentinel, without sending a valid ID via float.
        ctx.imports.useStd('math');
        const input = emitExpr(ctx, expr.arg);
        const optional = input.goType === '*string';
        const s = optional ? '*text' : coerceValue(ctx, input, 'string');
        const rad = expr.radix ? `int(${emitIntVal(ctx, expr.radix)})` : '10';
        const tmp = ctx.nextTmp('iv');
        ctx.hoist(`var ${tmp} int64 = math.MinInt64`);
        const indent = optional ? '\t' : '';
        if (optional) ctx.hoist(`if text := ${input.code}; text != nil {`);
        ctx.hoist(`${indent}if n, err := strconv.ParseInt(${s}, ${rad}, 64); err == nil {`);
        ctx.hoist(`${indent}\t${tmp} = n`);
        ctx.hoist(`${indent}}`);
        if (optional) ctx.hoist('}');
        return { code: tmp, goType: 'int64' };
    }
    case 'parseFloat': {
        ctx.imports.useStd('strconv');
        const s = emitStringVal(ctx, expr.arg);
        const tmp = ctx.nextTmp('fv');
        ctx.hoist(`${tmp}, _ := strconv.ParseFloat(${s}, 64)`);
        return { code: tmp, goType: 'float64' };
    }
    case 'dateNow': {
        ctx.imports.useStd('time');
        return { code: 'time.Now().UnixMilli()', goType: 'int64' };
    }
    case 'numberIsInteger': {
        ctx.imports.useStd('math');
        const f = emitFloatVal(ctx, expr.arg);
        return { code: `math.Trunc(${f}) == ${f}`, goType: 'bool' };
    }
    case 'typeCheck':
        return emitTypeCheck(ctx, expr);
    case 'compare':
        return emitCompare(ctx, expr);
    case 'arith':
        return emitArith(ctx, expr);
    case 'update': {
        const op = expr.op === 'inc' ? '++' : '--';
        const target = emitExpr(ctx, expr.operand);
        return { code: `${target.code}${op}`, goType: target.goType };
    }
    case 'logical':
        return emitLogical(ctx, expr);
    case 'truthy':
        return { code: emitTruthiness(ctx, expr.expr), goType: 'bool' };
    case 'nullishCoalesce': {
        const l = emitExpr(ctx, expr.left);
        const r = emitExpr(ctx, expr.right);
        const resType = l.goType !== 'any' && !isGoScalarPointer(l.goType) ? l.goType : r.goType;
        const tmp = ctx.nextTmp('nc');
        ctx.hoist(`var ${tmp} ${resType}`);
        if (isGoNillableType(l.goType)) {
            ctx.hoist(`if ${l.code} != nil {`);
            ctx.hoist(`\t${tmp} = ${coerceGoExpr(ctx, l.code, l.goType, resType)}`);
            ctx.hoist(`} else {`);
            ctx.hoist(`\t${tmp} = ${coerceGoExpr(ctx, r.code, r.goType, resType)}`);
            ctx.hoist(`}`);
        } else {
            ctx.hoist(`${tmp} = ${coerceGoExpr(ctx, l.code, l.goType, resType)}`);
        }
        return { code: tmp, goType: resType };
    }
    case 'methodCall': {
        if (expr.method === 'safeString' && expr.args[0]?.kind === 'methodCall' && !ctx.ownMethods.has('safeString') && !ctx.ownMethods.has('safeDict')) {
            const path = inlineUrlString(expr);
            if (path) return emitUrlRead(ctx, expr, path);
        }
        return emitMethodCall(ctx, expr, returnType);
    }
    case 'superCall':
        return emitSuperCall(ctx, expr);
    case 'staticCall':
        return emitStaticCall(ctx, expr);
    case 'funcCall':
        return emitFuncCall(ctx, expr);
    case 'dynamicCall':
        return emitDynamicCall(ctx, expr);
    case 'newExpr':
        return emitNewExpr(ctx, expr);
    case 'awaitExpr':
        return emitAwaitExpr(ctx, expr, returnType);
    case 'ternary':
        return emitTernary(ctx, expr);
    case 'cast': {
        if (ctx.locals?.shapeValue(expr)) return emitExpr(ctx, expr.expr);
        if (expr.targetType.kind === 'dict' && isUrlsApi(expr.expr)) return { code: 'this.UrlsApi', goType: 'map[string]any' };
        const inner = emitExpr(ctx, expr.expr);
        const targetGo = ctx.irTypeToGo(expr.targetType, { structAsMap: true });
        // A TS assertion at the return boundary does not require the local
        // dictionary view. Keep the original struct (or slice of structs)
        // when it already has exactly the declared Go result type.
        if (inner.goType === returnType && (targetGo === 'map[string]any' || targetGo === '[]any')) {
            const row = stripPkgPrefix(inner.goType);
            if (targetGo === 'map[string]any' && GO_STRUCT_CONVS[row]?.toMap) return inner;
            if (targetGo === '[]any' && row.startsWith('[]') && GO_STRUCT_CONVS[row.slice(2)]?.listToList) return inner;
        }
        if (!targetGo || targetGo === 'any' || targetGo === inner.goType) {
            return inner;
        }
        // Preserve nullable scalar pointers through TS narrowing casts (e.g. `status as string` in SafeString)
        // so nil values do not panic when passed to any-typed helpers; value sites still deref via coerceGoExpr.
        if (isGoScalarPointer(inner.goType) && inner.goType.slice(1) === targetGo) {
            return inner;
        }
        return { code: coerceValue(ctx, inner, targetGo), goType: targetGo };
    }
    case 'paren': {
        const innerDepth = expr.expr.kind === 'paren' ? ctx.exprDepth : Math.max(1, ctx.exprDepth - 1);
        const inner = ctx.withExprDepth(innerDepth, () => emitExpr(ctx, expr.expr));
        return { ...inner, code: wrapParen(inner.code) };
    }
    case 'lambda':
        return emitLambda(ctx, expr);
    default:
        return assertNever(expr, 'emitExpr');
    }
}

// ---------------------------------------------------------------------------
// Expression Helpers: Literals, Dicts, Slices, Numbers
// ---------------------------------------------------------------------------

function emitArrayLit(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'arrayLit' }>, expected?: string): GoExprResult {
    const tasks = ctx.promiseSlices.get(expr);
    if (tasks) {
        const channels = ctx.withExprDepth(1, () => expr.elements.map(el => emitExpr(ctx, el.expr).code));
        return { code: `${tasks}{${channels.join(', ')}}`, goType: tasks };
    }
    const elemGoType = expr.type.kind === 'array' ? ctx.irTypeToGo(expr.type.elem, { structAsMap: true }) : 'any';
    if (expr.elements.length === 0) {
        const goType = expected?.startsWith('[]') ? expected : '[]any';
        return { code: `${goType}{}`, goType };
    }
    const hasSpread = expr.elements.some((el) => el.spread);
    if (hasSpread) {
        const tmp = ctx.nextTmp('arr');
        ctx.hoist(`${tmp} := []any{}`);
        for (const el of expr.elements) {
            const isSafeBoolEl = !el.spread && el.expr.kind === 'methodCall' && el.expr.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(el.expr.method);
            const r = emitExpr(ctx, el.expr, isSafeBoolEl ? 'any' : undefined);
            if (el.spread) {
                const spreadCode = coerceGoExpr(ctx, r.code, r.goType, '[]any');
                ctx.hoist(`${tmp} = append(${tmp}, ${spreadCode}...)`);
            } else {
                ctx.hoist(`${tmp} = append(${tmp}, ${r.goType === '*bool' ? unwrapBoolPtrForAny(ctx, r, el.expr) : unwrapStructOrSliceForAny(ctx, r)})`);
            }
        }
        return { code: tmp, goType: '[]any' };
    }
    const single = expr.elements.length === 1 && expr.elements[0].expr;
    if (expected === '[]string' && single && single.kind === 'dictGet' && single.target.kind === 'varRef'
        && single.key.kind === 'strLit' && single.key.value === 'symbol' && single.target.type.kind === 'struct'
        && single.target.type.name === 'MarketInterface' && ctx.lookupVarType(single.target.name) === 'map[string]any') {
        const values = ctx.nextTmp('symbols');
        ctx.hoist(`${values} := []string{}`);
        ctx.hoist(`if symbol := this.SafeString(${safeGoName(single.target.name)}, "symbol"); symbol != nil {`);
        ctx.hoist(`\t${values} = append(${values}, *symbol)`);
        ctx.hoist('}');
        return { code: values, goType: expected };
    }
    // Describe matrices are read as JSON rows, including all-integer rows.
    const pair = expected && mapPairSlots(expected);
    const rendered = ctx.withExprDepth(1, () => expr.elements.map((el) => emitExpr(ctx, el.expr,
        ctx.isDescribe && el.expr.kind === 'arrayLit' ? '[]any'
        : !pair && (!expected || expected === '[]any') && el.expr.kind === 'methodCall'
            && el.expr.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(el.expr.method) ? 'any'
        : undefined)));
    if (pair && rendered.length === 2) {
        const [value, params] = rendered;
        const bag = coerceGoExpr(ctx, params.code, params.goType, pair[1]);
        if (pair[0] === 'any' && isGoScalarPointer(value.goType)) {
            // A typed nil in an interface would compare unequal to nil. Keep
            // an absent option absent and a present false or zero intact.
            const result = ctx.nextTmp('pair');
            ctx.hoist(`${result} := ${expected}{P: ${bag}}`);
            ctx.hoist(`if v := ${value.code}; v != nil {`);
            ctx.hoist(`\t${result}.V = *v`);
            ctx.hoist('}');
            return { code: result, goType: expected };
        }
        return { code: `${expected}{V: ${ctx.coerceLocal(value, pair[0])}, P: ${bag}}`, goType: expected };
    }
    // At a concrete call/return boundary, construct the required slice in
    // place. Don't assume every []any is a row list (e.g. tuple returns).
    if (expected === '[]map[string]any' && rendered.every(r => r.goType === 'map[string]any' || r.code === 'nil')) {
        return { code: `${expected}{${rendered.map(r => r.code).join(', ')}}`, goType: expected };
    }
    // A nil optional string contributes no cell to a string-list argument.
    if (expected === '[]string' && rendered.length === 1 && rendered[0].goType === '*string' && expr.elements[0].expr.kind === 'varRef') {
        const values = ctx.nextTmp('values');
        ctx.hoist(`${values} := []string{}`);
        ctx.hoist(`if item := ${rendered[0].code}; item != nil {`);
        ctx.hoist(`\t${values} = append(${values}, *item)`);
        ctx.hoist('}');
        return { code: values, goType: expected };
    }
    // A join consumes optional strings as empty cells, not as missing
    // elements. Preserve their positions without boxing the whole literal.
    if (rendered.some(r => r.goType === '*string') && rendered.every((r, i) => r.goType === 'string'
        || r.goType === '*string' && expr.elements[i].expr.kind === 'varRef') && collectionReadUse(ctx.ownMethods, expr)?.joined) {
        const cells = rendered.map(r => {
            if (r.goType === 'string') return r.code;
            const cell = ctx.nextTmp('cell');
            ctx.hoist(`var ${cell} string`);
            ctx.hoist(`if ${r.code} != nil {`);
            ctx.hoist(`\t${cell} = *${r.code}`);
            ctx.hoist('}');
            return cell;
        });
        return { code: `[]string{${cells.join(', ')}}`, goType: '[]string' };
    }
    const primitive = expected === '[]string' || expected === '[]int64' || expected === '[]float64' ? expected.slice(2) : elemGoType;
    const isHomogeneousPrimitive = expected !== '[]any' && (primitive === 'string' || primitive === 'int64' || primitive === 'float64')
        && rendered.every(r => r.goType === primitive);
    const sliceType = isHomogeneousPrimitive ? `[]${primitive}` : '[]any';
    const items = sliceType === '[]any'
        ? rendered.map((r, i) => r.goType === '*bool' ? unwrapBoolPtrForAny(ctx, r, expr.elements[i].expr) : unwrapStructOrSliceForAny(ctx, r))
        : rendered.map((r) => r.code);
    return { code: `${sliceType}{${items.join(', ')}}`, goType: sliceType };
}

// Describe fee rows are JSON data. A decimal literal in a []any cell has
// exactly the float64 value that ParseNumber would allocate and box there.
function foldFeeTierRows(value: IRExpr): IRExpr {
    if (value.kind === 'dictLit') {
        // A tiers table can be a single dictionary or a list of dictionaries.
        return { ...value, entries: value.entries.map(entry => (entry.key.kind === 'strLit'
            && (entry.key.value === 'taker' || entry.key.value === 'maker') && entry.value.kind === 'arrayLit')
            ? { ...entry, value: foldFeeTierRows(entry.value) } : entry) };
    }
    if (value.kind === 'arrayLit') {
        return { ...value, type: { kind: 'array', elem: { kind: 'any' } }, elements: value.elements.map(el => ({ ...el, expr: foldFeeTierRows(el.expr) })) };
    }
    if (value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && value.method === 'parseNumber'
        && value.args.length === 1 && value.args[0].kind === 'strLit') {
        const raw = value.args[0].value;
        if (/^-?\d+(?:\.\d+)?$/.test(raw) && Number.isFinite(Number(raw))) {
            return { kind: 'floatLit', type: { kind: 'float' }, raw, value: Number(raw) };
        }
    }
    return value;
}

function unwrapBoolPtrForAny(ctx: GoEmitCtx, val: GoExprResult, expr?: IRExpr): string {
    if (val.goType !== '*bool') return val.code;
    if (expr?.kind === 'varRef' && ctx.locals?.narrowedScalar(expr)) return `*${val.code}`;
    const ptr = isSimpleIdentOrField(val.code) ? val.code : (() => {
        const tmp = ctx.nextTmp('flag');
        ctx.hoist(`${tmp} := ${val.code}`);
        return tmp;
    })();
    const boxed = ctx.nextTmp('boolVal');
    ctx.hoist(`var ${boxed} any`);
    ctx.hoist(`if ${ptr} != nil {`);
    ctx.hoist(`\t${boxed} = *${ptr}`);
    ctx.hoist('}');
    return boxed;
}

function emitDictLit(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictLit' }>, emitValue = emitExpr, published = false, stringTable = false): GoExprResult {
    if (expr.entries.length === 0) {
        return { code: 'map[string]any{}', goType: 'map[string]any' };
    }
    const prevIndent = ctx.currentIndent;
    const entryIndent = `${prevIndent}\t`;
    const renderedEntries: Array<{ keyText: string; valText: string; leadingComments?: string[]; trailingComment?: string }> = [];
    for (const entry of expr.entries) {
        let keyText: string;
        if (entry.key.kind === 'strLit') {
            keyText = escapeGoString(entry.key.value);
        } else {
            keyText = emitStringVal(ctx, entry.key);
        }
        ctx.currentIndent = entryIndent;
        // JSON arrays in request bodies, market metadata and options are
        // read by SafeList and ABI encoders as []any, not []string/[]float64.
        const key = entry.key.kind === 'strLit' ? entry.key.value : '';
        const value = ctx.isDescribe && key === 'tiers' && (entry.value.kind === 'dictLit' || entry.value.kind === 'arrayLit')
            ? foldFeeTierRows(entry.value) : entry.value;
        const val = ctx.withExprDepth(1, () => {
            if (stringTable && value.kind === 'arrayLit') return emitArrayLit(ctx, value, '[]string');
            if (value.kind === 'arrayLit' && !ctx.promiseSlices.has(value)) return emitArrayLit(ctx, { ...value, type: { kind: 'array', elem: { kind: 'any' } } });
            if (!stringTable && !ctx.isDescribe && emitValue === emitExpr && value.kind === 'methodCall'
                && value.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(value.method)) {
                return emitExpr(ctx, value, 'any');
            }
            return emitValue(ctx, value);
        });
        ctx.currentIndent = prevIndent;
        const leadingComments = formatLeadingComments(entry.comments);
        const trailingComment = formatTrailingComment(entry.comments);
        // A later native list read expects []any, not []string. Normalize at
        // the producing boundary rather than testing both shapes on every read.
        // Unwrap *bool into plain bool or untyped nil so native map bool reads match.
        const valText = !stringTable && val.goType === '[]string' && (published || ctx.locals?.needsListFields(expr))
            ? `${ctx.pkgPrefix}StringSliceToList(${val.code})`
            : !stringTable && !ctx.isDescribe && val.goType === '*bool'
                ? unwrapBoolPtrForAny(ctx, val, value) : val.code;
        renderedEntries.push({ keyText, valText, leadingComments, trailingComment });
    }
    const lines = alignGoKeyedLines(renderedEntries, entryIndent);
    const goType = stringTable ? 'map[string][]string' : 'map[string]any';
    return { code: `${goType}{\n${lines.join('\n')}\n${prevIndent}}`, goType };
}

function emitSum(ctx: GoEmitCtx, args: IRExpr[]): GoExprResult {
    // A native sum is parenthesized. At that depth additive operands
    // become part of the same chain, while products stay one level deeper.
    // Keep the compact spelling for arguments of the variadic fallback.
    const depth = Math.max(1, ctx.exprDepth - 1);
    const values = args.map(arg => {
        const additive = arg.kind === 'numAdd' || (arg.kind === 'arith' && arg.op === 'sub');
        return ctx.withExprDepth(additive ? depth : depth + 1, () => emitExpr(ctx, arg));
    });
    // Sum is variadic and propagates absence. Use + only when each operand
    // is an actual Go integer or the current read proves a present integer.
    if (values.length >= 2 && values.every((v, i) => v.goType === 'int64' || v.goType === 'int'
        || (v.goType === '*int64' && (ctx.locals?.narrowedInteger(args[i]) || ctx.locals?.hasIntegerDefault(args[i]))))) {
        const sum = ctx.withExprDepth(depth, () => values.reduce((a, b) => formatGoNumericOp(ctx, '+', 4, a, b, 'int64')));
        return { code: wrapParen(sum.code), goType: 'int64' };
    }
    const operands = values.map(v => v.compactCode ?? v.code).join(', ');
    const numeric = values.length > 0 && values.every(v => isGoNumericType(derefScalarGoType(v.goType)));
    return {
        code: `this.Sum(${operands})`, goType: 'any',
        intPtrCode: `this.SumInt64(${operands})`, floatPtrCode: `this.SumFloat64(${operands})`,
        sumType: !numeric ? undefined : values.some(v => floatOperand(v.goType)) ? '*float64' : '*int64',
    };
}

function floatOperand(type: string): boolean {
    return type === 'float64' || type === '*float64';
}

function numericOpType(l: GoExprResult, r: GoExprResult, type: IRType): 'int64' | 'float64' {
    // Unknown numeric inputs can contain fractions. Keep native integer
    // operations on known integers, including counters and timestamps.
    if (floatOperand(l.goType) || floatOperand(r.goType)) return 'float64';
    if ((l.goType === 'any' || r.goType === 'any') && unwrapNullable(type).kind !== 'int') return 'float64';
    return 'int64';
}

function emitNumAdd(ctx: GoEmitCtx, left: IRExpr, right: IRExpr, resType: IRType): GoExprResult {
    const sameLeftPrec = left.kind === 'numAdd' || (left.kind === 'arith' && (left.op === 'sub' || left.op === 'bitOr' || left.op === 'bitXor'));
    const l = ctx.withExprDepth(sameLeftPrec ? ctx.exprDepth : ctx.exprDepth + 1, () => emitExpr(ctx, left));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, right));
    const type = numericOpType(l, r, resType);
    return formatGoNumericOp(ctx, '+', 4, l, r, type);
}

function emitSliceOp(ctx: GoEmitCtx, target: IRExpr, start: IRExpr, end: IRExpr | undefined, mode: 'string' | 'array' | 'bytes'): GoExprResult {
    let tgtCode: string;
    let resType: string;
    if (mode === 'string') {
        tgtCode = emitStringVal(ctx, target);
        resType = 'string';
    } else if (mode === 'bytes') {
        const b = emitExpr(ctx, target);
        tgtCode = b.goType === '[]byte' ? b.code : coerceGoExpr(ctx, b.code, b.goType, '[]byte');
        resType = '[]byte';
    } else {
        const a = emitExpr(ctx, target);
        tgtCode = a.goType.startsWith('[]') ? a.code : coerceGoExpr(ctx, a.code, a.goType, '[]any');
        resType = a.goType.startsWith('[]') ? a.goType : '[]any';
    }
    if (mode === 'array') {
        // JS slice always returns a fresh array, even for empty ranges.
        // Clamp to length, not capacity, and evaluate source and bounds once.
        if (!isSimpleIdentOrField(tgtCode)) {
            const values = ctx.nextTmp('values');
            ctx.hoist(`${values} := ${tgtCode}`);
            tgtCode = values;
        }
        const length = `int64(len(${tgtCode}))`;
        const bound = (arg: IRExpr): string => {
            if (arg.kind === 'intLit' && arg.value >= 0) return arg.value ? `min(${arg.value}, ${length})` : '0';
            const pos = ctx.nextTmp('pos');
            ctx.hoist(`var ${pos} int64 = ${ctx.withExprDepth(1, () => emitIntVal(ctx, arg))}`);
            ctx.hoist(`if ${pos} < 0 {`);
            ctx.hoist(`\t${pos} = max(0, ${length}+${pos})`);
            ctx.hoist('}');
            return `min(${pos}, ${length})`;
        };
        const lo = bound(start);
        const hi = end ? (lo === '0' ? bound(end) : `max(${lo}, ${bound(end)})`) : '';
        return { code: `append(${resType}{}, ${tgtCode}[${lo === '0' ? '' : lo}:${hi}]...)`, goType: resType };
    }
    const startIsNegLit = start.kind === 'arith' && start.op === 'neg' && start.left.kind === 'intLit';
    const startIsLitNonNeg = start.kind === 'intLit' && start.value >= 0;
    const endIsNegLit = end !== undefined && end.kind === 'arith' && end.op === 'neg' && end.left.kind === 'intLit';
    const endIsLitNonNeg = end !== undefined && end.kind === 'intLit' && end.value >= 0;

    const sliced = tgtCode.startsWith('*') ? `(${tgtCode})` : tgtCode;
    // Fast path for non-negative constant bounds clamped to len (JS slice never panics on short strings/bytes)
    if (startIsLitNonNeg && (end === undefined || endIsLitNonNeg)) {
        const sVal = start.value;
        const eVal = end !== undefined ? (end as Extract<IRExpr, { kind: 'intLit' }>).value : undefined;
        if (sVal === 0 && eVal === undefined) {
            return { code: tgtCode, goType: resType };
        }
        if (eVal !== undefined && eVal <= sVal) {
            return { code: mode === 'bytes' ? '[]byte{}' : '""', goType: resType };
        }
        let safeTgt = tgtCode;
        if (!isSimpleIdentOrField(safeTgt)) {
            const tmp = ctx.nextTmp(mode === 'bytes' ? 'sliceBytes' : 'sliceStr');
            ctx.hoist(`${tmp} := ${tgtCode}`);
            safeTgt = tmp;
        }
        const lo = sVal === 0 ? '' : `min(${sVal}, len(${safeTgt}))`;
        const hi = eVal === undefined ? '' : `min(${eVal}, len(${safeTgt}))`;
        return { code: `${safeTgt}[${lo}:${hi}]`, goType: resType };
    }
    // Safe JS-semantics slice helper via hoisted bounds
    const sVar = ctx.nextTmp('sliceStart');
    const lVar = ctx.nextTmp('sliceLen');
    ctx.hoist(`${lVar} := int64(len(${tgtCode}))`);
    if (startIsNegLit) {
        const n = (start.left as Extract<IRExpr, { kind: 'intLit' }>).value;
        ctx.hoist(`${sVar} := ${lVar} - ${n}`);
    } else {
        const sCode = ctx.withExprDepth(1, () => emitIntVal(ctx, start));
        ctx.hoist(`var ${sVar} int64 = ${sCode}`);
        if (!startIsLitNonNeg) {
            ctx.hoist(`if ${sVar} < 0 {`);
            ctx.hoist(`\t${sVar} = ${lVar} + ${sVar}`);
            ctx.hoist(`}`);
        }
    }
    ctx.hoist(`if ${sVar} < 0 {`);
    ctx.hoist(`\t${sVar} = 0`);
    ctx.hoist(`} else if ${sVar} > ${lVar} {`);
    ctx.hoist(`\t${sVar} = ${lVar}`);
    ctx.hoist(`}`);
    if (end === undefined) {
        return { code: `${sliced}[${sVar}:]`, goType: resType };
    }
    const eVar = ctx.nextTmp('sliceEnd');
    if (endIsNegLit) {
        const n = (end.left as Extract<IRExpr, { kind: 'intLit' }>).value;
        ctx.hoist(`${eVar} := ${lVar} - ${n}`);
    } else {
        const eCode = ctx.withExprDepth(1, () => emitIntVal(ctx, end));
        ctx.hoist(`var ${eVar} int64 = ${eCode}`);
        if (!endIsLitNonNeg) {
            ctx.hoist(`if ${eVar} < 0 {`);
            ctx.hoist(`\t${eVar} = ${lVar} + ${eVar}`);
            ctx.hoist(`}`);
        }
    }
    ctx.hoist(`if ${eVar} < ${sVar} {`);
    ctx.hoist(`\t${eVar} = ${sVar}`);
    ctx.hoist(`} else if ${eVar} > ${lVar} {`);
    ctx.hoist(`\t${eVar} = ${lVar}`);
    ctx.hoist(`}`);
    return { code: `${sliced}[${sVar}:${eVar}]`, goType: resType };
}

function emitUrlRead(ctx: GoEmitCtx, call: Extract<IRExpr, { kind: 'methodCall' }>, path: string[]): GoExprResult {
    const text = call.method === 'safeString';
    const fallback = call.args[2];
    const view = text ? (path.length === 1 ? 'UrlsApiStrings' : 'UrlsApiSectionStrings')
        : (path.length === 0 ? 'UrlsApi' : 'UrlsApiSections');
    const code = `this.${view}${path.map(key => `[${escapeGoString(key)}]`).join('')}`;
    const goType = text ? '*string' : 'map[string]any';
    if (!text && (!fallback || collectionReadUse(ctx.ownMethods, call)?.emptyAsNil)) return { code, goType };
    const value = ctx.nextTmp(text ? 'endpoint' : 'urls');
    ctx.hoist(`${value} := ${code}`);
    // SafeString treats an empty string as absent. With the explicit empty
    // default the existing pointer is already correct; only nil needs a value.
    if (!fallback) {
        ctx.hoist(`if ${value} != nil && *${value} == "" {`);
        ctx.hoist(`\t${value} = nil`);
    } else {
        ctx.hoist(`if ${value} == nil {`);
        ctx.hoist(`\t${value} = ${text ? 'new(string)' : 'map[string]any{}'}`);
    }
    ctx.hoist('}');
    return { code: value, goType };
}

function emitFutureRead(ctx: GoEmitCtx, client: string, key: GoExprResult): GoExprResult {
    const code = key.goType === 'string' ? `${client}.GetFutures()[${key.code}]` : `${client}.FutureTyped(${key.code})`;
    return { code, goType: ctx.q('*Future') };
}

function emitDictGet(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictGet' }>, expected?: string): GoExprResult {
    const entry = ctx.views.entries.get(expr);
    if (entry) return { code: entry, goType: 'any' };
    const handler = ctx.wsHandlerLookup(expr);
    if (handler) return handler;
    const p = ctx.pkgPrefix;
    if (expected === 'map[string]any' && isUrlsApi(expr)) return { code: 'this.UrlsApi', goType: expected };
    if (isUrlsApi(expr.target)) {
        const key = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
        if (expected === 'map[string]any') return { code: `this.UrlsApiSections[${key}]`, goType: expected };
        if (expected === '*string') return { code: `this.UrlsApiStrings[${key}]`, goType: expected };
        return { code: `this.UrlsApi[${key}]`, goType: 'any' };
    }
    if (expr.target.kind === 'dictGet' && isUrlsApi(expr.target.target)) {
        const section = emitStringVal(ctx, expr.target.key);
        const key = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
        if (expected === '*string') return { code: `this.UrlsApiSectionStrings[${section}][${key}]`, goType: expected };
        return { code: `this.UrlsApiSections[${section}][${key}]`, goType: 'any' };
    }
    // 1. this.<syncMap>[key]
    const syncInfo = isSyncMapProp(ctx.views.cacheTargets.get(expr.target) ?? expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        if (syncInfo.isTyped) {
            return { code: `this.${field}.Get(${emitExpr(ctx, expr.key).code})`, goType: ctx.q(syncInfo.valueGoType) };
        }
        // SafeMapGet normalizes scalar pointers, including absent keys.
        const keyCode = viewedTables.has(syncInfo.prop) ? emitExpr(ctx, expr.key).code : emitStringVal(ctx, expr.key);
        return { code: `${p}SafeMapGet(this.${field}, ${keyCode})`, goType: 'any' };
    }
    // 2. client.subscriptions[key] / client.futures[key]
    const sub = subscriptionOwner(ctx, expr.target);
    if (sub) {
        const owner = emitExpr(ctx, sub.target);
        const k = emitExpr(ctx, expr.key);
        if (expected === 'map[string]any') return { code: `${owner.code}.SubscriptionDict(${k.code})`, goType: expected };
        const get = `${owner.code}.SubscriptionGet(${k.code})`;
        // A nullable scalar conversion can examine both the boxed pointer
        // and its value. Ask the client for one consistent result.
        if (expected && isGoScalarPointer(expected)) {
            const value = ctx.nextTmp('subscription');
            ctx.hoist(`${value} := ${get}`);
            return { code: value, goType: 'any' };
        }
        return { code: get, goType: 'any' };
    }
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        const ownerU = stripPkgPrefix(owner.goType);
        if (ownerU === 'ClientInterface' && expr.target.prop === 'futures') {
            return emitFutureRead(ctx, owner.code, emitExpr(ctx, expr.key));
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        return { code: `${p}SafeMapGet(${tgt.code}, ${keyCode})`, goType: 'any' };
    }
    if (tgt.goType.startsWith('map[string]')) {
        const valType = tgt.goType.slice('map[string]'.length);
        return { code: `${tgt.code}[${keyCode}]`, goType: valType, indexed: { container: tgt.code, key: keyCode, isDict: valType === 'any' } };
    }
    if (tgt.goType === 'any') {
        const tmp = ctx.nextTmp('m');
        ctx.hoist(`${tmp}, _ := ${tgt.code}.(map[string]any)`);
        return { code: `${tmp}[${keyCode}]`, goType: 'any', indexed: { container: tmp, key: keyCode, isDict: true } };
    }
    // Struct typed target (e.g. MarketInterface, OrderBookInterface) accessed via bracket key
    const tgtU = stripPkgPrefix(tgt.goType);
    if (tgtU === 'OrderBookInterface') {
        if (expr.key.kind === 'strLit') {
            const k = expr.key.value;
            if (k === 'asks') return { code: `${tgt.code}.GetAsks()`, goType: ctx.q('IOrderBookSide') };
            if (k === 'bids') return { code: `${tgt.code}.GetBids()`, goType: ctx.q('IOrderBookSide') };
            if (k === 'nonce') return { code: `${tgt.code}.GetNonce()`, goType: 'any' };
        }
        if (expr.type.kind === 'class' && expr.type.name === 'OrderBookSide') {
            const side = ctx.nextTmp('bookSide');
            const goType = ctx.q('IOrderBookSide');
            ctx.hoist(`var ${side} ${goType}`);
            ctx.hoist(`switch ${keyCode} {`);
            ctx.hoist('case "asks":');
            ctx.hoist(`\t${side} = ${tgt.code}.GetAsks()`);
            ctx.hoist('case "bids":');
            ctx.hoist(`\t${side} = ${tgt.code}.GetBids()`);
            ctx.hoist('}');
            return { code: side, goType };
        }
        return { code: `${tgt.code}.GetValue(${keyCode}, nil)`, goType: 'any' };
    }
    for (const conv of Object.values(GO_STRUCT_CONVS)) {
        if (conv.goType === tgtU && conv.toMap) {
            return { code: `${p}${conv.toMap}(${tgt.code})[${keyCode}]`, goType: 'any' };
        }
    }
    return { code: `${tgt.code}[${keyCode}]`, goType: 'any' };
}

// SyncMap.Get shares its stored dictionary with every reader. Publish a new
// map after key edits, retaining the live caches inside it, not a deep copy.
function copyTimeframes(ctx: GoEmitCtx, key: IRExpr, create: boolean) {
    let symbol = emitExpr(ctx, key).code;
    if (key.kind !== 'varRef' && key.kind !== 'strLit' && key.kind !== 'nullLit') {
        const once = ctx.nextTmp('symbolKey');
        ctx.hoist(`${once} := ${symbol}`);
        symbol = once;
    }
    ctx.imports.useStd('maps');
    const row = ctx.nextTmp('ohlcvMap');
    ctx.hoist(`${row} := maps.Clone(this.Ohlcvs.Get(${symbol}))`);
    if (create) {
        ctx.hoist(`if ${row} == nil {`);
        ctx.hoist(`\t${row} = map[string]any{}`);
        ctx.hoist('}');
    }
    return { symbol, row };
}

function emitDictSet(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictSet' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    // 1. this.<syncMap>[key] = val
    const syncInfo = isSyncMapProp(ctx.views.cacheTargets.get(expr.target) ?? expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const entryWriter = tableWriters.get(syncInfo.prop);
        const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => syncInfo.isTyped || entryWriter ? emitExpr(ctx, expr.key).code : emitStringVal(ctx, expr.key));
        const isSafeBoolVal = !syncInfo.isTyped && expr.value.kind === 'methodCall' && expr.value.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(expr.value.method);
        const val = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.value, isSafeBoolVal ? 'any' : undefined));
        if (syncInfo.isTyped) {
            const dstType = ctx.q(syncInfo.valueGoType);
            const coerced = coerceGoExpr(ctx, val.code, val.goType, dstType);
            return { code: `this.${field}.Store(${keyCode}, ${coerced})`, goType: '' };
        }
        const writer = entryWriter ?? `${field}.Store`;
        const storedVal = val.goType === '*bool' ? unwrapBoolPtrForAny(ctx, val, expr.value) : val.code;
        return { code: `this.${writer}(${keyCode}, ${storedVal})`, goType: '' };
    }
    // 2. client.subscriptions[key] = val
    const sub = subscriptionOwner(ctx, expr.target);
    if (sub) {
        const owner = emitExpr(ctx, sub.target);
        const k = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.key));
        const v = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.value));
        return { code: `${owner.code}.SubscriptionSet(${k.code}, ${v.code})`, goType: '' };
    }
    // 3. Nested write on this.ohlcvs[symbol][timeframe] = val -> copy-on-write Store on SyncMap
    if (expr.target.kind === 'dictGet') {
        const parentSync = isSyncMapProp(expr.target.target);
        if (parentSync && parentSync.isTyped && parentSync.prop === 'ohlcvs') {
            const { symbol, row } = copyTimeframes(ctx, expr.target.key, true);
            const tfKey = emitStringVal(ctx, expr.key);
            const val = emitExpr(ctx, expr.value);
            ctx.hoist(`${row}[${tfKey}] = ${val.code}`);
            return { code: `this.Ohlcvs.Store(${symbol}, ${row})`, goType: '' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    // A numeric wire field stores a scalar or untyped nil, never the zero
    // value of a failed conversion or a typed nil in an interface.
    if (tgt.goType === 'map[string]any' && expr.target.kind === 'varRef' && expr.key.kind === 'strLit'
        && expr.value.kind === 'parseFloat' && expr.value.arg.type.kind === 'string') {
        ctx.imports.useStd('strconv');
        const input = emitStringVal(ctx, expr.value.arg);
        const field = `${tgt.code}[${keyCode}]`;
        const parsed = ctx.nextTmp('fv');
        const err = ctx.nextTmp('parseErr');
        const code = [
            `if ${parsed}, ${err} := strconv.ParseFloat(${input}, 64); ${err} == nil {`,
            `\t${field} = ${parsed}`,
            '} else {',
            `\t${field} = nil`,
            '}',
        ].join(`\n${ctx.currentIndent}`);
        return { code, goType: '' };
    }
    const val = ctx.withExprDepth(tgt.goType === '*sync.Map' ? ctx.exprDepth + 1 : 1, () => {
        if ((tgt.goType === 'map[string]any' || tgt.goType === 'any') && expr.value.kind === 'arrayLit' && !ctx.promiseSlices.has(expr.value)) {
            return emitArrayLit(ctx, { ...expr.value, type: { kind: 'array', elem: { kind: 'any' } } });
        }
        if ((tgt.goType === 'map[string]any' || tgt.goType === 'any' || tgt.goType === '*sync.Map')
            && expr.value.kind === 'methodCall' && expr.value.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(expr.value.method)) {
            return emitExpr(ctx, expr.value, 'any');
        }
        return emitExpr(ctx, expr.value);
    });
    if (tgt.goType === '*sync.Map') {
        const storedVal = val.goType === '*bool' ? unwrapBoolPtrForAny(ctx, val, expr.value) : val.code;
        return { code: `${p}SafeMapStore(${tgt.code}, ${keyCode}, ${storedVal})`, goType: '' };
    }
    if (stripPkgPrefix(tgt.goType) === 'OrderBookInterface' && expr.key.kind === 'strLit') {
        const k = expr.key.value;
        // Passing nil to a setter is a no-op; an explicit undefined clears it.
        if (expr.value.kind === 'nullLit' && (k === 'nonce' || k === 'timestamp' || k === 'datetime')) {
            return { code: `${tgt.code}.Clear${capitalize(k)}()`, goType: '' };
        }
        if (k === 'nonce') return { code: `${tgt.code}.SetNonce(${coerceGoExpr(ctx, val.code, val.goType, '*int64')})`, goType: '' };
        if (k === 'timestamp') return { code: `${tgt.code}.SetTimestamp(${coerceGoExpr(ctx, val.code, val.goType, '*int64')})`, goType: '' };
        if (k === 'datetime') return { code: `${tgt.code}.SetDatetime(${coerceGoExpr(ctx, val.code, val.goType, '*string')})`, goType: '' };
        if (k === 'symbol') return { code: `${tgt.code}.SetSymbol(${coerceGoExpr(ctx, val.code, val.goType, '*string')})`, goType: '' };
        if (k === 'maxTimestamp') return { code: `${tgt.code}.SetMaxTimestamp(${coerceGoExpr(ctx, val.code, val.goType, '*string')})`, goType: '' };
    }
    // Dynamic dictionaries carry JSON rows. Store the same representation as
    // literal entries: signers inspect []any, and struct-map builders read maps.
    // Unwrap scalar pointers so public maps hold plain scalars or untyped nil.
    if (tgt.goType === 'map[string]any' && isGoScalarPointer(val.goType) && expr.value.kind === 'varRef') {
        if (ctx.locals?.narrowedScalar(expr.value)) {
            return { code: `${tgt.code}[${keyCode}] = *${val.code}`, goType: 'any' };
        }
        if (ctx.exprDepth === 1 && expr.target.kind === 'varRef' && (expr.key.kind === 'strLit' || expr.key.kind === 'varRef')) {
            const field = `${tgt.code}[${keyCode}]`;
            const code = [
                `if ${val.code} != nil {`,
                `\t${field} = *${val.code}`,
                '} else {',
                `\t${field} = nil`,
                '}',
            ].join(`\n${ctx.currentIndent}`);
            return { code, goType: '' };
        }
    }
    const rowValue = () => val.goType === '[]string' ? `${p}StringSliceToList(${val.code})`
        : val.goType === '*bool' ? unwrapBoolPtrForAny(ctx, val, expr.value)
        : unwrapStructOrSliceForAny(ctx, val);
    if (tgt.goType.startsWith('map[string]')) {
        const valType = tgt.goType.slice('map[string]'.length);
        const coerced = valType === 'any' ? rowValue() : coerceGoExpr(ctx, val.code, val.goType, valType);
        return { code: `${tgt.code}[${keyCode}] = ${coerced}`, goType: valType };
    }
    const tmp = ctx.nextTmp('m');
    ctx.hoist(`${tmp}, _ := ${tgt.code}.(map[string]any)`);
    return { code: `${tmp}[${keyCode}] = ${rowValue()}`, goType: 'any' };
}

function emitDictHasKey(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictHasKey' }>): GoExprResult {
    if (ctx.dispatch && expr.target.kind === 'varRef' && ctx.lookupVarType(expr.target.name) === 'map[string]int'
        && expr.key.kind === 'varRef' && ctx.lookupVarType(expr.key.name) === '*string') {
        const key = safeGoName(expr.key.name);
        const ok = ctx.nextTmp('ok');
        ctx.hoist(`var ${ok} bool`);
        ctx.hoist(`if ${key} != nil {`);
        ctx.hoist(`\t_, ${ok} = ${safeGoName(expr.target.name)}[*${key}]`);
        ctx.hoist('}');
        return { code: ok, goType: 'bool' };
    }
    const syncInfo = isSyncMapProp(ctx.views.cacheTargets.get(expr.target) ?? expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = syncInfo.isTyped ? emitExpr(ctx, expr.key).code : emitStringVal(ctx, expr.key);
        // Live caches contain objects or non-nil per-symbol timeframe maps.
        // Zero-valued ticker structs still require Load's presence bit.
        if (syncInfo.valueGoType === 'OrderBookInterface' || syncInfo.valueGoType === 'WsArrayCache' || syncInfo.prop === 'ohlcvs') {
            return { code: `this.${field}.Get(${keyCode}) != nil`, goType: 'bool' };
        }
        const tmp = ctx.nextTmp('ok');
        const read = ctx.views.entryReads.get(expr);
        const entry = read ? ctx.nextTmp('entry') : '_';
        if (read) ctx.views.entries.set(read, entry);
        const optional = !syncInfo.isTyped && expr.key.kind === 'varRef' && ctx.lookupVarType(expr.key.name) === '*string'
            ? safeGoName(expr.key.name) : undefined;
        if (read || optional) {
            if (read) ctx.hoist(`var ${entry} any`);
            ctx.hoist(`var ${tmp} bool`);
            ctx.hoist(`if this.${field} != nil${optional ? ` && ${optional} != nil` : ''} {`);
            ctx.hoist(`\t${entry}, ${tmp} = this.${field}.Load(${keyCode})`);
            ctx.hoist('}');
        } else {
            ctx.hoist(`_, ${tmp} := this.${field}.Load(${keyCode})`);
        }
        return { code: tmp, goType: 'bool' };
    }
    const sub = subscriptionOwner(ctx, expr.target);
    if (sub) {
        const owner = emitExpr(ctx, sub.target);
        const k = emitExpr(ctx, expr.key);
        return { code: `${owner.code}.SubscriptionHas(${k.code})`, goType: 'bool' };
    }
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && expr.target.prop === 'futures') {
            const k = emitExpr(ctx, expr.key);
            if (k.goType === 'string') {
                const ok = ctx.nextTmp('ok');
                ctx.hoist(`_, ${ok} := ${owner.code}.GetFutures()[${k.code}]`);
                return { code: ok, goType: 'bool' };
            }
            return { code: `${owner.code}.FutureHas(${k.code})`, goType: 'bool' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        const tmp = ctx.nextTmp('ok');
        ctx.hoist(`_, ${tmp} := ${tgt.code}.Load(${keyCode})`);
        return { code: tmp, goType: 'bool' };
    }
    const mapCode = tgt.goType.startsWith('map[string]') ? tgt.code : (() => {
        const m = ctx.nextTmp('m');
        ctx.hoist(`${m}, _ := ${tgt.code}.(map[string]any)`);
        return m;
    })();
    const tmp = ctx.nextTmp('ok');
    ctx.hoist(`_, ${tmp} := ${mapCode}[${keyCode}]`);
    return { code: tmp, goType: 'bool' };
}

function emitDictKeysOrValues(ctx: GoEmitCtx, target: IRExpr, mode: 'keys' | 'values'): GoExprResult {
    const p = ctx.pkgPrefix;
    const sub = subscriptionOwner(ctx, target);
    if (sub) {
        const owner = emitExpr(ctx, sub.target);
        return mode === 'keys'
            ? { code: `${owner.code}.SubscriptionKeys()`, goType: '[]string' }
            : { code: `${owner.code}.SubscriptionValues()`, goType: '[]any' };
    }
    if (target.kind === 'propGet') {
        const owner = emitExpr(ctx, target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && target.prop === 'futures' && mode === 'keys') {
            return { code: `${owner.code}.FutureKeys()`, goType: '[]string' };
        }
    }
    const dict = target.kind === 'cast' && target.targetType.kind === 'dict' && target.expr.kind === 'propGet'
        && viewedTables.has(target.expr.prop) ? target.expr : target;
    const syncInfo = isSyncMapProp(dict);
    let mapCode: string;
    let valType = 'any';
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        if (syncInfo.isTyped) {
            mapCode = `this.${field}.ToMap()`;
            valType = ctx.q(syncInfo.valueGoType);
        } else {
            mapCode = ctx.nextTmp('entries');
            ctx.hoist(`${mapCode} := ${p}${viewedTables.has(syncInfo.prop) ? 'SafeMapView' : 'SafeMapToMap'}(this.${field})`);
        }
    } else {
        const tgt = emitExpr(ctx, target);
        if (tgt.goType === '*sync.Map') {
            mapCode = `${p}SafeMapToMap(${tgt.code})`;
        } else if (tgt.goType.startsWith('map[string]')) {
            mapCode = tgt.code;
            valType = tgt.goType.slice('map[string]'.length);
        } else {
            mapCode = ctx.nextTmp('m');
            ctx.hoist(`${mapCode}, _ := ${tgt.code}.(map[string]any)`);
        }
    }
    // Both the length and the iteration must observe the same snapshot.
    if (!isSimpleIdentOrField(mapCode)) {
        const entries = ctx.nextTmp('entries');
        ctx.hoist(`${entries} := ${mapCode}`);
        mapCode = entries;
    }
    if (mode === 'keys') {
        const tmp = ctx.nextTmp('keys');
        ctx.hoist(`${tmp} := make([]string, 0, len(${mapCode}))`);
        ctx.hoist(`for k := range ${mapCode} {`);
        ctx.hoist(`\t${tmp} = append(${tmp}, k)`);
        ctx.hoist(`}`);
        return { code: tmp, goType: '[]string' };
    }
    const tmp = ctx.nextTmp('vals');
    ctx.hoist(`${tmp} := make([]${valType}, 0, len(${mapCode}))`);
    ctx.hoist(`for _, v := range ${mapCode} {`);
    ctx.hoist(`\t${tmp} = append(${tmp}, v)`);
    ctx.hoist(`}`);
    return { code: tmp, goType: `[]${valType}` };
}

function emitDictDelete(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictDelete' }>): GoExprResult {
    if (expr.target.kind === 'dictGet' && isSyncMapProp(expr.target.target)?.prop === 'ohlcvs') {
        const { symbol, row } = copyTimeframes(ctx, expr.target.key, false);
        const key = emitStringVal(ctx, expr.key);
        ctx.hoist(`if ${row} != nil {`);
        ctx.hoist(`\tdelete(${row}, ${key})`);
        ctx.hoist(`\tthis.Ohlcvs.Store(${symbol}, ${row})`);
        ctx.hoist('}');
        return { code: '', goType: '' };
    }
    const syncInfo = isSyncMapProp(expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = syncInfo.isTyped ? emitExpr(ctx, expr.key).code : emitStringVal(ctx, expr.key);
        return { code: `this.${field}.Delete(${keyCode})`, goType: '' };
    }
    const sub = subscriptionOwner(ctx, expr.target);
    if (sub) {
        const owner = emitExpr(ctx, sub.target);
        const k = emitExpr(ctx, expr.key);
        return { code: `${owner.code}.SubscriptionDel(${k.code})`, goType: '' };
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        return { code: `${tgt.code}.Delete(${keyCode})`, goType: '' };
    }
    return { code: `delete(${tgt.code}, ${keyCode})`, goType: '' };
}

// ---------------------------------------------------------------------------
// Expression Helpers: Math, TypeCheck, Compare, Arith, Logical, Ternary, PromiseAll
// ---------------------------------------------------------------------------

interface PromiseTask extends GoExprResult {
    optional?: boolean;
}

// Inspect the carrier, not the TS payload: EndpointResult[T] and AsyncResult[T]
// cannot inhabit the same Go channel slice, even when both carry the same T.
function promiseChannel(ctx: GoEmitCtx, item: IRExpr): string {
    if (item.kind === 'varRef') return ctx.lookupVarType(item.name) ?? '';
    if (item.kind !== 'methodCall' || item.receiver.kind !== 'thisRef') return '';
    if (item.isImplicitApi) {
        const channel = ctx.apiChannels?.get(capitalize(item.method));
        if (channel) return channel;
        // Standalone IR prints may lack API signatures. Only definite List and
        // Dict endpoints have a typed carrier; unions use the raw request ABI.
        const inner = item.type.kind === 'promise' ? item.type.inner : item.type;
        const type = inner.kind === 'array' ? '[]any' : inner.kind === 'dict' ? 'map[string]any' : undefined;
        return type ? `<-chan ${ctx.pkgPrefix}EndpointResult[${type}]` : `<-chan ${ctx.pkgPrefix}AsyncResult[any]`;
    }
    const sig = ctx.ownSigs.get(item.method);
    if (!(sig?.isAsync || item.calleeSig?.isAsync || item.type.kind === 'promise')) return '';
    const type = sig?.retGoType ?? ctx.channelType(item.method) ?? ctx.localCallType(item);
    return type ? `<-chan ${ctx.pkgPrefix}AsyncResult[${ctx.q(type)}]` : '';
}

function startPromise(ctx: GoEmitCtx, item: IRExpr, goType: string): PromiseTask {
    const value = emitExpr(ctx, item);
    const code = ctx.nextTmp('task');
    ctx.hoist(`var ${code} ${goType} = ${value.code}`);
    return { code, goType };
}

// Homogeneous lists retain normal array/append emission. Split a mixed list
// into typed slots, assigned at the original call sites, not at the await.
function planPromiseList(ctx: GoEmitCtx, stmt: Extract<IRStmt, { kind: 'varDecl' }>): boolean {
    const plan = ctx.locals?.promiseItems(stmt);
    if (!plan) return false;
    const types = plan.items.map(item => promiseChannel(ctx, item));
    const first = types[0] ?? `<-chan ${ctx.pkgPrefix}AsyncResult[any]`;
    if (types.some(t => !t.startsWith('<-chan '))) throw new Error(`Unknown Promise.all channel in ${ctx.className}.${stmt.name}`);
    if (types.every(t => t === first)) {
        for (const lit of plan.literals) ctx.promiseSlices.set(lit, `[]${first}`);
        return false;
    }
    if (plan.literals.length !== 1 || plan.readsLength) throw new Error(`Unsupported mixed task list in ${ctx.className}.${stmt.name}`);
    const tasks = plan.literals[0].elements.map((el, i) => startPromise(ctx, el.expr, types[i]));
    for (const push of plan.pushes) {
        const mode = ctx.locals?.promisePushMode(push);
        if (!mode) throw new Error(`Non-static mixed Promise.all push in ${ctx.className}.${stmt.name}`);
        const task = { code: ctx.nextTmp('task'), goType: types[tasks.length], optional: mode === 'conditional' };
        if (task.optional) ctx.hoist(`var ${task.code} ${task.goType}`);
        ctx.promisePushes.set(push, task);
        tasks.push(task);
    }
    ctx.mixedPromises.set(plan.all, tasks);
    return true;
}

function awaitMixedPromises(ctx: GoEmitCtx, tasks: PromiseTask[]): GoExprResult {
    // Drain every started task before propagating the first failure by index.
    const checks: string[] = [];
    const values = tasks.map(task => awaitResult(ctx, task, checks));
    for (const check of checks) ctx.hoist(check);
    const items = values.map(v => v.goType === '[]map[string]any'
        ? coerceGoExpr(ctx, v.code, v.goType, '[]any') : unwrapStructOrSliceForAny(ctx, v));
    if (!tasks.some(t => t.optional)) return { code: `[]any{${items.join(', ')}}`, goType: '[]any' };
    const result = ctx.nextTmp('results');
    ctx.hoist(`${result} := make([]any, 0, ${tasks.length})`);
    tasks.forEach(({ code, optional }, i) => {
        if (optional) ctx.hoist(`if ${code} != nil {`);
        ctx.hoist(`${optional ? '\t' : ''}${result} = append(${result}, ${items[i]})`);
        if (optional) ctx.hoist('}');
    });
    return { code: result, goType: '[]any' };
}

function emitPromiseAll(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'promiseAll' }>): GoExprResult {
    const mixed = ctx.mixedPromises.get(expr);
    if (mixed) return awaitMixedPromises(ctx, mixed);
    const p = ctx.pkgPrefix;
    let channel: string;
    let args: string;
    if (expr.arg.kind === 'arrayLit') {
        const items = expr.arg.elements;
        if (!items.length) return { code: '[]any{}', goType: '[]any' };
        const types = items.map(el => promiseChannel(ctx, el.expr));
        channel = types[0];
        if (types.some(t => !t.startsWith('<-chan ')) || items.some(el => el.spread)) throw new Error(`Unknown Promise.all input in ${ctx.className}`);
        if (types.some(t => t !== channel)) {
            return awaitMixedPromises(ctx, items.map((el, i) => startPromise(ctx, el.expr, types[i])));
        }
        args = items.map(el => emitExpr(ctx, el.expr).code).join(', ');
    } else {
        const list = emitExpr(ctx, expr.arg);
        if (!list.goType.startsWith('[]<-chan ')) throw new Error(`Unknown Promise.all list in ${ctx.className}: ${list.code}`);
        channel = list.goType.slice(2);
        args = `${list.code}...`;
    }
    const carrier = channel.slice('<-chan '.length);
    const type = carrier.slice(carrier.indexOf('[') + 1, -1);
    const batch = {
        code: `${p}PromiseAllTyped[${type}, ${carrier}](${args})`,
        goType: `<-chan ${p}AsyncResult[[]${type}]`,
    };
    // SafeList and native array consumers expect the TS row representation.
    if (type.startsWith('[]')) {
        // A directly returned concatenation needs exactly the channel's
        // element type. Don't turn [][]T into lists of maps and back.
        if (type === ctx.currentRetGoType && collectionReadUse(ctx.ownMethods, expr)?.concatReturn) return batch;
        const row = GO_STRUCT_CONVS[stripPkgPrefix(type.slice(2))];
        if (row?.toMap) {
            const value = awaitResult(ctx, batch);
            return { code: `${p}StructListsToLists(${value.code}, ${p}${row.toMap})`, goType: '[][]any' };
        }
        if (type === '[]map[string]any') {
            const value = awaitResult(ctx, batch);
            const lists = ctx.nextTmp('lists');
            ctx.hoist(`${lists} := make([][]any, len(${value.code}))`);
            ctx.hoist(`for i, rows := range ${value.code} {`);
            ctx.hoist(`\t${lists}[i] = ${p}MapSliceToList(rows)`);
            ctx.hoist('}');
            return { code: lists, goType: '[][]any' };
        }
    }
    return batch;
}

function emitMathUnary(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'mathUnary' }>): GoExprResult {
    ctx.imports.useStd('math');
    const f = emitFloatVal(ctx, expr.arg);
    switch (expr.op) {
    case 'floor':
        return { code: `int64(math.Floor(${f}))`, goType: 'int64' };
    case 'ceil':
        return { code: `int64(math.Ceil(${f}))`, goType: 'int64' };
    case 'round':
        return { code: `int64(math.Round(${f}))`, goType: 'int64' };
    case 'trunc':
        return { code: `int64(math.Trunc(${f}))`, goType: 'int64' };
    case 'abs':
        return { code: `math.Abs(${f})`, goType: 'float64' };
    case 'log':
        return { code: `math.Log(${f})`, goType: 'float64' };
    case 'sqrt':
        return { code: `math.Sqrt(${f})`, goType: 'float64' };
    default:
        return assertNever(expr.op, 'emitMathUnary');
    }
}

function emitMathBinary(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'mathBinary' }>): GoExprResult {
    if (expr.op === 'pow') {
        ctx.imports.useStd('math');
        const l = ctx.withExprDepth(ctx.exprDepth + 1, () => emitFloatVal(ctx, expr.left));
        const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitFloatVal(ctx, expr.right));
        return { code: `math.Pow(${l}, ${r})`, goType: 'float64' };
    }
    const l = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.left));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.right));
    const goType = numericOpType(l, r, expr.type);
    const fn = expr.op === 'min' ? 'min' : 'max';
    const lc = coerceGoExpr(ctx, l.code, l.goType, goType);
    const rc = coerceGoExpr(ctx, r.code, r.goType, goType);
    return { code: `${fn}(${lc}, ${rc})`, goType };
}

function emitNullCheck(ctx: GoEmitCtx, target: IRExpr, present: boolean): GoExprResult {
    while (target.kind === 'paren' || target.kind === 'cast') target = target.expr;
    const sync = isSyncMapProp(target);
    const neg = present ? '!' : '';
    if (sync) {
        const field = `this.${capitalize(sync.prop)}`;
        const absent = sync.isTyped ? `${field}.IsNil()` : `${ctx.pkgPrefix}SafeMapIsNil(${field})`;
        return { code: neg + absent, goType: 'bool' };
    }
    if (target.kind === 'methodCall' && target.receiver.kind === 'thisRef' && target.method === 'safeBool'
        && !target.isImplicitApi && !ctx.ownSigs.has('safeBool')
        && (target.args.length === 2 || (target.args.length === 3 && target.args[2].kind === 'nullLit'))) {
        const presence = emitSafeBoolRead(ctx, target, 'presence');
        if (presence) {
            return { code: present ? presence.code : (isSimpleIdentOrField(presence.code) ? `!${presence.code}` : `!(${presence.code})`), goType: 'bool' };
        }
    }
    const { code, goType } = emitExpr(ctx, target, 'nullable');
    if (goType === '*sync.Map') return { code: `${neg}${ctx.pkgPrefix}SafeMapIsNil(${code})`, goType: 'bool' };
    const op = present ? '!=' : '==';
    // BaseExchange credentials and fixed string ABI fields represent absence
    // by the empty string. Readers with a credential default may return &"".
    if (goType === 'string') return { code: `${code} ${op} ""`, goType: 'bool' };
    if (goType === '*string' && target.kind === 'varRef' && ctx.locals?.credentialFallback(target)) {
        return { code: `(${code} ${op} nil ${present ? '&&' : '||'} *${code} ${op} "")`, goType: 'bool' };
    }
    if (GO_STRUCT_CONVS[stripPkgPrefix(goType)]?.toMap) return { code: `${neg}${ctx.pkgPrefix}StructAbsent(${code})`, goType: 'bool' };
    return { code: `${code} ${op} nil`, goType: 'bool' };
}

function emitTypeCheck(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'typeCheck' }>): GoExprResult {
    if (expr.check === 'isNull') return emitNullCheck(ctx, expr.target, !!expr.negated);
    const t = emitExpr(ctx, expr.target);
    const neg = expr.negated ? '!' : '';
    const boxed = t.goType === 'any' && t.code !== 'nil' ? `(${t.code})` : `any(${t.code})`;
    switch (expr.check) {
    case 'isArray':
    case 'isDict': {
        const array = expr.check === 'isArray';
        let value = t.code;
        if (!t.goType.startsWith(array ? '[]' : 'map[')) {
            value = ctx.nextTmp(array ? 'rows' : 'dict');
            ctx.hoist(`${value}, _ := ${boxed}.(${array ? '[]any' : 'map[string]any'})`);
            if (array) ctx.locals?.recordSliceView(expr, value);
        }
        // A failed safe lookup is a nil slice/map, not an empty collection.
        return { code: `${value} ${neg ? '==' : '!='} nil`, goType: 'bool' };
    }
    case 'isString':
    case 'isNumber':
    case 'isBool': {
        const types = expr.check === 'isNumber' ? ['int', 'int64', 'float64'] : [expr.check === 'isBool' ? 'bool' : 'string'];
        if (t.goType.startsWith('*') && types.includes(t.goType.slice(1))) {
            return { code: `${t.code} ${neg ? '==' : '!='} nil`, goType: 'bool' };
        }
        const plainString = expr.check === 'isString' && expr.target.kind === 'varRef'
            && (ctx.isDecodedPayload(expr.target.name) || ctx.hasPlainScalarWrites(expr.target.name));
        if (expr.check === 'isString' && t.goType === 'any' && ctx.locals?.copiesString(expr)) {
            const text = ctx.nextTmp('text');
            const ok = ctx.nextTmp('isText');
            ctx.hoist(`${text}, ${ok} := ${boxed}.(string)`);
            if (plainString) {
                ctx.locals.stringViews.set(expr, `&${text}`);
                return { code: ok, goType: 'bool' };
            }
            const ptr = ctx.nextTmp('str');
            ctx.hoist(`${ptr}, _ := ${boxed}.(*string)`);
            ctx.hoist(`if ${ok} {`);
            ctx.hoist(`\t${ptr} = &${text}`);
            ctx.hoist('}');
            ctx.locals.stringViews.set(expr, ptr);
            return { code: `${ptr} != nil`, goType: 'bool' };
        }
        if (plainString || (t.goType !== 'any' && types.length === 1)) {
            const ok = ctx.nextTmp('isScalar');
            ctx.hoist(`_, ${ok} := ${boxed}.(${types[0]})`);
            return { code: `${neg}${ok}`, goType: 'bool' };
        }
        const value = ctx.nextTmp('value');
        ctx.hoist(`${value} := ${boxed}`);
        const checks: string[] = [];
        for (const type of types) {
            const ok = ctx.nextTmp('isScalar');
            ctx.hoist(`_, ${ok} := ${value}.(${type})`);
            checks.push(ok);
            if (type !== 'int') {
                const ptr = ctx.nextTmp('ptr');
                ctx.hoist(`${ptr}, _ := ${value}.(*${type})`);
                checks.push(`${ptr} != nil`);
            }
        }
        return { code: `${neg}(${checks.join(' || ')})`, goType: 'bool' };
    }

    case 'instanceOf': {
        const cls = expr.className ?? 'any';
        const p = ctx.pkgPrefix;
        if (CCXT_ERROR_NAMES.has(cls) || cls.endsWith('Error')) {
            const errTmp = ctx.nextTmp('errVal');
            ctx.hoist(`${errTmp}, _ := ${boxed}.(*${p}Error)`);
            const check = `${errTmp} != nil && ${p}${cls}Family[${errTmp}.Type]`;
            return { code: expr.negated ? `!(${check})` : `(${check})`, goType: 'bool' };
        }
        const goCls = ctx.irTypeToGo({ kind: 'class', name: cls });
        const tmp = ctx.nextTmp('isInst');
        ctx.hoist(`_, ${tmp} := ${boxed}.(${goCls})`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    default:
        return assertNever(expr.check, 'emitTypeCheck');
    }
}

function emitCompare(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'compare' }>, nonNilLocal?: string): GoExprResult {
    // A presence-only local can also occur inside a compound condition.
    if (ctx.locals?.guard(expr)?.presence) return { code: ctx.inferredLocalGuard(expr)!, goType: 'bool' };
    // Handle null/undefined comparisons first (including SyncMap fields)
    if (expr.op === 'eq' || expr.op === 'neq') {
        if (expr.right.kind === 'nullLit' || expr.left.kind === 'nullLit') {
            const other = expr.right.kind === 'nullLit' ? expr.left : expr.right;
            if (ctx.dispatch?.guards.has(expr)) return { code: `${emitExpr(ctx, other).code} ${expr.op === 'eq' ? '==' : '!='} 0`, goType: 'bool' };
            return emitNullCheck(ctx, other, expr.op === 'neq');
        }
    }

    const equality = expr.op === 'eq' || expr.op === 'neq';
    if (equality && (expr.left.kind === 'boolLit' || expr.right.kind === 'boolLit')) {
        const literal = expr.right.kind === 'boolLit' ? expr.right : expr.left as Extract<IRExpr, { kind: 'boolLit' }>;
        let other = literal === expr.right ? expr.left : expr.right;
        while (other.kind === 'paren') other = other.expr;
        if (other.kind === 'methodCall' && other.receiver.kind === 'thisRef' && other.method === 'safeBool'
            && !other.isImplicitApi && !ctx.ownSigs.has('safeBool')
            && (other.args.length === 2 || (other.args.length === 3 && other.args[2].kind === 'nullLit'))) {
            const mode = expr.op === 'eq' ? (literal.value ? 'eqTrue' : 'eqFalse') : (literal.value ? 'neqTrue' : 'neqFalse');
            const cmp = emitSafeBoolRead(ctx, other, mode);
            if (cmp) return cmp;
        }
    }
    // JS s[i] is undefined at i == s.length. In particular a digit scan
    // may use <= in its loop guard and rely on the character test to stop.
    if (equality && expr.left.kind === 'strGet' && expr.right.kind === 'strLit'
        && expr.left.target.kind === 'varRef' && expr.left.index.kind === 'varRef'
        && ctx.lookupVarType(expr.left.index.name) === 'int64') {
        const s = emitStringVal(ctx, expr.left.target);
        const i = emitIntVal(ctx, expr.left.index);
        const target = s.startsWith('*') ? `(${s})` : s;
        const check = `${i} >= 0 && ${i} < int64(len(${s})) && string(${target}[${i}]) == ${escapeGoString(expr.right.value)}`;
        return { code: expr.op === 'eq' ? `(${check})` : `!(${check})`, goType: 'bool' };
    }
    // Pointer/value equality nests the actual comparison under && or ||.
    const leftChecked = expr.left.kind === 'varRef' && expr.left.name === nonNilLocal;
    const rightChecked = expr.right.kind === 'varRef' && expr.right.name === nonNilLocal;
    const leftDepth = ctx.exprDepth + (equality && !rightChecked && hasScalarPointerBinding(ctx, expr.right) ? 2 : 1);
    const l = ctx.withExprDepth(leftDepth, () => emitExpr(ctx, expr.left));
    const rightDepth = ctx.exprDepth + (equality && !leftChecked && isGoScalarPointer(l.goType) ? 2 : 1);
    const r = ctx.withExprDepth(rightDepth, () => emitExpr(ctx, expr.right));

    if (equality) {
        const isEq = expr.op === 'eq';
        const literal = expr.right.kind === 'boolLit' ? expr.right : expr.left.kind === 'boolLit' ? expr.left : undefined;
        if (literal) {
            const value = literal === expr.right ? l : r;
            const positive = literal.value === isEq;
            if (value.goType === 'any' && value.indexed && !ctx.ownSigs.has('safeBool')) {
                const { container, key, isDict, isSlice, indexKind } = value.indexed;
                if (isDict) return { code: `${container}[${key}] ${isEq ? '==' : '!='} ${literal.value}`, goType: 'bool' };
                if (isSlice && indexKind) {
                    const inB = indexKind === 'intLit' ? `${key} < len(${container})` : `${key} >= 0 && ${key} < int64(len(${container}))`;
                    const outB = indexKind === 'intLit' ? `${key} >= len(${container})` : `${key} < 0 || ${key} >= int64(len(${container}))`;
                    return { code: isEq ? `${inB} && ${container}[${key}] == ${literal.value}` : `${outB} || ${container}[${key}] != ${literal.value}`, goType: 'bool' };
                }
                return { code: `${positive ? '' : '!'}*this.SafeBool(${container}, ${key}, ${!literal.value})`, goType: 'bool' };
            }
            if (value.goType === 'bool') return { code: positive ? value.code : `!(${value.code})`, goType: 'bool' };
            if (value.goType === '*bool') {
                const ptr = isSimpleIdentOrField(value.code) ? value.code : ctx.nextTmp('flag');
                if (ptr !== value.code) ctx.hoist(`${ptr} := ${value.code}`);
                const test = `${positive ? '' : '!'}*${ptr}`;
                const checked = literal === expr.right ? leftChecked : rightChecked;
                return { code: checked ? test : `(${ptr} ${isEq ? '!= nil &&' : '== nil ||'} ${test})`, goType: 'bool' };
            }
        }
        // Pointer vs Value scalar comparison
        if (isGoScalarPointer(l.goType) && !isGoScalarPointer(r.goType) && r.goType !== 'any') {
            const targetScalar = l.goType.slice(1);
            const rVal = coerceGoExpr(ctx, r.code, r.goType, targetScalar);
            if (leftChecked) return { code: `*${l.code} ${isEq ? '==' : '!='} ${rVal}`, goType: 'bool' };
            const lCode = isSimpleIdentOrField(l.code) ? l.code : (() => {
                const tmp = ctx.nextTmp('cmp');
                ctx.hoist(`${tmp} := ${l.code}`);
                return tmp;
            })();
            return {
                code: isEq ? `(${lCode} != nil && *${lCode} == ${rVal})` : `(${lCode} == nil || *${lCode} != ${rVal})`,
                goType: 'bool',
            };
        }
        if (isGoScalarPointer(r.goType) && !isGoScalarPointer(l.goType) && l.goType !== 'any') {
            const targetScalar = r.goType.slice(1);
            const lVal = coerceGoExpr(ctx, l.code, l.goType, targetScalar);
            if (rightChecked) return { code: `${lVal} ${isEq ? '==' : '!='} *${r.code}`, goType: 'bool' };
            const rCode = isSimpleIdentOrField(r.code) ? r.code : (() => {
                const tmp = ctx.nextTmp('cmp');
                ctx.hoist(`${tmp} := ${r.code}`);
                return tmp;
            })();
            return {
                code: isEq ? `(${rCode} != nil && ${lVal} == *${rCode})` : `(${rCode} == nil || ${lVal} != *${rCode})`,
                goType: 'bool',
            };
        }
        // Pointer vs Pointer scalar comparison (compare pointed-to values!)
        if (isGoScalarPointer(l.goType) && isGoScalarPointer(r.goType)) {
            const lCode = isSimpleIdentOrField(l.code) ? l.code : (() => {
                const tmp = ctx.nextTmp('cmpl');
                ctx.hoist(`${tmp} := ${l.code}`);
                return tmp;
            })();
            const rCode = isSimpleIdentOrField(r.code) ? r.code : (() => {
                const tmp = ctx.nextTmp('cmpr');
                ctx.hoist(`${tmp} := ${r.code}`);
                return tmp;
            })();
            const targetScalar = (l.goType === '*float64' || r.goType === '*float64') ? 'float64' : l.goType.slice(1);
            const lv = coerceGoExpr(ctx, `*${lCode}`, l.goType.slice(1), targetScalar);
            const rv = coerceGoExpr(ctx, `*${rCode}`, r.goType.slice(1), targetScalar);
            return {
                code: isEq
                    ? `((${lCode} == nil && ${rCode} == nil) || (${lCode} != nil && ${rCode} != nil && ${lv} == ${rv}))`
                    : `((${lCode} == nil) != (${rCode} == nil) || (${lCode} != nil && ${rCode} != nil && ${lv} != ${rv}))`,
                goType: 'bool',
            };
        }
        // Numeric mismatch (int64 vs float64 or int vs int64)
        if (isGoNumericType(l.goType) && isGoNumericType(r.goType) && l.goType !== r.goType) {
            const dst = (l.goType === 'float64' || r.goType === 'float64') ? 'float64' : 'int64';
            const lv = coerceGoExpr(ctx, l.code, l.goType, dst);
            const rv = coerceGoExpr(ctx, r.code, r.goType, dst);
            return { code: `${lv} ${isEq ? '==' : '!='} ${rv}`, goType: 'bool' };
        }
        // any vs concrete scalar: DeepExtend normalizes map values via derefScalar,
        // and Go compares interface-vs-concrete directly without panicking.
        if (l.goType === 'any' && r.goType === '*string') {
            const rs = isSimpleIdentOrField(r.code) ? r.code : (() => { const t = ctx.nextTmp('s'); ctx.hoist(`${t} := ${r.code}`); return t; })();
            return {
                code: isEq
                    ? `((${rs} == nil && ${l.code} == nil) || (${rs} != nil && ${l.code} == *${rs}))`
                    : `((${rs} == nil && ${l.code} != nil) || (${rs} != nil && ${l.code} != *${rs}))`,
                goType: 'bool',
            };
        }
        if (r.goType === 'any' && l.goType === '*string') {
            const ls = isSimpleIdentOrField(l.code) ? l.code : (() => { const t = ctx.nextTmp('s'); ctx.hoist(`${t} := ${l.code}`); return t; })();
            return {
                code: isEq
                    ? `((${ls} == nil && ${r.code} == nil) || (${ls} != nil && ${r.code} == *${ls}))`
                    : `((${ls} == nil && ${r.code} != nil) || (${ls} != nil && ${r.code} != *${ls}))`,
                goType: 'bool',
            };
        }
        const wrapCmp = (r: GoExprResult) => r.goType === 'bool' && / (?:==|!=|&&|\|\|) /.test(r.code) && !(r.code.startsWith('(') && stripOuterParens(r.code) !== r.code) ? `(${r.code})` : r.code;
        return { code: `${wrapCmp(l)} ${isEq ? '==' : '!='} ${wrapCmp(r)}`, goType: 'bool' };
    }

    // Ordered comparisons: <, <=, >, >=
    const opStr = expr.op === 'lt' ? '<' : expr.op === 'lte' ? '<=' : expr.op === 'gt' ? '>' : '>=';
    const isStr = l.goType === 'string' || l.goType === '*string' || r.goType === 'string' || r.goType === '*string';
    if (isStr) {
        const lv = coerceGoExpr(ctx, l.code, l.goType, 'string');
        const rv = coerceGoExpr(ctx, r.code, r.goType, 'string');
        return { code: `${lv} ${opStr} ${rv}`, goType: 'bool' };
    }
    const isFloat = l.goType === 'float64' || l.goType === '*float64' || r.goType === 'float64' || r.goType === '*float64';
    const numType = isFloat ? 'float64' : 'int64';
    const lv = coerceGoExpr(ctx, l.code, l.goType, numType);
    const rv = coerceGoExpr(ctx, r.code, r.goType, numType);
    return { code: `${lv} ${opStr} ${rv}`, goType: 'bool' };
}

function emitArith(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'arith' }>, mode?: 'truncate' | 'floatProduct'): GoExprResult {
    if (expr.op === 'neg' || expr.op === 'pos' || expr.op === 'bitNot') {
        const l = emitExpr(ctx, expr.left);
        const scalarType = expr.op === 'bitNot' ? 'int64' : numericOpType(l, l, expr.type);
        const lv = coerceGoExpr(ctx, l.code, l.goType, scalarType);
        if (expr.op === 'neg') return { code: `-${wrapIfComplex(lv)}`, goType: scalarType };
        if (expr.op === 'pos') return { code: lv, goType: scalarType };
        return { code: `^${wrapIfComplex(lv)}`, goType: 'int64' };
    }
    const rightExpr = expr.right!;
    if (expr.op === 'pow') {
        ctx.imports.useStd('math');
        const lv = emitFloatVal(ctx, expr.left);
        const rv = emitFloatVal(ctx, rightExpr);
        return { code: `math.Pow(${lv}, ${rv})`, goType: 'float64' };
    }
    if (expr.op === 'div') {
        const sameLeft = expr.left.kind === 'arith' && (expr.left.op === 'mul' || expr.left.op === 'div' || expr.left.op === 'mod');
        // Widen a scaled numerator before multiplying: a*b can overflow int64
        // even when a*b/c is small enough to fit in the destination.
        const l = ctx.withExprDepth(sameLeft ? ctx.exprDepth : ctx.exprDepth + 1, () => expr.left.kind === 'arith' && expr.left.op === 'mul'
            ? emitArith(ctx, expr.left, 'floatProduct') : emitExpr(ctx, expr.left));
        const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, rightExpr));
        // Only parseToInt immediately outside this quotient requests truncation
        // toward zero. Never push it through a nested /, floor, or multiply.
        // An unknown divisor may be zero: retain floating division there too.
        if (mode === 'truncate' && rightExpr.kind === 'intLit' && rightExpr.value > 0 && (l.goType === 'int64' || l.goType === 'int'
            || (l.goType === '*int64' && ctx.locals?.narrowedInteger(expr.left)))) {
            return formatGoNumericOp(ctx, '/', 5, l, r, 'int64');
        }
        return formatGoNumericOp(ctx, '/', 5, l, r, 'float64');
    }
    if (expr.op === 'bitAnd' || expr.op === 'bitOr' || expr.op === 'bitXor' || expr.op === 'shl' || expr.op === 'shr' || expr.op === 'ushr') {
        const prec: 4 | 5 = (expr.op === 'bitOr' || expr.op === 'bitXor') ? 4 : 5;
        const lv = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.left));
        const rv = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, rightExpr));
        if (expr.op === 'bitAnd') return { code: formatGoBinOp(ctx, '&', 5, lv, rv), goType: 'int64' };
        if (expr.op === 'bitOr') return { code: formatGoBinOp(ctx, '|', 4, lv, rv), goType: 'int64' };
        if (expr.op === 'bitXor') return { code: formatGoBinOp(ctx, '^', 4, lv, rv), goType: 'int64' };
        if (expr.op === 'shl') return { code: formatGoBinOp(ctx, '<<', prec, lv, `uint(${rv})`), goType: 'int64' };
        if (expr.op === 'shr') return { code: formatGoBinOp(ctx, '>>', prec, lv, `uint(${rv})`), goType: 'int64' };
        return { code: `int64(${formatGoBinOp(ctx, '>>', 5, `uint64(${lv})`, `uint(${rv})`)})`, goType: 'int64' };
    }
    const opPrec: 4 | 5 = expr.op === 'sub' ? 4 : 5;
    const sameLeftPrec = opPrec === 4
        ? (expr.left.kind === 'numAdd' || (expr.left.kind === 'arith' && (expr.left.op === 'sub' || expr.left.op === 'bitOr' || expr.left.op === 'bitXor')))
        : (expr.left.kind === 'arith' && (expr.left.op === 'mul' || expr.left.op === 'div' || expr.left.op === 'mod'));
    const l = ctx.withExprDepth(sameLeftPrec ? ctx.exprDepth : ctx.exprDepth + 1, () => emitExpr(ctx, expr.left));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, rightExpr));
    const numType = mode === 'floatProduct' ? 'float64' : numericOpType(l, r, expr.type);
    if (expr.op === 'mod') {
        if (numType === 'float64') {
            ctx.imports.useStd('math');
            return { code: `math.Mod(${coerceGoExpr(ctx, l.code, l.goType, 'float64')}, ${coerceGoExpr(ctx, r.code, r.goType, 'float64')})`, goType: 'float64' };
        }
        return formatGoNumericOp(ctx, '%', 5, l, r, 'int64');
    }
    const opStr = expr.op === 'sub' ? '-' : '*';
    return formatGoNumericOp(ctx, opStr, opPrec, l, r, numType);
}

// In a chain such as `a || this.secret === undefined || this.secret === ''`
// the final two tests are identical in Go. Only coalesce adjacent comparisons
// of a plain base field, never an intervening call or a dynamic property read.
function stringFieldGuard(test: IRExpr): string | undefined {
    while (test.kind === 'paren') test = test.expr;
    if (test.kind !== 'compare' || (test.op !== 'eq' && test.op !== 'neq')) return;
    const [field, value] = test.left.kind === 'propGet' ? [test.left, test.right] : [test.right, test.left];
    if (field.kind !== 'propGet' || field.target.kind !== 'thisRef' || !GO_STRING_FIELDS.has(field.prop)) return;
    if (value.kind === 'nullLit' || (value.kind === 'strLit' && value.value === '')) return `${test.op}:${field.prop}`;
}

function emitLogical(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'logical' }>): GoExprResult {
    if (expr.op === 'not') {
        const cond = emitBoolCond(ctx, expr.left);
        return { code: `!(${stripOuterParens(cond)})`, goType: 'bool' };
    }
    let left = expr.left;
    while (left.kind === 'paren') left = left.expr;
    const chain = left.kind === 'logical' && left.op === expr.op ? emitExpr(ctx, expr.left) : undefined;
    const leftCond = chain?.code ?? emitBoolCond(ctx, expr.left);
    // Narrow only the adjacent local in `... && x != nil && x == value`.
    // Repeated property reads and method calls need their own nil checks.
    let last: IRExpr = left;
    while (last.kind === 'paren' || (last.kind === 'logical' && last.op === expr.op)) {
        last = last.kind === 'paren' ? last.expr : last.right!;
    }
    const field = stringFieldGuard(last);
    if (field && field === stringFieldGuard(expr.right!)) return { code: leftCond, goType: 'bool' };
    const saved = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const checked = expr.op === 'and' && last.kind === 'compare' && last.op === 'neq'
        ? (last.left.kind === 'nullLit' ? last.right : last.right.kind === 'nullLit' ? last.left : undefined)
        : undefined;
    const rightCond = emitBoolCond(ctx, expr.right!, checked?.kind === 'varRef' ? checked.name : undefined);
    const rightHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    if (rightHoisted.length === 0) {
        const lNorm = stripOuterParens(leftCond);
        const rNorm = stripOuterParens(rightCond);
        // Nil comparisons on non-nullable scalars can lower to constants.
        // Fold only identities: the other operand must still run once.
        const identity = expr.op === 'and' ? 'true' : 'false';
        if (lNorm === identity) return { code: rNorm, goType: 'bool' };
        const duplicate = lNorm === rNorm || chain?.logicalTail === rNorm;
        if (rNorm === identity || (duplicate && !rNorm.includes('(') && !rNorm.includes('<-'))) {
            return { code: lNorm, goType: 'bool', logicalTail: chain?.logicalTail };
        }
        const op = expr.op === 'and' ? '&&' : '||';
        return { code: `(${lNorm}) ${op} (${rNorm})`, goType: 'bool', logicalTail: rNorm };
    }
    // Short-circuit safely when RHS required hoisted statements
    const tmp = ctx.nextTmp('cond');
    if (expr.op === 'and') {
        ctx.hoist(`${tmp} := false`);
        ctx.hoist(`if ${stripOuterParens(leftCond)} {`);
        for (const line of rightHoisted) {
            ctx.hoist(`\t${line}`);
        }
        ctx.hoist(`\t${tmp} = ${rightCond}`);
        ctx.hoist(`}`);
    } else {
        ctx.hoist(`${tmp} := ${leftCond}`);
        ctx.hoist(`if !${tmp} {`);
        for (const line of rightHoisted) {
            ctx.hoist(`\t${line}`);
        }
        ctx.hoist(`\t${tmp} = ${rightCond}`);
        ctx.hoist(`}`);
    }
    return { code: tmp, goType: 'bool' };
}

function emitTernary(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'ternary' }>, dest?: string, mixedInput = false): GoExprResult {
    const handler = ctx.wsHandlerLookup(expr);
    if (handler) return handler;
    // The condition and branches become standalone statements, even when
    // the ternary itself occurs inside a nested call or expression.
    const cond = ctx.withExprDepth(1, () => emitBoolCond(ctx, expr.cond));
    const saved = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const prevIndent = ctx.currentIndent;
    ctx.currentIndent += '\t';
    const literalType = ctx.irTypeToGo(expr.type, { structAsMap: true }) === '[]string' ? '[]string' : undefined;
    const arm = (value: IRExpr) => ctx.withExprDepth(1, () => ctx.packTuple(emitExpr(ctx, value, value.kind === 'arrayLit' ? literalType : undefined)));
    const thenRes = arm(expr.thenExpr);
    const thenHoisted = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const elseRes = arm(expr.elseExpr);
    ctx.currentIndent = prevIndent;
    const elseHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    // Determine unified Go result type
    let resType = ctx.locals?.shapeValue(expr) || ctx.locals?.precisionInput(expr) ? 'any' : ctx.irTypeToGo(expr.type, { structAsMap: true });
    if (!mixedInput && (resType === 'any' || resType === '[]string')) {
        if (thenRes.goType === '[]string' && expr.elseExpr.kind === 'arrayLit' && !expr.elseExpr.elements.length) {
            elseRes.code = '[]string{}';
            elseRes.goType = '[]string';
        } else if (elseRes.goType === '[]string' && expr.thenExpr.kind === 'arrayLit' && !expr.thenExpr.elements.length) {
            thenRes.code = '[]string{}';
            thenRes.goType = '[]string';
        }
    }
    if (mixedInput) resType = 'any';
    else if (!resType || resType === 'any') {
        if (thenRes.goType === elseRes.goType && thenRes.goType !== '') {
            resType = thenRes.goType;
        } else if (thenRes.code === 'nil' && isGoNillableType(elseRes.goType)) {
            resType = elseRes.goType;
        } else if (elseRes.code === 'nil' && isGoNillableType(thenRes.goType)) {
            resType = thenRes.goType;
        } else if (isGoScalarPointer(thenRes.goType) && thenRes.goType.slice(1) === elseRes.goType) {
            resType = thenRes.goType;
        } else if (isGoScalarPointer(elseRes.goType) && elseRes.goType.slice(1) === thenRes.goType) {
            resType = elseRes.goType;
        } else {
            resType = 'any';
        }
    }
    // TS may widen two nullable operands to a non-null number, or infer
    // an integer from Math.pow's integral inputs despite negative exponents.
    // Keep nil and fractional values until the actual consuming boundary.
    if (resType === 'int64' || resType === '*int64' || floatOperand(resType)) {
        const nullable = resType.startsWith('*') || thenRes.code === 'nil' || elseRes.code === 'nil'
            || (isGoScalarPointer(thenRes.goType) && isGoScalarPointer(elseRes.goType));
        const floating = floatOperand(thenRes.goType) || floatOperand(elseRes.goType)
            || (floatOperand(resType) && !(thenRes.goType === '*int64' && elseRes.goType === '*int64'));
        resType = (nullable ? '*' : '') + (floating ? 'float64' : 'int64');
    }
    // Coerce each branch inside its own hoisted block
    ctx.pendingStmts = [];
    const thenCode = coerceValue(ctx, thenRes, resType);
    const thenCoerceHoisted = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const elseCode = coerceValue(ctx, elseRes, resType);
    const elseCoerceHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    const tmp = dest ?? ctx.nextTmp('tern');
    ctx.hoist(`var ${tmp} ${resType}`);
    ctx.hoist(`if ${stripOuterParens(cond)} {`);
    for (const line of [...thenHoisted, ...thenCoerceHoisted]) {
        ctx.hoist(`\t${line}`);
    }
    ctx.hoist(`\t${tmp} = ${thenCode}`);
    ctx.hoist(`} else {`);
    for (const line of [...elseHoisted, ...elseCoerceHoisted]) {
        ctx.hoist(`\t${line}`);
    }
    ctx.hoist(`\t${tmp} = ${elseCode}`);
    ctx.hoist(`}`);
    return { code: tmp, goType: resType, boundRead: !!dest };
}

function emitLambda(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'lambda' }>): GoExprResult {
    const params = expr.params.map((p) => `${safeGoName(p.name)} ${ctx.irTypeToGo(p.type, { structAsMap: true }) || 'any'}`).join(', ');
    if (Array.isArray(expr.body)) {
        ctx.pushScope();
        for (const p of expr.params) {
            ctx.declareVar(p.name, ctx.irTypeToGo(p.type, { structAsMap: true }) || 'any');
        }
        const bodyLines = emitStmtBlock(ctx, expr.body, `${ctx.currentIndent}\t`);
        ctx.popScope();
        return { code: `func(${params}) {\n${bodyLines.join('\n')}\n${ctx.currentIndent}}`, goType: 'any' };
    }
    ctx.pushScope();
    for (const p of expr.params) {
        ctx.declareVar(p.name, ctx.irTypeToGo(p.type, { structAsMap: true }) || 'any');
    }
    const bodyRes = emitExpr(ctx, expr.body);
    ctx.popScope();
    return { code: `func(${params}) ${bodyRes.goType || 'any'} { return ${bodyRes.code} }`, goType: 'any' };
}

// ---------------------------------------------------------------------------
// Expression Helpers: Calls, SuperCall, StaticCall, NewExpr, AwaitExpr
// ---------------------------------------------------------------------------

const CCXT_ERROR_NAMES = new Set<string>([
    'BaseError', 'ExchangeError', 'AuthenticationError', 'PermissionDenied',
    'AccountNotEnabled', 'AccountSuspended', 'ArgumentsRequired', 'BadRequest',
    'BadSymbol', 'OperationRejected', 'NoChange', 'MarginModeAlreadySet',
    'MarketClosed', 'ManualInteractionNeeded', 'RestrictedLocation',
    'InsufficientFunds', 'InvalidAddress', 'AddressPending', 'InvalidOrder',
    'OrderNotFound', 'OrderNotCached', 'OrderImmediatelyFillable',
    'OrderNotFillable', 'DuplicateOrderId', 'ContractUnavailable',
    'NotSupported', 'InvalidProxySettings', 'ExchangeClosedByUser',
    'OperationFailed', 'NetworkError', 'DDoSProtection', 'RateLimitExceeded',
    'ExchangeNotAvailable', 'OnMaintenance', 'InvalidNonce', 'ChecksumError',
    'RequestTimeout', 'BadResponse', 'NullResponse', 'CancelPending',
    'UnsubscribeError', 'FeatureNotSupported',
]);

const PRECISE_BOOL_METHODS = new Set<string>([
    'stringEq', 'stringEquals', 'stringGt', 'stringGe', 'stringLt', 'stringLe',
]);

const PACKAGE_CRYPTO_METHODS = new Set(['ecdsa', 'jwt', 'rsa', 'eddsa', 'crc32']);

// Go string([]byte) preserves the original bytes, including non-UTF8 data.
function cryptoStringPayload(ctx: GoEmitCtx, value: GoExprResult): string {
    if (value.goType === '[]byte' || value.goType === '[]uint8') return `string(${value.code})`;
    return coerceGoExpr(ctx, value.code, value.goType, 'string');
}

function emitCryptoCall(ctx: GoEmitCtx, name: string, args: IRExpr[]): GoExprResult {
    const depth = args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const codes = ctx.withExprDepth(depth, () => args.map((arg, i) => {
        const value = emitExpr(ctx, arg);
        if (i === 0 && (name === 'rsa' || name === 'eddsa' || name === 'crc32')) {
            return cryptoStringPayload(ctx, value);
        }
        return value.code;
    }));
    return { code: `${ctx.pkgPrefix}${capitalize(name)}(${codes.join(', ')})`, goType: ctx.q(BASE_METHOD_GO_RET[name]) };
}

// Prediction signers inspect both bare array bodies and array-valued query
// fields as JSON lists. Keep native ID slices until the endpoint boundary.
function emitPredictionRequestArg(ctx: GoEmitCtx, expr: IRExpr): GoExprResult {
    if (expr.kind === 'dictLit') return emitDictLit(ctx, expr, emitPredictionRequestArg);
    const arg = emitExpr(ctx, expr);
    return arg.goType === '[]string' ? { code: `${ctx.pkgPrefix}StringSliceToList(${arg.code})`, goType: '[]any' } : arg;
}

// The typed cache already contains unified tickers. Don't rebuild every row
// twice to filter by symbol. A nil []string means all, an empty one means none.
function emitTickerFilter(ctx: GoEmitCtx, expr: IRExpr): GoExprResult | undefined {
    if (expr.kind !== 'methodCall' || expr.receiver.kind !== 'thisRef' || ctx.currentRetGoType !== ctx.q('map[string]Ticker')
        || (expr.method !== 'filterByArray' && expr.method !== 'filterByArrayTickers') || ctx.ownSigs.has(expr.method)) return;
    const [table, key, symbols, indexed] = expr.args;
    if (!table || key?.kind !== 'strLit' || key.value !== 'symbol' || !symbols || expr.args.length > 4
        || (indexed && (indexed.kind !== 'boolLit' || !indexed.value))) return;
    const typed = table.kind === 'varRef' ? ctx.lookupVarType(table.name) === ctx.currentRetGoType : isSyncMapProp(table)?.valueGoType === 'Ticker';
    // The slice coercion uses len and range. Never evaluate an effectful
    // literal element twice, or change its order relative to the snapshot.
    if (!typed) return;
    if (symbols.kind === 'arrayLit') {
        if (!symbols.elements.every(({ expr, spread }) => !spread && (expr.kind === 'strLit'
            || expr.kind === 'varRef' && (ctx.lookupVarType(expr.name) === 'string' || ctx.lookupVarType(expr.name) === '*string')))) return;
    } else if (symbols.kind !== 'nullLit' && !(symbols.kind === 'varRef' && ctx.lookupVarType(symbols.name) === '[]string')) return;
    const args = emitBaseCallArgs(ctx, 'filterTickersBySymbol', [table, symbols]);
    return { code: `this.FilterTickersBySymbol(${args.join(', ')})`, goType: ctx.currentRetGoType };
}

// Subscription hashes are published as string lists, never scalar IDs.
// Restrict this reader to internal routing fields, not wire or option bags.
function routingStrings(ctx: GoEmitCtx, read: Extract<IRExpr, { kind: 'methodCall' }>): GoExprResult | undefined {
    const [obj, key, fallback] = read.args;
    if (!(ctx.isWs || ctx.isPrediction) || obj?.kind !== 'varRef' || !['subscription', 'unsubscription', 'pending'].includes(obj.name)
        || key?.kind !== 'strLit' || !['messageHashes', 'subMessageHashes', 'subscribeHashes', 'symbols'].includes(key.value)
        || fallback?.kind !== 'arrayLit' || fallback.elements.length > 1 || ctx.ownSigs.has('safeStringList')
        || ctx.lookupVarType(obj.name) !== 'map[string]any') return;
    const first = fallback.elements[0];
    const symbol = key.value === 'symbols';
    if (symbol && (!first || obj.name !== 'subscription')) return;
    if (first && (first.spread || first.expr.kind !== 'varRef' || ctx.lookupVarType(first.expr.name) !== (symbol ? '*string' : 'string'))) return;
    const code = `this.SafeStringList(${safeGoName(obj.name)}, []any{${escapeGoString(key.value)}})`;
    if (!first) return { code, goType: '[]string' };
    const list = ctx.nextTmp('routes');
    const value = emitExpr(ctx, first.expr).code;
    ctx.hoist(`${list} := ${code}`);
    ctx.hoist(`if ${list} == nil${symbol ? ` && ${value} != nil` : ''} {`);
    ctx.hoist(`\t${list} = []string{${symbol ? '*' : ''}${value}}`);
    ctx.hoist('}');
    return { code: list, goType: '[]string' };
}

// Preserve string positions, including pointer-valued cells in decoded lists.
function stringListCells(ctx: GoEmitCtx, raw: string): GoExprResult {
    const source = ctx.nextTmp('source');
    const cells = ctx.nextTmp('cells');
    ctx.hoist(`${source} := ${raw}`);
    ctx.hoist(`${cells}, _ := ${source}.([]any)`);
    ctx.hoist(`if native, ok := ${source}.([]string); ok {`);
    ctx.hoist(`\t${cells} = ${ctx.pkgPrefix}StringSliceToList(native)`);
    ctx.hoist('}');
    return { code: cells, goType: '[]any' };
}

// Select the first list *before* projecting it: SafeList2 skips a wrong-kind
// first key, whereas SafeListN stops on the first present value of any kind.
function emitListMember(ctx: GoEmitCtx, call: Extract<IRExpr, { kind: 'methodCall' }>, strings: boolean): GoExprResult {
    const args = ctx.withExprDepth(1, () => emitBaseCallArgs(ctx, call.method, call.args));
    if (call.method === 'safeListN' && strings && args.length === 2 && call.args[0].kind === 'varRef'
        && ctx.lookupVarType(call.args[0].name) === 'map[string]any' && call.args[1].kind === 'arrayLit'
        && call.args[1].elements.every(el => !el.spread && el.expr.kind === 'strLit')) {
        // A non-list still ends the key search. SafeValue normalizes boxed nils and empty strings.
        const list = ctx.nextTmp('ids');
        const key = ctx.nextTmp('key');
        ctx.hoist(`var ${list} []string`);
        ctx.hoist(`for _, ${key} := range ${args[1]} {`);
        ctx.hoist(`\tif item := this.SafeValue(${args[0]}, ${key}); item != nil {`);
        ctx.hoist(`\t\t${list} = ${ctx.pkgPrefix}StringSliceFromList(item)`);
        ctx.hoist('\t\tbreak');
        ctx.hoist('\t}');
        ctx.hoist('}');
        return { code: list, goType: '[]string' };
    }
    const selected = `this.${capitalize(call.method)}(${args.join(', ')})`;
    if (strings) return { code: `${ctx.pkgPrefix}StringSliceFromList(${selected})`, goType: '[]string' };
    if (call.method === 'safeList2') return { code: `${ctx.pkgPrefix}SafeList2Typed(${args.join(', ')})`, goType: '[]any' };
    return { code: selected, goType: 'any' };
}

// Safe*2 tries the next key on a type mismatch. Safe*N instead tests the
// first present, nonempty value, even if it is not the requested collection.
function emitSafeCollectionRead(ctx: GoEmitCtx, call: Extract<IRExpr, { kind: 'methodCall' }>, routing = false): GoExprResult | undefined {
    const [obj, key, second] = call.args;
    const pair = call.method.endsWith('2');
    const many = call.method.endsWith('N');
    const list = call.method.startsWith('safeList');
    const defaultArg = call.args[pair ? 3 : 2];
    const fallback = list && defaultArg?.kind === 'cast' && defaultArg.targetType.kind === 'any' ? defaultArg.expr : defaultArg;
    if (!key || call.args.length > (pair ? 4 : 3) || call.isImplicitApi || ctx.ownSigs.has(call.method) || subscriptionOwner(ctx, obj)) return;
    const use = collectionReadUse(ctx.ownMethods, call);
    if (call.method === 'safeList' && obj.kind === 'varRef' && key.kind === 'varRef' && ctx.lookupVarType(obj.name) === 'map[string][]string'
        && fallback?.kind === 'arrayLit' && !fallback.elements.length) {
        const result = ctx.nextTmp('values');
        const index = emitExpr(ctx, key);
        const ptr = index.goType === '*string';
        ctx.hoist(`var ${result} []string`);
        if (ptr) ctx.hoist(`if ${index.code} != nil {`);
        ctx.hoist(`${ptr ? '\t' : ''}${result} = ${safeGoName(obj.name)}[${ptr ? '*' : ''}${index.code}]`);
        if (ptr) ctx.hoist('}');
        ctx.hoist(`if ${result} == nil {`);
        ctx.hoist(`\t${result} = []string{}`);
        ctx.hoist('}');
        return { code: result, goType: '[]string' };
    }
    const target = use?.decl ? ctx.irTypeToGo(use.decl.varType, { structAsMap: true })
        : use?.assignedTo ? ctx.lookupVarType(use.assignedTo) : use?.returned ? ctx.currentRetGoType : undefined;
    const absent = !fallback || fallback.kind === 'nullLit';
    // A named field can't select an element of an already typed list.
    if (call.method === 'safeList' && target === '[]any' && obj.kind === 'varRef' && fallback?.kind === 'varRef'
        && obj.name === fallback.name && key.kind === 'strLit' && !/^[+-]?\d+$/.test(key.value)
        && ctx.lookupVarType(obj.name) === '[]any') return emitExpr(ctx, obj);
    const boxRow = absent && use?.boxed && !list && obj.kind === 'varRef' && ctx.lookupVarType(obj.name) === '[]map[string]any';
    if (absent && !boxRow && (use?.boxed || target === 'any')) return;
    const matrix = list && use?.decl?.isConst && target?.startsWith('[][]');
    const decodedStrings = list && target === '[]string' && !routing && use?.decl?.isConst && !use.decl.isMutated
        && obj.kind === 'varRef' && ctx.isDecodedPayload(obj.name) && !use.callerBag;
    const strings = list && (routing || target === '[]string' && !decodedStrings);
    if (strings && call.method === 'safeList' && (routing || use?.assignedTo)) {
        const hashes = routingStrings(ctx, call);
        if (hashes) return hashes;
    }
    const goType = strings ? '[]string' : list ? '[]any' : 'map[string]any';
    const bag = use?.callerBag && !matrix;
    const sync = isSyncMapProp(obj);
    if (sync?.isTyped && (list || sync.valueGoType !== goType)) return;
    // The dynamic key walk normalizes pointer-carried values and nulls.
    if (many && bag && !list) return;

    if (call.method === 'safeList' && obj.kind === 'varRef' && key.kind === 'strLit' && fallback?.kind === 'methodCall'
        && fallback.receiver.kind === 'thisRef' && fallback.method === 'safeList' && fallback.args[0]?.kind === 'varRef'
        && fallback.args[0].name === obj.name && fallback.args[1]?.kind === 'strLit' && !ctx.ownSigs.has('safeList2')
        && (!fallback.args[2] || (fallback.args[2].kind === 'arrayLit' && !fallback.args[2].elements.length))) {
        return emitListMember(ctx, { ...call, method: 'safeList2', args: [obj, key, ...fallback.args.slice(1)] }, strings);
    }
    // A decoded list already has the carrier used by indexed reads. Project
    // each visited row there, not the entire list at the member lookup.
    const nativeRows = obj.kind === 'varRef' && (ctx.lookupVarType(obj.name) === '[][]any'
        || use?.decoded && (ctx.lookupVarType(obj.name) === 'map[string]any' && (key.kind === 'strLit' || key.kind === 'varRef')
            || ctx.lookupVarType(obj.name) === '[]any' && key.kind === 'intLit'));
    if (call.method === 'safeList' && !nativeRows && (use?.mapRows || bag && use?.dictElements) && !strings && (absent || (use.emptyAsNil && fallback.kind === 'arrayLit' && !fallback.elements.length))) {
        const args = emitBaseCallArgs(ctx, call.method, [obj, key]);
        return { code: `this.SafeListMapsTyped(${args.join(', ')})`, goType: '[]map[string]any' };
    }
    const responsePair = pair && use?.decoded && !bag && obj.kind === 'varRef' && ctx.lookupVarType(obj.name) === 'map[string]any'
        && key.kind === 'strLit' && second?.kind === 'strLit' && (absent || fallback.kind === 'arrayLit' && !fallback.elements.length);
    const stringDefault = list && fallback?.kind === 'varRef' && ctx.lookupVarType(fallback.name) === '[]string';
    // A caller can supply a typed string slice even if the empty fallback is a List.
    if (call.method === 'safeList' && (sync || bag) && use?.readOnlyList && use.decl && target === '[]any'
        && key.kind === 'strLit' && !ctx.ownSigs.has('safeStringList') && !strings
        && (ctx.locals?.stringReads(use.decl) === 'indexed' || use.membership || stringDefault
            || fallback?.kind === 'arrayLit' && fallback.elements.length && fallback.elements.every(e => !e.spread && e.expr.kind === 'strLit'))
        && (stringDefault || fallback?.kind === 'arrayLit' && fallback.elements.every(e => !e.spread && e.expr.kind === 'strLit'))) {
        const source = emitExpr(ctx, obj);
        const code = `this.SafeStringList(${source.code}, []any{${escapeGoString(key.value)}})`;
        if (use.emptyAsNil && fallback.kind === 'arrayLit' && !fallback.elements.length) return { code, goType: '[]string' };
        const values = ctx.nextTmp('values');
        const defaultStrings = fallback.kind === 'varRef' ? safeGoName(fallback.name)
            : `[]string{${fallback.elements.map(el => emitExpr(ctx, el.expr).code).join(', ')}}`;
        ctx.hoist(`${values} := ${code}`);
        ctx.hoist(`if ${values} == nil {`);
        ctx.hoist(`\t${values} = ${defaultStrings}`);
        ctx.hoist('}');
        return { code: values, goType: '[]string' };
    }
    if (list && (strings || (pair && !responsePair) || (sync || bag) && (!use?.decl && !use?.assignedTo && !stringDefault || many))) {
        if (many && !strings && ctx.pkgPrefix) return;
        return emitListMember(ctx, call, strings);
    }
    // Leave effectful and polymorphic defaults to the runtime: even a hit
    // must evaluate the fallback argument, in its original argument order.
    let defaultCode: string | undefined;
    let nestedFallback: Extract<IRExpr, { kind: 'methodCall' }> | undefined;
    const sameObject = call.method === 'safeDict' && target === goType && obj.kind === 'varRef'
        && fallback?.kind === 'varRef' && fallback.name === obj.name && ctx.lookupVarType(obj.name) === 'any';
    if (!sameObject && fallback && fallback.kind !== 'nullLit') {
        if ((list && fallback.kind === 'arrayLit' && !fallback.elements.length) || (!list && fallback.kind === 'dictLit' && !fallback.entries.length)) {
            if (!use?.emptyAsNil) defaultCode = `${goType}{}`;
        } else if (!list && fallback.kind === 'methodCall' && fallback.receiver.kind === 'thisRef' && fallback.method === 'account'
            && !fallback.isImplicitApi && !fallback.args.length && !ctx.ownSigs.has(fallback.method)) {
            // Base Account only creates a fresh dictionary; allocate it on miss.
            defaultCode = 'this.Account()';
        } else if (fallback.kind === 'varRef' && ctx.lookupVarType(fallback.name) === goType) {
            defaultCode = safeGoName(fallback.name);
        } else if (list && fallback.kind === 'varRef' && ctx.lookupVarType(fallback.name) === '[]string') {
            defaultCode = `${ctx.pkgPrefix}StringSliceToList(${safeGoName(fallback.name)})`;
        } else if (list && fallback.kind === 'arrayLit' && fallback.elements.every(el => !el.spread && el.expr.kind === 'strLit')) {
            defaultCode = `${goType}{${fallback.elements.map(el => emitExpr(ctx, el.expr).code).join(', ')}}`;
        } else if (list && fallback.kind === 'arrayLit' && fallback.elements.every(el => !el.spread && el.expr.kind === 'varRef')) {
            defaultCode = `[]any{${fallback.elements.map(el => emitExpr(ctx, el.expr).code).join(', ')}}`;
        } else if (!many && obj.kind === 'varRef' && (key.kind === 'strLit' || key.kind === 'intLit' || key.kind === 'varRef')
            && fallback.kind === 'methodCall' && fallback.receiver.kind === 'thisRef' && !fallback.isImplicitApi
            && !ctx.ownSigs.has(fallback.method) && fallback.method === (list ? 'safeList' : 'safeDict')) {
            nestedFallback = fallback;
        } else if (call.method === 'safeList' && target === '[]any') {
            // A decoded envelope may itself be the fallback list.
            if (obj.kind === 'varRef' && fallback.kind === 'varRef' && fallback.name === obj.name && !bag && key.kind === 'strLit'
                && ctx.lookupVarType(obj.name) === 'any' && !/^[+-]?\d+$/.test(key.value)) {
                const source = safeGoName(obj.name);
                const payload = ctx.nextTmp('payload');
                const rows = ctx.nextTmp('rows');
                ctx.hoist(`${payload} := ${source}`);
                ctx.hoist(`if envelope, ok := ${payload}.(map[string]any); ok {`);
                ctx.hoist(`\t${payload} = envelope[${escapeGoString(key.value)}]`);
                ctx.hoist('}');
                ctx.hoist(`${rows}, _ := ${payload}.([]any)`);
                return { code: rows, goType };
            }
            // The default can itself be a native slice or a non-list (for
            // APIs that return a list or an envelope). Project after lookup.
            return emitListMember(ctx, call, false);
        } else return;
    }
    // Validate the key before emitting an effectful source. Nested readers
    // and indexed rows can themselves hoist statements; never reprint them.
    const keyType = key.kind === 'varRef' ? ctx.lookupVarType(key.name) : key.kind === 'strLit' ? 'string' : undefined;
    const stringKey = keyType === 'string' || keyType === '*string';
    const indexKey = key.kind === 'intLit' && key.value >= 0 || keyType === 'int' || keyType === 'int64';
    const subscript = obj.kind === 'dictGet' || obj.kind === 'arrGet';
    const cacheIndex = obj.kind === 'propGet' && obj.prop === 'hashmap'
        && (obj.target.kind === 'varRef' ? ctx.lookupVarType(obj.target.name) === ctx.q('WsArrayCache')
            : obj.target.kind === 'propGet' && obj.target.target.kind === 'thisRef' && GO_WS_CACHE_FIELDS.has(obj.target.prop));
    const inner = obj.kind === 'methodCall' && obj.receiver.kind === 'thisRef' && !obj.isImplicitApi && !ctx.ownSigs.has(obj.method);
    const nestedDict = inner && (obj.method === 'safeDict' || obj.method === 'market' || obj.method === 'safeMarket');
    const nestedList = inner && obj.method === 'safeList';
    const nested = subscript || cacheIndex || nestedDict || nestedList;
    if (nested) {
        if (many || pair || (nestedList ? !indexKey : !stringKey)) return;
        if (subscript && (isUrlsApi(obj) || obj.kind === 'dictGet' && isUrlsApi(obj.target)) && list) return;
    } else if (obj.kind !== 'varRef' && !(obj.kind === 'propGet' && obj.target.kind === 'thisRef')) return;
    const source = ctx.withExprDepth(1, () => emitExpr(ctx, obj, nestedDict || subscript ? 'map[string]any' : undefined));
    let container = source.code;
    const dict = source.goType === 'map[string]any';
    const typed = source.goType === `map[string]${goType}`;
    const cache = !list && (source.goType === ctx.q('ArrayCacheInterface') || source.goType === ctx.q('WsArrayCache'));
    const side = list && source.goType === ctx.q('IOrderBookSide');
    const slice = side || cache || source.goType === '[]any' || source.goType === `[]${goType}`;
    const boxed = source.goType === 'any' && (nested || key.kind === 'strLit' && !/^[+-]?\d+$/.test(key.value));
    const synced = source.goType === '*sync.Map';
    if (nested && (!nestedList && !dict && !typed && !boxed || nestedList && !slice)) {
        const args = [unwrapStructOrSliceForAny(ctx, source), emitExpr(ctx, key).code];
        if (fallback) args.push(emitExpr(ctx, fallback).code);
        return { code: `this.${capitalize(call.method)}(${args.join(', ')})`, goType: 'any' };
    }
    if (!dict && !typed && !slice && !boxed && !synced) return;

    // Bind directly rather than copying every lookup into a second local.
    // Conversions, shadowing and the inner scopes of multi-type/list-key
    // reads still need a separate temporary.
    const decl = use?.decl;
    const boundRead = decl?.isConst && !decl.isMutated && target === goType && !many
        && ctx.locals?.isInitializer(call) && ctx.lookupVarType(decl.name) === undefined;
    const name = boundRead ? safeGoName(decl.name) : ctx.nextTmp(list ? 'rows' : 'dict');
    if (many) {
        if (!dict || key.kind !== 'arrayLit' || key.elements.some(el => el.spread || el.expr.kind !== 'strLit')) return;
        const keys = emitArrayLit(ctx, key);
        if (keys.goType !== '[]string') return;
        const k = ctx.nextTmp('key');
        ctx.hoist(`var ${name} ${goType}`);
        ctx.hoist(`for _, ${k} := range ${keys.code} {`);
        ctx.hoist(`\tif value := ${container}[${k}]; value != nil && value != "" {`);
        ctx.hoist(`\t\t${name}, _ = value.(${goType})`);
        ctx.hoist('\t\tbreak');
        ctx.hoist('\t}');
        ctx.hoist('}');
    } else if (slice) {
        const sum = key.kind === 'methodCall' && key.args.length === 2 && ctx.locals?.isIntegerSum(key);
        if (pair || (!sum && key.kind !== 'intLit' && key.kind !== 'varRef' && key.kind !== 'arith' && key.kind !== 'numAdd')) return;
        if (key.kind === 'intLit' && key.value < 0) return;
        if (key.kind === 'varRef' && !['int', 'int64'].includes(ctx.lookupVarType(key.name) ?? '')) return;
        if ((key.kind === 'arith' || key.kind === 'numAdd') && key.type.kind !== 'int') return;
        const index = ctx.withExprDepth(1, () => emitExpr(ctx, key));
        let i = index.code;
        if (key.kind !== 'intLit' && key.kind !== 'varRef') {
            i = ctx.nextTmp('index');
            ctx.hoist(`var ${i} int64 = ${coerceGoExpr(ctx, index.code, index.goType, 'int64')}`);
        }
        if (side) {
            container = ctx.nextTmp('levels');
            ctx.hoist(`${container} := ${source.code}.GetData()`);
        }
        if (cache) {
            container = ctx.nextTmp('snapshot');
            ctx.hoist(`var ${container} []any`);
            ctx.hoist(`if ${source.code} != nil {`);
            ctx.hoist(`\t${container} = ${source.code}.ToArray()`);
            ctx.hoist('}');
        }
        const bounded = !cache && ctx.views.boundedReads.has(call);
        const pad = bounded ? '' : '\t';
        if (!bounded || boxRow) ctx.hoist(`var ${name} ${boxRow ? 'any' : goType}`);
        if (!bounded) {
            const length = key.kind === 'varRef' && index.goType === 'int' ? `len(${container})` : `int64(len(${container}))`;
            const bounds = key.kind === 'intLit' ? `${i} < len(${container})` : `${i} >= 0 && ${i} < ${length}`;
            ctx.hoist(`if ${bounds} {`);
        }
        const row = `${container}[${i}]`;
        if (boxRow) {
            // Interface payloads must receive an untyped nil for missing rows.
            ctx.hoist(`${pad}if row := ${row}; row != nil {`);
            ctx.hoist(`${pad}\t${name} = row`);
            ctx.hoist(`${pad}}`);
        } else {
            const op = bounded ? ':=' : '=';
            if (cache || source.goType === '[]any') ctx.hoist(`${pad}${name}, _ ${op} ${row}.(${goType})`);
            else ctx.hoist(`${pad}${name} ${op} ${row}`);
        }
        if (!bounded) ctx.hoist('}');
        if (boxRow) return { code: name, goType: 'any' };
    } else {
        const stringCall = key.kind === 'methodCall' && key.receiver.kind === 'thisRef' && !ctx.ownSigs.has(key.method)
            && (key.method === 'safeString' || key.method === 'numberToString');
        const stringItem = key.kind === 'arrGet' && key.target.kind === 'varRef' && ctx.lookupVarType(key.target.name) === '[]string';
        const dynamicItem = !ctx.ownSigs.has('safeString') && dict && key.kind === 'dictGet' && key.target.kind === 'varRef'
            && ctx.lookupVarType(key.target.name) === 'map[string]any' && key.key.kind === 'strLit';
        if (!stringKey && !indexKey && keyType !== '*int64' && !stringCall && !stringItem && !dynamicItem && key.kind !== 'strConcat') return;
        if (pair && (!dict || (second?.kind !== 'strLit' && second?.kind !== 'varRef'))) return;
        if (pair && !stringKey) return;
        const first = dynamicItem && key.kind === 'dictGet'
            ? { code: `this.SafeString(${emitExpr(ctx, key.target).code}, ${emitExpr(ctx, key.key).code})`, goType: '*string' }
            : ctx.withExprDepth(1, () => emitExpr(ctx, key));
        const next = pair ? emitExpr(ctx, second) : undefined;
        if (next && next.goType !== 'string' && next.goType !== '*string') return;
        const pointer = first.goType === '*string' || first.goType === '*int64';
        let keyCode = first.code;
        if (pointer && !isSimpleIdentOrField(first.code)) {
            keyCode = ctx.nextTmp('key');
            ctx.hoist(`${keyCode} := ${first.code}`);
        }
        if (boxed) {
            container = ctx.nextTmp('object');
            ctx.hoist(`${container}, _ := ${source.code}.(map[string]any)`);
            if (sameObject) defaultCode = container;
        }
        let field = pointer ? `*${keyCode}` : keyCode;
        if (key.kind === 'intLit') field = escapeGoString(String(key.value));
        else if (indexKey || keyType === '*int64') {
            ctx.imports.useStd('strconv');
            field = `strconv.FormatInt(${first.goType === 'int' ? `int64(${field})` : field}, 10)`;
        }
        const viewed = synced && sync && viewedTables.has(sync.prop);
        const read = viewed ? `${ctx.pkgPrefix}SafeMapView(${container})[${field}]`
            : synced ? `${ctx.pkgPrefix}SafeMapGet(${container}, ${field})` : `${container}[${field}]`;
        if (synced && !viewed && sync?.prop === 'options' && key.kind !== 'strLit') {
            ctx.hoist(`var ${name} ${goType}`);
            ctx.hoist(`if ${container} != nil${pointer ? ` && ${keyCode} != nil` : ''} {`);
            const value = ctx.nextTmp('value');
            ctx.hoist(`\t${value}, _ := ${container}.Load(${field})`);
            ctx.hoist(`\t${name}, _ = ${value}.(${goType})`);
            ctx.hoist('}');

        } else if (stringDefault && (bag || sync) && !pointer && !typed) {
            const raw = ctx.nextTmp('field');
            ctx.hoist(`${raw} := ${read}`);
            ctx.hoist(`${name}, _ := ${raw}.([]any)`);
            ctx.hoist(`if ids, ok := ${raw}.([]string); ok {`);
            ctx.hoist(`\t${name} = ${ctx.pkgPrefix}StringSliceToList(ids)`);
            ctx.hoist('}');
        } else if (sync?.isTyped) {
            ctx.hoist(`${name} := this.${capitalize(sync.prop)}.Get(${first.code})`);
        } else if (pointer) {
            ctx.hoist(`var ${name} ${goType}`);
            ctx.hoist(`if ${keyCode} != nil {`);
            ctx.hoist(typed ? `\t${name} = ${read}` : `\t${name}, _ = ${read}.(${goType})`);
            ctx.hoist('}');
        } else if (typed) {
            ctx.hoist(`${name} := ${read}`);
        } else {
            ctx.hoist(`${name}, _ := ${read}.(${goType})`);
        }
        if (next) {
            const ptr = next.goType === '*string';
            ctx.hoist(`if ${name} == nil${ptr ? ` && ${next.code} != nil` : ''} {`);
            const secondRead = `${container}[${ptr ? '*' : ''}${next.code}]`;
            ctx.hoist(`\t${name}, _ = ${secondRead}.(${goType})`);
            ctx.hoist('}');
        }
    }
    if (nestedFallback) {
        const fb = emitSafeCollectionRead(ctx, nestedFallback);
        defaultCode = fb && fb.goType === goType ? fb.code : coerceValue(ctx, fb ?? emitExpr(ctx, nestedFallback), goType);
    }
    if (defaultCode) {
        ctx.hoist(`if ${name} == nil {`);
        ctx.hoist(`\t${name} = ${defaultCode}`);
        ctx.hoist('}');
    }
    return { code: name, goType, boundRead };
}

// Lower SafeBool / SafeBool2 / SafeBoolN natively on maps, *sync.Map, slices and boxed dicts.
// Strict bool semantics: only real Go bool values match (not "true", 1, 0, nil).
// Map/slice/sync.Map store boundaries unwrap *bool into plain bool or untyped nil.
function emitSafeBoolRead(ctx: GoEmitCtx, call: Extract<IRExpr, { kind: 'methodCall' }>, expected?: string): GoExprResult | undefined {
    const decl = ctx.boundBoolDecl;
    ctx.boundBoolDecl = undefined;
    const [obj, key, second] = call.args;
    const pair = call.method === 'safeBool2';
    const many = call.method === 'safeBoolN';
    const defaultArg = call.args[pair ? 3 : 2];
    if (!key || (pair && !second) || call.args.length > (pair ? 4 : 3) || call.isImplicitApi || ctx.ownSigs.has(call.method) || subscriptionOwner(ctx, obj)) return;

    // Leave effectful defaults to SafeBool so eager evaluation and argument order stay intact.
    let defaultKind: 'none' | 'false' | 'true' | 'boolVar' | 'boolPtrVar' | 'pureBoolExpr';
    let defaultVarCode: string | undefined;
    const isPureNestedSafeBool = (e: IRExpr): e is Extract<IRExpr, { kind: 'methodCall' }> => {
        if (e.kind !== 'methodCall' || e.receiver.kind !== 'thisRef' || e.method !== 'safeBool'
            || e.isImplicitApi || ctx.ownSigs.has('safeBool') || e.args.length !== 3) return false;
        const [dObj, dKey, dDef] = e.args;
        if (dKey.kind !== 'strLit' || dDef.kind !== 'boolLit') return false;
        if (dObj.kind === 'varRef') {
            const t = ctx.lookupVarType(dObj.name);
            return t === 'map[string]any' || t === 'map[string]bool' || t === '*sync.Map';
        }
        if (dObj.kind === 'propGet' && dObj.target.kind === 'thisRef') {
            const s = isSyncMapProp(dObj);
            return (!!s && !s.isTyped) || ['has', 'urls', 'timeframes', 'exceptions', 'headers'].includes(dObj.prop);
        }
        return false;
    };
    if (!defaultArg || defaultArg.kind === 'nullLit') {
        defaultKind = 'none';
    } else if (defaultArg.kind === 'boolLit') {
        defaultKind = defaultArg.value ? 'true' : 'false';
    } else if (defaultArg.kind === 'varRef') {
        const dt = ctx.lookupVarType(defaultArg.name);
        if (dt === 'bool') {
            defaultKind = 'boolVar';
            defaultVarCode = safeGoName(defaultArg.name);
        } else if (dt === '*bool') {
            defaultKind = 'boolPtrVar';
            defaultVarCode = safeGoName(defaultArg.name);
        } else return;
    } else if (isPureNestedSafeBool(defaultArg)) {
        defaultKind = 'pureBoolExpr';
    } else return;

    const isPresence = expected === 'presence';
    const isLitCmp = expected === 'eqTrue' || expected === 'neqTrue' || expected === 'eqFalse' || expected === 'neqFalse';
    if ((isPresence || isLitCmp) && (pair || many || defaultKind !== 'none')) return;

    const nonNilDefault = defaultKind === 'false' || defaultKind === 'true' || defaultKind === 'boolVar' || defaultKind === 'pureBoolExpr';
    // Never constant-fold an explicit null check on a non-nil-default SafeBool.
    if (expected === 'nullable' && nonNilDefault) return;

    const wantType: 'bool' | '*bool' | 'any' =
        expected === 'bool' || isPresence || isLitCmp ? 'bool'
        : expected === '*bool' || expected === 'nullable' ? '*bool'
        : expected === 'any' ? (nonNilDefault ? 'bool' : 'any')
        : nonNilDefault ? 'bool' : '*bool';

    const declIrGo = decl ? ctx.irTypeToGo(decl.varType, { structAsMap: true }) : undefined;
    const canBind = !!decl && !isPresence && !isLitCmp && !ctx.locals?.checksShape(decl) && ctx.lookupVarType(decl.name) === undefined
        && (declIrGo === '*bool' || declIrGo === 'bool' || declIrGo === 'any')
        && (wantType === '*bool' || (wantType === 'bool' && !ctx.locals?.checksNull(decl)));

    let defaultExprCode: string | undefined;
    const ensureDefaultExpr = () => {
        if (defaultKind === 'pureBoolExpr' && defaultExprCode === undefined) {
            defaultExprCode = ctx.withExprDepth(1, () => emitExpr(ctx, defaultArg!, 'bool').code);
        }
        return defaultExprCode!;
    };
    const hoistInit = (name: string) => {
        if (wantType === 'bool') {
            if (defaultKind === 'true') ctx.hoist(`var ${name} bool = true`);
            else if (defaultKind === 'boolVar') ctx.hoist(`var ${name} bool = ${defaultVarCode}`);
            else if (defaultKind === 'pureBoolExpr') ctx.hoist(`var ${name} bool = ${ensureDefaultExpr()}`);
            else if (defaultKind === 'boolPtrVar') ctx.hoist(`var ${name} bool = ${defaultVarCode} != nil && *${defaultVarCode}`);
            else ctx.hoist(`var ${name} bool`);
        } else if (wantType === '*bool') {
            if (defaultKind === 'boolPtrVar') ctx.hoist(`var ${name} *bool = ${defaultVarCode}`);
            else ctx.hoist(`var ${name} *bool`);
        } else {
            ctx.hoist(`var ${name} any`);
            if (defaultKind === 'boolPtrVar') {
                ctx.hoist(`if ${defaultVarCode} != nil {`);
                ctx.hoist(`\t${name} = *${defaultVarCode}`);
                ctx.hoist('}');
            }
        }
    };
    const assignV = (name: string, v: string) => wantType === '*bool' ? `${name} = &${v}` : `${name} = ${v}`;
    const hoistDefaultFallback = (name: string) => {
        if (wantType !== '*bool') return;
        if (defaultKind === 'false' || defaultKind === 'true' || defaultKind === 'boolVar' || defaultKind === 'pureBoolExpr') {
            ctx.hoist(`if ${name} == nil {`);
            ctx.hoist(`\tv := ${defaultKind === 'boolVar' ? defaultVarCode : defaultKind === 'pureBoolExpr' ? ensureDefaultExpr() : defaultKind}`);
            ctx.hoist(`\t${name} = &v`);
            ctx.hoist('}');
        }
    };

    // 1. Slice receiver: []any or []bool with non-negative int / int64 index.
    if (!pair && !many && obj.kind === 'varRef') {
        const objType = ctx.lookupVarType(obj.name);
        if (objType === '[]any' || objType === '[]bool') {
            const isIntLit = key.kind === 'intLit' && key.value >= 0;
            const isIntVar = key.kind === 'varRef' && ['int', 'int64'].includes(ctx.lookupVarType(key.name) ?? '');
            if (!isIntLit && !isIntVar) return;
            const sliceCode = safeGoName(obj.name);
            const isBoolSlice = objType === '[]bool';
            const index = ctx.withExprDepth(1, () => emitExpr(ctx, key));
            const i = index.code;
            const lenExpr = isIntLit || index.goType === 'int' ? `len(${sliceCode})` : `int64(len(${sliceCode}))`;
            const inBounds = isIntLit ? `${i} < ${lenExpr}` : `${i} >= 0 && ${i} < ${lenExpr}`;
            const outBounds = isIntLit ? `${i} >= ${lenExpr}` : `${i} < 0 || ${i} >= ${lenExpr}`;
            const elem = `${sliceCode}[${i}]`;
            if (isPresence) {
                if (isBoolSlice) return { code: inBounds, goType: 'bool' };
                const okVar = ctx.nextTmp('ok');
                ctx.hoist(`var ${okVar} bool`);
                ctx.hoist(`if ${inBounds} {`);
                ctx.hoist(`\t_, ${okVar} = ${elem}.(bool)`);
                ctx.hoist('}');
                return { code: okVar, goType: 'bool' };
            }
            if (isLitCmp) {
                const isEq = expected === 'eqTrue' || expected === 'eqFalse';
                const lit = expected === 'eqTrue' || expected === 'neqTrue' ? 'true' : 'false';
                if (isBoolSlice) {
                    const match = lit === 'true' ? elem : `!${elem}`;
                    const mismatch = lit === 'true' ? `!${elem}` : elem;
                    return { code: isEq ? `${inBounds} && ${match}` : `${outBounds} || ${mismatch}`, goType: 'bool' };
                }
                return { code: isEq ? `${inBounds} && ${elem} == ${lit}` : `${outBounds} || ${elem} != ${lit}`, goType: 'bool' };
            }
            if (wantType === 'bool' && (defaultKind === 'false' || defaultKind === 'none' || defaultKind === 'true')) {
                if (defaultKind === 'true') {
                    return { code: isBoolSlice ? `${outBounds} || ${elem}` : `${outBounds} || ${elem} != false`, goType: 'bool' };
                }
                return { code: isBoolSlice ? `${inBounds} && ${elem}` : `${inBounds} && ${elem} == true`, goType: 'bool' };
            }
            const name = canBind ? safeGoName(decl!.name) : ctx.nextTmp('flag');
            hoistInit(name);
            ctx.hoist(`if ${inBounds} {`);
            if (isBoolSlice) {
                ctx.hoist(`\tv := ${elem}`);
                ctx.hoist(`\t${assignV(name, 'v')}`);
            } else {
                ctx.hoist(`\tif v, ok := ${elem}.(bool); ok {`);
                ctx.hoist(`\t\t${assignV(name, 'v')}`);
                ctx.hoist('\t}');
            }
            ctx.hoist('}');
            hoistDefaultFallback(name);
            return { code: name, goType: wantType, boundRead: canBind };
        }
    }

    const isNonNumericStrLit = (e: IRExpr): e is Extract<IRExpr, { kind: 'strLit' }> =>
        e.kind === 'strLit' && !/^[+-]?\d+$/.test(e.value);

    // 2. SafeBoolN: stops on the first present non-empty value (matching SafeValueN).
    if (many) {
        if (key.kind !== 'arrayLit' || !key.elements.length || !key.elements.every(el => !el.spread && el.expr.kind === 'strLit')) return;
        const allNonNum = key.elements.every(el => isNonNumericStrLit(el.expr));
        const sync = isSyncMapProp(obj);
        const okVar = obj.kind === 'varRef' && (() => {
            const t = ctx.lookupVarType(obj.name);
            return t === 'map[string]any' || t === 'map[string]bool' || t === '*sync.Map' || (t === 'any' && allNonNum);
        })();
        const okProp = obj.kind === 'propGet' && obj.target.kind === 'thisRef'
            && ((!!sync && !sync.isTyped) || ['has', 'urls', 'timeframes', 'exceptions', 'headers'].includes(obj.prop));
        if (!okVar && !okProp) return;
        const source = ctx.withExprDepth(1, () => emitExpr(ctx, obj));
        let container = source.code;
        const isBoolDict = source.goType === 'map[string]bool';
        const isSynced = source.goType === '*sync.Map';
        const isViewed = isSynced && !!sync && viewedTables.has(sync.prop);
        if (source.goType === 'any') {
            container = ctx.nextTmp('m');
            ctx.hoist(`${container}, _ := ${source.code}.(map[string]any)`);
        } else if (!isSimpleIdentOrField(container)) {
            const tmp = ctx.nextTmp('m');
            ctx.hoist(`${tmp} := ${container}`);
            container = tmp;
        }
        const readExpr = (f: string) => isViewed ? `${ctx.pkgPrefix}SafeMapView(${container})[${f}]`
            : isSynced ? `${ctx.pkgPrefix}SafeMapGet(${container}, ${f})` : `${container}[${f}]`;
        const keysLit = `[]string{${key.elements.map(el => escapeGoString((el.expr as Extract<IRExpr, { kind: 'strLit' }>).value)).join(', ')}}`;
        const name = canBind ? safeGoName(decl!.name) : ctx.nextTmp('flag');
        const k = ctx.nextTmp('key');
        hoistInit(name);
        ctx.hoist(`for _, ${k} := range ${keysLit} {`);
        if (isBoolDict) {
            ctx.hoist(`\tif v, ok := ${readExpr(k)}; ok {`);
            ctx.hoist(`\t\t${assignV(name, 'v')}`);
            ctx.hoist('\t\tbreak');
            ctx.hoist('\t}');
        } else {
            ctx.hoist(`\tif val := ${readExpr(k)}; val != nil && val != "" {`);
            ctx.hoist('\t\tif v, ok := val.(bool); ok {');
            ctx.hoist(`\t\t\t${assignV(name, 'v')}`);
            ctx.hoist('\t\t}');
            ctx.hoist('\t\tbreak');
            ctx.hoist('\t}');
        }
        ctx.hoist('}');
        hoistDefaultFallback(name);
        return { code: name, goType: wantType, boundRead: canBind };
    }

    // 3. Dictionary / *sync.Map / boxed any receiver for SafeBool and SafeBool2.
    type KeyKind = 'strLit' | 'strExpr' | 'ptrStr' | 'intLit' | 'intExpr' | 'ptrInt';
    const classifyKey = (k: IRExpr): KeyKind | undefined => {
        if (k.kind === 'strLit') return 'strLit';
        if (k.kind === 'strConcat') return 'strExpr';
        if (k.kind === 'intLit') return 'intLit';
        if (k.kind === 'varRef') {
            const t = ctx.lookupVarType(k.name);
            if (t === 'string') return 'strExpr';
            if (t === '*string') return 'ptrStr';
            if (t === 'int' || t === 'int64') return 'intExpr';
            if (t === '*int64') return 'ptrInt';
            return undefined;
        }
        if (k.kind === 'arrGet' && k.target.kind === 'varRef' && ctx.lookupVarType(k.target.name) === '[]string') return 'strExpr';
        return undefined;
    };
    const k1Kind = classifyKey(key);
    if (!k1Kind) return;
    if (isLitCmp && (k1Kind === 'ptrStr' || k1Kind === 'ptrInt')) return;
    const k2Kind = pair ? classifyKey(second!) : undefined;
    if (pair && !k2Kind) return;

    const sync = isSyncMapProp(obj);
    const subscript = obj.kind === 'dictGet' || obj.kind === 'arrGet';
    const nestedDict = obj.kind === 'methodCall' && obj.receiver.kind === 'thisRef' && !obj.isImplicitApi && !ctx.ownSigs.has(obj.method)
        && (obj.method === 'safeDict' || obj.method === 'market' || obj.method === 'safeMarket');
    const nested = subscript || nestedDict;
    const nonNumKeys = isNonNumericStrLit(key) && (!pair || isNonNumericStrLit(second!));

    if (obj.kind === 'varRef') {
        const t = ctx.lookupVarType(obj.name);
        if (t === 'any') {
            if (!nonNumKeys) return;
        } else if (t !== 'map[string]any' && t !== 'map[string]bool' && t !== '*sync.Map') return;
    } else if (obj.kind === 'propGet' && obj.target.kind === 'thisRef') {
        if (!(sync && !sync.isTyped) && !['has', 'urls', 'timeframes', 'exceptions', 'headers'].includes(obj.prop)) return;
    } else if (nested) {
        if (subscript && !nonNumKeys) return;
    } else return;

    const source = ctx.withExprDepth(1, () => emitExpr(ctx, obj, nestedDict ? 'map[string]any' : undefined));
    if (source.goType !== 'map[string]any' && source.goType !== 'map[string]bool' && source.goType !== '*sync.Map'
        && !(source.goType === 'any' && nonNumKeys)) {
        // Nested source already emitted; fall back to SafeBool without re-emitting it.
        const args = [unwrapStructOrSliceForAny(ctx, source), ctx.withExprDepth(2, () => emitExpr(ctx, key).code)];
        if (pair) args.push(ctx.withExprDepth(2, () => emitExpr(ctx, second!).code));
        if (defaultArg) args.push(ctx.withExprDepth(2, () => emitExpr(ctx, defaultArg).code));
        const fallbackCall = `this.${capitalize(call.method)}(${args.join(', ')})`;
        if (isPresence) return { code: `${fallbackCall} != nil`, goType: 'bool' };
        if (isLitCmp) {
            const isEq = expected === 'eqTrue' || expected === 'eqFalse';
            const positive = expected === 'eqTrue' || expected === 'neqFalse';
            const ptr = ctx.nextTmp('flag');
            ctx.hoist(`${ptr} := ${fallbackCall}`);
            return { code: `(${ptr} ${isEq ? '!= nil &&' : '== nil ||'} ${positive ? '' : '!'}*${ptr})`, goType: 'bool' };
        }
        return { code: fallbackCall, goType: '*bool' };
    }

    let container = source.code;
    const isBoolDict = source.goType === 'map[string]bool';
    const isSynced = source.goType === '*sync.Map';
    const isViewed = isSynced && !!sync && viewedTables.has(sync.prop);
    if (source.goType === 'any') {
        container = ctx.nextTmp('m');
        ctx.hoist(`${container}, _ := ${source.code}.(map[string]any)`);
    } else if (pair && !isSimpleIdentOrField(container)) {
        const tmp = ctx.nextTmp('m');
        ctx.hoist(`${tmp} := ${container}`);
        container = tmp;
    }
    const readExpr = (f: string) => isViewed ? `${ctx.pkgPrefix}SafeMapView(${container})[${f}]`
        : isSynced ? `${ctx.pkgPrefix}SafeMapGet(${container}, ${f})` : `${container}[${f}]`;

    const emitKey = (k: IRExpr): { field: string; guard?: string } => {
        const r = ctx.withExprDepth(2, () => emitExpr(ctx, k));
        if (k.kind === 'intLit') return { field: escapeGoString(String(k.value)) };
        if (r.goType === 'string') return { field: r.code };
        if (r.goType === '*string') {
            const kv = isSimpleIdentOrField(r.code) ? r.code : (() => {
                const t = ctx.nextTmp('key');
                ctx.hoist(`${t} := ${r.code}`);
                return t;
            })();
            return { field: `*${kv}`, guard: `${kv} != nil` };
        }
        ctx.imports.useStd('strconv');
        if (r.goType === '*int64') {
            const kv = isSimpleIdentOrField(r.code) ? r.code : (() => {
                const t = ctx.nextTmp('key');
                ctx.hoist(`${t} := ${r.code}`);
                return t;
            })();
            return { field: `strconv.FormatInt(*${kv}, 10)`, guard: `${kv} != nil` };
        }
        return { field: `strconv.FormatInt(${r.goType === 'int' ? `int64(${r.code})` : r.code}, 10)` };
    };

    const k1 = emitKey(key);
    const r1 = readExpr(k1.field);

    if (isPresence) {
        const okVar = ctx.nextTmp('ok');
        if (!k1.guard) {
            ctx.hoist(isBoolDict ? `_, ${okVar} := ${r1}` : `_, ${okVar} := ${r1}.(bool)`);
        } else {
            ctx.hoist(`var ${okVar} bool`);
            ctx.hoist(`if ${k1.guard} {`);
            ctx.hoist(isBoolDict ? `\t_, ${okVar} = ${r1}` : `\t_, ${okVar} = ${r1}.(bool)`);
            ctx.hoist('}');
        }
        return { code: okVar, goType: 'bool' };
    }
    if (isLitCmp) {
        const isEq = expected === 'eqTrue' || expected === 'eqFalse';
        const lit = expected === 'eqTrue' || expected === 'neqTrue' ? 'true' : 'false';
        if (isBoolDict) {
            const vVar = ctx.nextTmp('v');
            const okVar = ctx.nextTmp('ok');
            ctx.hoist(`${vVar}, ${okVar} := ${r1}`);
            const test = lit === 'true' ? vVar : `!${vVar}`;
            const negTest = lit === 'true' ? `!${vVar}` : vVar;
            return { code: isEq ? `(${okVar} && ${test})` : `(!${okVar} || ${negTest})`, goType: 'bool' };
        }
        return { code: `${r1} ${isEq ? '==' : '!='} ${lit}`, goType: 'bool' };
    }

    // Inline fast path for single-key safeBool with non-nil key and literal bool/none default.
    if (!pair && !k1.guard && wantType === 'bool' && (defaultKind === 'false' || defaultKind === 'none' || defaultKind === 'true')) {
        if (isBoolDict) {
            if (defaultKind !== 'true') return { code: r1, goType: 'bool' };
        } else {
            return { code: defaultKind === 'true' ? `${r1} != false` : `${r1} == true`, goType: 'bool' };
        }
    }

    const name = canBind ? safeGoName(decl!.name) : ctx.nextTmp('flag');
    if (!pair) {
        if (k1.guard && wantType === 'bool' && !isBoolDict && (defaultKind === 'false' || defaultKind === 'none' || defaultKind === 'true')) {
            hoistInit(name);
            ctx.hoist(`if ${k1.guard} {`);
            ctx.hoist(`\t${name} = ${defaultKind === 'true' ? `${r1} != false` : `${r1} == true`}`);
            ctx.hoist('}');
            return { code: name, goType: wantType, boundRead: canBind };
        }
        hoistInit(name);
        const pad = k1.guard ? '\t' : '';
        if (k1.guard) ctx.hoist(`if ${k1.guard} {`);
        ctx.hoist(isBoolDict ? `${pad}if v, ok := ${r1}; ok {` : `${pad}if v, ok := ${r1}.(bool); ok {`);
        ctx.hoist(`${pad}\t${assignV(name, 'v')}`);
        ctx.hoist(`${pad}}`);
        if (k1.guard) ctx.hoist('}');
        hoistDefaultFallback(name);
        return { code: name, goType: wantType, boundRead: canBind };
    }

    const k2 = emitKey(second!);
    const r2 = readExpr(k2.field);
    if (!k1.guard && !k2.guard) {
        if (wantType === 'bool' && !isBoolDict && (defaultKind === 'false' || defaultKind === 'none' || defaultKind === 'true')) {
            ctx.hoist(`var ${name} bool`);
            ctx.hoist(`if v, ok := ${r1}.(bool); ok {`);
            ctx.hoist(`\t${name} = v`);
            ctx.hoist('} else {');
            ctx.hoist(`\t${name} = ${defaultKind === 'true' ? `${r2} != false` : `${r2} == true`}`);
            ctx.hoist('}');
            return { code: name, goType: wantType, boundRead: canBind };
        }
        hoistInit(name);
        ctx.hoist(isBoolDict ? `if v, ok := ${r1}; ok {` : `if v, ok := ${r1}.(bool); ok {`);
        ctx.hoist(`\t${assignV(name, 'v')}`);
        ctx.hoist(isBoolDict ? `} else if v, ok := ${r2}; ok {` : `} else if v, ok := ${r2}.(bool); ok {`);
        ctx.hoist(`\t${assignV(name, 'v')}`);
        ctx.hoist('}');
        hoistDefaultFallback(name);
        return { code: name, goType: wantType, boundRead: canBind };
    }

    hoistInit(name);
    const found = ctx.nextTmp('ok');
    ctx.hoist(`${found} := false`);
    const pad1 = k1.guard ? '\t' : '';
    if (k1.guard) ctx.hoist(`if ${k1.guard} {`);
    ctx.hoist(isBoolDict ? `${pad1}if v, ok := ${r1}; ok {` : `${pad1}if v, ok := ${r1}.(bool); ok {`);
    ctx.hoist(`${pad1}\t${assignV(name, 'v')}`);
    ctx.hoist(`${pad1}\t${found} = true`);
    ctx.hoist(`${pad1}}`);
    if (k1.guard) ctx.hoist('}');
    ctx.hoist(`if !${found}${k2.guard ? ` && ${k2.guard}` : ''} {`);
    ctx.hoist(isBoolDict ? `\tif v, ok := ${r2}; ok {` : `\tif v, ok := ${r2}.(bool); ok {`);
    ctx.hoist(`\t\t${assignV(name, 'v')}`);
    ctx.hoist('\t}');
    ctx.hoist('}');
    hoistDefaultFallback(name);
    return { code: name, goType: wantType, boundRead: canBind };
}

// The outer OHLCV book is a typed SyncMap. Both forms of symbol lookup
// yield a map whose entries are live caches, never JSON scalar boxes.
function emitCacheValue(ctx: GoEmitCtx, obj: IRExpr, key: IRExpr): GoExprResult | undefined {
    const clients = obj.kind === 'propGet' && obj.target.kind === 'thisRef' && obj.prop === 'clients';
    const symbol = obj.kind === 'dictGet' && isSyncMapProp(obj.target)?.prop === 'ohlcvs' ? obj.key
        : obj.kind === 'methodCall' && obj.receiver.kind === 'thisRef' && obj.method === 'safeDict' && obj.args.length === 2
            && isSyncMapProp(obj.args[0])?.prop === 'ohlcvs' ? obj.args[1] : undefined;
    if (!clients && !symbol) return;
    // A nil timeframe skips the index operation, so do not move an effectful
    // symbol expression into that guard.
    const id = symbol?.kind === 'cast' && symbol.targetType.kind === 'string' ? symbol.expr : symbol;
    if (id && id.kind !== 'varRef' && id.kind !== 'strLit') return;
    const index = key.kind === 'cast' && key.targetType.kind === 'string' ? key.expr : key;
    if (index.kind === 'varRef') {
        const type = ctx.lookupVarType(index.name);
        if (type !== 'string' && type !== '*string') return;
    } else if (index.kind !== 'strLit' && !(index.kind === 'propGet' && index.prop === 'url' && index.target.kind === 'varRef'
        && ctx.lookupVarType(index.target.name) === ctx.q('ClientInterface'))) return;
    const book = symbol ? `this.Ohlcvs.Get(${emitExpr(ctx, symbol).code})` : 'this.Clients';
    const k = emitExpr(ctx, index);
    const nullable = k.goType === '*string';
    const lookup = `${book}[${nullable ? '*' : ''}${k.code}]`;
    if (!clients && !nullable) return { code: lookup, goType: 'any' };
    const value = ctx.nextTmp(clients ? 'wsClient' : 'cache');
    const goType = ctx.q(clients ? 'ClientInterface' : 'WsArrayCache');
    const pad = nullable ? '\t' : '';
    ctx.hoist(`var ${value} ${goType}`);
    if (nullable) ctx.hoist(`if ${k.code} != nil {`);
    if (clients) {
        // A nil *WSClient must not become a non-nil interface.
        ctx.hoist(`${pad}if found := ${lookup}; found != nil {`);
        ctx.hoist(`${pad}\t${value} = found`);
        ctx.hoist(`${pad}}`);
    } else {
        ctx.hoist(`\t${value}, _ = ${lookup}.(${goType})`);
    }
    if (nullable) ctx.hoist('}');
    return { code: value, goType };
}

function emitMethodCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'methodCall' }>, expected?: string): GoExprResult {
    const cell = expr.method === 'safeString' && ctx.locals?.stringCells.get(expr);
    if (cell) return { code: `&${cell}`, goType: '*string' };
    const p = ctx.pkgPrefix;

    // 1. this.<method>(...)
    if (expr.receiver.kind === 'thisRef') {
        const mName = expr.method;
        // The outer safe reader already normalizes its container. An empty
        // string and an absent container both yield its default.
        if (mName === 'safeValue' && !ctx.ownSigs.has(mName) && expr.args.length === 2 && expr.args[1].kind === 'varRef') {
            const inner = expr.args[0];
            if (inner?.kind === 'methodCall' && inner.receiver.kind === 'thisRef' && inner.method === 'safeValue' && inner.args.length === 2
                && inner.args[0].kind === 'varRef' && ctx.lookupVarType(inner.args[0].name) === 'map[string]any' && inner.args[1].kind === 'strLit') {
                const source = `${safeGoName(inner.args[0].name)}[${escapeGoString(inner.args[1].value)}]`;
                return { code: `this.SafeValue(${source}, ${emitExpr(ctx, expr.args[1]).code})`, goType: 'any' };
            }
        }
        // The socket registry is a typed map. Extend only understands JSON
        // dictionaries; retain the client pointers through a shallow copy and
        // Object.values, then use the public snapshot accessor on each client.
        if (mName === 'extend' && !ctx.ownSigs.has(mName) && expr.args.length === 2
            && expr.args[0].kind === 'dictLit' && !expr.args[0].entries.length && expr.args[1].kind === 'varRef') {
            const type = ctx.lookupVarType(expr.args[1].name);
            const name = safeGoName(expr.args[1].name);
            if (type === '*sync.Map') return { code: `${p}SafeMapToMap(${name})`, goType: 'map[string]any' };
            if (type === ctx.q('map[string]*WSClient')) {
                ctx.imports.useStd('maps');
                return { code: `maps.Clone(${name})`, goType: type };
            }
        }
        if (mName === 'safeDict' && !ctx.ownSigs.has(mName) && expr.args[0]?.kind === 'varRef') {
            const [source, key, fallback] = expr.args;
            const type = ctx.lookupVarType(source.name);
            if (type === ctx.q('[]*WSClient') && !fallback && key?.kind === 'varRef' && ctx.lookupVarType(key.name) === 'int64') {
                const list = safeGoName(source.name);
                const i = safeGoName(key.name);
                if (ctx.views.boundedReads.has(expr)) return { code: `${list}[${i}]`, goType: ctx.q('*WSClient') };
                const client = ctx.nextTmp('client');
                ctx.hoist(`var ${client} *${p}WSClient`);
                ctx.hoist(`if ${i} >= 0 && ${i} < int64(len(${list})) {`);
                ctx.hoist(`\t${client} = ${list}[${i}]`);
                ctx.hoist('}');
                return { code: client, goType: ctx.q('*WSClient') };
            }
            if (type === ctx.q('*WSClient') && key?.kind === 'strLit' && key.value === 'subscriptions'
                && fallback?.kind === 'dictLit' && !fallback.entries.length) {
                const subscriptions = ctx.nextTmp('subscriptions');
                const client = safeGoName(source.name);
                ctx.hoist(`${subscriptions} := map[string]any{}`);
                ctx.hoist(`if ${client} != nil {`);
                ctx.hoist(`\t${subscriptions} = ${client}.SubscriptionsSnapshot()`);
                ctx.hoist('}');
                return { code: subscriptions, goType: 'map[string]any' };
            }
        }
        if (mName === 'safeDict' && !ctx.ownSigs.has(mName)) {
            const [source, index, fallback] = expr.args;
            if (source?.kind === 'methodCall' && source.receiver.kind === 'thisRef' && !ctx.ownSigs.has(source.method)
                && ['handleOptionAndParams', 'handleOptionAndParams2'].includes(source.method)
                && index?.kind === 'intLit' && index.value === 1 && fallback?.kind === 'dictLit' && !fallback.entries.length) {
                const pair = ctx.unpackCall(source);
                const params = ctx.nextTmp('params');
                ctx.hoist(`_, ${params} := ${pair.code}`);
                ctx.hoist(`if ${params} == nil {`);
                ctx.hoist(`\t${params} = map[string]any{}`);
                ctx.hoist('}');
                return { code: params, goType: 'map[string]any' };
            }
        }
        if (!ctx.ownSigs.has(mName) && (mName === 'safeInteger' || mName === 'safeString')) {
            const [source, index, fallback] = expr.args;
            if (index?.kind === 'intLit' && index.value === 0 && expr.args.length <= 3) {
                // Reading the first option does not require allocating and
                // indexing a temporary []any for both results of the call.
                if (mName === 'safeString' && !fallback && source.kind === 'methodCall' && source.receiver.kind === 'thisRef'
                    && (source.method === 'handleOptionAndParams' || source.method === 'handleOptionAndParams2')
                    && !ctx.ownSigs.has(source.method)) {
                    const pair = ctx.unpackCall(source);
                    const option = ctx.nextTmp('option');
                    ctx.hoist(`${option}, _ := ${pair.code}`);
                    // Without a string default the option may be a numeric ID.
                    return { code: pair.goType.startsWith('tuple:*string,') ? option : `this.NumberToString(${option})`, goType: '*string' };
                }
                if (mName === 'safeInteger' && source.kind === 'arrayLit' && source.elements.length === 1 && !source.elements[0].spread
                    && (!fallback || fallback.kind === 'intLit')) {
                    const item = source.elements[0].expr;
                    if (item.kind === 'varRef' && ctx.lookupVarType(item.name) === '*int64') {
                        const value = emitExpr(ctx, item);
                        if (!fallback) return value;
                        const tmp = ctx.nextTmp('integer');
                        ctx.hoist(`var ${tmp} int64 = ${fallback.value}`);
                        ctx.hoist(`if ${value.code} != nil {`);
                        ctx.hoist(`\t${tmp} = *${value.code}`);
                        ctx.hoist('}');
                        return { code: `&${tmp}`, goType: '*int64' };
                    }
                }
            }
        }
        if (mName === 'safeDict' || mName === 'safeValue') {
            const obj = expr.args[0];
            if (obj?.kind === 'varRef' && ctx.lookupVarType(obj.name) === ctx.q('PredictionOutcome') && outcomeInfo(expr) && !ctx.ownSigs.has(mName)) {
                const info = ctx.nextTmp('info');
                ctx.hoist(`${info} := ${safeGoName(obj.name)}.Info`);
                ctx.hoist(`if ${info} == nil {`);
                ctx.hoist(`\t${info} = map[string]any{}`);
                ctx.hoist('}');
                return { code: info, goType: 'map[string]any' };
            }
            const row = structRead(ctx, expr, arg => emitExpr(ctx, arg), type => GO_STRUCT_CONVS[stripPkgPrefix(type)]?.toMap);
            if (row) return row;
        }
        if (mName === 'toArray' && expr.args.length === 1 && !ctx.ownSigs.has(mName) && !ctx.inheritedSig(expr)) {
            const source = emitExpr(ctx, expr.args[0]);
            if (source.goType === '[]any') return source;
            return { code: `this.ToArray(${unwrapStructOrSliceForAny(ctx, source)})`, goType: '[]any' };
        }
        if (/^safe(?:Dict|List)[2N]?$/.test(mName)) {
            const read = emitSafeCollectionRead(ctx, expr);
            if (read) return read;
        }

        if (ctx.isPrediction && ['loadOutcome', 'loadOutcomes', 'waitForTransactionReceipt', 'filterByOutcomeSinceLimit', 'filterByOutcomesSinceLimit'].includes(mName)) {
            const filter = mName.startsWith('filterBy');
            const types = mName === 'loadOutcome' ? ['*string', 'bool']
                : mName === 'loadOutcomes' ? ['[]string', 'bool', 'map[string]any']
                : mName === 'waitForTransactionReceipt' ? ['any', '*string', 'int64']
                : ['any', mName === 'filterByOutcomeSinceLimit' ? '*string' : '[]string', '*int64', '*int64', 'bool'];
            const args = ctx.withExprDepth(ctx.exprDepth + 1, () => types.map((type, i) => {
                if (i >= expr.args.length) {
                    if (mName === 'waitForTransactionReceipt' && i === 2) return '60000';
                    return type === 'map[string]any' ? 'map[string]any{}' : goZeroValue(type);
                }
                const arg = emitExpr(ctx, expr.args[i]);
                return type === 'any' ? unwrapStructOrSliceForAny(ctx, arg) : coerceGoExpr(ctx, arg.code, arg.goType, type);
            }));
            const code = `this.${capitalize(mName)}${filter ? '' : 'Async'}(${args.join(', ')})`;
            if (filter) return { code, goType: mName === 'filterByOutcomeSinceLimit' ? '[]any' : 'any' };
            const row = mName === 'loadOutcome' ? `${p}PredictionOutcome` : mName === 'loadOutcomes' ? `map[string]${p}PredictionOutcome` : 'map[string]any';
            return { code, goType: `<-chan ${p}AsyncResult[${row}]` };
        }
        if (mName === 'findMessageHashes') {
            const [client, key] = ctx.withExprDepth(ctx.exprDepth + 1, () => expr.args.map(a => emitExpr(ctx, a)));
            return { code: `this.FindMessageHashes(${p}AsClient(${client.code}), ${coerceGoExpr(ctx, key.code, key.goType, 'string')})`, goType: '[]string' };
        }
        if (mName === 'isDictionary') {
            return emitTypeCheck(ctx, { ...expr, kind: 'typeCheck', check: 'isDict', target: expr.args[0] });
        }
        if (mName === 'totp') return { code: `${p}Totp(${emitExpr(ctx, expr.args[0]).code})`, goType: 'string' };
        // 1a-0. Standalone package crypto functions (lowered as this.<fn> or funcCall)
        if (PACKAGE_CRYPTO_METHODS.has(mName)) {
            return emitCryptoCall(ctx, mName, expr.args);
        }
        // 1a-1. this.hash(message, algo, digest?) -> HashString / HashBinary / Hash
        if (mName === 'hash') {
            const rArgs = ctx.withExprDepth(ctx.exprDepth + 1, () => expr.args.map((a) => emitExpr(ctx, a)));
            const digestArg = expr.args[2];
            // hashSignature reads string inputs for SHA and MD5. Keccak also
            // accepts []byte directly, so avoid copying its binary inputs.
            const message = rArgs[0];
            const keccak = expr.args[1]?.kind === 'varRef' && expr.args[1].cryptoAlgo === 'keccak';
            const msgCode = message && (message.goType === '*string' || (!keccak && (message.goType === '[]byte' || message.goType === '[]uint8')))
                ? cryptoStringPayload(ctx, message) : message?.code ?? 'nil';
            const algoCode = rArgs[1] ? coerceGoExpr(ctx, rArgs[1].code, rArgs[1].goType, 'func() string') : `${p}Sha256`;
            if (!digestArg) return { code: `this.HashString(${msgCode}, ${algoCode}, "hex")`, goType: 'string' };
            if (digestArg.kind === 'strLit') {
                if (digestArg.value === 'binary') {
                    return { code: `this.HashBinary(${msgCode}, ${algoCode})`, goType: '[]byte' };
                }
                return { code: `this.HashString(${msgCode}, ${algoCode}, ${escapeGoString(digestArg.value)})`, goType: 'string' };
            }
            const rest = rArgs.slice(2).map((r) => r.code);
            return { code: `this.Hash(${[msgCode, algoCode, ...rest].join(', ')})`, goType: 'any' };
        }
        // Spawn needs the channel-returning method, not its public options wrapper.
        if (ctx.isWs && mName === 'spawn') {
            const [fn, ...rest] = expr.args;
            if (fn?.kind === 'propGet' && fn.target.kind === 'thisRef' && fn.isMethodRef) {
                const sig = ctx.ownSigs.get(fn.prop);
                const method = sig?.goName ?? (fn.prop === 'loadOrderBook' ? 'LoadOrderBookAsync' : capitalize(fn.prop));
                const args = sig ? emitArgsForSig(ctx, rest, sig) : ctx.withExprDepth(ctx.exprDepth + 1, () => rest.map(a => emitExpr(ctx, a).code));
                return { code: `this.Spawn(${[`this.${method}`, ...args].join(', ')})`, goType: ctx.q('*Future') };
            }
        }
        // A REST snapshot is an OrderBook value, not a mutable WS book.
        if (ctx.isWs && mName === 'fetchRestOrderBookSafe') {
            const args = ctx.withExprDepth(ctx.exprDepth + 1, () => expr.args.map(a => emitExpr(ctx, a)));
            const symbol = coerceGoExpr(ctx, args[0].code, args[0].goType, 'string');
            return { code: `this.FetchRestOrderBookSafeAsync(${[symbol, ...args.slice(1).map(a => a.code)].join(', ')})`, goType: `<-chan ${p}AsyncResult[${p}OrderBook]` };
        }
        // 1a-2. this.watch / this.watchMultiple (no Async suffix on BaseExchange)
        if (mName === 'watch' || mName === 'watchMultiple') {
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
            const payload = ctx.watchPayloads.get(expr) ?? 'any';
            const twin = payload === '[]any' ? 'List' : payload === 'map[string]any' ? 'Map' : '';
            return {
                code: `this.${capitalize(mName)}${twin}(${args.join(', ')})`,
                goType: `<-chan ${p}AsyncResult[${payload}]`,
            };
        }

        // 1a. Implicit API endpoint call
        if (expr.isImplicitApi) {
            const goName = capitalize(mName);
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const emitArg = ctx.isPrediction ? emitPredictionRequestArg : emitExpr;
            const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitArg(ctx, a).code));
            return {
                code: `this.${goName}(${args.join(', ')})`,
                goType: promiseChannel(ctx, expr),
            };
        }

        // 1b. Own method on current class
        const ownSig = ctx.ownSigs.get(mName);
        if (ownSig) {
            const args = emitArgsForSig(ctx, expr.args, ownSig);
            const callCode = `this.${ownSig.goName}(${args.join(', ')})`;
            if (ownSig.isAsync) {
                const inner = ownSig.retGoType || 'any';
                return { code: callCode, goType: `<-chan ${p}AsyncResult[${inner}]` };
            }
            if (ownSig.tupleRetTypes) {
                return { code: callCode, goType: `tuple:${ownSig.tupleRetTypes.join(',')}` };
            }
            return { code: callCode, goType: ownSig.retGoType };
        }

        // 1c. Concrete-param BaseExchange async methods (e.g. from Pro calling REST or base)
        const concrete = GO_CONCRETE_PARAM_METHODS[mName];
        if (concrete) {
            const argDepth = concrete.params.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const args: string[] = [];
            ctx.withExprDepth(argDepth, () => {
                for (let i = 0; i < concrete.params.length; i++) {
                    const dstType = ctx.q(concrete.params[i].goType);
                    if (i < expr.args.length) {
                        const r = emitExpr(ctx, expr.args[i]);
                        args.push(coerceGoExpr(ctx, r.code, r.goType, dstType));
                    } else {
                        args.push(dstType === 'map[string]any' ? 'map[string]any{}' : goZeroValue(dstType));
                    }
                }
            });
            const inner = ctx.q(concrete.ret);
            return {
                code: `this.${capitalize(mName)}Async(${args.join(', ')})`,
                goType: `<-chan ${p}AsyncResult[${inner}]`,
            };
        }

        // Aggregate requires [][]any; SafeList on a raw side only accepts int
        // indices, while its slice path also handles int64 and missing rows.
        if (ctx.isWs && (mName === 'aggregate' || mName === 'safeList') && expr.args.length) {
            const [side, ...rest] = expr.args;
            const sideType = side.kind === 'varRef' ? ctx.lookupVarType(side.name) : ctx.irTypeToGo(side.type, { structAsMap: true });
            if (sideType === ctx.q('IOrderBookSide')) {
                const args = ctx.withExprDepth(ctx.exprDepth + (rest.length ? 1 : 0), () => {
                    const input = emitExpr(ctx, side);
                    const rows = input.goType === sideType ? `${input.code}.GetData()` : input.code;
                    return [rows, ...rest.map(a => emitExpr(ctx, a).code)];
                });
                return { code: `this.${capitalize(mName)}(${args.join(', ')})`, goType: mName === 'aggregate' ? '[]any' : 'any' };
            }
        }
        // RequireValue checks for absence and returns its input as any, even
        // when TS infers a dictionary from a stream's resolved value.
        if (ctx.isWs && mName === 'requireValue' && expr.args[0]?.kind === 'varRef' && ctx.lookupVarType(expr.args[0].name) === ctx.q('ArrayCacheInterface')) {
            return { code: `this.RequireValue(${emitBaseCallArgs(ctx, mName, expr.args).join(', ')})`, goType: 'any' };
        }
        // Omit passes non-dictionaries through unchanged. Only the emitted
        // type of the first argument, not the TS result, proves the dict twin.
        if (mName === 'omit' && expr.args.length) {
            const args = ctx.withExprDepth(ctx.exprDepth + (expr.args.length > 1 ? 1 : 0), () => expr.args.map(a => emitExpr(ctx, a)));
            const dict = args[0].goType === 'map[string]any';
            return { code: `this.${dict ? 'OmitDict' : 'Omit'}(${args.map(a => a.code).join(', ')})`, goType: dict ? 'map[string]any' : 'any' };
        }
        if ((mName === 'safeString' || mName === 'safeBool') && !ctx.ownSigs.has(mName) && expr.args.length >= 2 && expr.args.length <= 3) {
            const sub = subscriptionOwner(ctx, expr.args[0]);
            if (sub) {
                const owner = emitExpr(ctx, sub.target);
                const rest = ctx.withExprDepth(ctx.exprDepth + 1, () => expr.args.slice(1).map(a => emitExpr(ctx, a).code));
                const fn = mName === 'safeString' ? 'SubscriptionString' : 'SubscriptionBool';
                return { code: `${p}${fn}(${[owner.code, ...rest].join(', ')})`, goType: mName === 'safeString' ? '*string' : '*bool' };
            }
        }
        if ((mName === 'safeString' || mName === 'safeBool') && expr.args[0]?.kind === 'varRef') {
            const shared = ctx.locals?.sharedFlags.get(expr);
            if (shared && expected !== 'nullable') return { code: shared, goType: 'bool' };
            const receiver = stripPkgPrefix(ctx.lookupVarType(expr.args[0].name) ?? '');
            const stringField = !ctx.ownSigs.has(mName) && structStringField(expr, receiver);
            const read = receiver === 'MarketInterface' ? marketRead(expr) : stringField ? { field: stringField, type: '*string' } : undefined;
            if (read) {
                const field = `${safeGoName(expr.args[0].name)}.${read.field}`;
                if (read.type === '*bool') return { code: `(${field} != nil && *${field})`, goType: 'bool' };
                if (read.type === '*string' && expr.args[2]) {
                    const value = ctx.nextTmp('field');
                    ctx.hoist(`${value} := ${field}`);
                    ctx.hoist(`if ${value} == nil {`);
                    ctx.hoist(`\t${value} = new(string)`);
                    ctx.hoist('}');
                    return { code: value, goType: '*string' };
                }
                return { code: field, goType: read.type };
            }
        }
        if (/^safeBool[2N]?$/.test(mName)) {
            const read = emitSafeBoolRead(ctx, expr, expected);
            if (read) return read;
        }
        // A typed websocket map's Get already accepts a nullable string key.
        // Do not turn it into a map[string]V snapshot for an any-valued lookup.
        if (mName === 'safeValue2' && expr.args.length === 3) {
            const lookup = ctx.wsTableLookup(expr);
            if (lookup) return lookup;
        }
        if (mName === 'safeDict2' && !ctx.ownSigs.has('safeDict2') && expr.args.length >= 3 && expr.args.length <= 4) {
            const [obj, key1, key2, fallback] = expr.args;
            const sub = subscriptionOwner(ctx, obj);
            if (sub && (!fallback || (fallback.kind === 'dictLit' && !fallback.entries.length))) {
                const owner = emitExpr(ctx, sub.target);
                const k1 = ctx.withExprDepth(1, () => emitExpr(ctx, key1));
                const k2 = ctx.withExprDepth(1, () => emitExpr(ctx, key2));
                const tmp = ctx.nextTmp('sub');
                ctx.hoist(`${tmp} := ${owner.code}.SubscriptionDict(${k1.code})`);
                ctx.hoist(`if ${tmp} == nil {`);
                ctx.hoist(`\t${tmp} = ${owner.code}.SubscriptionDict(${k2.code})`);
                ctx.hoist('}');
                if (fallback) {
                    ctx.hoist(`if ${tmp} == nil {`);
                    ctx.hoist(`\t${tmp} = map[string]any{}`);
                    ctx.hoist('}');
                }
                return { code: tmp, goType: 'map[string]any' };
            }
        }
        if ((mName === 'safeValue' || mName === 'safeDict') && expr.args.length >= 2) {
            const lookup = ctx.wsTableLookup(expr);
            if (lookup) return lookup;
            if (mName === 'safeValue') {
                const value = ctx.decodedValue(expr);
                if (value) return value;
            }
            const [obj, key, fallback] = expr.args;
            const sync = isSyncMapProp(obj);
            if (mName === 'safeDict' && (!fallback || (fallback.kind === 'dictLit' && !fallback.entries.length))) {
                const goType = 'map[string]any';
                const sub = subscriptionOwner(ctx, obj);
                if (sub) {
                    const owner = emitExpr(ctx, sub.target);
                    const k = ctx.withExprDepth(fallback ? 1 : ctx.exprDepth, () => emitExpr(ctx, key));
                    const get = `${owner.code}.SubscriptionDict(${k.code})`;
                    if (!fallback) return { code: get, goType };
                    const tmp = ctx.nextTmp('sub');
                    ctx.hoist(`${tmp} := ${get}`);
                    ctx.hoist(`if ${tmp} == nil {`);
                    ctx.hoist(`\t${tmp} = map[string]any{}`);
                    ctx.hoist('}');
                    return { code: tmp, goType };
                }
                // SafeDict cannot read map[string]Ticker. Project only the
                // selected row, preserving a missing symbol vs a zero Ticker.
                const table = obj.kind === 'varRef' && ctx.lookupVarType(obj.name) === ctx.q('map[string]Ticker') ? safeGoName(obj.name) : undefined;
                const cache = sync?.valueGoType === 'Ticker' ? `this.${capitalize(sync.prop)}` : undefined;
                const keyType = key.kind === 'strLit' ? 'string' : key.kind === 'varRef' ? ctx.lookupVarType(key.name) : undefined;
                if (cache || (table && (keyType === 'string' || keyType === '*string'))) {
                    const k = ctx.withExprDepth(1, () => emitExpr(ctx, key));
                    const row = ctx.nextTmp('tickerRow');
                    ctx.hoist(`var ${row} ${goType}${fallback ? ' = map[string]any{}' : ''}`);
                    const nullable = table && k.goType === '*string';
                    const pad = nullable ? '\t' : '';
                    if (nullable) ctx.hoist(`if ${k.code} != nil {`);
                    const read = cache ? `${cache}.Load(${k.code})` : `${table}[${nullable ? '*' : ''}${k.code}]`;
                    ctx.hoist(`${pad}if cached, ok := ${read}; ok {`);
                    ctx.hoist(`${pad}\t${row} = ${p}TickerToMap(cached)`);
                    ctx.hoist(`${pad}}`);
                    if (nullable) ctx.hoist('}');
                    return { code: row, goType };
                }
            }
            if (sync?.isTyped && (sync.valueGoType === 'WsArrayCache' || sync.valueGoType === 'OrderBookInterface')
                && (!fallback || (sync.prop === 'orderbooks' && fallback.kind === 'methodCall' && fallback.receiver.kind === 'thisRef' && fallback.method === 'orderBook'))) {
                const k = emitExpr(ctx, key);
                const goType = ctx.q(sync.valueGoType);
                const get = `this.${capitalize(sync.prop)}.Get(${k.code})`;
                if (!fallback) return { code: get, goType };
                const tmp = ctx.nextTmp('book');
                const value = emitExpr(ctx, fallback);
                ctx.hoist(`${tmp} := ${get}`);
                ctx.hoist(`if ${tmp} == nil {`);
                ctx.hoist(`\t${tmp} = ${value.code}`);
                ctx.hoist('}');
                return { code: tmp, goType };
            }
        }
        if (mName === 'safeValue' && expr.args.length === 2) {
            const [obj, key] = expr.args;
            const cache = emitCacheValue(ctx, obj, key);
            if (cache) return cache;
            const sub = subscriptionOwner(ctx, obj);
            if (sub) {
                const owner = emitExpr(ctx, sub.target);
                const k = emitExpr(ctx, key);
                return { code: `${owner.code}.SubscriptionSafe(${k.code})`, goType: 'any' };
            }
            if (obj.kind === 'propGet' && obj.prop === 'futures'
                && (obj.target.kind === 'varRef' ? ctx.lookupVarType(obj.target.name) === ctx.q('ClientInterface')
                    : obj.target.type.kind === 'class' && obj.target.type.name === 'Client')) {
                const owner = emitExpr(ctx, obj.target);
                const k = emitExpr(ctx, key);
                return emitFutureRead(ctx, owner.code, k);
            }
        }
        if (mName === 'filterByArray' && (!expr.args[3] || expr.args[3].kind === 'boolLit') && ctx.locals?.isInitializer(expr)) {
            const indexed = expr.args[3]?.value ?? true;
            const args = emitBaseCallArgs(ctx, mName, expr.args).slice(0, 3);
            return {
                code: `this.${indexed ? 'FilterByArrayDict' : 'FilterByArrayList'}(${args.join(', ')})`,
                goType: indexed ? 'map[string]any' : '[]any',
            };
        }
        if (mName === 'arraySlice' && expr.args[0]?.kind === 'varRef' && expr.args.length >= 2 && expr.args.length <= 3) {
            const [source, start, end] = expr.args;
            const type = ctx.lookupVarType(source.name);
            if (type === '[]any' || (type === '[]string' && ctx.locals?.isInitializer(expr))) {
                return emitSliceOp(ctx, source, start, end, 'array');
            }
        }
        if (mName === 'arraysConcat' && expr.args.length === 1 && expr.args[0].kind === 'varRef') {
            const source = emitExpr(ctx, expr.args[0]);
            if (source.goType === '[][]any' || (source.goType.startsWith('[][]') && source.goType.slice(2) === ctx.currentRetGoType)) {
                const goType = source.goType.slice(2);
                const joined = ctx.nextTmp('joined');
                ctx.imports.useStd('slices');
                ctx.hoist(`${joined} := slices.Concat(${source.code}...)`);
                // Concat returns nil when the inputs have no rows. TS [] is present.
                ctx.hoist(`if ${joined} == nil {`);
                ctx.hoist(`\t${joined} = ${goType}{}`);
                ctx.hoist('}');
                return { code: joined, goType };
            }
        }
        // ParseDate returns only int64 or nil. Evaluate the parser once.
        if (mName === 'parseDate' && ctx.locals?.isInitializer(expr)) {
            const args = ctx.withExprDepth(1, () => emitBaseCallArgs(ctx, mName, expr.args));
            const timestamp = ctx.nextTmp('timestamp');
            ctx.hoist(`var ${timestamp} *int64`);
            ctx.hoist(`if ms, ok := this.ParseDate(${args.join(', ')}).(int64); ok {`);
            ctx.hoist(`\t${timestamp} = &ms`);
            ctx.hoist('}');
            return { code: timestamp, goType: '*int64' };
        }
        // 1d. Tuple-returning BaseExchange helpers
        // The integer overload without a default preserves absence and returns
        // a slice, unlike the overload with an int64 default and two results.
        if (nullableIntegerOption(expr, ctx.locals)) {
            const args = emitBaseCallArgs(ctx, `${mName}Nullable`, expr.args);
            return { code: `this.${capitalize(mName)}Nullable(${args.join(', ')})`, goType: '[]any', slotTypes: ['*int64', 'map[string]any'] };
        }
        const optionalBool = nullableBoolOption(expr, ctx.locals);
        const textOption = expr === ctx.destructuredCall ? stringOptionMethod(ctx, expr) : undefined;
        const baseTuple = optionalBool ? ['*bool', 'map[string]any']
            : textOption ? BASE_TUPLE_METHODS[textOption]
            : mName === 'handleTriggerPricesAndParams' ? ['*string', '*string', '*string', 'map[string]any']
            : mName === 'handleTriggerDirectionAndParams' ? ['*string', 'map[string]any']
            : mName === 'handleOptionIntegerAndParams2' ? ['int64', 'map[string]any']
            : Object.prototype.hasOwnProperty.call(BASE_TUPLE_METHODS, mName) ? BASE_TUPLE_METHODS[mName] : undefined;
        if (baseTuple) {
            const tupleTypes = baseTuple.map((t) => ctx.q(t));
            const callee = optionalBool ? `${mName}Nullable` : textOption ?? mName;
            const args = emitBaseCallArgs(ctx, callee, expr.args);
            const code = `this.${capitalize(callee)}(${args.join(', ')})`;
            // Only a whole tuple used as a single value needs a slice.
            if (expr !== ctx.destructuredCall) {
                const names = tupleTypes.map((_, i) => ctx.nextTmp(i === tupleTypes.length - 1 ? 'params' : 'option'));
                ctx.hoist(`${names.join(', ')} := ${code}`);
                const items = names.map((n, i) => tupleTypes[i] === '*bool' ? unwrapBoolPtrForAny(ctx, { code: n, goType: '*bool' }) : n);
                return { code: `[]any{${items.join(', ')}}`, goType: '[]any' };
            }
            return { code, goType: `tuple:${tupleTypes.join(',')}` };
        }

        // 1e. Inherited exchange method. The TS tuple shape alone doesn't
        // distinguish a Go multi-return from a single async slice payload.
        const inherited = ctx.inheritedSig(expr);
        if (inherited) {
            const args = emitArgsForSig(ctx, expr.args, inherited);
            const code = `this.${inherited.goName}(${args.join(', ')})`;
            const goType = inherited.isAsync ? `<-chan ${p}AsyncResult[${inherited.retGoType || 'any'}]`
                : inherited.tupleRetTypes ? `tuple:${inherited.tupleRetTypes.join(',')}` : inherited.retGoType;
            return { code, goType };
        }
        // MarketSymbols accepts the []any column of non-nil string pointers.
        if (ctx.isWs && mName === 'getListFromArrayIndex' && expr.calleeSig?.declaringClass === 'BaseExchange') {
            const args = ctx.withExprDepth(2, () => expr.args.map(a => emitExpr(ctx, a).code));
            return { code: `this.GetListFromArrayIndex(${args.join(', ')})`, goType: '[]any' };
        }

        // 1f. Special BaseExchange async methods
        const isAsyncBase = (
            mName === 'loadMarkets'
            || mName === 'fetchPaginatedCallDynamic'
            || mName === 'fetchPaginatedCallCursor'
            || mName === 'fetchPaginatedCallDeterministic'
            || mName === 'fetch'
            || mName === 'throttle'
            || mName === 'loadDydxProtos'
            || Boolean(expr.calleeSig?.isAsync)
            || expr.type.kind === 'promise'
        );
        const goMethod = isAsyncBase ? `${capitalize(mName)}Async` : capitalize(mName);
        if (mName === 'handleOption' && !ctx.ownSigs.has('handleOptionStringAndParams')
            && ((expr.args.length === 3 && expr.args[2].kind === 'strLit') || (expr.args.length === 2 && expected === '*string'))) {
            // No caller parameters participate in a standalone option lookup.
            const params: IRExpr = { kind: 'nullLit', type: { kind: 'any' } };
            const args = emitBaseCallArgs(ctx, 'handleOptionStringAndParams', [params, ...expr.args]);
            const option = ctx.nextTmp('option');
            ctx.hoist(`${option}, _ := this.HandleOptionStringAndParams(${args.join(', ')})`);
            if (expected === '*string') return { code: option, goType: '*string' };
            return { code: `*${option}`, goType: 'string' };
        }
        if (mName === 'sum') return emitSum(ctx, expr.args);
        // TS numberToString is the identity on strings, including empty IDs.
        if (mName === 'numberToString' && expr.args.length === 1 && expr.args[0].kind === 'varRef') {
            const type = ctx.lookupVarType(expr.args[0].name);
            if (type === 'string' || type === '*string') return emitExpr(ctx, expr.args[0]);
        }
        if (mName === 'parseToInt' && expr.args.length === 1) {
            const arg = expr.args[0];
            const value = arg.kind === 'arith' && arg.op === 'div' ? emitArith(ctx, arg, 'truncate') : emitExpr(ctx, arg);
            // Preserve full-width integers; keep literal expressions typed
            // even when a caller stores the result directly into an interface.
            if (value.goType === 'int64' && (arg.kind === 'varRef' || arg.kind === 'methodCall' || arg.kind === 'mathUnary'
                || arg.kind === 'arrLen' || arg.kind === 'dictLen' || arg.kind === 'strLen')) return value;
            if (value.goType === 'int64' || value.goType === 'int') {
                return { code: `int64(${value.code})`, goType: 'int64' };
            }
            return { code: `this.ParseToInt(${value.code})`, goType: 'int64' };
        }
        const args = emitBaseCallArgs(ctx, mName, expr.args);
        const callCode = `this.${goMethod}(${args.join(', ')})`;

        if (expected === '*string' && ['amountToPredictionPrecision', 'costToPredictionPrecision', 'priceToPredictionPrecision'].includes(mName)) {
            return { code: `this.NumberToString(${callCode})`, goType: '*string' };
        }
        if (mName === 'handleOption' && expr.args[2]?.kind === 'boolLit') {
            return { code: `${callCode} == true`, goType: 'bool' };
        }
        if (mName === 'safeValue' && args.length === 2 && expected === '*string' && !ctx.ownSigs.has('safeString')) {
            // A boolean/object in a string slot is absent, not formatted text.
            return { code: `this.SafeString(${args.join(', ')})`, goType: '*string' };
        }

        // The helper returns nil only for an empty list. A literal with at
        // least one non-spread item always returns an int64, not a float64.
        if (mName === 'findNearestCeiling' && expr.args[0]?.kind === 'arrayLit' && expr.args[0].elements.some(el => !el.spread)) {
            const ceiling = ctx.nextTmp('ceiling');
            ctx.hoist(`${ceiling}, _ := ${callCode}.(int64)`);
            return { code: ceiling, goType: 'int64' };
        }
        const knownRet = BASE_METHOD_GO_RET[mName];
        if (knownRet !== undefined) {
            const qRet = ctx.q(knownRet);
            if (isAsyncBase) {
                return { code: callCode, goType: `<-chan ${p}AsyncResult[${qRet || 'any'}]` };
            }
            return { code: callCode, goType: qRet };
        }
        if (Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, mName)) {
            const qRet = ctx.q(GO_METHOD_RETURN_OVERRIDES[mName]);
            if (isAsyncBase) {
                return { code: callCode, goType: `<-chan ${p}AsyncResult[${qRet || 'any'}]` };
            }
            return { code: callCode, goType: qRet };
        }
        const rawRet = isAsyncBase && expr.type.kind === 'promise' ? expr.type.inner : expr.type;
        const inferred = ctx.irTypeToGo(rawRet, { structAsMap: !isAsyncBase });
        if (isAsyncBase) {
            return { code: callCode, goType: `<-chan ${p}AsyncResult[${inferred || 'any'}]` };
        }
        return { code: callCode, goType: inferred };
    }

    // 2. Non-this receiver method call
    const recv = emitExpr(ctx, expr.receiver);
    const recvU = stripPkgPrefix(recv.goType);
    const mName = expr.method;
    const nonThisArgDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(nonThisArgDepth, () => expr.args.map((a) => emitExpr(ctx, a)));

    if ((recvU === 'ClientInterface' || recvU === '*Future') && mName === 'resolve') {
        // Watch receives untyped payloads. Box typed ticker rows and tables
        // as dictionaries but preserve the identity of live books and caches.
        const resolvedArgs = args.map(a => {
            if (a.goType === '*sync.Map' || stripPkgPrefix(a.goType) === 'map[string]Ticker') return coerceGoExpr(ctx, a.code, a.goType, 'map[string]any');
            return unwrapStructOrSliceForAny(ctx, a);
        });
        return { code: `${recv.code}.Resolve(${resolvedArgs.join(', ')})`, goType: recvU === '*Future' ? '' : 'any' };
    }

    if (recvU === 'ClientInterface') {
        if (mName === 'reject') {
            return { code: `${recv.code}.Reject(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        if (mName === 'future') {
            const h = args[0] ? coerceGoExpr(ctx, args[0].code, args[0].goType, 'string') : '""';
            return { code: `${recv.code}.Future(${h})`, goType: `<-chan ${p}AsyncResult[any]` };
        }
        if (mName === 'reusableFuture') {
            const h = args[0] ? coerceGoExpr(ctx, args[0].code, args[0].goType, 'string') : '""';
            return { code: `${recv.code}.ReusableFuture(${h})`, goType: `*${p}Future` };
        }
        if (mName === 'send') {
            return { code: `${recv.code}.SendAsync(${args.map((a) => a.code).join(', ')})`, goType: `<-chan ${p}AsyncResult[bool]` };
        }
        if (mName === 'reset') {
            return { code: `${recv.code}.Reset(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        return { code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }

    if (mName === 'reject' && args.length === 1 && (recvU === '*Future' || (ctx.isWs && recvU === 'any'))) {
        const future = coerceGoExpr(ctx, recv.code, recv.goType, ctx.q('*Future'));
        return { code: `${future}.Reject(${args[0].code})`, goType: '' };
    }

    if (recvU === 'OrderBookInterface') {
        if (mName === 'limit') {
            return { code: `${recv.code}.Limit()`, goType: ctx.q('OrderBookInterface') };
        }
        if (mName === 'reset') {
            return { code: `${recv.code}.Reset(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        if (mName === 'update') {
            return { code: `${recv.code}.Update(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        if (mName === 'cache') {
            return { code: `${recv.code}.GetCache()`, goType: '[]any' };
        }
        return { code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }

    if ((recvU === 'IOrderBookSide' || (ctx.isWs && recvU === 'any')) && (mName === 'store' || mName === 'storeArray')) {
        const side = coerceGoExpr(ctx, recv.code, recv.goType, ctx.q('IOrderBookSide'));
        return { code: `${side}.${capitalize(mName)}(${args.map(a => a.code).join(', ')})`, goType: '' };
    }

    if (recvU === 'WsArrayCache' && mName === 'append') {
        // Cache indexing and merging inspect maps and candle rows, not structs.
        const row = args[0];
        const toMap = expr.args[0].kind === 'arrGet' && GO_STRUCT_CONVS[stripPkgPrefix(row.goType)]?.toMap;
        const item = row.goType === ctx.q('OHLCV') ? coerceGoExpr(ctx, row.code, row.goType, '[]any')
            : toMap ? `${p}StructBox(${row.code}, ${p}${toMap})` : unwrapStructOrSliceForAny(ctx, row);
        return { code: `${recv.code}.Append(${item})`, goType: '' };
    }
    if (mName === 'getLimit' && (recvU === 'WsArrayCache' || recvU === 'ArrayCacheInterface' || (ctx.isWs && recvU === '[]any'))) {
        const cache = recvU === '[]any' ? `${p}ListCache(${recv.code})` : recv.code;
        const a0 = args[0]?.code ?? 'nil';
        const a1 = args[1] ? coerceGoExpr(ctx, args[1].code, args[1].goType, '*int64') : 'nil';
        return { code: `${cache}.GetLimit(${a0}, ${a1})`, goType: '*int64' };
    }

    if (recvU === '*PreciseStruct') {
        if (mName === 'toString') {
            return { code: `${recv.code}.String()`, goType: 'string' };
        }
        if (mName === 'reduce') {
            return { code: `${recv.code}.Reduce()`, goType: `*${p}PreciseStruct` };
        }
        return { code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`, goType: `*${p}PreciseStruct` };
    }

    return {
        code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitArgsForSig(ctx: GoEmitCtx, args: IRExpr[], sig: GoMethodSig): string[] {
    const out: string[] = [];
    const fixedDefaults = sig.isConcreteParams || (!sig.hasOptionalArgs && sig.params.some(p => p.defaultExpr));
    const emittedCount = fixedDefaults ? sig.params.length : args.length;
    const argDepth = emittedCount > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const emitArg = (a: IRExpr, dst?: string) => {
        if (dst === 'map[string]any' && a.kind === 'propGet' && a.target.kind === 'thisRef' && viewedTables.has(a.prop)) {
            const method = ctx.ownMethods.get(sig.tsName);
            const param = method?.params[out.length];
            if (method && param && readOnlyTable(method, param.name)) {
                return { code: `${ctx.pkgPrefix}SafeMapView(this.${capitalize(a.prop)})`, goType: dst };
            }
        }
        // Build symbol/timeframe matrices at the requested type. Inferring
        // each nested array separately would produce []any of []string.
        if (a.kind === 'arrayLit' && dst?.startsWith('[]') && dst !== '[][]any') return emitArrayLit(ctx, a, dst);
        if (dst === '[][]any' && a.kind === 'arrayLit' && !a.elements.some(el => el.spread)) {
            const rows = a.elements.map(el => el.expr);
            if (rows.every(row => row.kind === 'arrayLit') && rows.every(row => !row.elements.some(el => el.spread))) {
                const items = ctx.withExprDepth(1, () => rows.map(row => {
                    const cells = row.elements.map(el => unwrapStructOrSliceForAny(ctx, emitExpr(ctx, el.expr)));
                    return `{${cells.join(', ')}}`;
                }));
                return { code: `[][]any{${items.join(', ')}}`, goType: dst };
            }
        }
        // Taking the address of a binary expression hoists it into its own
        // declaration. It is no longer inside the multi-argument call.
        if (dst && isGoScalarPointer(dst) && (a.kind === 'strConcat' || a.kind === 'numAdd' || a.kind === 'arith')) {
            return ctx.withExprDepth(1, () => emitExpr(ctx, a));
        }
        return emitExpr(ctx, a);
    };
    return ctx.withExprDepth(argDepth, () => {
        if (fixedDefaults) {
            for (let i = 0; i < sig.params.length; i++) {
                const pPlan = sig.params[i];
                // Value slots no longer pass through GetArg. Apply their
                // literal defaults on omission or an explicit undefined.
                const def = pPlan.defaultExpr;
                const arg = (!args[i] || args[i].kind === 'nullLit') && !isGoNillableType(pPlan.goType)
                    && (def?.kind === 'boolLit' || def?.kind === 'strLit' || def?.kind === 'intLit' || def?.kind === 'floatLit') ? def : args[i];
                if (arg) {
                    const r = emitArg(arg, pPlan.goType);
                    if (pPlan.goType === 'bool' && r.goType === '*bool') {
                        const value = isSimpleIdentOrField(r.code) ? r.code : ctx.nextTmp('flag');
                        if (value !== r.code) ctx.hoist(`${value} := ${r.code}`);
                        out.push(def?.kind === 'boolLit' && def.value ? `${value} == nil || *${value}` : `${value} != nil && *${value}`);
                    } else out.push(coerceValue(ctx, r, pPlan.goType));
                } else {
                    out.push(pPlan.goType === 'map[string]any' && def?.kind !== 'nullLit' ? 'map[string]any{}' : goZeroValue(pPlan.goType));
                }
            }
            return out;
        }
        for (let i = 0; i < args.length; i++) {
            const r = emitArg(args[i], i < sig.requiredCount ? sig.params[i].goType : undefined);
            if (i < sig.requiredCount) {
                out.push(coerceValue(ctx, r, sig.params[i].goType));
            } else {
                out.push(r.code);
            }
        }
        return out;
    });
}

function unwrapStructOrSliceForAny(ctx: GoEmitCtx, r: GoExprResult): string {
    const u = stripPkgPrefix(r.goType);
    if (u === 'map[string]DepositAddress') return `${ctx.pkgPrefix}StructBox(${r.code}, ${ctx.pkgPrefix}DepositAddressMapToMap)`;
    if (u === '[]map[string]any') return `${ctx.pkgPrefix}MapSliceToList(${r.code})`;
    if (u.startsWith('map[string]') && u !== 'map[string]any') return coerceGoExpr(ctx, r.code, r.goType, 'map[string]any');
    if (u.startsWith('[]') && u !== '[]any' && u !== '[]string' && u !== '[]int64' && u !== '[]float64' && u !== '[]byte') {
        const elemU = u.slice(2);
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === elemU && conv.listToList) {
                return `${ctx.pkgPrefix}${conv.listToList}(${r.code})`;
            }
        }
    }
    for (const conv of Object.values(GO_STRUCT_CONVS)) {
        if (conv.goType === u && conv.toMap) {
            return `${ctx.pkgPrefix}${conv.toMap}(${r.code})`;
        }
    }
    return r.code;
}

// Match the typed tables populated alongside Exceptions by the Go runtime.
// An immutable alias used only by matchers can retain this same view.
function exceptionTableView(expr: IRExpr): GoExprResult | undefined {
    const root = (e: IRExpr) => e.kind === 'propGet' && e.target.kind === 'thisRef' && e.prop === 'exceptions';
    const goType = 'map[string]func(...any) error';
    if (root(expr)) return { code: 'this.ExceptionsFlat', goType };
    if (expr.kind !== 'dictGet' || expr.key.kind !== 'strLit' || (expr.key.value !== 'exact' && expr.key.value !== 'broad')) return;
    const table = expr.target;
    const field = capitalize(expr.key.value);
    if (root(table)) return { code: `this.Exceptions${field}`, goType };
    if (table.kind === 'dictGet' && root(table.target) && table.key.kind === 'strLit' && table.key.value === 'ws') {
        return { code: `this.ExceptionsWs${field}`, goType };
    }
}

function emitBaseCallArgs(ctx: GoEmitCtx, mName: string, args: IRExpr[]): string[] {
    const p = ctx.pkgPrefix;
    // Handle this.exceptions['exact'] / this.exceptions['broad'] for Throw*MatchedException
    if (mName === 'throwExactlyMatchedException' || mName === 'throwBroadlyMatchedException') {
        const arg = (a: IRExpr) => ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, a));
        const a0 = args[0];
        let mapArg = a0 && exceptionTableView(a0)?.code;
        if (!mapArg) {
            const raw = a0 && arg(a0);
            mapArg = raw?.code ?? 'nil';
            if (raw?.goType === 'map[string]any') {
                // Dynamic tables (e.g. selected by URL) are not one of the
                // precomputed fields. The runtime adapter is package-private.
                if (!p) {
                    mapArg = `exceptionMap(${raw.code})`;
                } else {
                    mapArg = ctx.nextTmp('exceptions');
                    ctx.hoist(`${mapArg} := make(map[string]func(...any) error)`);
                    ctx.hoist(`for key, value := range ${raw.code} {`);
                    ctx.hoist('\tif fn, ok := value.(func(...any) error); ok && fn != nil {');
                    ctx.hoist(`\t\t${mapArg}[key] = fn`);
                    ctx.hoist('\t}');
                    ctx.hoist('}');
                }
            }
        }
        const r1 = args[1] ? arg(args[1]) : { code: 'nil', goType: '*string' };
        const r2 = args[2] ? arg(args[2]) : { code: 'nil', goType: 'any' };
        return [mapArg, coerceGoExpr(ctx, r1.code, r1.goType, '*string'), r2.code];
    }

    const fixedMultiArgBase = (
        mName === 'parseOHLCVs' || mName === 'filterBySymbolSinceLimit' || mName === 'filterBySinceLimit'
        || mName === 'filterByCurrencySinceLimit' || mName === 'filterOutByArray' || mName === 'parseDepositAddresses'
        || mName === 'isLeveragedCurrency' || mName === 'convertTradingViewToOHLCV' || mName === 'handleParamBool2'
        || mName === 'handleTriggerPricesAndParams' || mName === 'handleTriggerDirectionAndParams'
        || mName === 'filterByValueSinceLimit' || mName === 'filterByLimit' || mName === 'filterByArray'
        || mName === 'filterByArrayPositions' || mName === 'filterByArrayADLRanks' || mName === 'filterByArrayTickers'
        || mName === 'filterBy' || mName === 'marketSymbols' || mName === 'checkRequiredArgument'
        || mName === 'cleanUnsubscription' || mName === 'loadMarkets' || mName === 'fetchPaginatedCallDynamic'
        || mName === 'handleOptionIntegerAndParams' || mName === 'handleOptionBoolAndParams' || mName === 'handleOptionStringAndParams'
        || mName === 'handleUntilOption' || mName === 'handleParamString' || mName === 'handleParamString2'
        || mName === 'handleParamInteger' || mName === 'handleParamInteger2' || mName === 'handleParamBool'
        || mName === 'handleSubTypeAndParams' || mName === 'handleMarginModeAndParams' || mName === 'handleDeltas'
    );
    const safeKeys = mName === 'safeStringN' || mName === 'safeNumberN' || mName === 'safeValueN' || mName === 'safeListN' || mName === 'safeDictN' || mName === 'safeBoolN'
        || mName === 'safeIntegerN' || mName === 'safeFloatN' || mName === 'safeTimestampN' || mName === 'safeStringLowerN' || mName === 'safeStringUpperN' || mName === 'safeIntegerProductN' || mName === 'safeStringList';
    const baseArgDepth = (args.length > 1 || fixedMultiArgBase) ? ctx.exprDepth + 1 : ctx.exprDepth;
    const res = ctx.withExprDepth(baseArgDepth, () => args.map((a, i) => {
        // A key expression may hoist statements. Render the literal once at
        // the reader's actual key type, not again during argument coercion.
        if (safeKeys && i === 1 && a.kind === 'arrayLit') return emitArrayLit(ctx, a, '[]any');
        if (mName === 'filterTickersBySymbol' && i === 1 && a.kind === 'arrayLit') return emitArrayLit(ctx, a, '[]string');
        if (a.kind === 'arrayLit' && !a.elements.some(el => el.spread)) {
            if (mName === 'parseDepositAddresses' && i === 1) {
                const codes = ctx.withExprDepth(1, () => a.elements.map(el => emitStringVal(ctx, el.expr)));
                return { code: `[]string{${codes.join(', ')}}`, goType: '[]string' };
            }
            // EthAbiEncode requires []any for both lists, including a
            // homogeneous literal of ABI type names; []string encodes empty.
            if ((mName === 'extendedStarknetComputePoseidonHashOnElements' && i === 0) || mName === 'ethAbiEncode') {
                const values = ctx.withExprDepth(1, () => a.elements.map(el => emitExpr(ctx, el.expr).code));
                return { code: `[]any{${values.join(', ')}}`, goType: '[]any' };
            }
        }
        return emitExpr(ctx, a);
    }));
    const argAt = (i: number, dstType: string, def: string): string => {
        if (i < res.length) {
            if (i === 0 && dstType === 'any' && mName.startsWith('filterBy')) return unwrapStructOrSliceForAny(ctx, res[i]);
            return coerceGoExpr(ctx, res[i].code, res[i].goType, dstType);
        }
        return def;
    };

    // Fixed-arity BaseExchange methods (exact Go signatures in exchange_generated.go / exchange_market_type.go / exchange_options.go)
    if (ctx.isPrediction) {
        if (mName === 'costToPredictionPrecision' || mName === 'amountToPredictionPrecision' || mName === 'priceToPredictionPrecision') {
            return [argAt(0, '*string', 'nil'), argAt(1, 'any', 'nil')];
        }
        if (mName === 'rlpEncodeList') return [argAt(0, '[]any', 'nil')];
        if (mName === 'buildOHLCVC') {
            return [argAt(0, '[]any', 'nil'), argAt(1, 'string', '"1m"'), argAt(2, 'int64', '0'), argAt(3, 'int64', '2147483647')];
        }
    }
    if (mName === 'isLeveragedCurrency') {
        return [argAt(0, 'string', '""'), argAt(1, 'bool', 'false'), argAt(2, 'map[string]any', 'nil')];
    }
    if (mName === 'mergeBalanceAccount') {
        return [argAt(0, 'map[string]any', 'nil'), argAt(1, 'string', '""'), argAt(2, 'any', 'nil')];
    }
    if (mName === 'findNearestCeiling') {
        return [argAt(0, '[]int64', 'nil'), argAt(1, 'int64', '0')];
    }
    if (mName === 'isRoundNumber') {
        return [argAt(0, 'float64', '0')];
    }
    if (mName === 'fetch2' || mName === 'convertTypeToAccount') {
        return [argAt(0, 'string', '""'), ...res.slice(1).map(r => r.code)];
    }
    if (mName === 'parseBorrowRateHistory') {
        return [argAt(0, '[]any', 'nil'), argAt(1, '*string', 'nil'), argAt(2, '*int64', 'nil'), argAt(3, '*int64', 'nil')];
    }
    if (mName === 'parseDepositAddresses') {
        return [argAt(0, '[]any', 'nil'), argAt(1, '[]string', 'nil'), argAt(2, 'bool', 'true'), argAt(3, 'map[string]any', 'map[string]any{}')];
    }
    if (mName === 'selectNetworkKeyFromNetworks') {
        const entries = res[2] && stripPkgPrefix(res[2].goType) === 'map[string]DepositAddress'
            ? `${p}DepositAddressMapToMap(${res[2].code})` : argAt(2, 'map[string]any', 'nil');
        return [argAt(0, 'string', '""'), argAt(1, '*string', 'nil'), entries, argAt(3, 'bool', 'false')];
    }
    if (mName === 'convertTradingViewToOHLCV') {
        return [
            argAt(0, 'map[string]any', 'nil'),
            ...['t', 'o', 'h', 'l', 'c', 'v'].map((key, i) => argAt(i + 1, 'string', escapeGoString(key))),
            argAt(7, 'bool', 'false'),
        ];
    }
    if (mName === 'parseOHLCVs') {
        return [
            argAt(0, '[]any', 'nil'),
            argAt(1, 'any', 'nil'),
            argAt(2, 'string', '"1m"'),
            argAt(3, '*int64', 'nil'),
            argAt(4, '*int64', 'nil'),
            argAt(5, 'bool', 'false'),
        ];
    }
    if (mName === 'handleOptionStringAndParams2') {
        return res.map(({ code, goType }, i) => i >= 1 && i <= 3 ? coerceGoExpr(ctx, code, goType, 'string') : code);
    }
    if (mName === 'arrayConcat') return res.map(r => unwrapStructOrSliceForAny(ctx, r));
    if ((mName === 'orderBook' || mName === 'indexedOrderBook' || mName === 'countedOrderBook') && res[1]?.goType === 'float64') {
        return [res[0].code, argAt(1, 'int64', 'nil')];
    }
    if (mName === 'filterBySymbolsSinceLimit') {
        return [argAt(0, 'any', 'nil'), argAt(1, 'any', 'nil'), argAt(2, '*int64', 'nil'), argAt(3, '*int64', 'nil'), argAt(4, 'bool', 'false')];
    }
    if (mName === 'filterBySymbolSinceLimit' || mName === 'filterByCurrencySinceLimit') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, '*string', 'nil'),
            argAt(2, '*int64', 'nil'),
            argAt(3, '*int64', 'nil'),
            argAt(4, 'bool', 'false'),
        ];
    }
    if (mName === 'filterBySinceLimit') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, '*int64', 'nil'),
            argAt(2, '*int64', 'nil'),
            argAt(3, 'any', '"timestamp"'),
            argAt(4, 'bool', 'false'),
        ];
    }
    if (mName === 'filterByValueSinceLimit') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, 'any', 'nil'),
            argAt(2, '*string', 'nil'),
            argAt(3, '*int64', 'nil'),
            argAt(4, '*int64', 'nil'),
            argAt(5, 'string', '"timestamp"'),
            argAt(6, 'bool', 'false'),
        ];
    }
    if (mName === 'filterByLimit') {
        return [
            argAt(0, '[]any', 'nil'),
            argAt(1, '*int64', 'nil'),
            argAt(2, 'any', '"timestamp"'),
            argAt(3, 'bool', 'false'),
        ];
    }
    if (mName === 'filterByArray' || mName === 'filterOutByArray') {
        const objCode = res[0] ? unwrapStructOrSliceForAny(ctx, res[0]) : 'nil';
        return [
            objCode,
            argAt(1, 'string', '""'),
            argAt(2, 'any', 'nil'),
            argAt(3, 'bool', 'true'),
        ];
    }
    if (mName === 'filterByArrayPositions' || mName === 'filterByArrayADLRanks' || mName === 'filterByArrayTickers') {
        const out = [argAt(0, 'any', 'nil'), argAt(1, 'string', '""')];
        for (let i = 2; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'filterBy') {
        return [argAt(0, 'any', 'nil'), argAt(1, 'string', '""'), argAt(2, 'any', 'nil')];
    }
    if (mName === 'marketSymbols') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, 'any', 'nil'),
            argAt(2, 'bool', 'true'),
            argAt(3, 'bool', 'false'),
            argAt(4, 'bool', 'false'),
        ];
    }
    if (mName === 'checkRequiredCredentials') {
        return [argAt(0, 'bool', 'true')];
    }
    if (mName === 'checkRequiredArgument') {
        const out = [argAt(0, 'string', '""'), argAt(1, '*string', 'nil'), argAt(2, 'string', '""')];
        for (let i = 3; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'cleanUnsubscription') {
        const c0 = res[0] ? (stripPkgPrefix(res[0].goType) === '*Client' ? res[0].code : `${p}AsClient(${res[0].code})`) : 'nil';
        return [
            c0,
            argAt(1, '*string', 'nil'),
            argAt(2, '*string', 'nil'),
            argAt(3, 'bool', 'false'),
        ];
    }
    if (mName === 'loadMarkets') {
        return [argAt(0, 'bool', 'false'), argAt(1, 'map[string]any', 'map[string]any{}')];
    }
    if (mName === 'fetchPaginatedCallDynamic') {
        return [
            argAt(0, 'string', '""'),
            argAt(1, 'any', 'nil'),
            argAt(2, '*int64', 'nil'),
            argAt(3, '*int64', 'nil'),
            argAt(4, 'map[string]any', 'map[string]any{}'),
            argAt(5, 'any', 'nil'),
            argAt(6, 'bool', 'true'),
        ];
    }
    if (mName === 'handleOptionIntegerAndParams' || mName === 'handleOptionIntegerAndParams2'
        || mName === 'handleOptionIntegerAndParamsNullable' || mName === 'handleOptionIntegerAndParams2Nullable') {
        const out = [argAt(0, 'any', 'nil'), argAt(1, 'string', '""'), argAt(2, 'string', '""')];
        if (mName.startsWith('handleOptionIntegerAndParams2')) out.push(argAt(3, 'string', '""'));
        if (!mName.endsWith('Nullable')) out.push(argAt(out.length, 'int64', '0'));
        else if (res[out.length]) out.push(res[out.length].code);
        return out;
    }
    if (mName === 'extend' || mName === 'deepExtend') return res.map(r => unwrapStructOrSliceForAny(ctx, r));
    if (mName === 'handleOptionBoolAndParamsNullable' || mName === 'handleOptionBoolAndParams2Nullable') {
        const args = [argAt(0, 'any', 'nil'), argAt(1, 'string', '""'), argAt(2, 'string', '""')];
        if (mName === 'handleOptionBoolAndParams2Nullable') args.push(argAt(3, 'string', '""'));
        args.push(argAt(args.length, '*bool', 'nil'));
        return args;
    }
    if (mName === 'handleOptionBoolAndParams') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, 'string', '""'),
            argAt(2, 'string', '""'),
            argAt(3, 'bool', 'false'),
        ];
    }
    if (mName === 'handleOptionBoolAndParams2') {
        const def = res[4];
        let value = 'false';
        if (def?.goType === '*bool') {
            const ptr = ctx.nextTmp('defaultBool');
            ctx.hoist(`${ptr} := ${def.code}`);
            value = `${ptr} != nil && *${ptr}`;
        } else if (def) value = argAt(4, 'bool', 'false');
        return [argAt(0, 'any', 'nil'), argAt(1, 'string', '""'), argAt(2, 'string', '""'), argAt(3, 'string', '""'), value];
    }
    if (mName === 'handleOptionStringAndParams') {
        const out = [argAt(0, 'any', 'nil'), argAt(1, 'any', '""'), argAt(2, 'string', '""')];
        for (let i = 3; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'handleUntilOption') {
        const out = [argAt(0, 'string', '""'), argAt(1, 'map[string]any', 'map[string]any{}'), argAt(2, 'map[string]any', 'map[string]any{}')];
        for (let i = 3; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'handleNetworkCodeAndParams') {
        return [argAt(0, 'map[string]any', 'map[string]any{}')];
    }
    if (mName === 'handleParamString' || mName === 'handleParamString2' || mName === 'handleParamInteger' || mName === 'handleParamInteger2') {
        const out = [argAt(0, 'map[string]any', 'map[string]any{}')];
        for (let i = 1; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'handleParamBool') {
        return [argAt(0, 'map[string]any', 'map[string]any{}'), argAt(1, 'any', '""'), argAt(2, '*bool', 'nil')];
    }
    if (mName === 'handleParamBool2') {
        return [argAt(0, 'map[string]any', 'map[string]any{}'), argAt(1, 'any', '""'), argAt(2, 'any', '""'), argAt(3, '*bool', 'nil')];
    }
    if (mName === 'handleTriggerPricesAndParams') {
        return [argAt(0, 'string', '""'), argAt(1, 'map[string]any', 'map[string]any{}'), argAt(2, 'bool', 'true')];
    }
    if (mName === 'handleTriggerDirectionAndParams') {
        return [argAt(0, 'map[string]any', 'map[string]any{}'), argAt(1, 'string', '""'), argAt(2, 'bool', 'false')];
    }
    if (mName === 'handleSubTypeAndParams' || mName === 'handleMarginModeAndParams') {
        const out = [argAt(0, 'string', '""')];
        for (let i = 1; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    if (mName === 'handleDeltas') {
        return [argAt(0, ctx.q('IOrderBookSide'), 'nil'), argAt(1, '[]any', 'nil')];
    }
    if (mName === 'isPostOnly') {
        const out = [argAt(0, 'bool', 'false'), argAt(1, 'bool', 'false')];
        for (let i = 2; i < res.length; i++) out.push(res[i].code);
        return out;
    }
    // *string first param methods
    if (mName === 'market' || mName === 'currency' || mName === 'marketId' || mName === 'currencyId' || mName === 'symbol'
        || mName === 'feeToPrecision' || mName === 'commonCurrencyCode' || mName === 'convertExpireDate'
        || mName === 'safeCurrencyCode' || mName === 'priceToPrecision' || mName === 'amountToPrecision' || mName === 'costToPrecision'
        || mName === 'currencyToPrecision' || mName === 'parsePrecision' || mName === 'findTimeframe' || mName === 'networkCodeToId') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '*string'), ...res.slice(1).map((r) => r.code)];
        }
    }
    if (mName === 'yyyymmdd' || mName === 'yymmdd' || mName === 'ymd' || mName === 'ymdhms') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '*int64'), ...res.slice(1).map((r) => r.code)];
        }
    }
    // []any first param methods
    if (mName === 'parseMarkets' || mName === 'parseADLRanks' || mName === 'parseOpenInterests' || mName === 'parseLiquidations' || mName === 'extendedStarknetComputePoseidonHashOnElements') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '[]any'), ...res.slice(1).map((r) => r.code)];
        }
    }
    // map[string]any first param methods
    if (mName === 'safeBalance' || mName === 'parseBalance' || mName === 'safeCurrencyStructure' || mName === 'safeTicker' || mName === 'safeOrder' || mName === 'safeTrade' || mName === 'safePosition' || mName === 'safeLedgerEntry' || mName === 'omitDict'
        || mName === 'assignDefaultDepositWithdrawFees'
        || mName === 'parseOrder' || mName === 'parseTicker' || mName === 'parseDepositAddress' || mName === 'parseTransaction' || mName === 'parseTransfer' || mName === 'parseAccount' || mName === 'parseLedgerEntry' || mName === 'parsePosition'
        || mName === 'parseBorrowInterest' || mName === 'parseIsolatedBorrowRate' || mName === 'parseADLRank' || mName === 'parseTradingViewOHLCV' || mName === 'parseLastPrice' || mName === 'parseFundingRate' || mName === 'parseLongShortRatio'
        || mName === 'parseIncome' || mName === 'parseGreeks' || mName === 'parseOption' || mName === 'parseMarginMode' || mName === 'parseLeverage' || mName === 'parseMarginModification') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, 'map[string]any'), ...res.slice(1).map((r) => r.code)];
        }
    }
    if (safeKeys) {
        const out: string[] = [];
        if (res.length > 0) out.push(unwrapStructOrSliceForAny(ctx, res[0]));
        if (res.length > 1) out.push(coerceGoExpr(ctx, res[1].code, res[1].goType, '[]any'));
        for (let i = 2; i < res.length; i++) {
            if (mName === 'safeFloatN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'float64'));
            else if (mName === 'safeBoolN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'bool'));
            // SafeTimestampN accepts ...any: a missing fallback is not zero.
            else if (mName === 'safeIntegerProductN' && i >= 3) out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'int64'));
            else if (mName === 'safeStringLowerN' || mName === 'safeStringUpperN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'string'));
            else out.push(res[i].code);
        }
        return out;
    }
    // Safe* single/2-key methods and dynamic collection helpers: unwrap typed Go structs or struct slices
    if (mName.startsWith('safe') || mName === 'parseLedger' || mName === 'sortBy' || mName === 'sortBy2' || mName === 'groupBy' || mName === 'indexBy' || mName === 'toArray') {
        if (res.length > 0) {
            const arg0 = unwrapStructOrSliceForAny(ctx, res[0]);
            if (mName === 'safeFloat' || mName === 'safeFloat2') {
                const defIdx = mName === 'safeFloat' ? 2 : 3;
                return [arg0, ...res.slice(1).map((r, idx) => (idx + 1 >= defIdx ? coerceGoExpr(ctx, r.code, r.goType, 'float64') : r.code))];
            }
            if (mName === 'safeTimestamp2' || mName === 'safeIntegerProduct2') {
                const defIdx = mName === 'safeTimestamp2' ? 3 : 4;
                return [arg0, ...res.slice(1).map((r, idx) => (idx + 1 >= defIdx ? coerceGoExpr(ctx, r.code, r.goType, 'int64') : r.code))];
            }
            return [arg0, ...res.slice(1).map((r) => r.code)];
        }
    }
    if (mName === 'decimalToPrecision') {
        return res.map((r, i) => {
            if (i === 1) return coerceGoExpr(ctx, r.code, r.goType, 'int64');
            if (i >= 3) return coerceGoExpr(ctx, r.code, r.goType, 'int');
            return r.code;
        });
    }
    if (mName === 'hmac') {
        return res.map((r, i) => (i === 2 ? coerceGoExpr(ctx, r.code, r.goType, 'func() string') : r.code));
    }
    if (mName === 'filterTickersBySymbol') {
        const out: string[] = [];
        if (res.length > 0) out.push(coerceGoExpr(ctx, res[0].code, res[0].goType, `map[string]${ctx.q('Ticker')}`));
        if (res.length > 1) out.push(coerceGoExpr(ctx, res[1].code, res[1].goType, '[]string'));
        return out;
    }
    return res.map((r) => r.code);
}

function emitSuperCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'superCall' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    const recv = ctx.isWs ? 'this.base' : ctx.isPrediction ? 'this.BaseExchange' : `this.${ctx.superClass}`;
    const isAsync = Boolean(expr.calleeSig?.isAsync) || expr.type.kind === 'promise';
    const goMethod = isAsync ? `${capitalize(expr.method)}Async` : capitalize(expr.method);
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
    const callCode = `${recv}.${goMethod}(${args.join(', ')})`;
    if (!isAsync && BASE_TUPLE_METHODS[expr.method]) return { code: callCode, goType: `tuple:${BASE_TUPLE_METHODS[expr.method].join(',')}` };
    if (expr.method === 'describe') {
        return { code: callCode, goType: 'map[string]any' };
    }
    const rawRet = isAsync && expr.type.kind === 'promise' ? expr.type.inner : expr.type;
    const channel = isAsync && ctx.isPrediction ? ctx.channelType(expr.method, 'Prediction') : undefined;
    const retGo = channel ? ctx.q(channel) : Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, expr.method)
        ? ctx.q(GO_METHOD_RETURN_OVERRIDES[expr.method])
        : ctx.irTypeToGo(rawRet, { structAsMap: !isAsync });
    if (isAsync) {
        return { code: callCode, goType: `<-chan ${p}AsyncResult[${retGo || 'any'}]` };
    }
    return { code: callCode, goType: retGo };
}

function emitStaticCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'staticCall' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a)));
    if (expr.className === 'Precise') {
        const goMethod = capitalize(expr.method);
        const values = args.map((a, i) => expr.method === 'stringDiv' && i === 2 && expr.args[i].kind !== 'intLit'
            ? coerceGoExpr(ctx, a.code, a.goType, 'int') : a.code);
        const callCode = `${p}Precise.${goMethod}(${values.join(', ')})`;
        if (PRECISE_BOOL_METHODS.has(expr.method)) {
            return { code: callCode, goType: 'bool' };
        }
        return { code: callCode, goType: '*string' };
    }
    return {
        code: `${p}${expr.className}.${capitalize(expr.method)}(${args.map((a) => a.code).join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitFuncCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'funcCall' }>): GoExprResult {
    if (PACKAGE_CRYPTO_METHODS.has(expr.name)) {
        return emitCryptoCall(ctx, expr.name, expr.args);
    }
    const p = ctx.pkgPrefix;
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
    return {
        code: `${p}${capitalize(expr.name)}(${args.join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitDynamicCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dynamicCall' }>): GoExprResult {
    const callee = emitExpr(ctx, expr.callee);
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a)));
    const values = args.map(a => a.code);
    if (callee.goType === 'int' && ctx.dispatch) {
        const targets = ctx.dispatch.calls.get(expr) ?? ctx.locals?.dispatchTable(expr)?.targets;
        if (!targets) throw new Error('GoPrinter: missing targets for a closed websocket dispatch');
        ctx.hoist(`switch ${callee.code} {`);
        for (const name of targets) {
            const sig = ctx.ownSigs.get(name)!;
            ctx.hoist(`case ${ctx.dispatch.id(name)}:`);
            // A subscription read through SafeValue is still boxed. Narrow
            // only in the selected case, and never call on a failed assertion.
            const actual = [...values];
            let indent = '\t';
            const localCheck = ctx.localDispatchChecks.get(expr);
            if (localCheck) {
                ctx.hoist(`${indent}if ${localCheck} {`);
                indent += '\t';
            }
            for (let i = 1; i < sig.requiredCount; ++i) {
                const type = sig.params[i].goType;
                if (type === 'any' || type === args[i].goType) continue;
                if (args[i].goType !== 'any') throw new Error(`GoPrinter: incompatible dispatch argument for ${sig.goName}`);
                actual[i] = ctx.nextTmp(i === 2 ? 'subscription' : 'message');
                ctx.hoist(`${indent}if ${actual[i]}, ok := ${values[i]}.(${type}); ok {`);
                indent += '\t';
            }
            ctx.hoist(`${indent}this.${sig.goName}(${actual.join(', ')})`);
            while (indent.length > 1) {
                indent = indent.slice(1);
                ctx.hoist(`${indent}}`);
            }
        }
        ctx.hoist('}');
        return { code: '', goType: '' };
    }
    // Open WS tables store bound Go methods in any. Match their actual Go
    // signatures, including discarded results and the variadic optional tail.
    // A failed assertion (including a typed nil handler) must never be called.
    if (ctx.isWs && callee.goType === 'any' && args[0]?.goType === ctx.q('ClientInterface')
        && (args.length === 2 || args.length === 3) && expr.args.every(arg => arg.kind === 'varRef')) {
        const dispatch = ctx.locals?.dispatchTable(expr);
        if (dispatch) {
            const signatures = new Map<string, string | undefined>();
            for (const sig of ctx.ownSigs.values()) {
                if (dispatch.targets && !dispatch.targets.has(sig.tsName)) continue;
                if (sig.isAsync || sig.requiredCount < 2 || sig.requiredCount > args.length || (!sig.hasOptionalArgs && sig.requiredCount !== args.length)) continue;
                const params = sig.params.slice(0, sig.requiredCount).map(p => p.goType);
                if (params[0] !== args[0].goType) continue;
                let narrow: string | undefined;
                if (params[1] !== args[1].goType && params[1] !== 'any') {
                    // A frame tested as both a list and a dictionary stays
                    // boxed until the selected subscription callback needs a map.
                    if (args.length !== 2 || args[1].goType !== 'any' || params[1] !== 'map[string]any'
                        || !ctx.locals?.shapeValue(expr.args[1])) continue;
                    narrow = params[1];
                }
                if (params[2] && params[2] !== 'any' && params[2] !== args[2].goType) {
                    if (args[2].goType !== 'any') continue;
                    narrow = params[2];
                }
                if (sig.hasOptionalArgs) params.push('...any');
                const result = sig.retGoType ? ` ${sig.retGoType}` : '';
                signatures.set(`func(${params.join(', ')})${result}`, narrow);
            }
            if (signatures.size) {
                const fn = ctx.nextTmp('handler');
                let prefix = 'if';
                for (const [signature, narrow] of signatures) {
                    ctx.hoist(`${prefix} ${fn}, _ := ${callee.code}.(${signature}); ${fn} != nil {`);
                    if (narrow) {
                        const arg = ctx.nextTmp(values.length === 2 ? 'message' : 'subscription');
                        ctx.hoist(`\tif ${arg}, ok := ${values[values.length - 1]}.(${narrow}); ok {`);
                        ctx.hoist(`\t\t${fn}(${values.slice(0, -1).join(', ')}, ${arg})`);
                        ctx.hoist('\t}');
                    } else {
                        ctx.hoist(`\t${fn}(${values.join(', ')})`);
                    }
                    prefix = '} else if';
                }
                ctx.hoist('}');
                return { code: '', goType: '' };
            }
        }
    }
    return {
        code: `${callee.code}(${values.join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitNewExpr(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'newExpr' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const cls = expr.className;
    const error = CCXT_ERROR_NAMES.has(cls) || cls.endsWith('Error');
    const args = ctx.withExprDepth(argDepth, () => expr.args.map(a => error && a.kind === 'strConcat'
        ? emitStringConcat(ctx, a, true) : emitExpr(ctx, a)));
    const rest = ctx.restImports.get(cls);
    if (rest) {
        return { code: `ccxt.New${rest}(${args[0]?.code ?? 'nil'})`, goType: `*ccxt.${rest}` };
    }
    if (error) {
        return { code: `${p}${cls}(${args.map((a) => a.code).join(', ')})`, goType: 'error' };
    }
    if (cls === 'Precise') {
        return { code: `${p}NewPrecise(${args.map((a) => a.code).join(', ')})`, goType: `*${p}PreciseStruct` };
    }
    if (cls === 'ArrayCache') {
        const a = args.map((x) => x.code);
        return { code: `${p}NewArrayCache(${a.join(', ')})`, goType: `${p}WsArrayCache` };
    }
    if (cls === 'ArrayCacheByTimestamp') {
        const a = args.map((x) => x.code);
        return { code: `${p}NewArrayCacheByTimestamp(${a.join(', ')})`, goType: `${p}WsArrayCache` };
    }
    if (cls === 'ArrayCacheBySymbolById' || (ctx.isPrediction && cls === 'ArrayCacheByOutcomeById')) {
        const a = args.map((x) => x.code);
        return { code: `${p}New${cls}(${a.join(', ')})`, goType: `${p}WsArrayCache` };
    }
    if (cls === 'ArrayCacheBySymbolBySide') {
        const a = args.map((x) => x.code);
        return { code: `${p}NewArrayCacheBySymbolBySide(${a.join(', ')})`, goType: `${p}WsArrayCache` };
    }
    if (cls === 'OrderBook') {
        return { code: `${p}NewOrderBook(${args.map((a) => a.code).join(', ')})`, goType: `${p}OrderBookInterface` };
    }
    if (cls === 'IndexedOrderBook') {
        return { code: `${p}NewIndexedOrderBook(${args.map((a) => a.code).join(', ')})`, goType: `${p}OrderBookInterface` };
    }
    if (cls === 'CountedOrderBook') {
        return { code: `${p}NewCountedOrderBook(${args.map((a) => a.code).join(', ')})`, goType: `${p}OrderBookInterface` };
    }
    return {
        code: `${p}New${cls}(${args.map((a) => a.code).join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitAwaitExpr(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'awaitExpr' }>, returnType?: string): GoExprResult {
    if (expr.expr.kind === 'methodCall' && expr.expr.receiver.kind === 'thisRef' && expr.expr.method === 'sleep') {
        ctx.hoist(`<-this.Sleep(${emitExpr(ctx, expr.expr.args[0]).code})`);
        return { code: '', goType: '' };
    }
    const ch = emitExpr(ctx, expr.expr);
    if (expr.expr.kind === 'promiseAll' && !ch.goType.startsWith('<-chan ')) return ch;
    const result = awaitResult(ctx, ch);
    // EndpointResult.Value is only a typed projection. A mismatch (such as
    // a string error in a list endpoint or a union helper returning Dict | List)
    // has already become zero there.
    if (result.rawResponse && (returnType === 'any' || ctx.locals?.shapeValue(expr))) return { code: result.rawResponse, goType: 'any' };
    const type = stripPkgPrefix(result.goType);
    if (type === '[]map[string]any' && structUse(ctx.ownMethods, expr)?.orderRows) {
        return { code: coerceGoExpr(ctx, result.code, result.goType, '[]any'), goType: '[]any' };
    }
    if (type.startsWith('[]') && GO_STRUCT_CONVS[type.slice(2)]?.toMap) {
        const use = structUse(ctx.ownMethods, expr);
        if (use?.nestedLists && GO_STRUCT_CONVS[type.slice(2)].listToList) {
            return { code: coerceGoExpr(ctx, result.code, result.goType, '[]any'), goType: '[]any' };
        }
        if (use?.destructured || use?.indexedRows) {
            const goType = '[]map[string]any';
            return { code: coerceGoExpr(ctx, result.code, result.goType, goType), goType };
        }
    }
    const toMap = GO_STRUCT_CONVS[type]?.toMap;
    if (toMap) {
        const use = structUse(ctx.ownMethods, expr);
        const dst = use?.assignedTo ? ctx.lookupVarType(use.assignedTo) : use?.forwarded ? ctx.currentRetGoType : undefined;
        if (dst === 'map[string]any' || dst === 'any') return projectChannel(ctx.pkgPrefix, result, toMap, dst);
    }
    return result;
}

function awaitResult(ctx: GoEmitCtx, ch: PromiseTask, checks?: string[]): GoExprResult {
    const rVar = ctx.nextAwaitVar();
    const m = ch.goType.match(/^<-chan (?:ccxt\.)?(?:AsyncResult|EndpointResult)\[(.+)\]$/);
    const valType = m?.[1] ?? 'any';
    const receive = ch.goType === ctx.q('*Future') ? `${ch.code}.Await()` : ch.code;
    if (ch.optional) {
        ctx.hoist(`var ${rVar} ${ch.goType.slice('<-chan '.length)}`);
        ctx.hoist(`if ${receive} != nil {`);
        ctx.hoist(`\t${rVar} = <-${receive}`);
        ctx.hoist('}');
    } else ctx.hoist(`${rVar} := <-${receive}`);
    (checks ?? ctx.pendingStmts).push(`if ${rVar}.Err != nil {`, `\tpanic(${rVar}.Err)`, '}');
    if (ch.goType.startsWith(`<-chan ${ctx.pkgPrefix}EndpointResult[`)) {
        return { code: `${rVar}.Value`, goType: valType, rawResponse: `${rVar}.Raw` };
    }
    return { code: `${rVar}.Value`, goType: valType };
}

// ---------------------------------------------------------------------------
// Comment Formatting & Statement Emission — Exhaustive Switch on IRStmt
// ---------------------------------------------------------------------------

function formatLeadingComments(comments?: IRComments): string[] {
    if (!comments?.leading || comments.leading.length === 0) {
        return [];
    }
    const lines: string[] = [];
    for (const c of comments.leading) {
        if (c.kind === 'line') {
            const text = c.text.trim();
            lines.push(text.startsWith('//') ? text : `// ${text}`);
        } else {
            let raw = c.text.trim();
            if (raw.startsWith('/**')) {
                raw = raw.slice(3);
            } else if (raw.startsWith('/*')) {
                raw = raw.slice(2);
            }
            if (raw.endsWith('*/')) {
                raw = raw.slice(0, -2);
            }
            const rawLines = raw.split('\n');
            if (rawLines.length === 1) {
                lines.push(`/* ${rawLines[0].trim()} */`);
            } else {
                lines.push(c.kind === 'jsdoc' ? '/**' : '/*');
                for (let idx = 0; idx < rawLines.length; idx++) {
                    const trimmed = rawLines[idx].trim();
                    if ((idx === 0 || idx === rawLines.length - 1) && trimmed === '') {
                        continue;
                    }
                    if (trimmed.startsWith('*')) {
                        lines.push(` ${trimmed}`);
                    } else if (trimmed === '') {
                        lines.push(' *');
                    } else {
                        lines.push(` * ${trimmed}`);
                    }
                }
                lines.push(' */');
            }
        }
    }
    return lines;
}

function formatTrailingComment(comments?: IRComments): string {
    if (!comments?.trailing || comments.trailing.length === 0) {
        return '';
    }
    const c = comments.trailing[0];
    const text = c.text.trim();
    return text.startsWith('//') ? text : `// ${text}`;
}

function emitStmtBlock(ctx: GoEmitCtx, stmts: IRStmt[], indent: string): string[] {
    const out: string[] = [];
    const counter = !ctx.inAsyncBody && ctx.currentRetGoType === 'int64' && requestIdCounter(stmts);
    if (counter && !['sum', 'safeInteger', 'lockId', 'unlockId', 'nextRequestId'].some(name => ctx.ownMethods.has(name))) {
        for (const stmt of stmts) {
            if (stmt === counter.ret) break;
            for (const comment of formatLeadingComments(stmt.comments)) out.push(`${indent}${comment}`);
            const trail = formatTrailingComment(stmt.comments);
            if (trail) out.push(`${indent}${trail}`);
        }
        const name = ctx.declareVar(counter.next.name, 'int64');
        out.push(`${indent}var ${name} int64 = this.NextRequestId(${escapeGoString(counter.key)})`);
        return out.concat(emitStmt(ctx, counter.ret, indent));
    }
    ctx.views.plan(stmts, GO_TYPED_SYNC_MAP_FIELDS, ctx.ownMethods);
    if (ctx.isWs && ctx.currentRetGoType === ctx.q('map[string]Ticker')) {
        const result = singleTickerTable(stmts, name => ctx.lookupVarType(name));
        if (result) {
            ctx.tickerResults.add(result.table);
            ctx.tickerSymbols.set(result.cond, safeGoName(result.symbol));
        }
    }
    // Consecutive end-of-line comments form a tabwriter column. Use only
    // known IR comment suffixes, never scan string literals for "//".
    const run: Array<{ code: string; width: number; comment: string }> = [];
    let maxWidth = 0;
    const flush = () => {
        for (const { code, width, comment } of run) {
            out.push(code + ' '.repeat(maxWidth - width + 1) + comment);
        }
        run.length = 0;
        maxWidth = 0;
    };
    const prevIndent = ctx.currentIndent;
    ctx.currentIndent = indent;
    for (const stmt of stmts) {
        const comment = formatTrailingComment(stmt.comments);
        if (ctx.views.folded.has(stmt)) {
            flush();
            for (const c of formatLeadingComments(stmt.comments)) out.push(`${indent}${c}`);
            if (comment) out.push(`${indent}${comment}`);
            continue;
        }
        const lines = emitStmt(ctx, stmt.kind === 'ifStmt' ? ctx.views.entryGuard(stmt) : stmt, indent);
        const refresh = refreshAfterWrite(stmt);
        if (refresh) lines.push(`${indent}this.${refresh}()`);
        for (const line of lines) {
            if (comment && line.endsWith(` ${comment}`) && !line.includes('\n')) {
                const code = line.slice(0, -comment.length - 1);
                const width = goColumnWidth(code);
                run.push({ code, width, comment });
                maxWidth = Math.max(maxWidth, width);
            } else {
                if (run.length) flush();
                out.push(line);
            }
        }
    }
    flush();
    ctx.currentIndent = prevIndent;
    return out;
}

function emitStmt(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] {
    const out: string[] = [];
    if (ctx.inAsyncBody && (ctx.isWs || ctx.isPrediction)) ctx.planWatchReceive(stmt);
    const lead = formatLeadingComments(stmt.comments);
    for (const c of lead) {
        out.push(`${indent}${c}`);
    }
    const trail = formatTrailingComment(stmt.comments);
    const trailSuffix = trail ? ` ${trail}` : '';

    const base = ctx.baseStmt?.(stmt, indent);
    if (base) return out.concat(base);

    switch (stmt.kind) {
    case 'commentStmt':
        return out;
    case 'varDecl': {
        const goName = safeGoName(stmt.name);
        const group = ctx.views.subscriptionGroups.get(stmt);
        if (group) {
            ctx.declareVar(stmt.name, '*sync.Map');
            out.push(`${indent}${goName} := ${ctx.pkgPrefix}SubscriptionGroup(${safeGoName(group.client)}, ${safeGoName(group.key)})${trailSuffix}`);
            return out;
        }
        let declType = ctx.irTypeToGo(stmt.varType, { structAsMap: true });
        if (declType === '[]string' && stmt.init && !ctx.ownSigs.has('safeValue')) {
            if (stmt.init.kind === 'methodCall' && stmt.init.method === 'safeList2' && !ctx.ownSigs.has('safeList2') && ctx.locals?.joinedOption(stmt)) {
                const list = emitListMember(ctx, stmt.init, false);
                ctx.declareVar(stmt.name, list.goType);
                out.push(...ctx.drainPending(indent), `${indent}var ${goName} ${list.goType} = ${list.code}${trailSuffix}`);
                return out;
            }
            if (!ctx.isWs && !ctx.isPrediction && !ctx.ownSigs.has('safeList') && !ctx.ownSigs.has('safeString')
                && (stmt.init.kind === 'methodCall' && stmt.init.method === 'safeList' || stmt.isMutated && (stmt.init.kind === 'arrayLit' || stmt.init.kind === 'nullLit'))) {
                const source = ctx.locals?.planStringLoop(stmt, () => ctx.nextTmp('selected'));
                if (source && stmt.init.kind !== 'arrayLit') {
                    ctx.declareVar(stmt.name, declType);
                    if (stmt.init.kind === 'methodCall') {
                        const args = emitBaseCallArgs(ctx, 'safeList', stmt.init.args);
                        out.push(...ctx.drainPending(indent), `${indent}${source} := this.SafeList(${args.join(', ')})${trailSuffix}`);
                    } else if (trail) out.push(`${indent}${trail}`);
                    return out;
                }
            }
        }
        if (declType === '[]string' && (ctx.locals?.filteredCells(stmt) || ctx.locals?.positionalStrings(stmt)
            && !(stmt.init?.kind === 'nullLit' && stmt.isMutated))) declType = '[]any';
        if (declType === '[]string' && stmt.init?.kind === 'nullLit' && !ctx.ownSigs.has('inArray') && ctx.locals?.membershipChoice(stmt)) {
            // InArray accepts either representation; an absent option must stay an untyped nil.
            ctx.declareVar(stmt.name, 'any');
            out.push(`${indent}var ${goName} any${trailSuffix}`);
            return out;
        }
        if (ctx.wsHandlerSeed(stmt)) {
            const init = stmt.init?.kind === 'propGet' ? ` = ${emitExpr(ctx, stmt.init).code}` : '';
            ctx.declareVar(stmt.name, 'int');
            out.push(`${indent}var ${goName} int${init}${trailSuffix}`);
            return out;
        }
        if (stmt.init && ctx.wsHandlerLookup(stmt.init, goName, trailSuffix)) {
            ctx.declareVar(stmt.name, 'int');
            out.push(...ctx.drainPending(indent));
            return out;
        }
        if (ctx.locals?.signPayload(stmt)) {
            const value = stmt.init ? emitExpr(ctx, stmt.init) : undefined;
            out.push(...ctx.drainPending(indent));
            ctx.declareVar(stmt.name, 'any');
            out.push(`${indent}var ${goName} any${value ? ` = ${value.code}` : ''}${trailSuffix}`);
            if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
            return out;
        }
        if ((!stmt.init || stmt.init.kind === 'nullLit') && stmt.isMutated) {
            const use = structUse(ctx.ownMethods, stmt);
            const row = use?.tickerStore ? ctx.q('Ticker') : use?.forwarded ? ctx.currentRetGoType : undefined;
            const slot = row && GO_STRUCT_CONVS[stripPkgPrefix(row)]?.toMap && use?.writes?.every(call => ctx.localCallType(call) === row)
                ? row : ctx.locals?.endpointLocal(stmt) ?? ctx.locals?.resolvedWriteType(stmt);
            if (slot) {
                ctx.declareVar(stmt.name, slot);
                out.push(`${indent}var ${goName} ${slot}${trailSuffix}`);
                if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
                return out;
            }
        }
        if (!stmt.init) {
            if (!declType || declType === 'any') declType = ctx.locals?.infer(stmt) ?? 'any';
            if (!ctx.isWs && stmt.isMutated) declType = ctx.locals?.reboundType(stmt, declType) ?? declType;
            declType = ctx.locals?.guardedType(stmt, declType) ?? declType;
            // A snapshot assigned by ParseOrderBook on every branch is a map,
            // not the live WS book that will receive it via Reset.
            if (ctx.isWs && declType === ctx.q('OrderBookInterface') && ctx.locals?.infer(stmt) === 'map[string]any') declType = 'map[string]any';
            ctx.declareVar(stmt.name, declType);
            out.push(`${indent}var ${goName} ${declType}${trailSuffix}`);
            if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
            return out;
        }
        if (stmt.init.kind === 'arrayLit' && planPromiseList(ctx, stmt)) {
            out.push(...ctx.drainPending(indent));
            if (trailSuffix) out[out.length - 1] += trailSuffix;
            return out;
        }
        // MarketSymbols accepts both a column of string pointers and a flat list.
        const symbols = stmt.init.kind === 'ternary' && stmt.init.thenExpr.kind === 'methodCall' && stmt.init.thenExpr.receiver.kind === 'thisRef'
            && stmt.init.elseExpr.kind === 'varRef' && (stmt.init.thenExpr.method === 'getListFromArrayIndex' && ctx.lookupVarType(stmt.init.elseExpr.name) === 'any'
                || stmt.init.thenExpr.method === 'sort' && ctx.lookupVarType(stmt.init.elseExpr.name) === '[]string')
            && !ctx.ownSigs.has('marketSymbols') && ctx.locals?.symbolChoice(stmt);
        if (stmt.init.kind === 'ternary' && stmt.isConst && (symbols || ctx.signatureFacts.mixedInput(stmt.init)) && ctx.lookupVarType(stmt.name) === undefined) {
            const value = emitTernary(ctx, stmt.init, goName, true);
            ctx.declareVar(stmt.name, value.goType);
            out.push(...ctx.drainPending(indent));
            if (trailSuffix) out[out.length - 1] += trailSuffix;
            return out;
        }
        // A TS assertion on a returned alias is not a request for a map
        // view. Supply the actual result type before the cast is lowered.
        const castUse = stmt.init.kind === 'cast' && GO_STRUCT_CONVS[stripPkgPrefix(ctx.currentRetGoType)]?.toMap
            ? structUse(ctx.ownMethods, stmt) : undefined;
        const option = stmt.init.kind === 'cast' ? stmt.init.expr : stmt.init;
        const boolOption = stmt.isConst && declType === '*bool' && option.kind === 'methodCall'
            && option.receiver.kind === 'thisRef' && option.method === 'handleOption' && !ctx.ownSigs.has(option.method)
            && !ctx.locals?.checksNull(stmt) && !ctx.locals?.checksShape(stmt)
            && (option.args[2]?.kind === 'boolLit' || ctx.locals?.infer(stmt, option) === 'bool');
        if (boolOption) declType = 'bool';
        const init = boolOption || castUse?.guarded ? option : stmt.init;
        const initRes: GoExprResult = init.kind === 'dictGet' && init.target.kind === 'varRef' && init.key.kind === 'strLit'
            && init.key.value === 'symbol' && declType === '*string' && ctx.lookupVarType(init.target.name) === ctx.q('Ticker')
            ? { code: `${safeGoName(init.target.name)}.Symbol`, goType: '*string' }
            : castUse?.forwarded ? emitExpr(ctx, init, ctx.currentRetGoType) : ctx.localInitializer(stmt, init);

        // A positional reader can accept either slice carrier without filtering the entire row.
        const reader = stmt.init.kind === 'cast' ? stmt.init.expr : stmt.init;
        // Bind a checked dictionary row directly at its declaration.
        if (stmt.isConst && !stmt.isMutated && stmt.init.kind === 'arrGet' && declType === 'map[string]any'
            && initRes.indexed && initRes.goType === 'any' && ctx.lookupVarType(stmt.name) === undefined
            && !ctx.locals?.checksShape(stmt) && !ctx.marketSnapshot(stmt)) {
            ctx.declareVar(stmt.name, declType);
            out.push(...ctx.drainPending(indent), `${indent}${goName}, _ := ${initRes.code}.(${declType})${trailSuffix}`);
            if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
            return out;
        }
        if (stmt.isConst && initRes.goType === 'any' && (declType === '[]string' || declType === '[]any')
            && (stmt.init.kind === 'arrGet' && stmt.init.target.type.kind === 'array' && stmt.init.target.type.elem.kind === 'array'
                && stmt.init.target.type.elem.elem.kind === 'string'
                || ctx.isWs && reader.kind === 'methodCall' && reader.method === 'safeList' && reader.args[1].kind === 'strLit')
            && ctx.locals?.stringReads(stmt, ctx.isWs) === 'scalar' && !ctx.ownSigs.has('safeString')) {
            ctx.declareVar(stmt.name, 'any');
            out.push(...ctx.drainPending(indent), `${indent}var ${goName} any = ${initRes.code}${trailSuffix}`);
            return out;
        }
        // A JSON matrix has heterogeneous numeric cells, not native []float64 rows.
        if (stmt.isConst && stmt.init.kind === 'arrGet' && stmt.init.target.type.kind === 'array'
            && stmt.init.target.type.elem.kind === 'array' && declType === '[]float64' && initRes.goType === 'any') declType = '[]any';
        if (stmt.init.kind === 'arrayLit' && !stmt.init.elements.length && declType.startsWith('[]') && initRes.goType === '[]any') {
            if (declType === '[]any' && (ctx.locals?.joinedStringList(stmt) || ctx.isWs && ctx.locals?.watchHashes(stmt,
                (name, index) => ctx.ownSigs.get(name)?.params[index]?.goType === '[]string'))) declType = '[]string';
            if (declType === '[]float64' && ctx.locals?.numericPayload(stmt, true)) declType = '[]any';
            initRes.code = `${declType}{}`;
            initRes.goType = declType;
        }
        const pair = mapPairSlots(initRes.goType);
        if (pair && pair[0] === 'any' && declType === '[]any') {
            // A stored nullable tuple can be consumed by the ordinary Safe*
            // readers. Materialise the list once, after the receive's Err check.
            initRes.code = `[]any{${initRes.code}.V, ${initRes.code}.P}`;
            initRes.goType = '[]any';
        } else if (pair || (stmt.init.kind === 'awaitExpr' && stmt.init.expr.kind === 'promiseAll')) {
            declType = initRes.goType;
        } else if (stmt.init.kind === 'methodCall' && stmt.init.method === 'marketCodes' && initRes.goType === '[]any'
            && collectionReadUse(ctx.ownMethods, stmt.init)?.membership) {
            // InArray already accepts the actual []any result. In particular,
            // a nil market code list must not become an empty filter.
            declType = initRes.goType;
        } else if (initRes.goType.startsWith('[]<-chan ')) declType = initRes.goType;
        out.push(...ctx.drainPending(indent));

        // Choose concrete Go local type based on initializer & IR varType
        let finalType = initRes.goType === 'map[string]any' && ctx.marketSnapshot(stmt) ? ctx.q('MarketInterface') : declType;
        if (stmt.isMutated && finalType === '*float64' && (stmt.init.kind === 'nullLit' || stmt.init.kind === 'varRef')
            && ctx.locals?.numericPayload(stmt)) {
            // These payload-only writes can switch from nil to either boxed
            // integer or float. Do not lose precision by converting to Num.
            finalType = 'any';
        } else if (stmt.init.kind === 'nullLit') {
            if (!finalType || !isGoNillableType(finalType)) {
                if (finalType === 'string') finalType = '*string';
                else if (finalType === 'int64') finalType = '*int64';
                else if (finalType === 'float64') finalType = '*float64';
                else if (finalType === 'bool') finalType = '*bool';
                else finalType = 'any';
            }
        } else if (!finalType || finalType === 'any') {
            finalType = (stmt.isConst && initRes.sumType) || initRes.goType || 'any';
        } else if (isGoNumericType(derefScalarGoType(finalType)) && initRes.goType === 'any' && ctx.locals?.precisionInput(stmt.init)) {
            finalType = 'any';
        } else if (stmt.isConst && !stmt.rawTypeName && finalType === 'int64' && initRes.goType === 'float64'
            && (stmt.init.kind === 'mathBinary' || stmt.init.kind === 'arith' || stmt.init.kind === 'ternary')) {
            // The IR can infer int from both inputs of a division or power.
            // Neither integral exponents nor operands guarantee an int result.
            finalType = 'float64';
        } else if (finalType === 'float64' && stmt.init.kind === 'methodCall' && stmt.init.receiver.kind === 'thisRef'
            && ((stmt.init.method === 'parseToNumeric' && (ctx.locals?.numericPayload(stmt) || ctx.locals?.feedsPrecision(stmt)))
                || (stmt.isConst && stmt.init.method === 'parseToInt'))) {
            // IDs must reach the serializer in their original representation;
            // a round trip through float64 may also lose integer precision.
            finalType = initRes.goType;
        } else if (stmt.isConst && finalType === '*float64' && initRes.goType === '*int64' && stmt.init.kind === 'ternary') {
            // An optional integer expression is already an exact representation.
            finalType = initRes.goType;
        } else if (stmt.isMutated && (finalType === 'int64' || finalType === '*int64' || floatOperand(finalType))) {
            finalType = ctx.locals?.numericRebind(stmt, finalType, initRes.goType) ?? finalType;
        } else if (stmt.isConst && finalType === 'float64' && (initRes.goType === 'int64' || initRes.goType === 'int'
            || (initRes.goType === '*int64' && ctx.locals?.hasIntegerDefault(stmt.init)))) {
            finalType = 'int64';
        } else if (ctx.isWs && finalType === ctx.q('OrderBookInterface') && (initRes.goType === 'map[string]any' || initRes.goType === ctx.q('OrderBook'))) {
            // Both Reset and the WS book constructors consume snapshot maps.
            finalType = 'map[string]any';
        } else if (ctx.isWs && stmt.varType.kind === 'promise' && initRes.goType === 'any' && stmt.init.kind === 'methodCall' && stmt.init.method === 'safeValue') {
            // Spawn stores a reusable Future in the map, not its resolved value.
            finalType = ctx.q('*Future');
        } else if (ctx.isWs && stmt.init.kind === 'propGet' && stmt.init.isMethodRef && stmt.init.target.kind === 'thisRef') {
            // Subscription callbacks are method values, not dictionaries. Keep
            // a later assignment of nil untyped when forwarded via ...any.
            finalType = initRes.goType;
        } else if (initRes.goType.startsWith('<-chan ') || initRes.goType === ctx.q('*Future') || initRes.goType === 'error'
            || (stmt.init.kind === 'newExpr' && ctx.restImports.has(stmt.init.className))) {
            finalType = initRes.goType;
        } else if (stmt.varType.kind === 'dict' && initRes.goType.startsWith('map[string]')) {
            finalType = initRes.goType;
        } else if (stmt.varType.kind === 'array' && initRes.goType.startsWith('[]') && stmt.isConst && !stmt.isMutated) {
            finalType = initRes.goType;
        } else if (stmt.varType.kind === 'bytes' && stmt.isConst && !stmt.isMutated && initRes.goType === 'string'
            && stmt.init.kind === 'methodCall' && stmt.init.receiver.kind === 'thisRef' && stmt.init.method === 'encode') {
            // Encode returns a string in Go. BinaryLength and BinaryConcat
            // accept it directly, as do the string-based hash functions.
            finalType = initRes.goType;
        } else if (stmt.isConst && finalType === 'int64' && stmt.init.kind === 'methodCall' && stmt.init.receiver.kind === 'thisRef'
            && (stmt.init.method === 'convertToBigInt' || stmt.init.method === 'modPow' || stmt.init.method === 'getExtendedDomainHash' || stmt.init.method === 'getExtendedStringToFelt')) {
            // Go carries arbitrarily large integers as decimal strings, never
            // int64. ModPow returns its string through an interface.
            finalType = stmt.init.method === 'modPow' ? 'string' : initRes.goType;
        } else if (isGoScalarPointer(initRes.goType) && initRes.goType.slice(1) === finalType && stmt.isConst) {
            // Preserve pointer type when RHS is SafeString/SafeInteger/etc. unless explicitly non-null TS type with non-null default
            finalType = initRes.goType;
        } else if (finalType === '*bool' && initRes.goType === 'bool' && stmt.isConst && !stmt.isMutated
            && !ctx.locals?.checksNull(stmt) && !ctx.locals?.checksShape(stmt)) {
            finalType = 'bool';
        } else if (['WsArrayCache', 'ArrayCacheInterface', 'OrderBookInterface', 'IOrderBookSide', 'ClientInterface', '*WSClient', '*PreciseStruct'].includes(stripPkgPrefix(initRes.goType))) {
            finalType = initRes.goType;
        }
        if (finalType === 'any') {
            const inferred = ctx.locals?.infer(stmt, stmt.init);
            if (inferred && inferred !== 'any') {
                finalType = inferred;
                if (stmt.init.kind !== 'nullLit' && initRes.goType === 'any') {
                    if (inferred === 'bool' && stmt.init.kind === 'methodCall' && stmt.init.method === 'handleOption') {
                        initRes.code = `${initRes.code} == true`;
                        initRes.goType = 'bool';
                    } else if (inferred === '[]any' && stmt.init.kind === 'awaitExpr') {
                        initRes.code = `this.ToArray(${initRes.code})`;
                        initRes.goType = '[]any';
                    } else if (inferred === 'map[string]any' || inferred === '[]any' || inferred === 'string'
                        || inferred === ctx.q('WsArrayCache') || inferred === ctx.q('OrderBookInterface') || inferred === ctx.q('IOrderBookSide')) {
                        ctx.declareVar(stmt.name, inferred);
                        out.push(`${indent}var ${goName} ${inferred}`);
                        out.push(`${indent}${goName}, _ = ${initRes.code}.(${inferred})${trailSuffix}`);
                        if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
                        return out;
                    }
                }
            }
        }
        if (stmt.isMutated) finalType = ctx.locals?.reboundType(stmt, finalType, initRes.goType) ?? finalType;
        finalType = ctx.locals?.guardedType(stmt, finalType, initRes.goType) ?? finalType;
        // A mutable alias of a cache with only list writes carries rows, not
        // the cache itself. Keep GetLimit calls on the original cache.
        if (ctx.isWs && initRes.goType === ctx.q('ArrayCacheInterface') && stmt.init.kind === 'varRef' && stmt.isMutated && ctx.locals?.infer(stmt) === '[]any') {
            finalType = '[]any';
            initRes.code = `this.ToArray(${initRes.code})`;
            initRes.goType = finalType;
        }
        // A watch can resolve to a cache or an already materialized list.
        if (stmt.init.kind === 'awaitExpr' && stripPkgPrefix(finalType) === 'WsArrayCache' && (initRes.goType === 'any' || initRes.goType === '[]any')) {
            const p = ctx.pkgPrefix;
            finalType = `${p}ArrayCacheInterface`;
            ctx.declareVar(stmt.name, finalType);
            const wrap = initRes.goType === '[]any' ? 'ListCache' : 'AsArrayCache';
            out.push(`${indent}var ${goName} ${finalType} = ${p}${wrap}(${initRes.code})${trailSuffix}`);
            if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
            return out;
        }

        const struct = GO_STRUCT_CONVS[stripPkgPrefix(initRes.goType)];
        if (initRes.goType === `*${ctx.currentRetGoType}` && structUse(ctx.ownMethods, stmt)?.guarded) finalType = initRes.goType;
        if (struct?.toMap && finalType === 'map[string]any') {
            const use = structUse(ctx.ownMethods, stmt);
            const typed = (initRes.goType === ctx.currentRetGoType && use?.forwarded)
                || (struct.goType === 'Ticker' && use?.tickerStore)
                || (struct.goType === 'PredictionOutcome' && use?.outcomeFields);
            if (typed && (!use?.writes || use.writes.every(call => ctx.localCallType(call) === initRes.goType))) {
                finalType = initRes.goType;
            } else if (stmt.init.kind === 'awaitExpr') {
                const view = projectChannel(ctx.pkgPrefix, initRes, struct.toMap, use?.boxed ? 'any' : 'map[string]any');
                initRes.code = view.code;
                initRes.goType = finalType = view.goType;
            }
        }
        if (initRes.goType === ctx.q('map[string]DepositAddress') && stmt.init.kind === 'awaitExpr' && structUse(ctx.ownMethods, stmt)?.networkTable) {
            // Network selection inspects the full dictionary, not one row.
            finalType = 'map[string]any';
            initRes.code = `${ctx.pkgPrefix}StructResultMap(${initRes.code}, ${ctx.pkgPrefix}DepositAddressMapToMap)`;
            initRes.goType = finalType;
        }
        const watchScalar = initRes.goType === 'any' && (finalType === 'bool' || finalType === '*string')
            && init.kind === 'awaitExpr' && init.expr.kind === 'methodCall' && init.expr.receiver.kind === 'thisRef'
            && (init.expr.method === 'watch' || init.expr.method === 'watchMultiple');
        const coerced = watchScalar ? `${ctx.pkgPrefix}WatchResolved[${finalType}](${initRes.code})` : ctx.coerceLocal(initRes, finalType);
        out.push(...ctx.drainPending(indent));
        ctx.declareVar(stmt.name, finalType);
        if (initRes.boundRead) {
            if (trailSuffix) out[out.length - 1] += trailSuffix;
        } else if (finalType.startsWith('<-chan ') || finalType === '*sync.Map') {
            out.push(`${indent}${goName} := ${coerced}${trailSuffix}`);
        } else {
            out.push(`${indent}var ${goName} ${finalType} = ${coerced}${trailSuffix}`);
        }
        if (finalType === 'map[string]any' && stmt.init.kind === 'methodCall' && stmt.init.method === 'market' && !ctx.ownSigs.has('safeBool') && ctx.locals) {
            for (const [field, calls] of ctx.locals.marketFlags(stmt)) {
                if (calls.length < 2) continue;
                const flag = ctx.nextTmp(field);
                out.push(`${indent}${flag} := ${goName}[${escapeGoString(field)}] == true`);
                for (const read of calls) ctx.locals.sharedFlags.set(read, flag);
            }
        }
        if (ctx.locals?.needsBlank(stmt)) out.push(`${indent}_ = ${goName}`);
        return out;
    }
    case 'arrayDestructure': {
        const initRes = ctx.unpackCall(stmt.init);
        out.push(...ctx.drainPending(indent));

        // Multi-return Go tuple call (e.g. HandleMarketTypeAndParams, CreateOrderRequest, etc.)
        if (initRes.goType.startsWith('tuple:')) {
            const elemTypes = initRes.goType.slice('tuple:'.length).split(',');
            const allAlreadyDeclared = !stmt.isConst && stmt.targets.every((t) => !t || ctx.lookupVarType(t.name) !== undefined);
            if (allAlreadyDeclared) {
                const lhsNames: string[] = [];
                const postAssign: string[] = [];
                // A short declaration alongside a conversion temporary would
                // shadow an outer params binding inside a conditional block.
                const hasOuterTarget = stmt.targets.some(t => t && !ctx.isDeclaredInCurrentScope(t.name));
                for (let i = 0; i < stmt.targets.length; i++) {
                    const t = stmt.targets[i];
                    if (!t) {
                        lhsNames.push('_');
                        continue;
                    }
                    const goName = safeGoName(t.name);
                    const existingType = ctx.lookupVarType(t.name)!;
                    const elemType = elemTypes[i] ?? 'any';
                    if (existingType === elemType || existingType === 'any') {
                        lhsNames.push(goName);
                    } else {
                        const tmp = ctx.nextTmp('dt');
                        lhsNames.push(tmp);
                        if (hasOuterTarget) out.push(`${indent}var ${tmp} ${elemType}`);
                        const coerced = coerceGoExpr(ctx, tmp, elemType, existingType);
                        postAssign.push(...ctx.drainPending(indent));
                        postAssign.push(`${indent}${goName} = ${coerced}`);
                    }
                }
                for (let i = stmt.targets.length; i < elemTypes.length; i++) {
                    lhsNames.push('_');
                }
                const needsDecl = !hasOuterTarget && postAssign.length > 0;
                out.push(`${indent}${lhsNames.join(', ')} ${needsDecl ? ':=' : '='} ${initRes.code}${trailSuffix}`);
                out.push(...postAssign);
                return out;
            }
            const lhsNames: string[] = [];
            let hasNew = false;
            const postDecl: string[] = [];
            for (let i = 0; i < stmt.targets.length; i++) {
                const t = stmt.targets[i];
                if (!t) {
                    lhsNames.push('_');
                    continue;
                }
                const goName = safeGoName(t.name);
                const goType = elemTypes[i] ?? (ctx.irTypeToGo(t.type, { structAsMap: true }) || 'any');
                if (!ctx.isDeclaredInCurrentScope(t.name)) {
                    hasNew = true;
                }
                ctx.declareVar(t.name, goType);
                lhsNames.push(goName);
                if (ctx.locals?.needsBlank(t)) postDecl.push(`${indent}_ = ${goName}`);
            }
            // Pad with _ if Go tuple has more return values than destructured targets
            for (let i = stmt.targets.length; i < elemTypes.length; i++) {
                lhsNames.push('_');
            }
            const op = hasNew ? ':=' : '=';
            out.push(`${indent}${lhsNames.join(', ')} ${op} ${initRes.code}${trailSuffix}`);
            out.push(...postDecl);
            return out;
        }

        // Slice destructuring (e.g. const [a, b] = await Promise.all([...]) or const [a, b] = parts)
        const tmpArr = initRes.goType === 'any' ? (() => {
            const t = ctx.nextTmp('destr');
            out.push(`${indent}${t}, _ := ${initRes.code}.([]any)`);
            return t;
        })() : isSimpleIdentOrField(initRes.code) ? initRes.code : (() => {
            const t = ctx.nextTmp('destr');
            out.push(`${indent}${t} := ${initRes.code}`);
            return t;
        })();
        const srcElemType = initRes.goType.startsWith('[]') ? initRes.goType.slice(2) : 'any';
        const pair = mapPairSlots(initRes.goType);
        const allSliceAlreadyDeclared = !stmt.isConst && stmt.targets.every((t) => !t || ctx.lookupVarType(t.name) !== undefined);
        for (let i = 0; i < stmt.targets.length; i++) {
            const t = stmt.targets[i];
            if (!t) continue;
            const goName = safeGoName(t.name);
            const slot = initRes.slotTypes?.[i];
            if (slot && (!allSliceAlreadyDeclared || ctx.lookupVarType(t.name) === slot)) {
                if (!allSliceAlreadyDeclared) ctx.declareVar(t.name, slot);
                out.push(`${indent}${goName}, _ ${allSliceAlreadyDeclared ? '=' : ':='} ${tmpArr}[${i}].(${slot})`);
                if (!allSliceAlreadyDeclared && ctx.locals?.needsBlank(t)) out.push(`${indent}_ = ${goName}`);
                continue;
            }
            const element = pair ? { code: `${tmpArr}.${i === 0 ? 'V' : 'P'}`, goType: pair[i] }
                : { code: `${tmpArr}[${i}]`, goType: srcElemType, indexed: { container: tmpArr, key: String(i) } };
            if (allSliceAlreadyDeclared) {
                const existingType = ctx.lookupVarType(t.name)!;
                const valCode = ctx.coerceLocal(element, existingType);
                out.push(...ctx.drainPending(indent));
                out.push(`${indent}${goName} = ${valCode}`);
            } else {
                let dstType = pair?.[i] ?? slot ?? ctx.irTypeToGo(t.type, { structAsMap: true });
                if (!dstType || dstType === 'any') {
                    dstType = srcElemType === 'any' ? ctx.locals?.infer(t, stmt.init, i) ?? 'any' : srcElemType;
                }
                const valCode = ctx.coerceLocal(element, dstType);
                out.push(...ctx.drainPending(indent));
                ctx.declareVar(t.name, dstType);
                out.push(`${indent}var ${goName} ${dstType} = ${valCode}`);
                if (ctx.locals?.needsBlank(t)) out.push(`${indent}_ = ${goName}`);
            }
        }
        return out;
    }
    case 'objectDestructure': {
        const initRes = emitExpr(ctx, stmt.init);
        out.push(...ctx.drainPending(indent));
        const tmpMap = isSimpleIdentOrField(initRes.code) && initRes.goType.startsWith('map[') ? initRes.code : (() => {
            const t = ctx.nextTmp('obj');
            const mCode = coerceGoExpr(ctx, initRes.code, initRes.goType, 'map[string]any');
            out.push(...ctx.drainPending(indent));
            out.push(`${indent}${t} := ${mCode}`);
            return t;
        })();
        for (const t of stmt.targets) {
            const goName = safeGoName(t.name);
            const dstType = ctx.irTypeToGo(t.type, { structAsMap: true }) || 'any';
            const valCode = coerceGoExpr(ctx, `${tmpMap}[${escapeGoString(t.key)}]`, 'any', dstType);
            out.push(...ctx.drainPending(indent));
            ctx.declareVar(t.name, dstType);
            out.push(`${indent}var ${goName} ${dstType} = ${valCode}`);
            if (ctx.locals?.needsBlank(t)) out.push(`${indent}_ = ${goName}`);
        }
        return out;
    }
    case 'assign': {
        const split = ctx.dispatch?.splits.get(stmt);
        if (split && ctx.dispatch) {
            const id = ctx.nextTmp('handler');
            if (!ctx.wsHandlerLookup(stmt.value, id, trailSuffix)) {
                const lookup = emitExpr(ctx, stmt.value);
                ctx.hoist(`var ${id} int = ${lookup.code}${trailSuffix}`);
            }
            for (const ref of split) ctx.dispatch.aliases.set(ref, id);
            out.push(...ctx.drainPending(indent));
            return out;
        }
        // If target is dictSet/propSet lowered as assign or raw target
        if (stmt.target.kind === 'dictGet') {
            const setExpr: Extract<IRExpr, { kind: 'dictSet' }> = {
                kind: 'dictSet',
                target: stmt.target.target,
                key: stmt.target.key,
                value: stmt.value,
                type: stmt.value.type,
            };
            const res = emitDictSet(ctx, setExpr);
            out.push(...ctx.drainPending(indent));
            out.push(`${indent}${res.code}${trailSuffix}`);
            return out;
        }
        if (stmt.target.kind === 'propGet') {
            const setExpr: Extract<IRExpr, { kind: 'propSet' }> = {
                kind: 'propSet',
                target: stmt.target.target,
                prop: stmt.target.prop,
                value: stmt.value,
                type: stmt.value.type,
            };
            const res = emitExpr(ctx, setExpr);
            out.push(...ctx.drainPending(indent));
            out.push(`${indent}${res.code}${trailSuffix}`);
            return out;
        }
        const lhs = emitExpr(ctx, stmt.target);
        if (stmt.target.kind === 'varRef' && lhs.goType.startsWith(`${ctx.pkgPrefix}EndpointResult[`)) {
            if (stmt.value.kind === 'awaitExpr') {
                const ch = emitExpr(ctx, stmt.value.expr);
                out.push(...ctx.drainPending(indent), `${indent}${lhs.code} = <-${ch.code}${trailSuffix}`,
                    `${indent}if ${lhs.code}.Err != nil {`, `${indent}\tpanic(${lhs.code}.Err)`, `${indent}}`);
                return out;
            }
            lhs.code += '.Value';
            lhs.goType = '[]any';
        }
        if (lhs.goType === '*string') ctx.views.urlChoice(stmt.value);
        const hint = stmt.value.kind === 'arrayLit'
            || (stmt.value.kind === 'methodCall' && (lhs.goType === '*string'
                || (lhs.goType === 'any' && stmt.value.receiver.kind === 'thisRef' && /^safeBool[2N]?$/.test(stmt.value.method))));
        const text = lhs.goType === '*string' && stmt.value.kind === 'varRef' && ctx.locals?.stringView(stmt.value);
        const rhs = text ? { code: text, goType: '*string' } : emitExpr(ctx, stmt.value, hint ? lhs.goType : undefined);
        const coerced = ctx.coerceLocal(rhs, lhs.goType);
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}${lhs.code} = ${coerced}${trailSuffix}`);
        return out;
    }
    case 'compoundAssign': {
        const lhs = emitExpr(ctx, stmt.target);
        if (stmt.op === 'strConcat') {
            const rStr = emitStringVal(ctx, stmt.value);
            out.push(...ctx.drainPending(indent));
            if (lhs.goType === '*string') {
                const tmp = ctx.nextTmp('s');
                out.push(`${indent}${tmp} := *${lhs.code} + ${rStr}`);
                out.push(`${indent}${lhs.code} = &${tmp}`);
            } else {
                out.push(`${indent}${lhs.code} += ${rStr}${trailSuffix}`);
            }
            return out;
        }
        const rhs = emitExpr(ctx, stmt.value);
        out.push(...ctx.drainPending(indent));
        const opMap: Record<'numAdd' | 'sub' | 'mul' | 'div' | 'mod', string> = {
            numAdd: '+=',
            sub: '-=',
            mul: '*=',
            div: '/=',
            mod: '%=',
        };
        const targetNumType = isGoScalarPointer(lhs.goType) ? lhs.goType.slice(1) : (lhs.goType === 'int' ? 'int' : (lhs.goType === 'float64' ? 'float64' : 'int64'));
        const rVal = coerceGoExpr(ctx, rhs.code, rhs.goType, targetNumType);
        out.push(...ctx.drainPending(indent));
        if (isGoScalarPointer(lhs.goType)) {
            const binOp = opMap[stmt.op][0];
            const tmp = ctx.nextTmp('v');
            out.push(`${indent}${tmp} := *${lhs.code} ${binOp} ${rVal}`);
            out.push(`${indent}${lhs.code} = &${tmp}`);
        } else {
            out.push(`${indent}${lhs.code} ${opMap[stmt.op]} ${rVal}${trailSuffix}`);
        }
        return out;
    }
    case 'exprStmt': {
        const res = emitExpr(ctx, stmt.expr);
        out.push(...ctx.drainPending(indent));
        if (stmt.expr.kind === 'awaitExpr') {
            // Already awaited and checked error in hoisted lines; discard unused value
            return out;
        }
        if (res.code) {
            out.push(`${indent}${res.code}${trailSuffix}`);
        }
        return out;
    }
    case 'returnStmt': {
        const p = ctx.pkgPrefix;
        const ref = stmt.value?.kind === 'cast' ? stmt.value.expr : stmt.value;
        const guarded = ref?.kind === 'varRef' && ctx.lookupVarType(ref.name) === `*${ctx.currentRetGoType}`
            && structUse(ctx.ownMethods, ref)?.guarded ? { code: `*${safeGoName(ref.name)}`, goType: ctx.currentRetGoType } : undefined;
        const tryFrame = ctx.tryReturnStack.length > 0 ? ctx.tryReturnStack[ctx.tryReturnStack.length - 1] : undefined;
        if (ctx.inAsyncBody) {
            const innerT = ctx.currentRetGoType || 'any';
            if (!stmt.value) {
                out.push(`${indent}ch <- ${p}AsyncResult[${innerT}]{Value: ${goZeroValue(innerT)}}`);
            } else {
                const result = guarded ?? emitTickerFilter(ctx, stmt.value) ?? emitExpr(ctx, stmt.value, innerT);
                const implicitAwait = result.goType.startsWith('<-chan ') || result.goType === ctx.q('*Future');
                const received: GoExprResult = implicitAwait ? awaitResult(ctx, result) : result;
                const raw = innerT === 'any' && received.rawResponse ? { code: received.rawResponse, goType: 'any' } : received;
                const toMap = implicitAwait && GO_STRUCT_CONVS[stripPkgPrefix(raw.goType)]?.toMap;
                const val = toMap && (innerT === 'any' || innerT === 'map[string]any')
                    ? projectChannel(p, raw, toMap, innerT) : raw;
                // A list-valued forwarding method may receive a live cache
                // from Watch. A []any assertion would silently lose its rows.
                const source = stmt.value.kind === 'awaitExpr' ? stmt.value.expr : stmt.value;
                const watchList = ctx.isWs && innerT === '[]any' && val.goType === 'any' && source.kind === 'methodCall'
                    && source.receiver.kind === 'thisRef' && (source.method === 'watch' || source.method === 'watchMultiple');
                // Future results can carry a pointer or a scalar. A non-string
                // authentication acknowledgement is not a token.
                const resolvedScalar = val.goType === 'any' && val.code !== 'nil' && (innerT === '*string' || innerT === 'bool');
                const coerced = innerT === ctx.q('ArrayCacheInterface') && val.goType === 'any' ? ctx.coerceLocal(val, innerT)
                    : watchList ? `this.ToArray(${val.code})`
                    : resolvedScalar ? `${p}WatchResolved[${innerT}](${val.code})` : coerceValue(ctx, val, innerT);
                out.push(...ctx.drainPending(indent));
                out.push(`${indent}ch <- ${p}AsyncResult[${innerT}]{Value: ${coerced}}`);
            }
            if (tryFrame) out.push(`${indent}${tryFrame.returnedVar} = true`);
            if (!ctx.isMethodTail(stmt)) out.push(`${indent}return`);
            return out;
        }
        // Sync method return
        if (ctx.currentTupleRetTypes && stmt.value && stmt.value.kind === 'arrayLit') {
            const parts: string[] = [];
            for (let i = 0; i < ctx.currentTupleRetTypes.length; i++) {
                const dstT = ctx.currentTupleRetTypes[i];
                const el = stmt.value.elements[i];
                if (el) {
                    const r = emitExpr(ctx, el.expr);
                    parts.push(coerceGoExpr(ctx, r.code, r.goType, dstT));
                } else {
                    parts.push(goZeroValue(dstT));
                }
            }
            out.push(...ctx.drainPending(indent));
            if (tryFrame && tryFrame.tupleVars) {
                for (let i = 0; i < tryFrame.tupleVars.length; i++) {
                    out.push(`${indent}${tryFrame.tupleVars[i]} = ${parts[i]}`);
                }
                out.push(`${indent}${tryFrame.returnedVar} = true`);
                out.push(`${indent}return`);
            } else {
                out.push(`${indent}return ${parts.join(', ')}${trailSuffix}`);
            }
            return out;
        }
        if (!stmt.value) {
            if (tryFrame) {
                if (tryFrame.valVar && ctx.currentRetGoType) {
                    out.push(`${indent}${tryFrame.valVar} = ${goZeroValue(ctx.currentRetGoType)}`);
                }
                out.push(`${indent}${tryFrame.returnedVar} = true`);
                out.push(`${indent}return`);
                return out;
            }
            if (ctx.currentRetGoType) {
                out.push(`${indent}return ${goZeroValue(ctx.currentRetGoType)}${trailSuffix}`);
            } else {
                out.push(`${indent}return${trailSuffix}`);
            }
            return out;
        }
        if (!ctx.currentRetGoType) {
            // Void Go method returning expression (e.g. `return this.handleX(...)` in TS)
            const val = emitExpr(ctx, stmt.value);
            out.push(...ctx.drainPending(indent));
            if (val.code && stmt.value.kind !== 'nullLit') {
                out.push(`${indent}${val.code}`);
            }
            if (tryFrame) {
                out.push(`${indent}${tryFrame.returnedVar} = true`);
            }
            out.push(`${indent}return`);
            return out;
        }
        // An out-of-range element returned through any represents undefined, not the element's zero value.
        if (!tryFrame && ctx.currentRetGoType === 'any' && ref?.kind === 'arrGet' && ref.target.kind === 'varRef'
            && ctx.lookupVarType(ref.target.name)?.startsWith('[]')) {
            const list = safeGoName(ref.target.name);
            const index = ctx.nextTmp('index');
            const key = ctx.withExprDepth(1, () => emitIntVal(ctx, ref.index));
            out.push(...ctx.drainPending(indent), `${indent}var ${index} int64 = ${key}`,
                `${indent}if ${index} >= 0 && ${index} < int64(len(${list})) {`, `${indent}\treturn ${list}[${index}]${trailSuffix}`,
                `${indent}}`, `${indent}return nil`);
            return out;
        }
        const val = guarded ?? emitExpr(ctx, stmt.value, ctx.currentRetGoType);
        // Adapt a dynamically selected exceptions dictionary once at the
        // typed sync return boundary, not at every Throw*MatchedException call.
        const coerced = ctx.currentRetGoType === 'map[string]func(...any) error' && val.goType !== ctx.currentRetGoType
            ? (stmt.value.kind === 'dictLit' && !stmt.value.entries.length ? `${ctx.currentRetGoType}{}` : `exceptionMap(${val.code})`)
            : coerceValue(ctx, val, ctx.currentRetGoType);
        out.push(...ctx.drainPending(indent));
        if (tryFrame && tryFrame.valVar) {
            out.push(`${indent}${tryFrame.valVar} = ${coerced}`);
            out.push(`${indent}${tryFrame.returnedVar} = true`);
            out.push(`${indent}return`);
        } else {
            out.push(`${indent}return ${coerced}${trailSuffix}`);
        }
        return out;
    }
    case 'throwStmt': {
        const err = emitExpr(ctx, stmt.expr);
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}panic(${err.code})${trailSuffix}`);
        return out;
    }
    case 'ifStmt': {
        const cond = ctx.inferredLocalGuard(stmt.cond) ?? stripOuterParens(emitBoolCond(ctx, stmt.cond));
        out.push(...ctx.drainPending(indent));
        const source = ctx.locals?.stringSources.get(stmt);
        const lists = !ctx.ownSigs.has('safeList') && ctx.locals?.stringBranch(stmt, !!source);
        if (lists && stmt.elseBody) {
            const selected = source ?? ctx.nextTmp('selected');
            const branch = (arm: IRStmt, read: Extract<IRExpr, { kind: 'methodCall' }>) => {
                for (const comment of formatLeadingComments(arm.comments)) out.push(`${indent}\t${comment}`);
                const args = ctx.withExprDepth(1, () => emitBaseCallArgs(ctx, read.method, read.args));
                const trail = formatTrailingComment(arm.comments);
                out.push(...ctx.drainPending(`${indent}\t`), `${indent}\t${selected} = this.SafeList(${args.join(', ')})${trail ? ' ' + trail : ''}`);
            };
            out.push(`${indent}var ${selected} any`, `${indent}if ${cond} {${trailSuffix}`);
            branch(stmt.thenBody[0], lists.yes);
            out.push(`${indent}} else {`);
            branch(stmt.elseBody[0], lists.no);
            out.push(`${indent}}`);
            if (!source) out.push(`${indent}${safeGoName(lists.name)} = ${ctx.pkgPrefix}StringSliceFromList(${selected})`);
            return out;
        }
        out.push(`${indent}if ${cond} {${trailSuffix}`);
        ctx.pushScope();
        out.push(...emitStmtBlock(ctx, stmt.thenBody, `${indent}\t`));
        ctx.popScope();
        if (stmt.elseBody && stmt.elseBody.length > 0) {
            if (stmt.elseBody.length === 1 && stmt.elseBody[0].kind === 'ifStmt' && (!stmt.elseBody[0].comments?.leading || stmt.elseBody[0].comments.leading.length === 0)) {
                // Check if else-if cond requires hoisting
                const elseIf = stmt.elseBody[0];
                const saved = ctx.pendingStmts;
                ctx.pendingStmts = [];
                const elseCond = stripOuterParens(emitBoolCond(ctx, elseIf.cond));
                const hoisted = ctx.pendingStmts;
                ctx.pendingStmts = saved;
                if (hoisted.length === 0) {
                    out.push(`${indent}} else if ${elseCond} {`);
                    ctx.pushScope();
                    out.push(...emitStmtBlock(ctx, elseIf.thenBody, `${indent}\t`));
                    ctx.popScope();
                    if (elseIf.elseBody && elseIf.elseBody.length > 0) {
                        out.push(...emitElseChain(ctx, elseIf.elseBody, indent));
                    } else {
                        out.push(`${indent}}`);
                    }
                    return out;
                }
            }
            out.push(`${indent}} else {`);
            ctx.pushScope();
            out.push(...emitStmtBlock(ctx, stmt.elseBody, `${indent}\t`));
            ctx.popScope();
        }
        out.push(`${indent}}`);
        return out;
    }
    case 'forRange': {
        const goVar = safeGoName(stmt.varName);
        const scan = ctx.locals?.stringLoops.get(stmt);
        if (scan) {
            // A present nil cell is not the end of the list. Only an out-of-range
            // SafeValue returns the private marker, for either slice carrier.
            const end = ctx.nextTmp('end');
            const item = ctx.nextTmp('item');
            const text = ctx.nextTmp('text');
            const ok = ctx.nextTmp('ok');
            ctx.locals!.stringCells.set(scan.read, text);
            const fallback = scan.read.args[2];
            const onMiss = fallback?.kind === 'strLit'
                ? `${text} = *this.SafeString(${scan.source}, ${goVar}, ${escapeGoString(fallback.value)})` : 'continue';
            out.push(`${indent}${end} := new(byte)`, `${indent}for ${goVar} := 0; ; ${goVar}++ {${trailSuffix}`,
                `${indent}\t${item} := this.SafeValue(${scan.source}, ${goVar}, ${end})`, `${indent}\tif ${item} == ${end} {`, `${indent}\t\tbreak`, `${indent}\t}`,
                `${indent}\t${text}, ${ok} := ${item}.(string)`, `${indent}\tif !${ok} {`, `${indent}\t\t${onMiss}`, `${indent}\t}`);
            ctx.pushScope();
            ctx.declareVar(stmt.varName, 'int');
            out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`), `${indent}}`);
            ctx.popScope();
            return out;
        }
        ctx.planLoop(stmt);
        const startCode = emitIntVal(ctx, stmt.start);
        const endCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, stmt.end));
        const stepCode = emitIntVal(ctx, stmt.step);
        out.push(...ctx.drainPending(indent));
        const cmpOp = stmt.direction === 'up' ? (stmt.inclusive ? '<=' : '<') : (stmt.inclusive ? '>=' : '>');
        let upd: string;
        if (stmt.step.kind === 'intLit' && stmt.step.value === 1) {
            upd = stmt.direction === 'up' ? `${goVar}++` : `${goVar}--`;
        } else {
            upd = stmt.direction === 'up' ? `${goVar} += ${stepCode}` : `${goVar} -= ${stepCode}`;
        }
        out.push(`${indent}for ${goVar} := int64(${startCode}); ${goVar} ${cmpOp} ${endCode}; ${upd} {`);
        ctx.pushScope();
        ctx.declareVar(stmt.varName, 'int64');
        out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
        ctx.popScope();
        out.push(`${indent}}`);
        return out;
    }
    case 'forLoop': {
        ctx.pushScope();
        let initPart = '';
        if (stmt.init) {
            if (stmt.init.kind === 'varDecl' && stmt.init.init) {
                const gn = safeGoName(stmt.init.name);
                const ir = emitExpr(ctx, stmt.init.init);
                out.push(...ctx.drainPending(indent));
                ctx.declareVar(stmt.init.name, ir.goType || 'int64');
                const start = stmt.init.init.kind === 'intLit' ? `int64(${ir.code})` : ir.code;
                initPart = `${gn} := ${start}`;
            } else {
                const initLines = emitStmt(ctx, stmt.init, '');
                initPart = initLines.join('; ').trim();
            }
        }
        let condPart = '';
        if (stmt.cond) {
            condPart = stripOuterParens(emitBoolCond(ctx, stmt.cond));
            out.push(...ctx.drainPending(indent));
        }
        let updPart = '';
        if (stmt.update) {
            const u = emitExpr(ctx, stmt.update);
            out.push(...ctx.drainPending(indent));
            updPart = u.code;
        }
        out.push(`${indent}for ${initPart}; ${condPart}; ${updPart} {`);
        out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
        ctx.popScope();
        out.push(`${indent}}`);
        return out;
    }
    case 'forOf': {
        const iter = emitExpr(ctx, stmt.iterable);
        out.push(...ctx.drainPending(indent));
        const goVar = safeGoName(stmt.varName);
        const elemType = iter.goType.startsWith('[]') ? iter.goType.slice(2) : (ctx.irTypeToGo(stmt.varType, { structAsMap: true }) || 'any');
        const iterCode = iter.goType.startsWith('[]') ? iter.code : coerceGoExpr(ctx, iter.code, iter.goType, '[]any');
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}for _, ${goVar} := range ${iterCode} {`);
        ctx.pushScope();
        ctx.declareVar(stmt.varName, elemType);
        if (ctx.locals?.needsBlank(stmt.body)) out.push(`${indent}\t_ = ${goVar}`);
        out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
        ctx.popScope();
        out.push(`${indent}}`);
        return out;
    }
    case 'forIn': {
        const obj = emitExpr(ctx, stmt.object);
        out.push(...ctx.drainPending(indent));
        const goVar = safeGoName(stmt.varName);
        const mapCode = obj.goType.startsWith('map[') ? obj.code : coerceGoExpr(ctx, obj.code, obj.goType, 'map[string]any');
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}for ${goVar} := range ${mapCode} {`);
        ctx.pushScope();
        ctx.declareVar(stmt.varName, 'string');
        if (ctx.locals?.needsBlank(stmt.body)) out.push(`${indent}\t_ = ${goVar}`);
        out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
        ctx.popScope();
        out.push(`${indent}}`);
        return out;
    }
    case 'whileStmt': {
        const saved = ctx.pendingStmts;
        ctx.pendingStmts = [];
        const cond = stripOuterParens(emitBoolCond(ctx, stmt.cond));
        const hoisted = ctx.pendingStmts;
        ctx.pendingStmts = saved;
        if (hoisted.length === 0) {
            out.push(`${indent}for ${cond} {`);
            ctx.pushScope();
            out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
            ctx.popScope();
            out.push(`${indent}}`);
        } else {
            out.push(`${indent}for {`);
            for (const h of hoisted) {
                out.push(`${indent}\t${h}`);
            }
            out.push(`${indent}\tif !(${cond}) {`);
            out.push(`${indent}\t\tbreak`);
            out.push(`${indent}\t}`);
            ctx.pushScope();
            out.push(...emitStmtBlock(ctx, stmt.body, `${indent}\t`));
            ctx.popScope();
            out.push(`${indent}}`);
        }
        return out;
    }
    case 'switchStmt': {
        const discr = emitExpr(ctx, stmt.discr);
        out.push(...ctx.drainPending(indent));
        const discrType = isGoScalarPointer(discr.goType) ? discr.goType.slice(1) : discr.goType;
        const discrCode = isGoScalarPointer(discr.goType) ? `*${wrapIfComplex(discr.code)}` : discr.code;
        out.push(`${indent}switch ${discrCode} {`);
        for (const c of stmt.cases) {
            if (c.test) {
                const t = emitExpr(ctx, c.test);
                const tc = coerceGoExpr(ctx, t.code, t.goType, discrType);
                out.push(`${indent}case ${tc}:`);
            } else {
                out.push(`${indent}default:`);
            }
            ctx.pushScope();
            const caseBody = c.body.filter((s) => s.kind !== 'breakStmt');
            out.push(...emitStmtBlock(ctx, caseBody, `${indent}\t`));
            ctx.popScope();
        }
        out.push(`${indent}}`);
        return out;
    }
    case 'tryStmt': {
        const errVar = ctx.nextTmp('caughtErr');
        const hasRet = blockHasReturn(stmt.tryBody);
        let frame: { returnedVar: string; valVar?: string; tupleVars?: string[] } | undefined;
        out.push(`${indent}var ${errVar} any`);
        if (hasRet) {
            const returnedVar = ctx.nextTmp('tryReturned');
            out.push(`${indent}var ${returnedVar} bool`);
            if (!ctx.inAsyncBody && ctx.currentTupleRetTypes) {
                const tupleVars = ctx.currentTupleRetTypes.map((t, i) => {
                    const v = ctx.nextTmp(`tryRet${i}`);
                    out.push(`${indent}var ${v} ${t}`);
                    return v;
                });
                frame = { returnedVar, tupleVars };
            } else if (!ctx.inAsyncBody && ctx.currentRetGoType) {
                const valVar = ctx.nextTmp('tryRet');
                out.push(`${indent}var ${valVar} ${ctx.currentRetGoType}`);
                frame = { returnedVar, valVar };
            } else {
                frame = { returnedVar };
            }
        }
        out.push(`${indent}func() {`);
        out.push(`${indent}\tdefer func() {`);
        out.push(`${indent}\t\tif rec := recover(); rec != nil {`);
        out.push(`${indent}\t\t\t${errVar} = rec`);
        out.push(`${indent}\t\t}`);
        out.push(`${indent}\t}()`);
        ctx.pushScope();
        ctx.inTryDepth++;
        if (frame) ctx.tryReturnStack.push(frame);
        out.push(...emitStmtBlock(ctx, stmt.tryBody, `${indent}\t`));
        if (frame) ctx.tryReturnStack.pop();
        ctx.inTryDepth--;
        ctx.popScope();
        out.push(`${indent}}()`);
        if (stmt.catchBody) {
            out.push(`${indent}if ${errVar} != nil {`);
            ctx.pushScope();
            if (stmt.catchVar) {
                const gn = ctx.declareVar(stmt.catchVar, 'any');
                out.push(`${indent}\t${gn} := ${errVar}`);
                if (ctx.locals?.needsBlank(stmt.catchBody)) out.push(`${indent}\t_ = ${gn}`);
            }
            out.push(...emitStmtBlock(ctx, stmt.catchBody, `${indent}\t`));
            ctx.popScope();
            out.push(`${indent}}`);
        }
        if (stmt.finallyBody && stmt.finallyBody.length > 0) {
            ctx.pushScope();
            out.push(...emitStmtBlock(ctx, stmt.finallyBody, indent));
            ctx.popScope();
        }
        if (frame) {
            out.push(`${indent}if ${frame.returnedVar} {`);
            const outerFrame = ctx.tryReturnStack.length > 0 ? ctx.tryReturnStack[ctx.tryReturnStack.length - 1] : undefined;
            if (outerFrame) {
                if (frame.tupleVars && outerFrame.tupleVars) {
                    for (let i = 0; i < frame.tupleVars.length; i++) {
                        out.push(`${indent}\t${outerFrame.tupleVars[i]} = ${frame.tupleVars[i]}`);
                    }
                } else if (frame.valVar && outerFrame.valVar) {
                    out.push(`${indent}\t${outerFrame.valVar} = ${frame.valVar}`);
                }
                out.push(`${indent}\t${outerFrame.returnedVar} = true`);
                out.push(`${indent}\treturn`);
            } else if (frame.tupleVars) {
                out.push(`${indent}\treturn ${frame.tupleVars.join(', ')}`);
            } else if (frame.valVar) {
                out.push(`${indent}\treturn ${frame.valVar}`);
            } else {
                out.push(`${indent}\treturn`);
            }
            out.push(`${indent}}`);
        }
        return out;
    }
    case 'breakStmt':
        out.push(`${indent}break${trailSuffix}`);
        return out;
    case 'continueStmt':
        out.push(`${indent}continue${trailSuffix}`);
        return out;
    case 'blockStmt':
        ctx.pushScope();
        out.push(...emitStmtBlock(ctx, stmt.body, indent));
        ctx.popScope();
        return out;
    default:
        return assertNever(stmt, 'emitStmt');
    }
}

function blockHasReturn(stmts: IRStmt[]): boolean {
    for (const s of stmts) {
        switch (s.kind) {
        case 'returnStmt':
            return true;
        case 'ifStmt':
            if (blockHasReturn(s.thenBody) || (s.elseBody && blockHasReturn(s.elseBody))) return true;
            break;
        case 'whileStmt':
        case 'forRange':
        case 'forOf':
        case 'forIn':
        case 'forLoop':
        case 'blockStmt':
            if (blockHasReturn(s.body)) return true;
            break;
        case 'switchStmt':
            if (s.cases.some((c) => blockHasReturn(c.body))) return true;
            break;
        case 'tryStmt':
            if (blockHasReturn(s.tryBody) || (s.catchBody && blockHasReturn(s.catchBody)) || (s.finallyBody && blockHasReturn(s.finallyBody))) return true;
            break;
        default:
            break;
        }
    }
    return false;
}

function emitElseChain(ctx: GoEmitCtx, elseBody: IRStmt[], indent: string): string[] {
    const out: string[] = [];
    if (elseBody.length === 1 && elseBody[0].kind === 'ifStmt' && (!elseBody[0].comments?.leading || elseBody[0].comments.leading.length === 0)) {
        const elseIf = elseBody[0];
        const saved = ctx.pendingStmts;
        ctx.pendingStmts = [];
        const elseCond = stripOuterParens(emitBoolCond(ctx, elseIf.cond));
        const hoisted = ctx.pendingStmts;
        ctx.pendingStmts = saved;
        if (hoisted.length === 0) {
            out.push(`${indent}} else if ${elseCond} {`);
            ctx.pushScope();
            out.push(...emitStmtBlock(ctx, elseIf.thenBody, `${indent}\t`));
            ctx.popScope();
            if (elseIf.elseBody && elseIf.elseBody.length > 0) {
                out.push(...emitElseChain(ctx, elseIf.elseBody, indent));
            } else {
                out.push(`${indent}}`);
            }
            return out;
        }
    }
    out.push(`${indent}} else {`);
    ctx.pushScope();
    out.push(...emitStmtBlock(ctx, elseBody, `${indent}\t`));
    ctx.popScope();
    out.push(`${indent}}`);
    return out;
}

// ---------------------------------------------------------------------------
// Method Emission, Typed Wrappers, and GoPrinter
// ---------------------------------------------------------------------------

function emitOptionalArgExtract(ctx: GoEmitCtx, param: GoParamPlan, indent: string): string[] {
    const p = ctx.pkgPrefix;
    const idx = param.optIndex;
    const goType = param.goType;
    const goName = param.goName;
    const out: string[] = [];

    let defExprCode = '';
    if (param.defaultExpr) {
        const r = emitExpr(ctx, param.defaultExpr);
        out.push(...ctx.drainPending(indent));
        defExprCode = r.code;
    }

    if (goType === 'map[string]any') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : (param.defaultExpr?.kind === 'dictLit' ? 'map[string]any{}' : 'nil');
        out.push(`${indent}var ${goName} map[string]any = ${p}GetArgMap(optionalArgs, ${idx}, ${def})`);
    } else if (goType === '[]string') {
        const def = param.defaultExpr?.kind === 'arrayLit' && !param.defaultExpr.elements.length ? '[]string{}' : defExprCode || 'nil';
        out.push(`${indent}var ${goName} []string = ${p}GetArgStringSlice(optionalArgs, ${idx}, ${def})`);
    } else if (goType === '[]any') {
        const def = param.defaultExpr?.kind === 'arrayLit' && !param.defaultExpr.elements.length ? '[]any{}' : defExprCode || 'nil';
        out.push(`${indent}var ${goName} []any = ${p}GetArgList(optionalArgs, ${idx}, ${def})`);
    } else if (goType === 'string') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : '""';
        out.push(`${indent}var ${goName} string = ${p}GetArgString(optionalArgs, ${idx}, ${def})`);
    } else if (goType === '*string') {
        let def = 'nil';
        if (defExprCode && defExprCode !== 'nil') {
            def = coerceGoExpr(ctx, defExprCode, 'string', '*string');
            out.push(...ctx.drainPending(indent));
        }
        out.push(`${indent}var ${goName} *string = ${p}GetArgStringPtr(optionalArgs, ${idx}, ${def})`);
    } else if (goType === '*int64') {
        let def = 'nil';
        if (defExprCode && defExprCode !== 'nil') {
            def = coerceGoExpr(ctx, defExprCode, 'int64', '*int64');
            out.push(...ctx.drainPending(indent));
        }
        out.push(`${indent}var ${goName} *int64 = ${p}GetArgInt64Ptr(optionalArgs, ${idx}, ${def})`);
    } else if (goType === '*float64') {
        let def = 'nil';
        if (defExprCode && defExprCode !== 'nil') {
            def = coerceGoExpr(ctx, defExprCode, 'float64', '*float64');
            out.push(...ctx.drainPending(indent));
        }
        out.push(`${indent}var ${goName} *float64 = ${p}GetArgFloat64Ptr(optionalArgs, ${idx}, ${def})`);
    } else if (goType === 'int64') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : '0';
        out.push(`${indent}var ${goName} int64 = this.ParseToInt(${p}GetArg(optionalArgs, ${idx}, ${def}))`);
    } else if (goType === 'float64') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : '0.0';
        out.push(`${indent}var ${goName} float64 = *this.ParseNumber(${p}GetArg(optionalArgs, ${idx}, ${def}))`);
    } else if (goType === 'bool') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : 'false';
        // GetArg dereferences boxed scalar pointers and applies the default.
        // A non-boolean box is not true, just as for a failed assertion.
        out.push(`${indent}var ${goName} bool = ${p}GetArg(optionalArgs, ${idx}, ${def}) == true`);
    } else if (goType === '*bool') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : 'nil';
        const coerced = coerceGoExpr(ctx, `${p}GetArg(optionalArgs, ${idx}, ${def})`, 'any', '*bool');
        out.push(`${indent}var ${goName} *bool = ${coerced}`);
    } else {
        const def = defExprCode || 'nil';
        if (goType === 'any') {
            // Untyped base options keep the runtime's native GetArg binding:
            // union keys, request bodies and arbitrary fallbacks are not maps.
            const binding = ctx.baseExpr ? `${goName} :=` : `var ${goName} any =`;
            out.push(`${indent}${binding} ${p}GetArg(optionalArgs, ${idx}, ${def})`);
        } else {
            const tmp = ctx.nextTmp('optVal');
            out.push(`${indent}${tmp} := ${p}GetArg(optionalArgs, ${idx}, ${def})`);
            const coerced = coerceGoExpr(ctx, tmp, 'any', goType);
            out.push(...ctx.drainPending(indent));
            out.push(`${indent}var ${goName} ${goType} = ${coerced}`);
        }
    }
    return out;
}

// Only unsubscribe acknowledgements resolve a Watch as a boolean; sibling helpers can return counts or response envelopes.
function unsubscribeAck(method: IRMethod, result: (name: string) => string | undefined): boolean {
    if (!/unsubscribe|unwatch/i.test(method.name) || !endsWithReturnOrThrow(method.body)) return false;
    let found = false;
    function check(body: IRStmt[]): boolean {
        return body.every(s => {
            if (s.kind === 'ifStmt') return check(s.thenBody) && check(s.elseBody ?? []);
            if (s.kind === 'tryStmt') return check(s.tryBody) && check(s.catchBody ?? []) && check(s.finallyBody ?? []);
            if (s.kind === 'switchStmt') return s.cases.every(c => check(c.body));
            if ('body' in s) return check(s.body);
            if (s.kind !== 'returnStmt') return true;
            found = true;
            const value = s.value?.kind === 'awaitExpr' ? s.value.expr : s.value;
            return value?.kind === 'boolLit' || (value?.kind === 'methodCall' && value.receiver.kind === 'thisRef' && !value.isImplicitApi
                && (value.method === 'watch' || value.method === 'watchMultiple' || result(value.method) === 'bool'));
        });
    }
    return check(method.body) && found;
}

function endsWithReturnOrThrow(stmts: IRStmt[]): boolean {
    if (stmts.length === 0) return false;
    for (let i = stmts.length - 1; i >= 0; i--) {
        const s = stmts[i];
        if (s.kind === 'commentStmt') continue;
        if (s.kind === 'returnStmt' || s.kind === 'throwStmt') return true;
        if (s.kind === 'ifStmt' && s.elseBody && s.elseBody.length > 0) {
            return endsWithReturnOrThrow(s.thenBody) && endsWithReturnOrThrow(s.elseBody);
        }
        return false;
    }
    return false;
}

function emitMethod(ctx: GoEmitCtx, m: IRMethod): string[] {
    const sig = ctx.ownSigs.get(m.name)!;
    const p = ctx.pkgPrefix;
    const out: string[] = [];

    // Leading JSDoc / comments
    const comments = formatLeadingComments(m.comments);
    for (const c of comments) {
        out.push(c);
    }

    ctx.resetMethodState(sig);

    // Build Go signature parameter list
    const sigParams: string[] = [];
    const bodyParams: string[] = [];
    const forwardArgs: string[] = [];
    const bodyBindings: string[] = [];
    for (let i = 0; i < sig.requiredCount; i++) {
        const prm = sig.params[i];
        const bodyType = sig.isAsync ? ctx.bodyParamType(m.params[i], prm.goType) : prm.goType;
        sigParams.push(`${prm.goName} ${prm.goType}`);
        // A numeric zero is present. Keep the nullable binding local to the body.
        if (bodyType !== prm.goType) {
            const input = ctx.nextTmp('input');
            bodyParams.push(`${input} ${prm.goType}`);
            bodyBindings.push(`\t${prm.goName} := &${input}`);
        } else bodyParams.push(`${prm.goName} ${bodyType}`);
        forwardArgs.push(prm.goName);
        ctx.declareVar(prm.tsName, bodyType);
    }
    // Keep the public variadic ABI even when the goroutine needs no extractions.
    if (sig.hasOptionalArgs) sigParams.push('optionalArgs ...any');
    const optionalParams = sig.hasOptionalArgs ? sig.params.slice(sig.requiredCount)
        .map(prm => ({ prm, usage: ctx.locals?.parameterUsage(prm.tsName) }))
        .filter(({ usage }) => usage !== 'unused') : [];
    if (sig.isAsync && optionalParams.length) {
        bodyParams.push('optionalArgs ...any');
        forwardArgs.push('optionalArgs...');
    }

    if (sig.isAsync) {
        const innerT = sig.retGoType || 'any';
        const asyncChanType = `${p}AsyncResult[${innerT}]`;
        // Outer async wrapper
        out.push(`func (this *${ctx.className}) ${sig.goName}(${sigParams.join(', ')}) <-chan ${asyncChanType} {`);
        out.push(`\tch := make(chan ${asyncChanType}, 1)`);
        const bodyForward = ['ch', ...forwardArgs].join(', ');
        out.push(`\tgo this.${sig.bodyGoName}(${bodyForward})`);
        out.push(`\treturn ch`);
        out.push(`}`);
        // Body goroutine method
        const bodySignature = [`ch chan ${asyncChanType}`, ...bodyParams].join(', ');
        out.push(`func (this *${ctx.className}) ${sig.bodyGoName}(${bodySignature}) {`);
        out.push(`\tdefer close(ch)`);
        out.push(`\tdefer ${p}ReturnPanicError(ch)`);
        out.push(...bodyBindings);
    } else {
        const retPart = sig.retGoType ? ` ${sig.retGoType}` : '';
        out.push(`func (this *${ctx.className}) ${sig.goName}(${sigParams.join(', ')})${retPart} {`);
    }

    // Concrete-param nil guards (e.g. params == nil -> map[string]any{}, timeframe == nil -> default)
    if (sig.isConcreteParams) {
        for (const prm of sig.params) {
            // A nil market is meaningful, unlike a defaulted params bag.
            if (prm.goType === 'map[string]any' && (prm.defaultExpr?.kind === 'dictLit' || (sig.isAsync && GO_CONCRETE_PARAM_METHODS[m.name]))) {
                out.push(`\tif ${prm.goName} == nil {`);
                out.push(`\t\t${prm.goName} = map[string]any{}`);
                out.push(`\t}`);
            } else if (prm.goType === '*string' && prm.defaultExpr && prm.defaultExpr.kind === 'strLit') {
                const defTmp = ctx.nextTmp('def');
                out.push(`\tif ${prm.goName} == nil {`);
                out.push(`\t\t${defTmp} := ${escapeGoString(prm.defaultExpr.value)}`);
                out.push(`\t\t${prm.goName} = &${defTmp}`);
                out.push(`\t}`);
            } else if ((prm.goType === '*int64' || prm.goType === '*float64') && prm.defaultExpr && prm.defaultExpr.kind !== 'nullLit') {
                // Concrete async signatures bypass optionalArgs extraction.
                // Apply the TS default only when absent, not for explicit zero.
                out.push(`\tif ${prm.goName} == nil {`);
                const def = ctx.coerceLocal(emitExpr(ctx, prm.defaultExpr), prm.goType);
                out.push(...ctx.drainPending('\t\t'));
                out.push(`\t\t${prm.goName} = ${def}`);
                out.push('\t}');
            }
        }
    }

    for (const { prm, usage } of optionalParams) {
        ctx.declareVar(prm.tsName, prm.goType);
        out.push(...emitOptionalArgExtract(ctx, prm, '\t'));
        if (usage === 'written') out.push(`\t_ = ${prm.goName}`);
    }

    // Emit body statements
    const bodyLines = emitStmtBlock(ctx, m.body, '\t');
    out.push(...bodyLines);

    // Fallthrough sends a zero result for async methods and returns it for non-void sync methods.
    if (sig.isAsync && !endsWithReturnOrThrow(m.body)) {
        const innerT = sig.retGoType || 'any';
        out.push(`\tch <- ${p}AsyncResult[${innerT}]{Value: ${goZeroValue(innerT)}}`);
    } else if (!sig.isAsync && sig.retGoType && !endsWithReturnOrThrow(m.body)) {
        if (sig.tupleRetTypes) {
            out.push(`\treturn ${sig.tupleRetTypes.map(goZeroValue).join(', ')}`);
        } else {
            out.push(`\treturn ${goZeroValue(sig.retGoType)}`);
        }
    }

    out.push(`}`);
    return out;
}

// ---------------------------------------------------------------------------
// Typed Synchronous Wrapper Methods (matching exchange_typed_interface.go)
// ---------------------------------------------------------------------------

// Option struct field name overrides for methods in exchange_wrapper_structs.go
function optionFieldName(tsName: string): string {
    return capitalize(tsName);
}

const WRAPPER_ALLOWED_PREFIXES = ['fetch', 'create', 'edit', 'cancel', 'closePosition', 'setP', 'setM', 'setL', 'transfer', 'withdraw', 'watch', 'unWatch'];

function shouldEmitWrapper(m: IRMethod, sig: GoMethodSig): boolean {
    if (!sig.isAsync) return false;
    if (WRAPPER_EXCLUDE_METHODS.has(m.name)) return false;
    if (m.name.toLowerCase().includes('uta')) return false;
    if (m.isOverride || Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, m.name) || Object.prototype.hasOwnProperty.call(GO_CONCRETE_PARAM_METHODS, m.name)) {
        return true;
    }
    return WRAPPER_ALLOWED_PREFIXES.some((prefix) => m.name.startsWith(prefix));
}

function emitTypedWrapper(ctx: GoEmitCtx, m: IRMethod, sig: GoMethodSig): string[] {
    const p = ctx.pkgPrefix;
    const capName = capitalize(m.name);
    const out: string[] = [];

    const comments = formatLeadingComments(m.comments);
    for (const c of comments) {
        out.push(c);
    }

    // Determine wrapper return type & value conversion
    const innerT = sig.retGoType || 'any';
    let syncRetType = innerT;
    let errZero = goZeroValue(syncRetType);
    let wrapValueLines: (valExpr: string) => string[];

    if (Object.prototype.hasOwnProperty.call(WRAPPER_RETURN_MAP, m.name)) {
        const wm = WRAPPER_RETURN_MAP[m.name];
        syncRetType = ctx.q(wm.syncType);
        errZero = syncRetType === 'any' ? 'nil' : goZeroValue(syncRetType);
        wrapValueLines = (v) => {
            if (syncRetType === 'any') {
                return [`\treturn ${wm.wrapExpr(v, p)}, nil`];
            }
            return [
                `\tvar res ${syncRetType} = ${wm.wrapExpr(v, p)}`,
                `\treturn res, nil`,
            ];
        };
    } else if (m.name === 'fetchTime') {
        syncRetType = 'int64';
        errZero = '-1';
        wrapValueLines = (v) => [
            `\tvar res int64 = 0`,
            `\tif ${v} != nil {`,
            `\t\tres = *${v}`,
            `\t}`,
            `\treturn res, nil`,
        ];
    } else if (syncRetType === 'map[string]any') {
        errZero = 'map[string]any{}';
        wrapValueLines = (v) => [
            `\tvar res map[string]any = ${v}`,
            `\treturn res, nil`,
        ];
    } else {
        wrapValueLines = (v) => [
            `\tvar res ${syncRetType} = ${v}`,
            `\treturn res, nil`,
        ];
    }

    // Determine wrapper parameter list:
    // Case A: only parameter is optional `params` -> (params ...any)
    // Case B: has optional parameters beyond just `params` -> (<reqParams>, options ...<CapName>Options)
    // Case C: no optional parameters -> (<reqParams>)
    const onlyParamsOpt = (
        sig.params.length === 1
        && sig.params[0].tsName === 'params'
        && (sig.params[0].isOptional || sig.isConcreteParams)
    );

    if (onlyParamsOpt) {
        out.push(`func (this *${ctx.className}) ${capName}(params ...any) (${syncRetType}, error) {`);
        out.push(`\tr := <-this.${sig.goName}(params...)`);
        out.push(`\tif r.Err != nil {`);
        out.push(`\t\treturn ${errZero}, r.Err`);
        out.push(`\t}`);
        out.push(...wrapValueLines('r.Value'));
        out.push(`}`);
        return out;
    }

    // Split required vs optional for wrapper signature (using original TS param optionality)
    const reqParams: GoParamPlan[] = [];
    const optParams: GoParamPlan[] = [];
    for (let i = 0; i < sig.params.length; i++) {
        const prm = sig.params[i];
        const tsParam = m.params[i];
        const isOpt = prm.isOptional || Boolean(tsParam?.isOptional) || tsParam?.defaultValue !== undefined;
        if (optParams.length === 0 && !isOpt) {
            reqParams.push(prm);
        } else {
            optParams.push(prm);
        }
    }

    // As in the driver-injected wrappers, the public request type stays
    // native. Only the core takes dictionaries, including batch WS orders.
    const first = m.params[0]?.type;
    const request = reqParams[0]?.goType === '[]map[string]any' && first?.kind === 'array' && first.elem.kind === 'struct'
        && (first.elem.name === 'OrderRequest' || first.elem.name === 'PredictionOrderRequest') ? first.elem.name : undefined;
    const wrapperParams = reqParams.map((rp, i) => `${rp.goName} ${i === 0 && request ? `[]${p}${request}` : rp.goType}`);
    const hasOptsStruct = optParams.length > 0 && !(optParams.length === 1 && optParams[0].tsName === 'params' && !hasNamedOptionsStruct(m.name));
    if (optParams.length > 0) {
        if (hasOptsStruct) {
            wrapperParams.push(`options ...${p}${capName}Options`);
        } else {
            wrapperParams.push('params ...any');
        }
    }

    out.push(`func (this *${ctx.className}) ${capName}(${wrapperParams.join(', ')}) (${syncRetType}, error) {`);
    const callArgs: string[] = reqParams.map((rp, i) => i === 0 && request
        ? `${p}Convert${request}ListToMapRows(${rp.goName})` : rp.goName);
    if (optParams.length > 0 && hasOptsStruct) {
        out.push('');
        out.push(`\topts := ${p}${capName}OptionsStruct{}`);
        out.push('');
        out.push(`\tfor _, opt := range options {`);
        out.push(`\t\topt(&opts)`);
        out.push(`\t}`);
        for (const op of optParams) {
            const field = `opts.${optionFieldName(op.tsName)}`;
            if (sig.isConcreteParams && op.goType === 'map[string]any') {
                const argVar = `${op.goName}Arg`;
                out.push(`\t${argVar} := map[string]any{}`);
                out.push(`\tif ${field} != nil {`);
                out.push(`\t\t${argVar} = *${field}`);
                out.push(`\t}`);
                callArgs.push(argVar);
            } else if (sig.isConcreteParams) {
                // Concrete async params expect typed pointers/values directly from opts struct
                callArgs.push(adaptOptFieldToConcrete(field, op.goType));
            } else {
                callArgs.push(field);
            }
        }
    } else if (optParams.length > 0) {
        callArgs.push('params...');
    }
    out.push(`\tr := <-this.${sig.goName}(${callArgs.join(', ')})`);
    out.push(`\tif r.Err != nil {`);
    out.push(`\t\treturn ${errZero}, r.Err`);
    out.push(`\t}`);
    out.push(...wrapValueLines('r.Value'));
    out.push(`}`);
    return out;
}

function hasNamedOptionsStruct(tsName: string): boolean {
    // All standard exchange methods with optional args beyond pure 0-req-param (params ...any) have <Name>OptionsStruct
    return tsName !== 'fetchTime' && tsName !== 'fetchMarkets' && tsName !== 'fetchCurrencies' && tsName !== 'fetchBalance' && tsName !== 'fetchAccounts' && tsName !== 'watchBalance';
}

function adaptOptFieldToConcrete(field: string, goType: string): string {
    // In exchange_wrapper_structs.go, Symbol/Timeframe/Since/Limit are *string/*int64 and Params is map[string]any
    return field;
}

// ---------------------------------------------------------------------------
// Public GoPrinter Class
// ---------------------------------------------------------------------------

export class GoPrinter implements IRPrinter {
    readonly lang = 'go' as const;

    printModule(mod: IRModule, opts?: IRPrintOptions & { typedWrappers?: (cores: ReadonlyMap<string, GoMethodSig>) => string; apiChannels?: ReadonlyMap<string, string> }): string {
        const cls = mod.classes[0];
        if (!cls) {
            throw new Error(`GoPrinter: module ${mod.fileName} contains no class`);
        }
        const ctx = new GoEmitCtx(mod, cls, opts?.apiChannels);
        const pkgName = opts?.namespace ?? (mod.isWs ? 'ccxtpro' : mod.isPrediction ? 'ccxtprediction' : 'ccxt');
        const includeHeader = opts?.includeHeader ?? true;

        // Render all methods first so GoImportTracker collects exact emission-driven imports
        const methodBlocks: string[] = [];
        for (const m of cls.methods) {
            methodBlocks.push(emitMethod(ctx, m).join('\n'));
        }

        // Render typed synchronous wrappers
        const wrapperBlocks: string[] = [];
        const wrappers = opts?.typedWrappers?.(ctx.ownSigs);
        for (const m of wrappers === undefined ? cls.methods : []) {
            const sig = ctx.ownSigs.get(m.name)!;
            if (shouldEmitWrapper(m, sig)) {
                wrapperBlocks.push(emitTypedWrapper(ctx, m, sig).join('\n'));
            }
        }

        const sections: string[] = [];
        sections.push(`package ${pkgName}`);
        if (includeHeader) {
            sections.push([
                '// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:',
                '// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code',
            ].join('\n'));
        }

        const importsBlock = ctx.imports.render().trimEnd();
        if (importsBlock) {
            sections.push(importsBlock);
        }

        // Struct definition & private constructor
        if (mod.isWs) {
            const base = ctx.parentExchange ? ctx.superClass : `ccxt.${ctx.className}`;
            const field = ctx.parentExchange ? ctx.superClass : ctx.className;
            sections.push([
                `type ${ctx.className} struct {`,
                `\t*${base}`,
                `\tbase *${base}`,
                `}`,
            ].join('\n'));
            sections.push([
                `func new${ctx.className}() *${ctx.className} {`,
                `\tp := &${ctx.className}{}`,
                `\tbase := ${ctx.parentExchange ? `new${base}()` : `&${base}{}`}`,
                `\tp.base = base`,
                `\tp.${field} = base`,
                `\treturn p`,
                `}`,
            ].join('\n'));
        } else {
            const embeddedBase = ctx.isPrediction
                ? 'ccxt.PredictionExchange'
                : (ctx.superClass === 'Exchange' ? EXCHANGE_BASE_CLASSES[ctx.className] ?? ctx.superClass : ctx.superClass);
            sections.push([
                `type ${ctx.className} struct {`,
                `\t${embeddedBase}`,
                `}`,
            ].join('\n'));
            sections.push([
                `func new${ctx.className}() *${ctx.className} {`,
                `\tp := &${ctx.className}{}`,
                `\treturn p`,
                `}`,
            ].join('\n'));
        }

        // Exchange methods
        for (const block of methodBlocks) {
            sections.push(block);
        }

        // Public constructor & Init
        sections.push([
            `func New${ctx.className}(userConfig map[string]any) *${ctx.className} {`,
            `\tp := new${ctx.className}()`,
            `\tp.Init(userConfig)`,
            `\treturn p`,
            `}`,
        ].join('\n'));
        if (mod.isWs || ctx.parentExchange) {
            sections.push([
                `func (this *${ctx.className}) Init(userConfig map[string]any) {`,
                `\tthis.${mod.isWs ? 'base' : ctx.superClass}.Init(this.DeepExtend(this.Describe(), userConfig))`,
                `\tthis.Itf = this`,
                `\tthis.Exchange.DerivedExchange = this`,
                `}`,
            ].join('\n'));
        } else {
            const base = ctx.isPrediction ? 'BaseExchange' : 'Exchange';
            sections.push([
                `func (this *${ctx.className}) Init(userConfig map[string]any) {`,
                `\tthis.${base} = ${ctx.q(base)}{}`,
                `\tthis.${base}.DerivedExchange = this`,
                `\tthis.${base}.InitParent(userConfig, this.Describe(), this)`,
                `}`,
            ].join('\n'));
        }

        if (wrappers) {
            sections.push(wrappers);
        } else if (wrapperBlocks.length > 0) {
            sections.push('// typed methods');
            for (const wb of wrapperBlocks) {
                sections.push(wb);
            }
        }

        return sections.join('\n\n') + '\n';
    }
}

