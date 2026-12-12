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

// ---------------------------------------------------------------------------
// Go Naming, Reserved Words, Escaping, and Formatting Helpers
// ---------------------------------------------------------------------------

const GO_RESERVED_WORDS = new Set<string>([
    'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
    'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
    'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
]);

function safeGoName(name: string): string {
    if (GO_RESERVED_WORDS.has(name)) {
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
    Currencies: { goType: 'Currencies', fromMap: 'CurrenciesFromMap', newFn: 'NewCurrencies' },
    DepositAddress: { goType: 'DepositAddress', fromMap: 'DepositAddressFromMap', toMap: 'DepositAddressToMap', newFn: 'NewDepositAddress' },
    FundingHistory: { goType: 'FundingHistory', fromMap: 'FundingHistoryFromMap', toMap: 'FundingHistoryToMap', listFromList: 'FundingHistoriesFromList', listToList: 'FundingHistoriesToList', newFn: 'NewFundingHistory' },
    FundingRate: { goType: 'FundingRate', fromMap: 'FundingRateFromMap', toMap: 'FundingRateToMap', newFn: 'NewFundingRate' },
    FundingRateHistory: { goType: 'FundingRateHistory', fromMap: 'FundingRateHistoryFromMap', toMap: 'FundingRateHistoryToMap', listFromList: 'FundingRateHistoriesFromList', listToList: 'FundingRateHistoriesToList', newFn: 'NewFundingRateHistory' },
    FundingRates: { goType: 'FundingRates', newFn: 'NewFundingRates' },
    Greeks: { goType: 'Greeks', fromMap: 'GreeksFromMap', toMap: 'GreeksToMap', newFn: 'NewGreeks' },
    LedgerEntry: { goType: 'LedgerEntry', fromMap: 'LedgerEntryFromMap', toMap: 'LedgerEntryToMap', listFromList: 'LedgerEntriesFromList', listToList: 'LedgerEntriesToList', newFn: 'NewLedgerEntry' },
    Leverage: { goType: 'Leverage', fromMap: 'LeverageFromMap', toMap: 'LeverageToMap', newFn: 'NewLeverage' },
    LeverageTiers: { goType: 'LeverageTiers', fromMap: 'LeverageTiersFromMap', newFn: 'NewLeverageTiers' },
    Liquidation: { goType: 'Liquidation', fromMap: 'LiquidationFromMap', toMap: 'LiquidationToMap', listFromList: 'LiquidationsFromList', listToList: 'LiquidationsToList', newFn: 'NewLiquidation' },
    LongShortRatio: { goType: 'LongShortRatio', fromMap: 'LongShortRatioFromMap', toMap: 'LongShortRatioToMap', listFromList: 'LongShortRatiosFromList', listToList: 'LongShortRatiosToList', newFn: 'NewLongShortRatio' },
    MarginMode: { goType: 'MarginMode', fromMap: 'MarginModeFromMap', toMap: 'MarginModeToMap', newFn: 'NewMarginMode' },
    MarginModification: { goType: 'MarginModification', fromMap: 'MarginModificationFromMap', toMap: 'MarginModificationToMap', newFn: 'NewMarginModification' },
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
    'markets',
    'markets_by_id',
    'currencies',
    'currencies_by_id',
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
    parseCurrency: 'map[string]any',
    parseTrade: 'Trade',
    parseWsTrade: 'map[string]any',
    parseOHLCV: 'OHLCV',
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
    currencyId: 'any',
    // Common utilities
    extend: 'map[string]any',
    deepExtend: 'map[string]any',
    omit: 'any',
    omitDict: 'map[string]any',
    keysort: 'map[string]any',
    indexBy: 'map[string]any',
    groupBy: 'map[string]any',
    filterBy: '[]any',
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
    encode: 'string',
    decode: 'string',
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
    priceToPrecision: '*string',
    amountToPrecision: '*string',
    costToPrecision: '*string',
    currencyToPrecision: '*string',
    decimalToPrecision: 'string',
    milliseconds: 'int64',
    seconds: 'int64',
    microseconds: 'int64',
    iso8601: '*string',
    parse8601: '*int64',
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
    keccak: 'string',
    // String helpers
    capitalize: 'string',
    omitZero: '*string',
    inArray: 'bool',
    isEmpty: 'bool',
    // Handle* tuple-returning helpers handled specially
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
    'watch',
    'watchMany',
    'watchMultiple',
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
        || goType.endsWith('Interface')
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

// ---------------------------------------------------------------------------
// Method Signature Planning & Go Emitter Context
// ---------------------------------------------------------------------------

interface GoParamPlan {
    tsName: string;
    goName: string;
    goType: string; // qualified Go type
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
        const run: typeof entries = [];
        while (i < entries.length) {
            const e = entries[i];
            if (e.valText.includes('\n')) {
                break;
            }
            if (run.length > 0 && e.leadingComments && e.leadingComments.length > 0) {
                break;
            }
            run.push(e);
            i++;
        }
        let maxKeyLen = 0;
        for (const e of run) {
            if (e.keyText.length > maxKeyLen) {
                maxKeyLen = e.keyText.length;
            }
        }
        for (const e of run) {
            if (e.leadingComments) {
                for (const c of e.leadingComments) {
                    out.push(`${indent}${c}`);
                }
            }
            const pad = ' '.repeat(maxKeyLen - e.keyText.length + 1);
            const trail = e.trailingComment ? ` ${e.trailingComment}` : '';
            out.push(`${indent}${e.keyText}:${pad}${e.valText},${trail}`);
        }
    }
    return out;
}

class GoEmitCtx {
    readonly isWs: boolean;
    readonly pkgPrefix: string;
    readonly className: string;
    readonly superClass: string;
    readonly imports = new GoImportTracker();
    readonly ownMethods = new Map<string, IRMethod>();
    readonly ownSigs = new Map<string, GoMethodSig>();

    // Per-method mutable state
    private varScopes: Array<Map<string, string>> = [];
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

    constructor(mod: IRModule, cls: IRClass) {
        this.isWs = mod.isWs;
        this.pkgPrefix = mod.isWs ? 'ccxt.' : '';
        this.className = capitalize(cls.name);
        this.superClass = cls.superClass ?? 'Exchange';
        if (this.isWs) {
            this.imports.usePkg('github.com/ccxt/ccxt/go/v4', 'ccxt');
        }
        for (const m of cls.methods) {
            this.ownMethods.set(m.name, m);
        }
        for (const m of cls.methods) {
            this.ownSigs.set(m.name, this.planMethodSig(m));
        }
    }

    q(goType: string): string {
        return qualifyType(goType, this.pkgPrefix);
    }

    resetMethodState(sig: GoMethodSig): void {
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

    planMethodSig(m: IRMethod): GoMethodSig {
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
                retGoType: this.q(concrete.ret),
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
            const msgType = m.params[1] ? this.irTypeToGo(m.params[1].type, { structAsMap: true }) : 'any';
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
        const firstOptIdx = m.params.findIndex((p) => p.isOptional || p.defaultValue !== undefined);
        const requiredCount = firstOptIdx === -1 ? m.params.length : firstOptIdx;
        const hasOptionalArgs = firstOptIdx !== -1;

        const params: GoParamPlan[] = m.params.map((p, idx) => {
            let goType = this.planParamGoType(m, p, idx);
            return {
                tsName: p.name,
                goName: safeGoName(p.name),
                goType,
                isOptional: idx >= requiredCount,
                defaultExpr: p.defaultValue,
                optIndex: idx >= requiredCount ? idx - requiredCount : -1,
            };
        });

        // Return type
        let retGoType = '';
        let tupleRetTypes: string[] | undefined;
        if (Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, m.name)) {
            retGoType = this.q(GO_METHOD_RETURN_OVERRIDES[m.name]);
        } else {
            const rawRet = m.isAsync && m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
            if (!m.isAsync && rawRet.kind === 'tuple') {
                tupleRetTypes = rawRet.elems.map((e) => this.irTypeToGo(e, { structAsMap: true }));
                retGoType = `(${tupleRetTypes.join(', ')})`;
            } else {
                retGoType = this.irTypeToGo(rawRet, { structAsMap: !m.isAsync });
            }
        }

        return {
            tsName: m.name,
            goName: m.isAsync ? `${capitalize(m.name)}Async` : capitalize(m.name),
            bodyGoName: m.isAsync ? `${lowerFirst(m.name)}Body` : '',
            isAsync: m.isAsync,
            isConcreteParams: false,
            params,
            requiredCount,
            hasOptionalArgs,
            retGoType,
            tupleRetTypes,
        };
    }

    private planParamGoType(m: IRMethod, p: IRParam, idx: number): string {
        // Override interface first-param types to match exchange_interface.go
        if (idx === 0) {
            if (m.name === 'parseTrade' || m.name === 'parseOHLCV' || m.name === 'parseMarket' || m.name === 'parseCurrency' || m.name === 'parseOpenInterest' || m.name === 'parseConversion' || m.name === 'parseMarketLeverageTiers' || m.name === 'parseWsTrade') {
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
        const baseType = this.irTypeToGo(p.type, { structAsMap: true });
        if (p.defaultValue && p.defaultValue.kind === 'nullLit') {
            if (baseType === 'string') return '*string';
            if (baseType === 'int64') return '*int64';
            if (baseType === 'float64') return '*float64';
            if (baseType === 'bool') return '*bool';
        }
        return baseType;
    }
}

// ---------------------------------------------------------------------------
// Type Inference, Coercion, and Expression Emission (Part 1)
// ---------------------------------------------------------------------------

interface GoExprResult {
    code: string;
    goType: string;
}

function isSimpleIdentOrField(code: string): boolean {
    return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(code);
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

function needsDeref(goType: string): boolean {
    return isGoScalarPointer(goType);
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
    if (srcType === 'int64' && dstType === '*float64') {
        const tmp = ctx.nextTmp('f');
        ctx.hoist(`${tmp} := float64(${code})`);
        return `&${tmp}`;
    }
    if (srcType === 'float64' && dstType === '*int64') {
        const tmp = ctx.nextTmp('i');
        ctx.hoist(`${tmp} := int64(${code})`);
        return `&${tmp}`;
    }
    if (srcType === '*int64' && dstType === 'float64') {
        return `float64(*${wrapIfComplex(code)})`;
    }
    if (srcType === '*float64' && dstType === 'int64') {
        return `int64(*${wrapIfComplex(code)})`;
    }
    if (srcType === '*int64' && dstType === '*float64') {
        const tmp = ctx.nextTmp('fp');
        ctx.hoist(`var ${tmp} *float64`);
        ctx.hoist(`if ${code} != nil {`);
        ctx.hoist(`\tv := float64(*${code})`);
        ctx.hoist(`\t${tmp} = &v`);
        ctx.hoist(`}`);
        return tmp;
    }
    if (srcType === '*float64' && dstType === '*int64') {
        const tmp = ctx.nextTmp('ip');
        ctx.hoist(`var ${tmp} *int64`);
        ctx.hoist(`if ${code} != nil {`);
        ctx.hoist(`\tv := int64(*${code})`);
        ctx.hoist(`\t${tmp} = &v`);
        ctx.hoist(`}`);
        return tmp;
    }
    if ((srcType === '*string' || srcType === 'string') && dstType === '*float64') {
        return `this.ParseNumber(${code})`;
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
    if (dstU.startsWith('[]') && (srcU === '[]any' || srcU === 'any')) {
        const elemU = dstU.slice(2);
        for (const conv of Object.values(GO_STRUCT_CONVS)) {
            if (conv.goType === elemU && conv.listFromList) {
                if (srcU === '[]any') {
                    return `${p}${conv.listFromList}(${code})`;
                }
                const tmp = ctx.nextTmp('l');
                ctx.hoist(`${tmp}, _ := ${code}.([]any)`);
                return `${p}${conv.listFromList}(${tmp})`;
            }
        }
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
        if (srcU === '[]string' || srcU === '[]int64' || srcU === '[]float64') {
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
    // map[string]Ticker <-> map[string]any
    if (dstU === 'map[string]Ticker' && (srcU === 'map[string]any' || srcU === 'any')) {
        const srcMap = srcU === 'map[string]any' ? code : (() => {
            const m = ctx.nextTmp('tm');
            ctx.hoist(`${m}, _ := ${code}.(map[string]any)`);
            return m;
        })();
        const tmp = ctx.nextTmp('tickers');
        ctx.hoist(`${tmp} := make(map[string]${p}Ticker, len(${srcMap}))`);
        ctx.hoist(`for k, v := range ${srcMap} {`);
        ctx.hoist(`\tif tk, ok := v.(${p}Ticker); ok {`);
        ctx.hoist(`\t\t${tmp}[k] = tk`);
        ctx.hoist(`\t} else if vm, ok := v.(map[string]any); ok {`);
        ctx.hoist(`\t\t${tmp}[k] = ${p}TickerFromMap(vm)`);
        ctx.hoist(`\t}`);
        ctx.hoist(`}`);
        return tmp;
    }
    // *sync.Map -> map[string]any
    if (srcType === '*sync.Map' && dstU === 'map[string]any') {
        return `${p}SafeMapToMap(${code})`;
    }
    // map[string]T -> map[string]any (e.g. map[string]Ticker -> map[string]any)
    if (srcU === 'map[string]Ticker' && dstU === 'map[string]any') {
        return `${p}TickerMapToMap(${code})`;
    }
    // []any -> []string / []map[string]any
    if (srcU === '[]any' && dstU === '[]string') {
        const tmp = ctx.nextTmp('strs');
        ctx.hoist(`${tmp} := make([]string, 0, len(${code}))`);
        ctx.hoist(`for _, v := range ${code} {`);
        ctx.hoist(`\tif s, ok := v.(string); ok {`);
        ctx.hoist(`\t\t${tmp} = append(${tmp}, s)`);
        ctx.hoist(`\t} else if sp, ok := v.(*string); ok && sp != nil {`);
        ctx.hoist(`\t\t${tmp} = append(${tmp}, *sp)`);
        ctx.hoist(`\t}`);
        ctx.hoist(`}`);
        return tmp;
    }
    if (srcU === '[]any' && dstU === '[]map[string]any') {
        const tmp = ctx.nextTmp('maps');
        ctx.hoist(`${tmp} := make([]map[string]any, 0, len(${code}))`);
        ctx.hoist(`for _, v := range ${code} {`);
        ctx.hoist(`\tif m, ok := v.(map[string]any); ok {`);
        ctx.hoist(`\t\t${tmp} = append(${tmp}, m)`);
        ctx.hoist(`\t}`);
        ctx.hoist(`}`);
        return tmp;
    }
    // From `any` to concrete type via type assertion
    if (srcType === 'any') {
        if (dstType === 'string') {
            const tmp = ctx.nextTmp('s');
            ctx.hoist(`${tmp}, _ := ${code}.(string)`);
            return tmp;
        }
        if (dstType === '*string') {
            const tmp = ctx.nextTmp('sp');
            ctx.hoist(`var ${tmp} *string`);
            ctx.hoist(`if v, ok := ${code}.(*string); ok {`);
            ctx.hoist(`\t${tmp} = v`);
            ctx.hoist(`} else if s, ok := ${code}.(string); ok {`);
            ctx.hoist(`\t${tmp} = &s`);
            ctx.hoist(`}`);
            return tmp;
        }
        if (dstType === 'int64') {
            return `this.ParseToInt(${code})`;
        }
        if (dstType === 'int') {
            return `int(this.ParseToInt(${code}))`;
        }
        if (dstType === '*int64') {
            const tmp = ctx.nextTmp('ip');
            ctx.hoist(`var ${tmp} *int64`);
            ctx.hoist(`if v, ok := ${code}.(*int64); ok {`);
            ctx.hoist(`\t${tmp} = v`);
            ctx.hoist(`} else if v, ok := ${code}.(int64); ok {`);
            ctx.hoist(`\t${tmp} = &v`);
            ctx.hoist(`} else if v, ok := ${code}.(int); ok {`);
            ctx.hoist(`\tv64 := int64(v)`);
            ctx.hoist(`\t${tmp} = &v64`);
            ctx.hoist(`} else if v, ok := ${code}.(float64); ok {`);
            ctx.hoist(`\tv64 := int64(v)`);
            ctx.hoist(`\t${tmp} = &v64`);
            ctx.hoist(`}`);
            return tmp;
        }
        if (dstType === 'float64') {
            const tmp = ctx.nextTmp('f');
            ctx.hoist(`${tmp}, _ := ${code}.(float64)`);
            return tmp;
        }
        if (dstType === '*float64') {
            return `this.ParseNumber(${code})`;
        }
        if (dstType === 'bool') {
            const tmp = ctx.nextTmp('b');
            ctx.hoist(`${tmp}, _ := ${code}.(bool)`);
            return tmp;
        }
        if (dstType === '*bool') {
            const tmp = ctx.nextTmp('bp');
            ctx.hoist(`var ${tmp} *bool`);
            ctx.hoist(`if v, ok := ${code}.(*bool); ok {`);
            ctx.hoist(`\t${tmp} = v`);
            ctx.hoist(`} else if v, ok := ${code}.(bool); ok {`);
            ctx.hoist(`\t${tmp} = &v`);
            ctx.hoist(`}`);
            return tmp;
        }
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

function emitStringVal(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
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
        const tmp = ctx.nextTmp('s');
        ctx.hoist(`${tmp}, _ := ${r.code}.(string)`);
        return tmp;
    }
    ctx.imports.useStd('fmt');
    return `fmt.Sprintf("%v", ${r.code})`;
}

function emitIntVal(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
    if (r.goType === 'int64') return r.code;
    if (r.goType === 'int') return `int64(${r.code})`;
    if (r.goType === '*int64') return `*${wrapIfComplex(r.code)}`;
    if (r.goType === 'float64') return `int64(${r.code})`;
    if (r.goType === '*float64') return `int64(*${wrapIfComplex(r.code)})`;
    return `this.ParseToInt(${r.code})`;
}

function emitFloatVal(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
    if (r.goType === 'float64') return r.code;
    if (r.goType === '*float64') return `*${wrapIfComplex(r.code)}`;
    if (r.goType === 'int64' || r.goType === 'int') return `float64(${r.code})`;
    if (r.goType === '*int64') return `float64(*${wrapIfComplex(r.code)})`;
    return `*this.ParseNumber(${r.code})`;
}

function emitBoolCond(ctx: GoEmitCtx, expr: IRExpr): string {
    if (expr.kind === 'logical' && expr.op === 'not') {
        const inner = emitBoolCond(ctx, expr.left);
        return `!(${stripOuterParens(inner)})`;
    }
    if (expr.kind === 'truthy') {
        return emitTruthiness(ctx, expr.expr);
    }
    const r = emitExpr(ctx, expr);
    if (r.goType === 'bool') return r.code;
    return truthyOfRendered(ctx, r.code, r.goType);
}

function emitTruthiness(ctx: GoEmitCtx, expr: IRExpr): string {
    const r = emitExpr(ctx, expr);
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
        // Native truthiness check on `any` without forbidden IsTrue
        const tmp = ctx.nextTmp('ok');
        ctx.hoist(`var ${tmp} bool`);
        ctx.hoist(`switch v := (${code}).(type) {`);
        ctx.hoist(`case nil:`);
        ctx.hoist(`\t${tmp} = false`);
        ctx.hoist(`case bool:`);
        ctx.hoist(`\t${tmp} = v`);
        ctx.hoist(`case *bool:`);
        ctx.hoist(`\t${tmp} = v != nil && *v`);
        ctx.hoist(`case string:`);
        ctx.hoist(`\t${tmp} = v != ""`);
        ctx.hoist(`case *string:`);
        ctx.hoist(`\t${tmp} = v != nil && *v != ""`);
        ctx.hoist(`case int64:`);
        ctx.hoist(`\t${tmp} = v != 0`);
        ctx.hoist(`case *int64:`);
        ctx.hoist(`\t${tmp} = v != nil && *v != 0`);
        ctx.hoist(`case float64:`);
        ctx.hoist(`\t${tmp} = v != 0`);
        ctx.hoist(`case *float64:`);
        ctx.hoist(`\t${tmp} = v != nil && *v != 0`);
        ctx.hoist(`default:`);
        ctx.hoist(`\t${tmp} = true`);
        ctx.hoist(`}`);
        return tmp;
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

function emitExpr(ctx: GoEmitCtx, expr: IRExpr): GoExprResult {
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
        return { code: 'nil', goType: 'any' };
    case 'arrayLit':
        return emitArrayLit(ctx, expr);
    case 'dictLit':
        return emitDictLit(ctx, expr);
    case 'varRef': {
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
                return { code: `this.${capitalize(expr.prop)}`, goType: 'any' };
            }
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
            if (expr.prop === 'id') return { code: 'this.Id', goType: 'string' };
            if (expr.prop === 'apiKey') return { code: 'this.ApiKey', goType: 'string' };
            if (expr.prop === 'secret') return { code: 'this.Secret', goType: 'string' };
            if (expr.prop === 'password') return { code: 'this.Password', goType: 'string' };
            if (expr.prop === 'uid') return { code: 'this.Uid', goType: 'string' };
            if (expr.prop === 'walletAddress') return { code: 'this.WalletAddress', goType: 'string' };
            if (expr.prop === 'privateKey') return { code: 'this.PrivateKey', goType: 'string' };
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
            if (expr.prop === 'lastPong') return { code: `${tgt.code}.GetLastPong()`, goType: '*int64' };
            if (expr.prop === 'keepAlive') return { code: `${tgt.code}.GetKeepAlive()`, goType: 'int64' };
            return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
        }
        // Precise properties
        if (tgtU === '*PreciseStruct') {
            if (expr.prop === 'decimals') return { code: `${tgt.code}.Decimals`, goType: 'int' };
            return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: 'any' };
        }
        // OrderBookInterface / WsArrayCache / struct field
        if (tgtU === 'map[string]any') {
            return { code: `${tgt.code}[${escapeGoString(expr.prop)}]`, goType: 'any' };
        }
        return { code: `${tgt.code}.${capitalize(expr.prop)}`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }
    case 'propSet': {
        if (expr.target.kind === 'thisRef') {
            const val = emitExpr(ctx, expr.value);
            if (GO_WS_CACHE_FIELDS.has(expr.prop)) {
                const dstT = ctx.q('WsArrayCache');
                return { code: `this.${capitalize(expr.prop)} = ${coerceGoExpr(ctx, val.code, val.goType, dstT)}`, goType: '' };
            }
            const syncInfo = isSyncMapProp({ kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.value.type });
            if (syncInfo) {
                const field = capitalize(expr.prop);
                if (syncInfo.isTyped) {
                    return { code: `this.${field}.Replace(${val.code})`, goType: '' };
                }
                return { code: `${p}SafeMapReplace(this.${field}, ${val.code})`, goType: '' };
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
        if (tgtU === '*PreciseStruct' && expr.prop === 'decimals') {
            return { code: `${tgt.code}.Decimals = ${coerceGoExpr(ctx, val.code, val.goType, 'int')}`, goType: 'int' };
        }
        if (tgtU === 'map[string]any') {
            return { code: `${tgt.code}[${escapeGoString(expr.prop)}] = ${val.code}`, goType: val.goType };
        }
        return { code: `${tgt.code}.${capitalize(expr.prop)} = ${val.code}`, goType: val.goType };
    }
    case 'strConcat': {
        const leftDepth = expr.left.kind === 'strConcat' ? ctx.exprDepth : ctx.exprDepth + 1;
        const l = ctx.withExprDepth(leftDepth, () => emitStringVal(ctx, expr.left));
        const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.right));
        return { code: formatGoBinOp(ctx, '+', 4, l, r), goType: 'string' };
    }
    case 'numAdd':
        return emitNumAdd(ctx, expr.left, expr.right, expr.type);
    case 'strLen': {
        const s = emitStringVal(ctx, expr.target);
        return { code: `int64(len(${s}))`, goType: 'int64' };
    }
    case 'arrLen': {
        const a = emitExpr(ctx, expr.target);
        const aU = stripPkgPrefix(a.goType);
        if (aU.startsWith('[]')) {
            return { code: `int64(len(${a.code}))`, goType: 'int64' };
        }
        if (aU === 'WsArrayCache' || aU === 'ArrayCacheInterface') {
            return { code: `int64(len(${a.code}.ToArray()))`, goType: 'int64' };
        }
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
        return emitDictGet(ctx, expr);
    case 'arrGet': {
        const arr = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
        const idx = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.index));
        const arrU = stripPkgPrefix(arr.goType);
        if (arrU === 'WsArrayCache' || arrU === 'ArrayCacheInterface') {
            return { code: `${arr.code}.ToArray()[${idx}]`, goType: 'any' };
        }
        if (arrU.startsWith('[]')) {
            const elemType = arr.goType.slice(2);
            return { code: `${arr.code}[${idx}]`, goType: elemType };
        }
        const tmp = ctx.nextTmp('arr');
        ctx.hoist(`${tmp}, _ := ${arr.code}.([]any)`);
        return { code: `${tmp}[${idx}]`, goType: 'any' };
    }
    case 'strGet': {
        const s = ctx.withExprDepth(1, () => emitStringVal(ctx, expr.target));
        const idx = ctx.withExprDepth(ctx.exprDepth + 1, () => emitIntVal(ctx, expr.index));
        return { code: `string(${s}[${idx}])`, goType: 'string' };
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
        const s = emitStringVal(ctx, expr.target);
        const n = emitIntVal(ctx, expr.length);
        const ch = emitStringVal(ctx, expr.padChar);
        const tmp = ctx.nextTmp('padded');
        ctx.hoist(`${tmp} := ${s}`);
        ctx.hoist(`if int64(len(${tmp})) < ${n} {`);
        ctx.hoist(`\t${tmp} = strings.Repeat(${ch}, int(${n}-int64(len(${tmp})))) + ${tmp}`);
        ctx.hoist(`}`);
        return { code: tmp, goType: 'string' };
    }
    case 'strPadEnd': {
        ctx.imports.useStd('strings');
        const s = emitStringVal(ctx, expr.target);
        const n = emitIntVal(ctx, expr.length);
        const ch = emitStringVal(ctx, expr.padChar);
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
        const arr = emitExpr(ctx, expr.target);
        const arrU = stripPkgPrefix(arr.goType);
        if (arrU === 'WsArrayCache' || arrU === 'ArrayCacheInterface') {
            const item = emitExpr(ctx, expr.item);
            return { code: `${arr.code}.Append(${item.code})`, goType: '' };
        }
        const item = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.item));
        const elemType = arr.goType.startsWith('[]') ? arr.goType.slice(2) : 'any';
        const itemCode = elemType === 'any'
            ? unwrapStructOrSliceForAny(ctx, item)
            : coerceGoExpr(ctx, item.code, item.goType, elemType);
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
        ctx.imports.useStd('encoding/json');
        const s = emitStringVal(ctx, expr.arg);
        const tmp = ctx.nextTmp('parsed');
        ctx.hoist(`var ${tmp} any`);
        ctx.hoist(`_ = json.Unmarshal([]byte(${s}), &${tmp})`);
        return { code: tmp, goType: 'any' };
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
        ctx.imports.useStd('strconv');
        const s = emitStringVal(ctx, expr.arg);
        const rad = expr.radix ? `int(${emitIntVal(ctx, expr.radix)})` : '10';
        const tmp = ctx.nextTmp('iv');
        ctx.hoist(`${tmp}, _ := strconv.ParseInt(${s}, ${rad}, 64)`);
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
    case 'methodCall':
        return emitMethodCall(ctx, expr);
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
        return emitAwaitExpr(ctx, expr);
    case 'ternary':
        return emitTernary(ctx, expr);
    case 'cast': {
        const inner = emitExpr(ctx, expr.expr);
        const targetGo = ctx.irTypeToGo(expr.targetType, { structAsMap: true });
        if (!targetGo || targetGo === 'any' || targetGo === inner.goType) {
            return inner;
        }
        // Preserve nullable scalar pointers through TS narrowing casts (e.g. `status as string` in SafeString)
        // so nil values do not panic when passed to any-typed helpers; value sites still deref via coerceGoExpr.
        if (isGoScalarPointer(inner.goType) && inner.goType.slice(1) === targetGo) {
            return inner;
        }
        return { code: coerceGoExpr(ctx, inner.code, inner.goType, targetGo), goType: targetGo };
    }
    case 'paren': {
        const innerDepth = expr.expr.kind === 'paren' ? ctx.exprDepth : Math.max(1, ctx.exprDepth - 1);
        const inner = ctx.withExprDepth(innerDepth, () => emitExpr(ctx, expr.expr));
        return { code: wrapParen(inner.code), goType: inner.goType };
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

function emitArrayLit(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'arrayLit' }>): GoExprResult {
    const elemGoType = expr.type.kind === 'array' ? ctx.irTypeToGo(expr.type.elem, { structAsMap: true }) : 'any';
    if (expr.elements.length === 0) {
        return { code: '[]any{}', goType: '[]any' };
    }
    const hasSpread = expr.elements.some((el) => el.spread);
    if (hasSpread) {
        const tmp = ctx.nextTmp('arr');
        ctx.hoist(`${tmp} := []any{}`);
        for (const el of expr.elements) {
            const r = emitExpr(ctx, el.expr);
            if (el.spread) {
                const spreadCode = coerceGoExpr(ctx, r.code, r.goType, '[]any');
                ctx.hoist(`${tmp} = append(${tmp}, ${spreadCode}...)`);
            } else {
                ctx.hoist(`${tmp} = append(${tmp}, ${unwrapStructOrSliceForAny(ctx, r)})`);
            }
        }
        return { code: tmp, goType: '[]any' };
    }
    const rendered = ctx.withExprDepth(1, () => expr.elements.map((el) => emitExpr(ctx, el.expr)));
    const isHomogeneousPrimitive = (
        (elemGoType === 'string' || elemGoType === 'int64' || elemGoType === 'float64')
        && rendered.every((r) => r.goType === elemGoType)
    );
    const sliceType = isHomogeneousPrimitive ? `[]${elemGoType}` : '[]any';
    const items = sliceType === '[]any'
        ? rendered.map((r) => unwrapStructOrSliceForAny(ctx, r))
        : rendered.map((r) => r.code);
    return { code: `${sliceType}{${items.join(', ')}}`, goType: sliceType };
}

function emitDictLit(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictLit' }>): GoExprResult {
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
        const val = ctx.withExprDepth(1, () => emitExpr(ctx, entry.value));
        ctx.currentIndent = prevIndent;
        const leadingComments = formatLeadingComments(entry.comments);
        const trailingComment = formatTrailingComment(entry.comments);
        renderedEntries.push({ keyText, valText: val.code, leadingComments, trailingComment });
    }
    const lines = alignGoKeyedLines(renderedEntries, entryIndent);
    const code = `map[string]any{\n${lines.join('\n')}\n${prevIndent}}`;
    return { code, goType: 'map[string]any' };
}

function emitNumAdd(ctx: GoEmitCtx, left: IRExpr, right: IRExpr, resType: IRType): GoExprResult {
    const sameLeftPrec = left.kind === 'numAdd' || (left.kind === 'arith' && (left.op === 'sub' || left.op === 'bitOr' || left.op === 'bitXor'));
    const l = ctx.withExprDepth(sameLeftPrec ? ctx.exprDepth : ctx.exprDepth + 1, () => emitExpr(ctx, left));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, right));
    const isFloat = l.goType === 'float64' || l.goType === '*float64' || r.goType === 'float64' || r.goType === '*float64' || resType.kind === 'float';
    if (isFloat) {
        const lc = coerceGoExpr(ctx, l.code, l.goType, 'float64');
        const rc = coerceGoExpr(ctx, r.code, r.goType, 'float64');
        return { code: formatGoBinOp(ctx, '+', 4, lc, rc), goType: 'float64' };
    }
    const lc = coerceGoExpr(ctx, l.code, l.goType, 'int64');
    const rc = coerceGoExpr(ctx, r.code, r.goType, 'int64');
    return { code: formatGoBinOp(ctx, '+', 4, lc, rc), goType: 'int64' };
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
    const startIsNegLit = start.kind === 'arith' && start.op === 'neg' && start.left.kind === 'intLit';
    const startIsLitNonNeg = start.kind === 'intLit' && start.value >= 0;
    const endIsNegLit = end !== undefined && end.kind === 'arith' && end.op === 'neg' && end.left.kind === 'intLit';
    const endIsLitNonNeg = end !== undefined && end.kind === 'intLit' && end.value >= 0;

    // Fast path for non-negative constant bounds without negative JS index adjustment
    if (startIsLitNonNeg && (end === undefined || endIsLitNonNeg)) {
        const sText = start.value === 0 ? '' : String(start.value);
        const eText = end === undefined ? '' : String((end as Extract<IRExpr, { kind: 'intLit' }>).value);
        return { code: `${tgtCode}[${sText}:${eText}]`, goType: resType };
    }
    // Safe JS-semantics slice helper via hoisted bounds
    const sVar = ctx.nextTmp('sliceStart');
    const lVar = ctx.nextTmp('sliceLen');
    ctx.hoist(`${lVar} := int64(len(${tgtCode}))`);
    if (startIsNegLit) {
        const n = (start.left as Extract<IRExpr, { kind: 'intLit' }>).value;
        ctx.hoist(`${sVar} := ${lVar} - ${n}`);
    } else {
        const sCode = emitIntVal(ctx, start);
        ctx.hoist(`${sVar} := ${sCode}`);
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
        return { code: `${tgtCode}[${sVar}:]`, goType: resType };
    }
    const eVar = ctx.nextTmp('sliceEnd');
    if (endIsNegLit) {
        const n = (end.left as Extract<IRExpr, { kind: 'intLit' }>).value;
        ctx.hoist(`${eVar} := ${lVar} - ${n}`);
    } else {
        const eCode = emitIntVal(ctx, end);
        ctx.hoist(`${eVar} := ${eCode}`);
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
    return { code: `${tgtCode}[${sVar}:${eVar}]`, goType: resType };
}

function emitDictGet(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictGet' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    // 1. this.<syncMap>[key]
    const syncInfo = isSyncMapProp(expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = emitStringVal(ctx, expr.key);
        if (syncInfo.isTyped) {
            return { code: `this.${field}.Get(${keyCode})`, goType: ctx.q(syncInfo.valueGoType) };
        }
        return { code: `${p}SafeMapGet(this.${field}, ${keyCode})`, goType: 'any' };
    }
    // 2. client.subscriptions[key] / client.futures[key]
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        const ownerU = stripPkgPrefix(owner.goType);
        if (ownerU === 'ClientInterface' && expr.target.prop === 'subscriptions') {
            const k = emitExpr(ctx, expr.key);
            return { code: `${owner.code}.SubscriptionGet(${k.code})`, goType: 'any' };
        }
        if (ownerU === 'ClientInterface' && expr.target.prop === 'futures') {
            const k = emitExpr(ctx, expr.key);
            return { code: `${owner.code}.FutureGet(${k.code})`, goType: 'any' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        return { code: `${p}SafeMapGet(${tgt.code}, ${keyCode})`, goType: 'any' };
    }
    if (tgt.goType.startsWith('map[string]')) {
        const valType = tgt.goType.slice('map[string]'.length);
        return { code: `${tgt.code}[${keyCode}]`, goType: valType };
    }
    if (tgt.goType === 'any') {
        const tmp = ctx.nextTmp('m');
        ctx.hoist(`${tmp}, _ := ${tgt.code}.(map[string]any)`);
        return { code: `${tmp}[${keyCode}]`, goType: 'any' };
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
        return { code: `${tgt.code}.GetValue(${keyCode}, nil)`, goType: 'any' };
    }
    for (const conv of Object.values(GO_STRUCT_CONVS)) {
        if (conv.goType === tgtU && conv.toMap) {
            return { code: `${p}${conv.toMap}(${tgt.code})[${keyCode}]`, goType: 'any' };
        }
    }
    return { code: `${tgt.code}[${keyCode}]`, goType: 'any' };
}

function emitDictSet(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictSet' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    // 1. this.<syncMap>[key] = val
    const syncInfo = isSyncMapProp(expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = emitStringVal(ctx, expr.key);
        const val = emitExpr(ctx, expr.value);
        if (syncInfo.isTyped) {
            const dstType = ctx.q(syncInfo.valueGoType);
            const coerced = coerceGoExpr(ctx, val.code, val.goType, dstType);
            return { code: `this.${field}.Store(${keyCode}, ${coerced})`, goType: '' };
        }
        return { code: `${p}SafeMapStore(this.${field}, ${keyCode}, ${val.code})`, goType: '' };
    }
    // 2. client.subscriptions[key] = val
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && expr.target.prop === 'subscriptions') {
            const k = emitExpr(ctx, expr.key);
            const v = emitExpr(ctx, expr.value);
            return { code: `${owner.code}.SubscriptionSet(${k.code}, ${v.code})`, goType: '' };
        }
    }
    // 3. Nested write on this.ohlcvs[symbol][timeframe] = val -> copy-on-write Store on SyncMap
    if (expr.target.kind === 'dictGet') {
        const parentSync = isSyncMapProp(expr.target.target);
        if (parentSync && parentSync.isTyped && parentSync.prop === 'ohlcvs') {
            const symKey = emitStringVal(ctx, expr.target.key);
            const tfKey = emitStringVal(ctx, expr.key);
            const val = emitExpr(ctx, expr.value);
            const tmp = ctx.nextTmp('ohlcvMap');
            ctx.hoist(`${tmp} := this.Ohlcvs.Get(${symKey})`);
            ctx.hoist(`if ${tmp} == nil {`);
            ctx.hoist(`\t${tmp} = map[string]any{}`);
            ctx.hoist(`}`);
            ctx.hoist(`${tmp}[${tfKey}] = ${val.code}`);
            return { code: `this.Ohlcvs.Store(${symKey}, ${tmp})`, goType: '' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    const val = emitExpr(ctx, expr.value);
    if (tgt.goType === '*sync.Map') {
        return { code: `${p}SafeMapStore(${tgt.code}, ${keyCode}, ${val.code})`, goType: '' };
    }
    if (stripPkgPrefix(tgt.goType) === 'OrderBookInterface' && expr.key.kind === 'strLit') {
        const k = expr.key.value;
        if (k === 'nonce') return { code: `${tgt.code}.SetNonce(${coerceGoExpr(ctx, val.code, val.goType, '*int64')})`, goType: '' };
        if (k === 'timestamp') return { code: `${tgt.code}.SetTimestamp(${coerceGoExpr(ctx, val.code, val.goType, '*int64')})`, goType: '' };
        if (k === 'datetime') return { code: `${tgt.code}.SetDatetime(${coerceGoExpr(ctx, val.code, val.goType, '*string')})`, goType: '' };
        if (k === 'symbol') return { code: `${tgt.code}.SetSymbol(${coerceGoExpr(ctx, val.code, val.goType, '*string')})`, goType: '' };
    }
    if (tgt.goType.startsWith('map[string]')) {
        const valType = tgt.goType.slice('map[string]'.length);
        const coerced = coerceGoExpr(ctx, val.code, val.goType, valType);
        return { code: `${tgt.code}[${keyCode}] = ${coerced}`, goType: valType };
    }
    const tmp = ctx.nextTmp('m');
    ctx.hoist(`${tmp}, _ := ${tgt.code}.(map[string]any)`);
    return { code: `${tmp}[${keyCode}] = ${val.code}`, goType: 'any' };
}

function emitDictHasKey(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'dictHasKey' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    const syncInfo = isSyncMapProp(expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = emitStringVal(ctx, expr.key);
        if (syncInfo.isTyped) {
            const tmp = ctx.nextTmp('ok');
            ctx.hoist(`_, ${tmp} := this.${field}.Load(${keyCode})`);
            return { code: tmp, goType: 'bool' };
        }
        const tmp = ctx.nextTmp('ok');
        ctx.hoist(`_, ${tmp} := ${p}SafeMapLoad(this.${field}, ${keyCode})`);
        return { code: tmp, goType: 'bool' };
    }
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && expr.target.prop === 'subscriptions') {
            const k = emitExpr(ctx, expr.key);
            return { code: `${owner.code}.SubscriptionHas(${k.code})`, goType: 'bool' };
        }
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && expr.target.prop === 'futures') {
            const k = emitExpr(ctx, expr.key);
            return { code: `${owner.code}.FutureHas(${k.code})`, goType: 'bool' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        const tmp = ctx.nextTmp('ok');
        ctx.hoist(`_, ${tmp} := ${p}SafeMapLoad(${tgt.code}, ${keyCode})`);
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
    if (target.kind === 'propGet') {
        const owner = emitExpr(ctx, target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && target.prop === 'subscriptions') {
            return mode === 'keys'
                ? { code: `${owner.code}.SubscriptionKeys()`, goType: '[]string' }
                : { code: `${owner.code}.SubscriptionValues()`, goType: '[]any' };
        }
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && target.prop === 'futures' && mode === 'keys') {
            return { code: `${owner.code}.FutureKeys()`, goType: '[]string' };
        }
    }
    const syncInfo = isSyncMapProp(target);
    let mapCode: string;
    let valType = 'any';
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        if (syncInfo.isTyped) {
            mapCode = `this.${field}.ToMap()`;
            valType = ctx.q(syncInfo.valueGoType);
        } else {
            mapCode = `${p}SafeMapToMap(this.${field})`;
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
    const p = ctx.pkgPrefix;
    const syncInfo = isSyncMapProp(expr.target);
    if (syncInfo) {
        const field = capitalize(syncInfo.prop);
        const keyCode = emitStringVal(ctx, expr.key);
        if (syncInfo.isTyped) {
            return { code: `this.${field}.Delete(${keyCode})`, goType: '' };
        }
        return { code: `${p}SafeMapDelete(this.${field}, ${keyCode})`, goType: '' };
    }
    if (expr.target.kind === 'propGet') {
        const owner = emitExpr(ctx, expr.target.target);
        if (stripPkgPrefix(owner.goType) === 'ClientInterface' && expr.target.prop === 'subscriptions') {
            const k = emitExpr(ctx, expr.key);
            return { code: `${owner.code}.SubscriptionDel(${k.code})`, goType: '' };
        }
    }
    const tgt = ctx.withExprDepth(1, () => emitExpr(ctx, expr.target));
    const keyCode = ctx.withExprDepth(ctx.exprDepth + 1, () => emitStringVal(ctx, expr.key));
    if (tgt.goType === '*sync.Map') {
        return { code: `${p}SafeMapDelete(${tgt.code}, ${keyCode})`, goType: '' };
    }
    return { code: `delete(${tgt.code}, ${keyCode})`, goType: '' };
}

// ---------------------------------------------------------------------------
// Expression Helpers: Math, TypeCheck, Compare, Arith, Logical, Ternary, PromiseAll
// ---------------------------------------------------------------------------

function emitPromiseAll(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'promiseAll' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    // Promise.all([p1, p2, ...]) -> PromiseAllTyped[map[string]any, EndpointResult[map[string]any]](p1, p2)
    // or general PromiseAll if element types differ.
    if (expr.arg.kind === 'arrayLit') {
        const items = expr.arg.elements.map((el) => emitExpr(ctx, el.expr));
        const firstType = items[0]?.goType ?? '';
        const epMatch = firstType.match(/^<-chan (?:ccxt\.)?EndpointResult\[(.+)\]$/);
        if (epMatch && items.every((it) => it.goType === firstType)) {
            const innerT = epMatch[1];
            return {
                code: `${p}PromiseAllTyped[${innerT}, ${p}EndpointResult[${innerT}]](${items.map((it) => it.code).join(', ')})`,
                goType: `<-chan ${p}AsyncResult[[]${innerT}]`,
            };
        }
        const arMatch = firstType.match(/^<-chan (?:ccxt\.)?AsyncResult\[(.+)\]$/);
        if (arMatch && items.every((it) => it.goType === firstType)) {
            const innerT = arMatch[1];
            return {
                code: `${p}PromiseAllTyped[${innerT}, ${p}AsyncResult[${innerT}]](${items.map((it) => it.code).join(', ')})`,
                goType: `<-chan ${p}AsyncResult[[]${innerT}]`,
            };
        }
        return {
            code: `${p}PromiseAll([]any{${items.map((it) => it.code).join(', ')}})`,
            goType: `<-chan ${p}AsyncResult[[]any]`,
        };
    }
    const argRes = emitExpr(ctx, expr.arg);
    return {
        code: `${p}PromiseAll(${argRes.code})`,
        goType: `<-chan ${p}AsyncResult[[]any]`,
    };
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
    const isFloat = l.goType === 'float64' || l.goType === '*float64' || r.goType === 'float64' || r.goType === '*float64';
    const fn = expr.op === 'min' ? 'min' : 'max';
    if (isFloat) {
        const lc = coerceGoExpr(ctx, l.code, l.goType, 'float64');
        const rc = coerceGoExpr(ctx, r.code, r.goType, 'float64');
        return { code: `${fn}(${lc}, ${rc})`, goType: 'float64' };
    }
    const lc = coerceGoExpr(ctx, l.code, l.goType, 'int64');
    const rc = coerceGoExpr(ctx, r.code, r.goType, 'int64');
    return { code: `${fn}(${lc}, ${rc})`, goType: 'int64' };
}

function emitTypeCheck(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'typeCheck' }>): GoExprResult {
    const t = emitExpr(ctx, expr.target);
    const neg = expr.negated ? '!' : '';
    switch (expr.check) {
    case 'isNull': {
        const syncInfo = isSyncMapProp(expr.target);
        if (syncInfo) {
            const field = capitalize(syncInfo.prop);
            const isNil = syncInfo.isTyped ? `this.${field}.IsNil()` : `${ctx.pkgPrefix}SafeMapIsNil(this.${field})`;
            return { code: neg ? `!${isNil}` : isNil, goType: 'bool' };
        }
        if (!isGoNillableType(t.goType)) {
            return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        }
        return { code: expr.negated ? `${t.code} != nil` : `${t.code} == nil`, goType: 'bool' };
    }
    case 'isArray': {
        if (t.goType.startsWith('[]')) {
            return { code: expr.negated ? 'false' : 'true', goType: 'bool' };
        }
        if (t.goType !== 'any') {
            return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        }
        const tmp = ctx.nextTmp('isArr');
        ctx.hoist(`_, ${tmp} := (${t.code}).([]any)`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    case 'isString': {
        if (t.goType === 'string') return { code: expr.negated ? 'false' : 'true', goType: 'bool' };
        if (t.goType === '*string') return { code: expr.negated ? `${t.code} == nil` : `${t.code} != nil`, goType: 'bool' };
        if (t.goType !== 'any') return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        const tmp = ctx.nextTmp('isStr');
        ctx.hoist(`var ${tmp} bool`);
        ctx.hoist(`switch v := (${t.code}).(type) {`);
        ctx.hoist(`case string:`);
        ctx.hoist(`\t${tmp} = true`);
        ctx.hoist(`case *string:`);
        ctx.hoist(`\t${tmp} = v != nil`);
        ctx.hoist(`}`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    case 'isNumber': {
        if (t.goType === 'int64' || t.goType === 'float64' || t.goType === 'int') return { code: expr.negated ? 'false' : 'true', goType: 'bool' };
        if (t.goType === '*int64' || t.goType === '*float64') return { code: expr.negated ? `${t.code} == nil` : `${t.code} != nil`, goType: 'bool' };
        if (t.goType !== 'any') return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        const tmp = ctx.nextTmp('isNum');
        ctx.hoist(`var ${tmp} bool`);
        ctx.hoist(`switch v := (${t.code}).(type) {`);
        ctx.hoist(`case int, int64, float64:`);
        ctx.hoist(`\t${tmp} = true`);
        ctx.hoist(`case *int64:`);
        ctx.hoist(`\t${tmp} = v != nil`);
        ctx.hoist(`case *float64:`);
        ctx.hoist(`\t${tmp} = v != nil`);
        ctx.hoist(`}`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    case 'isBool': {
        if (t.goType === 'bool') return { code: expr.negated ? 'false' : 'true', goType: 'bool' };
        if (t.goType === '*bool') return { code: expr.negated ? `${t.code} == nil` : `${t.code} != nil`, goType: 'bool' };
        if (t.goType !== 'any') return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        const tmp = ctx.nextTmp('isBool');
        ctx.hoist(`var ${tmp} bool`);
        ctx.hoist(`switch v := (${t.code}).(type) {`);
        ctx.hoist(`case bool:`);
        ctx.hoist(`\t${tmp} = true`);
        ctx.hoist(`case *bool:`);
        ctx.hoist(`\t${tmp} = v != nil`);
        ctx.hoist(`}`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    case 'isDict': {
        if (t.goType.startsWith('map[')) return { code: expr.negated ? `${t.code} == nil` : `${t.code} != nil`, goType: 'bool' };
        if (t.goType !== 'any') return { code: expr.negated ? 'true' : 'false', goType: 'bool' };
        const tmp = ctx.nextTmp('isMap');
        ctx.hoist(`_, ${tmp} := (${t.code}).(map[string]any)`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    case 'instanceOf': {
        const cls = expr.className ?? 'any';
        const p = ctx.pkgPrefix;
        if (CCXT_ERROR_NAMES.has(cls) || cls.endsWith('Error')) {
            const errTmp = ctx.nextTmp('errVal');
            ctx.hoist(`${errTmp}, _ := (${t.code}).(*${p}Error)`);
            const check = `${errTmp} != nil && ${p}${cls}Family[${errTmp}.Type]`;
            return { code: expr.negated ? `!(${check})` : `(${check})`, goType: 'bool' };
        }
        const goCls = ctx.irTypeToGo({ kind: 'class', name: cls });
        const tmp = ctx.nextTmp('isInst');
        ctx.hoist(`_, ${tmp} := (${t.code}).(${goCls})`);
        return { code: `${neg}${tmp}`, goType: 'bool' };
    }
    default:
        return assertNever(expr.check, 'emitTypeCheck');
    }
}

function emitCompare(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'compare' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    // Handle null/undefined comparisons first (including SyncMap fields)
    if (expr.op === 'eq' || expr.op === 'neq') {
        if (expr.right.kind === 'nullLit' || expr.left.kind === 'nullLit') {
            const other = expr.right.kind === 'nullLit' ? expr.left : expr.right;
            const syncInfo = isSyncMapProp(other);
            if (syncInfo) {
                const field = capitalize(syncInfo.prop);
                const isNil = syncInfo.isTyped ? `this.${field}.IsNil()` : `${p}SafeMapIsNil(this.${field})`;
                return { code: expr.op === 'eq' ? isNil : `!${isNil}`, goType: 'bool' };
            }
            const o = emitExpr(ctx, other);
            if (o.goType === '*sync.Map') {
                const isNil = `${p}SafeMapIsNil(${o.code})`;
                return { code: expr.op === 'eq' ? isNil : `!${isNil}`, goType: 'bool' };
            }
            if (!isGoNillableType(o.goType)) {
                return { code: expr.op === 'eq' ? 'false' : 'true', goType: 'bool' };
            }
            return { code: `${o.code} ${expr.op === 'eq' ? '==' : '!='} nil`, goType: 'bool' };
        }
    }

    const l = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.left));
    const r = ctx.withExprDepth(ctx.exprDepth + 1, () => emitExpr(ctx, expr.right));

    if (expr.op === 'eq' || expr.op === 'neq') {
        const isEq = expr.op === 'eq';
        // Pointer vs Value scalar comparison
        if (isGoScalarPointer(l.goType) && !isGoScalarPointer(r.goType) && r.goType !== 'any') {
            const targetScalar = l.goType.slice(1);
            const rVal = coerceGoExpr(ctx, r.code, r.goType, targetScalar);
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
        return { code: `${l.code} ${isEq ? '==' : '!='} ${r.code}`, goType: 'bool' };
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

function emitArith(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'arith' }>): GoExprResult {
    if (expr.op === 'neg' || expr.op === 'pos' || expr.op === 'bitNot') {
        const l = emitExpr(ctx, expr.left);
        const scalarType = isGoScalarPointer(l.goType) ? l.goType.slice(1) : (l.goType === 'any' ? 'int64' : l.goType);
        const lv = coerceGoExpr(ctx, l.code, l.goType, scalarType);
        if (expr.op === 'neg') return { code: `-${wrapIfComplex(lv)}`, goType: scalarType };
        if (expr.op === 'pos') return { code: lv, goType: scalarType };
        const iv = coerceGoExpr(ctx, l.code, l.goType, 'int64');
        return { code: `^${wrapIfComplex(iv)}`, goType: 'int64' };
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
        const lv = ctx.withExprDepth(sameLeft ? ctx.exprDepth : ctx.exprDepth + 1, () => emitFloatVal(ctx, expr.left));
        const rv = ctx.withExprDepth(ctx.exprDepth + 1, () => emitFloatVal(ctx, rightExpr));
        return { code: formatGoBinOp(ctx, '/', 5, lv, rv), goType: 'float64' };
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
    const isFloat = l.goType === 'float64' || l.goType === '*float64' || r.goType === 'float64' || r.goType === '*float64';
    if (expr.op === 'mod') {
        if (isFloat) {
            ctx.imports.useStd('math');
            return { code: `math.Mod(${coerceGoExpr(ctx, l.code, l.goType, 'float64')}, ${coerceGoExpr(ctx, r.code, r.goType, 'float64')})`, goType: 'float64' };
        }
        return { code: formatGoBinOp(ctx, '%', 5, coerceGoExpr(ctx, l.code, l.goType, 'int64'), coerceGoExpr(ctx, r.code, r.goType, 'int64')), goType: 'int64' };
    }
    const numType = isFloat ? 'float64' : 'int64';
    const opStr = expr.op === 'sub' ? '-' : '*';
    return {
        code: formatGoBinOp(ctx, opStr, opPrec, coerceGoExpr(ctx, l.code, l.goType, numType), coerceGoExpr(ctx, r.code, r.goType, numType)),
        goType: numType,
    };
}

function emitLogical(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'logical' }>): GoExprResult {
    if (expr.op === 'not') {
        const cond = emitBoolCond(ctx, expr.left);
        return { code: `!(${stripOuterParens(cond)})`, goType: 'bool' };
    }
    const leftCond = emitBoolCond(ctx, expr.left);
    const saved = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const rightCond = emitBoolCond(ctx, expr.right!);
    const rightHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    if (rightHoisted.length === 0) {
        const lNorm = stripOuterParens(leftCond);
        const rNorm = stripOuterParens(rightCond);
        if (lNorm === rNorm && !lNorm.includes('(') && !lNorm.includes('<-')) {
            return { code: lNorm, goType: 'bool' };
        }
        const op = expr.op === 'and' ? '&&' : '||';
        return { code: `(${lNorm}) ${op} (${rNorm})`, goType: 'bool' };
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

function emitTernary(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'ternary' }>): GoExprResult {
    const cond = emitBoolCond(ctx, expr.cond);
    const saved = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const thenRes = emitExpr(ctx, expr.thenExpr);
    const thenHoisted = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const elseRes = emitExpr(ctx, expr.elseExpr);
    const elseHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    // Determine unified Go result type
    let resType = ctx.irTypeToGo(expr.type, { structAsMap: true });
    if (!resType || resType === 'any') {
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
    // Coerce each branch inside its own hoisted block
    ctx.pendingStmts = [];
    const thenCode = coerceGoExpr(ctx, thenRes.code, thenRes.goType, resType);
    const thenCoerceHoisted = ctx.pendingStmts;
    ctx.pendingStmts = [];
    const elseCode = coerceGoExpr(ctx, elseRes.code, elseRes.goType, resType);
    const elseCoerceHoisted = ctx.pendingStmts;
    ctx.pendingStmts = saved;

    const tmp = ctx.nextTmp('tern');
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
    return { code: tmp, goType: resType };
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
    'stringEq', 'stringGt', 'stringGe', 'stringLt', 'stringLe',
]);

function emitMethodCall(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'methodCall' }>): GoExprResult {
    const p = ctx.pkgPrefix;

    // 1. this.<method>(...)
    if (expr.receiver.kind === 'thisRef') {
        const mName = expr.method;

        // 1a-0. Standalone package crypto functions (lowered as this.<fn> or funcCall)
        if (mName === 'ecdsa' || mName === 'jwt' || mName === 'rsa' || mName === 'eddsa' || mName === 'crc32') {
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
            const retT = BASE_METHOD_GO_RET[mName] ?? ctx.irTypeToGo(expr.type, { structAsMap: true });
            return { code: `${p}${capitalize(mName)}(${args.join(', ')})`, goType: ctx.q(retT) };
        }
        // 1a-1. this.hash(message, algo, digest?) -> HashString / HashBinary / Hash
        if (mName === 'hash') {
            const rArgs = ctx.withExprDepth(ctx.exprDepth + 1, () => expr.args.map((a) => emitExpr(ctx, a)));
            const digestArg = expr.args[2];
            const msgCode = rArgs[0]?.code ?? 'nil';
            const algoCode = rArgs[1] ? coerceGoExpr(ctx, rArgs[1].code, rArgs[1].goType, 'func() string') : `${p}Sha256`;
            if (digestArg && digestArg.kind === 'strLit') {
                if (digestArg.value === 'binary') {
                    return { code: `this.HashBinary(${msgCode}, ${algoCode})`, goType: '[]byte' };
                }
                return { code: `this.HashString(${msgCode}, ${algoCode}, ${escapeGoString(digestArg.value)})`, goType: 'string' };
            }
            const rest = rArgs.slice(2).map((r) => r.code);
            return { code: `this.Hash(${[msgCode, algoCode, ...rest].join(', ')})`, goType: 'any' };
        }
        // 1a-2. this.watch / this.watchMultiple (no Async suffix on BaseExchange)
        if (mName === 'watch' || mName === 'watchMultiple') {
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
            return {
                code: `this.${capitalize(mName)}(${args.join(', ')})`,
                goType: `<-chan ${p}AsyncResult[any]`,
            };
        }

        // 1a. Implicit API endpoint call
        if (expr.isImplicitApi) {
            const goName = capitalize(mName);
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
            const innerRaw = expr.type.kind === 'promise' ? expr.type.inner : expr.type;
            const innerGo = innerRaw.kind === 'array' ? '[]any' : 'map[string]any';
            return {
                code: `this.${goName}(${args.join(', ')})`,
                goType: `<-chan ${p}EndpointResult[${innerGo}]`,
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

        // 1d. Tuple-returning BaseExchange helpers
        if (Object.prototype.hasOwnProperty.call(BASE_TUPLE_METHODS, mName)) {
            const tupleTypes = BASE_TUPLE_METHODS[mName].map((t) => ctx.q(t));
            const args = emitBaseCallArgs(ctx, mName, expr.args);
            return {
                code: `this.${capitalize(mName)}(${args.join(', ')})`,
                goType: `tuple:${tupleTypes.join(',')}`,
            };
        }

        // 1e. Inherited exchange method (e.g. Pro calling REST parent method with known calleeSig)
        if (expr.calleeSig && expr.calleeSig.declaringClass && expr.calleeSig.declaringClass !== 'BaseExchange' && expr.calleeSig.declaringClass !== 'Exchange' && !Object.prototype.hasOwnProperty.call(BASE_METHOD_GO_RET, mName)) {
            const cs = expr.calleeSig;
            const isAsync = cs.isAsync || expr.type.kind === 'promise';
            const firstOptIdx = cs.params.findIndex((cp) => cp.isOptional || cp.hasDefault);
            const reqCount = firstOptIdx === -1 ? cs.params.length : firstOptIdx;
            const callArgs: string[] = [];
            const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
            ctx.withExprDepth(argDepth, () => {
                for (let i = 0; i < expr.args.length; i++) {
                    const r = emitExpr(ctx, expr.args[i]);
                    if (i < reqCount) {
                        const dstT = ctx.irTypeToGo(cs.params[i].type, { structAsMap: true });
                        callArgs.push(coerceGoExpr(ctx, r.code, r.goType, dstT));
                    } else {
                        callArgs.push(r.code);
                    }
                }
            });
            const goMethod = isAsync ? `${capitalize(mName)}Async` : capitalize(mName);
            const callCode = `this.${goMethod}(${callArgs.join(', ')})`;
            const rawRet = isAsync && expr.type.kind === 'promise' ? expr.type.inner : expr.type;
            const retGo = Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, mName)
                ? ctx.q(GO_METHOD_RETURN_OVERRIDES[mName])
                : ctx.irTypeToGo(rawRet, { structAsMap: !isAsync });
            if (isAsync) {
                return { code: callCode, goType: `<-chan ${p}AsyncResult[${retGo || 'any'}]` };
            }
            return { code: callCode, goType: retGo };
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
        const args = emitBaseCallArgs(ctx, mName, expr.args);
        const callCode = `this.${goMethod}(${args.join(', ')})`;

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

    if (recvU === 'ClientInterface') {
        if (mName === 'resolve') {
            const resolvedArgs = args.map((a) => (a.goType === '*sync.Map' ? `${p}SafeMapToMap(${a.code})` : a.code));
            return { code: `${recv.code}.Resolve(${resolvedArgs.join(', ')})`, goType: 'any' };
        }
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

    if (recvU === 'IOrderBookSide') {
        if (mName === 'store') {
            return { code: `${recv.code}.Store(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        if (mName === 'storeArray') {
            return { code: `${recv.code}.StoreArray(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        return { code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
    }

    if (recvU === 'WsArrayCache' || recvU === 'ArrayCacheInterface') {
        if (mName === 'append') {
            return { code: `${recv.code}.Append(${args.map((a) => a.code).join(', ')})`, goType: '' };
        }
        if (mName === 'getLimit') {
            const a0 = args[0]?.code ?? 'nil';
            const a1 = args[1] ? coerceGoExpr(ctx, args[1].code, args[1].goType, '*int64') : 'nil';
            return { code: `${recv.code}.GetLimit(${a0}, ${a1})`, goType: '*int64' };
        }
        return { code: `${recv.code}.${capitalize(mName)}(${args.map((a) => a.code).join(', ')})`, goType: ctx.irTypeToGo(expr.type, { structAsMap: true }) };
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
    const emittedCount = sig.isConcreteParams ? sig.params.length : args.length;
    const argDepth = emittedCount > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    return ctx.withExprDepth(argDepth, () => {
        if (sig.isConcreteParams) {
            for (let i = 0; i < sig.params.length; i++) {
                const pPlan = sig.params[i];
                if (i < args.length) {
                    const r = emitExpr(ctx, args[i]);
                    out.push(coerceGoExpr(ctx, r.code, r.goType, pPlan.goType));
                } else {
                    out.push(pPlan.goType === 'map[string]any' ? 'map[string]any{}' : goZeroValue(pPlan.goType));
                }
            }
            return out;
        }
        for (let i = 0; i < args.length; i++) {
            const r = emitExpr(ctx, args[i]);
            if (i < sig.requiredCount) {
                out.push(coerceGoExpr(ctx, r.code, r.goType, sig.params[i].goType));
            } else {
                out.push(r.code);
            }
        }
        return out;
    });
}

function unwrapStructOrSliceForAny(ctx: GoEmitCtx, r: GoExprResult): string {
    const u = stripPkgPrefix(r.goType);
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

function emitBaseCallArgs(ctx: GoEmitCtx, mName: string, args: IRExpr[]): string[] {
    const p = ctx.pkgPrefix;
    // Handle this.exceptions['exact'] / this.exceptions['broad'] for Throw*MatchedException
    if (mName === 'throwExactlyMatchedException' || mName === 'throwBroadlyMatchedException') {
        const a0 = args[0];
        let mapArg: string;
        if (a0 && a0.kind === 'dictGet' && a0.target.kind === 'propGet' && a0.target.target.kind === 'thisRef' && a0.target.prop === 'exceptions' && a0.key.kind === 'strLit') {
            if (a0.key.value === 'exact') mapArg = 'this.ExceptionsExact';
            else if (a0.key.value === 'broad') mapArg = 'this.ExceptionsBroad';
            else mapArg = emitExpr(ctx, a0).code;
        } else if (a0 && a0.kind === 'dictGet' && a0.target.kind === 'dictGet' && a0.target.target.kind === 'propGet' && a0.target.target.target.kind === 'thisRef' && a0.target.target.prop === 'exceptions' && a0.target.key.kind === 'strLit' && a0.target.key.value === 'ws' && a0.key.kind === 'strLit') {
            if (a0.key.value === 'exact') mapArg = 'this.ExceptionsWsExact';
            else if (a0.key.value === 'broad') mapArg = 'this.ExceptionsWsBroad';
            else mapArg = emitExpr(ctx, a0).code;
        } else {
            mapArg = a0 ? emitExpr(ctx, a0).code : 'nil';
        }
        const r1 = args[1] ? emitExpr(ctx, args[1]) : { code: 'nil', goType: '*string' };
        const r2 = args[2] ? emitExpr(ctx, args[2]) : { code: 'nil', goType: 'any' };
        return [mapArg, coerceGoExpr(ctx, r1.code, r1.goType, '*string'), r2.code];
    }

    const fixedMultiArgBase = (
        mName === 'parseOHLCVs' || mName === 'filterBySymbolSinceLimit' || mName === 'filterBySinceLimit'
        || mName === 'filterByValueSinceLimit' || mName === 'filterByLimit' || mName === 'filterByArray'
        || mName === 'filterByArrayPositions' || mName === 'filterByArrayADLRanks' || mName === 'filterByArrayTickers'
        || mName === 'filterBy' || mName === 'marketSymbols' || mName === 'checkRequiredArgument'
        || mName === 'cleanUnsubscription' || mName === 'loadMarkets' || mName === 'fetchPaginatedCallDynamic'
        || mName === 'handleOptionIntegerAndParams' || mName === 'handleOptionBoolAndParams' || mName === 'handleOptionStringAndParams'
        || mName === 'handleUntilOption' || mName === 'handleParamString' || mName === 'handleParamString2'
        || mName === 'handleParamInteger' || mName === 'handleParamInteger2' || mName === 'handleParamBool'
        || mName === 'handleSubTypeAndParams' || mName === 'handleMarginModeAndParams' || mName === 'handleDeltas'
    );
    const baseArgDepth = (args.length > 1 || fixedMultiArgBase) ? ctx.exprDepth + 1 : ctx.exprDepth;
    const res = ctx.withExprDepth(baseArgDepth, () => args.map((a) => emitExpr(ctx, a)));
    const argAt = (i: number, dstType: string, def: string): string => {
        if (i < res.length) {
            return coerceGoExpr(ctx, res[i].code, res[i].goType, dstType);
        }
        return def;
    };

    // Fixed-arity BaseExchange methods (exact Go signatures in exchange_generated.go / exchange_market_type.go / exchange_options.go)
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
    if (mName === 'filterBySymbolSinceLimit') {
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
    if (mName === 'filterByArray') {
        let objCode = res[0] ? res[0].code : 'nil';
        if (res[0] && stripPkgPrefix(res[0].goType) === 'map[string]Ticker') {
            objCode = `${p}TickerMapToMap(${objCode})`;
        }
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
    if (mName === 'handleOptionIntegerAndParams') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, 'string', '""'),
            argAt(2, 'string', '""'),
            argAt(3, 'int64', '0'),
        ];
    }
    if (mName === 'handleOptionBoolAndParams') {
        return [
            argAt(0, 'any', 'nil'),
            argAt(1, 'string', '""'),
            argAt(2, 'string', '""'),
            argAt(3, 'bool', 'false'),
        ];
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
        || mName === 'safeCurrencyCode' || mName === 'priceToPrecision' || mName === 'amountToPrecision' || mName === 'costToPrecision'
        || mName === 'currencyToPrecision' || mName === 'parsePrecision' || mName === 'findTimeframe' || mName === 'networkCodeToId') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '*string'), ...res.slice(1).map((r) => r.code)];
        }
    }
    if (mName === 'yyyymmdd' || mName === 'yymmdd') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '*int64'), ...res.slice(1).map((r) => r.code)];
        }
    }
    // []any first param methods
    if (mName === 'parseMarkets' || mName === 'parseADLRanks') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, '[]any'), ...res.slice(1).map((r) => r.code)];
        }
    }
    // map[string]any first param methods
    if (mName === 'safeBalance' || mName === 'parseBalance' || mName === 'safeCurrencyStructure' || mName === 'safeTicker' || mName === 'safeOrder' || mName === 'safeTrade' || mName === 'safePosition' || mName === 'safeLedgerEntry' || mName === 'omitDict'
        || mName === 'parseOrder' || mName === 'parseTicker' || mName === 'parseDepositAddress' || mName === 'parseTransaction' || mName === 'parseTransfer' || mName === 'parseAccount' || mName === 'parseLedgerEntry' || mName === 'parsePosition'
        || mName === 'parseBorrowInterest' || mName === 'parseIsolatedBorrowRate' || mName === 'parseADLRank' || mName === 'parseTradingViewOHLCV' || mName === 'parseLastPrice' || mName === 'parseFundingRate' || mName === 'parseLongShortRatio'
        || mName === 'parseIncome' || mName === 'parseGreeks' || mName === 'parseOption' || mName === 'parseMarginMode' || mName === 'parseLeverage' || mName === 'parseMarginModification') {
        if (res.length > 0) {
            return [coerceGoExpr(ctx, res[0].code, res[0].goType, 'map[string]any'), ...res.slice(1).map((r) => r.code)];
        }
    }
    // Safe*N methods expecting keys as []any (emit []any{...} directly for array literals to avoid panic on []string)
    if (mName === 'safeStringN' || mName === 'safeNumberN' || mName === 'safeValueN' || mName === 'safeListN' || mName === 'safeDictN' || mName === 'safeBoolN'
        || mName === 'safeIntegerN' || mName === 'safeFloatN' || mName === 'safeTimestampN' || mName === 'safeStringLowerN' || mName === 'safeStringUpperN' || mName === 'safeIntegerProductN' || mName === 'safeStringList') {
        const out: string[] = [];
        if (res.length > 0) out.push(unwrapStructOrSliceForAny(ctx, res[0]));
        if (args.length > 1 && args[1].kind === 'arrayLit' && !args[1].elements.some((el) => el.spread)) {
            const parts = args[1].elements.map((el) => emitExpr(ctx, el.expr).code);
            out.push(`[]any{${parts.join(', ')}}`);
        } else if (res.length > 1) {
            out.push(coerceGoExpr(ctx, res[1].code, res[1].goType, '[]any'));
        }
        for (let i = 2; i < res.length; i++) {
            if (mName === 'safeFloatN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'float64'));
            else if (mName === 'safeBoolN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'bool'));
            else if (mName === 'safeTimestampN' || (mName === 'safeIntegerProductN' && i >= 3)) out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'int64'));
            else if (mName === 'safeStringLowerN' || mName === 'safeStringUpperN') out.push(coerceGoExpr(ctx, res[i].code, res[i].goType, 'string'));
            else out.push(res[i].code);
        }
        return out;
    }
    // Safe* single/2-key methods and dynamic collection helpers: unwrap typed Go structs or struct slices
    if (mName.startsWith('safe') || mName === 'filterBy' || mName === 'filterByArray' || mName === 'filterByArrayPositions' || mName === 'sortBy' || mName === 'sortBy2' || mName === 'groupBy' || mName === 'indexBy' || mName === 'toArray') {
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
    const recv = ctx.isWs ? 'this.base' : 'this.Exchange';
    const isAsync = Boolean(expr.calleeSig?.isAsync) || expr.type.kind === 'promise';
    const goMethod = isAsync ? `${capitalize(expr.method)}Async` : capitalize(expr.method);
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
    const callCode = `${recv}.${goMethod}(${args.join(', ')})`;
    if (expr.method === 'describe') {
        return { code: callCode, goType: 'map[string]any' };
    }
    const rawRet = isAsync && expr.type.kind === 'promise' ? expr.type.inner : expr.type;
    const retGo = Object.prototype.hasOwnProperty.call(GO_METHOD_RETURN_OVERRIDES, expr.method)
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
        const callCode = `${p}Precise.${goMethod}(${args.map((a) => a.code).join(', ')})`;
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
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a).code));
    return {
        code: `${callee.code}(${args.join(', ')})`,
        goType: ctx.irTypeToGo(expr.type, { structAsMap: true }),
    };
}

function emitNewExpr(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'newExpr' }>): GoExprResult {
    const p = ctx.pkgPrefix;
    const argDepth = expr.args.length > 1 ? ctx.exprDepth + 1 : ctx.exprDepth;
    const args = ctx.withExprDepth(argDepth, () => expr.args.map((a) => emitExpr(ctx, a)));
    const cls = expr.className;
    if (CCXT_ERROR_NAMES.has(cls) || cls.endsWith('Error')) {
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
    if (cls === 'ArrayCacheBySymbolById') {
        const a = args.map((x) => x.code);
        return { code: `${p}NewArrayCacheBySymbolById(${a.join(', ')})`, goType: `${p}WsArrayCache` };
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

function emitAwaitExpr(ctx: GoEmitCtx, expr: Extract<IRExpr, { kind: 'awaitExpr' }>): GoExprResult {
    const ch = emitExpr(ctx, expr.expr);
    const rVar = ctx.nextAwaitVar();
    let valType = 'any';
    const m = ch.goType.match(/^<-chan (?:ccxt\.)?(?:AsyncResult|EndpointResult)\[(.+)\]$/);
    if (m) {
        valType = m[1];
    } else if (expr.type.kind !== 'any') {
        valType = ctx.irTypeToGo(expr.type, { structAsMap: false });
    }
    ctx.hoist(`${rVar} := <-${ch.code}`);
    ctx.hoist(`if ${rVar}.Err != nil {`);
    ctx.hoist(`\tpanic(${rVar}.Err)`);
    ctx.hoist(`}`);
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
    const prevIndent = ctx.currentIndent;
    ctx.currentIndent = indent;
    for (const stmt of stmts) {
        const lines = emitStmt(ctx, stmt, indent);
        for (const l of lines) {
            out.push(l);
        }
    }
    ctx.currentIndent = prevIndent;
    return out;
}

function emitStmt(ctx: GoEmitCtx, stmt: IRStmt, indent: string): string[] {
    const out: string[] = [];
    const lead = formatLeadingComments(stmt.comments);
    for (const c of lead) {
        out.push(`${indent}${c}`);
    }
    const trail = formatTrailingComment(stmt.comments);
    const trailSuffix = trail ? ` ${trail}` : '';

    switch (stmt.kind) {
    case 'commentStmt':
        return out;
    case 'varDecl': {
        const goName = safeGoName(stmt.name);
        let declType = ctx.irTypeToGo(stmt.varType, { structAsMap: true });
        if (!stmt.init) {
            if (!declType) declType = 'any';
            ctx.declareVar(stmt.name, declType);
            out.push(`${indent}var ${goName} ${declType}${trailSuffix}`);
            out.push(`${indent}_ = ${goName}`);
            return out;
        }
        // Optimize: `const x = cond ? a : b` doesn't need double temp if handled via emitExpr
        const initRes = emitExpr(ctx, stmt.init);
        out.push(...ctx.drainPending(indent));

        // Choose concrete Go local type based on initializer & IR varType
        let finalType = declType;
        if (stmt.init.kind === 'nullLit') {
            if (!finalType || !isGoNillableType(finalType)) {
                if (finalType === 'string') finalType = '*string';
                else if (finalType === 'int64') finalType = '*int64';
                else if (finalType === 'float64') finalType = '*float64';
                else if (finalType === 'bool') finalType = '*bool';
                else finalType = 'any';
            }
        } else if (!finalType || finalType === 'any') {
            finalType = initRes.goType || 'any';
        } else if (initRes.goType.startsWith('<-chan ')) {
            finalType = initRes.goType;
        } else if (stmt.varType.kind === 'dict' && initRes.goType.startsWith('map[string]')) {
            finalType = initRes.goType;
        } else if (stmt.varType.kind === 'array' && initRes.goType.startsWith('[]') && stmt.isConst && !stmt.isMutated) {
            finalType = initRes.goType;
        } else if (isGoScalarPointer(initRes.goType) && initRes.goType.slice(1) === finalType && stmt.isConst) {
            // Preserve pointer type when RHS is SafeString/SafeInteger/etc. unless explicitly non-null TS type with non-null default
            finalType = initRes.goType;
        } else if (stripPkgPrefix(initRes.goType) === 'WsArrayCache' || stripPkgPrefix(initRes.goType) === 'ArrayCacheInterface' || stripPkgPrefix(initRes.goType) === 'OrderBookInterface' || stripPkgPrefix(initRes.goType) === 'ClientInterface' || stripPkgPrefix(initRes.goType) === '*PreciseStruct') {
            finalType = initRes.goType;
        }
        // If initializing a WsArrayCache local from await this.watch(...), use ArrayCacheInterface + AsArrayCache
        if (stmt.init.kind === 'awaitExpr' && stripPkgPrefix(finalType) === 'WsArrayCache' && initRes.goType === 'any') {
            const p = ctx.pkgPrefix;
            finalType = `${p}ArrayCacheInterface`;
            ctx.declareVar(stmt.name, finalType);
            out.push(`${indent}var ${goName} ${finalType} = ${p}AsArrayCache(${initRes.code})${trailSuffix}`);
            out.push(`${indent}_ = ${goName}`);
            return out;
        }

        const coerced = coerceGoExpr(ctx, initRes.code, initRes.goType, finalType);
        out.push(...ctx.drainPending(indent));
        ctx.declareVar(stmt.name, finalType);
        if (finalType.startsWith('<-chan ') || finalType === '*sync.Map') {
            out.push(`${indent}${goName} := ${coerced}${trailSuffix}`);
        } else {
            out.push(`${indent}var ${goName} ${finalType} = ${coerced}${trailSuffix}`);
        }
        out.push(`${indent}_ = ${goName}`);
        return out;
    }
    case 'arrayDestructure': {
        const initRes = emitExpr(ctx, stmt.init);
        out.push(...ctx.drainPending(indent));

        // Multi-return Go tuple call (e.g. HandleMarketTypeAndParams, CreateOrderRequest, etc.)
        if (initRes.goType.startsWith('tuple:')) {
            const elemTypes = initRes.goType.slice('tuple:'.length).split(',');
            const allAlreadyDeclared = !stmt.isConst && stmt.targets.every((t) => !t || ctx.lookupVarType(t.name) !== undefined);
            if (allAlreadyDeclared) {
                const lhsNames: string[] = [];
                const postAssign: string[] = [];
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
                        const coerced = coerceGoExpr(ctx, tmp, elemType, existingType);
                        postAssign.push(...ctx.drainPending(indent));
                        postAssign.push(`${indent}${goName} = ${coerced}`);
                    }
                }
                for (let i = stmt.targets.length; i < elemTypes.length; i++) {
                    lhsNames.push('_');
                }
                const needsDecl = postAssign.length > 0;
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
                postDecl.push(`${indent}_ = ${goName}`);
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
        const tmpArr = isSimpleIdentOrField(initRes.code) ? initRes.code : (() => {
            const t = ctx.nextTmp('destr');
            out.push(`${indent}${t} := ${initRes.code}`);
            return t;
        })();
        const srcElemType = initRes.goType.startsWith('[]') ? initRes.goType.slice(2) : 'any';
        const allSliceAlreadyDeclared = !stmt.isConst && stmt.targets.every((t) => !t || ctx.lookupVarType(t.name) !== undefined);
        for (let i = 0; i < stmt.targets.length; i++) {
            const t = stmt.targets[i];
            if (!t) continue;
            const goName = safeGoName(t.name);
            if (allSliceAlreadyDeclared) {
                const existingType = ctx.lookupVarType(t.name)!;
                const valCode = coerceGoExpr(ctx, `${tmpArr}[${i}]`, srcElemType, existingType);
                out.push(...ctx.drainPending(indent));
                out.push(`${indent}${goName} = ${valCode}`);
            } else {
                let dstType = ctx.irTypeToGo(t.type, { structAsMap: true });
                if (!dstType || dstType === 'any') {
                    dstType = srcElemType;
                }
                const valCode = coerceGoExpr(ctx, `${tmpArr}[${i}]`, srcElemType, dstType);
                out.push(...ctx.drainPending(indent));
                ctx.declareVar(t.name, dstType);
                out.push(`${indent}var ${goName} ${dstType} = ${valCode}`);
                out.push(`${indent}_ = ${goName}`);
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
            out.push(`${indent}_ = ${goName}`);
        }
        return out;
    }
    case 'assign': {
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
        const rhs = emitExpr(ctx, stmt.value);
        const coerced = coerceGoExpr(ctx, rhs.code, rhs.goType, lhs.goType);
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}${lhs.code} = ${coerced}${trailSuffix}`);
        return out;
    }
    case 'compoundAssign': {
        const lhs = emitExpr(ctx, stmt.target);
        const rhs = emitExpr(ctx, stmt.value);
        out.push(...ctx.drainPending(indent));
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
        const tryFrame = ctx.tryReturnStack.length > 0 ? ctx.tryReturnStack[ctx.tryReturnStack.length - 1] : undefined;
        if (ctx.inAsyncBody) {
            const innerT = ctx.currentRetGoType || 'any';
            if (!stmt.value) {
                out.push(`${indent}ch <- ${p}AsyncResult[${innerT}]{Value: ${goZeroValue(innerT)}}`);
            } else {
                const val = emitExpr(ctx, stmt.value);
                const coerced = coerceGoExpr(ctx, val.code, val.goType, innerT);
                out.push(...ctx.drainPending(indent));
                out.push(`${indent}ch <- ${p}AsyncResult[${innerT}]{Value: ${coerced}}`);
            }
            if (tryFrame) {
                out.push(`${indent}${tryFrame.returnedVar} = true`);
                out.push(`${indent}return`);
            } else {
                out.push(`${indent}return nil`);
            }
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
        const val = emitExpr(ctx, stmt.value);
        const coerced = coerceGoExpr(ctx, val.code, val.goType, ctx.currentRetGoType);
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
        const cond = stripOuterParens(emitBoolCond(ctx, stmt.cond));
        out.push(...ctx.drainPending(indent));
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
        const startCode = emitIntVal(ctx, stmt.start);
        const endCode = emitIntVal(ctx, stmt.end);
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
                initPart = `${gn} := ${ir.code}`;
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
        out.push(`${indent}\t_ = ${goVar}`);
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
        out.push(`${indent}\t_ = ${goVar}`);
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
                out.push(`${indent}\t_ = ${gn}`);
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
            } else if (ctx.inAsyncBody) {
                out.push(`${indent}\treturn nil`);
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
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : 'nil';
        out.push(`${indent}var ${goName} []string = ${p}GetArgStringSlice(optionalArgs, ${idx}, ${def})`);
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
        const tmp = ctx.nextTmp('optBool');
        out.push(`${indent}${tmp}, _ := ${p}GetArg(optionalArgs, ${idx}, ${def}).(bool)`);
        out.push(`${indent}var ${goName} bool = ${tmp}`);
    } else if (goType === '*bool') {
        const def = defExprCode && defExprCode !== 'nil' ? defExprCode : 'nil';
        const tmp = ctx.nextTmp('optBool');
        out.push(`${indent}${tmp} := ${p}GetArg(optionalArgs, ${idx}, ${def})`);
        const coerced = coerceGoExpr(ctx, tmp, 'any', '*bool');
        out.push(...ctx.drainPending(indent));
        out.push(`${indent}var ${goName} *bool = ${coerced}`);
    } else {
        const def = defExprCode || 'nil';
        if (goType === 'any') {
            out.push(`${indent}var ${goName} any = ${p}GetArg(optionalArgs, ${idx}, ${def})`);
        } else {
            const tmp = ctx.nextTmp('optVal');
            out.push(`${indent}${tmp} := ${p}GetArg(optionalArgs, ${idx}, ${def})`);
            const coerced = coerceGoExpr(ctx, tmp, 'any', goType);
            out.push(...ctx.drainPending(indent));
            out.push(`${indent}var ${goName} ${goType} = ${coerced}`);
        }
    }
    out.push(`${indent}_ = ${goName}`);
    return out;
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
    const forwardArgs: string[] = [];
    for (let i = 0; i < sig.requiredCount; i++) {
        const prm = sig.params[i];
        sigParams.push(`${prm.goName} ${prm.goType}`);
        forwardArgs.push(prm.goName);
        ctx.declareVar(prm.tsName, prm.goType);
    }
    if (sig.hasOptionalArgs) {
        sigParams.push('optionalArgs ...any');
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
        const bodyParams = [`ch chan ${asyncChanType}`, ...sigParams].join(', ');
        out.push(`func (this *${ctx.className}) ${sig.bodyGoName}(${bodyParams}) any {`);
        out.push(`\tdefer close(ch)`);
        out.push(`\tdefer ${p}ReturnPanicError(ch)`);
    } else {
        const retPart = sig.retGoType ? ` ${sig.retGoType}` : '';
        out.push(`func (this *${ctx.className}) ${sig.goName}(${sigParams.join(', ')})${retPart} {`);
    }

    // Concrete-param nil guards (e.g. params == nil -> map[string]any{}, timeframe == nil -> default)
    if (sig.isConcreteParams) {
        for (const prm of sig.params) {
            if (prm.goType === 'map[string]any') {
                out.push(`\tif ${prm.goName} == nil {`);
                out.push(`\t\t${prm.goName} = map[string]any{}`);
                out.push(`\t}`);
            } else if (prm.goType === '*string' && prm.defaultExpr && prm.defaultExpr.kind === 'strLit') {
                const defTmp = ctx.nextTmp('def');
                out.push(`\tif ${prm.goName} == nil {`);
                out.push(`\t\t${defTmp} := ${escapeGoString(prm.defaultExpr.value)}`);
                out.push(`\t\t${prm.goName} = &${defTmp}`);
                out.push(`\t}`);
            }
        }
    }

    // Extract optionalArgs
    if (sig.hasOptionalArgs) {
        for (let i = sig.requiredCount; i < sig.params.length; i++) {
            const prm = sig.params[i];
            ctx.declareVar(prm.tsName, prm.goType);
            out.push(...emitOptionalArgExtract(ctx, prm, '\t'));
        }
    }

    // Emit body statements
    const bodyLines = emitStmtBlock(ctx, m.body, '\t');
    out.push(...bodyLines);

    // Ensure trailing return for async body or non-void sync method
    if (sig.isAsync && !endsWithReturnOrThrow(m.body)) {
        const innerT = sig.retGoType || 'any';
        out.push(`\tch <- ${p}AsyncResult[${innerT}]{Value: ${goZeroValue(innerT)}}`);
        out.push(`\treturn nil`);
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

    const wrapperParams = reqParams.map((rp) => `${rp.goName} ${rp.goType}`);
    const hasOptsStruct = optParams.length > 0 && !(optParams.length === 1 && optParams[0].tsName === 'params' && !hasNamedOptionsStruct(m.name));
    if (optParams.length > 0) {
        if (hasOptsStruct) {
            wrapperParams.push(`options ...${p}${capName}Options`);
        } else {
            wrapperParams.push('params ...any');
        }
    }

    out.push(`func (this *${ctx.className}) ${capName}(${wrapperParams.join(', ')}) (${syncRetType}, error) {`);
    const callArgs: string[] = reqParams.map((rp) => rp.goName);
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

    printModule(mod: IRModule, opts?: IRPrintOptions): string {
        const cls = mod.classes[0];
        if (!cls) {
            throw new Error(`GoPrinter: module ${mod.fileName} contains no class`);
        }
        const ctx = new GoEmitCtx(mod, cls);
        const pkgName = opts?.namespace ?? (mod.isWs ? 'ccxtpro' : 'ccxt');
        const includeHeader = opts?.includeHeader ?? true;

        // Render all methods first so GoImportTracker collects exact emission-driven imports
        const methodBlocks: string[] = [];
        for (const m of cls.methods) {
            methodBlocks.push(emitMethod(ctx, m).join('\n'));
        }

        // Render typed synchronous wrappers
        const wrapperBlocks: string[] = [];
        for (const m of cls.methods) {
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
        const lowerClass = lowerFirst(ctx.className);
        if (mod.isWs) {
            sections.push([
                `type ${ctx.className} struct {`,
                `\t*ccxt.${ctx.className}`,
                `\tbase *ccxt.${ctx.className}`,
                `}`,
            ].join('\n'));
            sections.push([
                `func new${ctx.className}() *${ctx.className} {`,
                `\tp := &${ctx.className}{}`,
                `\tbase := &ccxt.${ctx.className}{}`,
                `\tp.base = base`,
                `\tp.${ctx.className} = base`,
                `\treturn p`,
                `}`,
            ].join('\n'));
        } else {
            sections.push([
                `type ${ctx.className} struct {`,
                `\tExchange`,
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
        if (mod.isWs) {
            sections.push([
                `func (this *${ctx.className}) Init(userConfig map[string]any) {`,
                `\tthis.base.Init(this.DeepExtend(this.Describe(), userConfig))`,
                `\tthis.Itf = this`,
                `\tthis.Exchange.DerivedExchange = this`,
                `}`,
            ].join('\n'));
        } else {
            sections.push([
                `func (this *${ctx.className}) Init(userConfig map[string]any) {`,
                `\tthis.Exchange = Exchange{}`,
                `\tthis.Exchange.DerivedExchange = this`,
                `\tthis.Exchange.InitParent(userConfig, this.Describe(), this)`,
                `}`,
            ].join('\n'));
        }

        if (wrapperBlocks.length > 0) {
            sections.push('// typed methods');
            for (const wb of wrapperBlocks) {
                sections.push(wb);
            }
        }

        return sections.join('\n\n') + '\n';
    }
}

