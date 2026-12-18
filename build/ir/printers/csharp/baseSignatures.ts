import { unwrapNullable, type IRMethod, type IRParam } from '../../types.js';
import { csharpIdent, type CSharpCoreConfig, type MethodSignature } from '../csharp.js';

const DICT = 'Dictionary<string, object>';
const IDICT = 'IDictionary<string, object>';
const ILIST = 'IList<object>';
const OHLCV_MAP = 'Dictionary<string, Dictionary<string, List<ccxt.OHLCV>>>';

// Unified rows live in ccxt; runtime types and already-qualified snapshot types do not.
function qualifyCore(type: string): string {
    if (type === 'Dictionary<string, Dictionary<string, List<OHLCV>>>') return OHLCV_MAP;
    if (type.startsWith('List<')) return `List<${qualifyCore(type.slice(5, -1))}>`;
    if (type.includes('<') || type.includes('.') || type === 'Int64' || type[0] === type[0].toLowerCase()) return type;
    return `ccxt.${type}`;
}

function asyncCore(name: string, prediction: boolean, cores: CSharpCoreConfig): string | undefined {
    const snapshot = cores.snapshot[name];
    const type = (prediction ? snapshot?.predictionType : undefined) ?? snapshot?.type
        ?? (prediction ? cores.prediction[name] : undefined) ?? cores.base[name];
    return typeof type === 'string' && type ? qualifyCore(type) : undefined;
}

const genericFilters = new Set([
    'filterByLimit', 'filterBySinceLimit', 'filterByValueSinceLimit', 'filterBySymbolSinceLimit',
    'filterByCurrencySinceLimit', 'filterByOutcomeSinceLimit',
]);
const genericViews = new Set(['sortCursorPaginatedResult', 'removeRepeatedElementsFromArray']);
// These parsers inspect the shape of the first argument, not its element type.
// Typed List<T> and array inputs need the non-generic IList view inside the guard.
const polymorphicLists = new Set(['parseOrders', 'parseOHLCV', 'parseLeverageTiers', 'parseDepositWithdrawFees', 'parseAllGreeks']);

// Pagination dispatch adds delegates immediately after the source method name.
function endpoints(name: string): MethodSignature['resolvedParams'] {
    switch (name) {
        case 'fetchPaginatedCallDynamic':
        case 'fetchPaginatedCallIncremental':
            return [{ name: 'methodEndpoint', type: 'PagedEndpoint<T>' }];
        case 'safeDeterministicCall':
        case 'fetchPaginatedCallDeterministic':
            return [
                { name: 'methodEndpoint', type: 'PagedEndpoint<T>?' },
                { name: 'methodTimeframeEndpoint', type: 'TimeframeEndpoint<T>?' },
            ];
        case 'fetchPaginatedCallCursor':
            return [
                { name: 'pagedEp', type: 'PagedEndpoint<T>?' },
                { name: 'tfEp', type: 'TimeframeEndpoint<T>?' },
                { name: 'symEp', type: 'SymbolsEndpoint<T>?' },
                { name: 'symPagedEp', type: 'SymbolsPagedEndpoint<T>?' },
                { name: 'symObjEp', type: 'SymbolObjectEndpoint?' },
                { name: 'acctEp', type: 'AccountsEndpoint<T>?' },
            ];
        default: return [];
    }
}

// These virtual slots accept boxed keys or values even when the source declares a string.
const boxedStrings: Record<string, number[]> = {
    safeDict2: [2], safeList2: [2], urlEncoderForProxyUrl: [0], findMessageHashes: [1], featureValue: [0],
    featureValueByType: [0, 1], selectNetworkKeyFromNetworks: [0], handleParamBool: [1], handleParamBool2: [1, 2],
    fetchPartialBalance: [0], handleOptionAndParams: [2], handleOptionAndParams2: [1], handleOptionBoolAndParams2: [1],
    handleOptionIntegerAndParams2: [1], handleOption: [0], handleSubTypeAndParams: [0], handleMarginModeAndParams: [0, 2],
    createExpiredOptionMarket: [0], isLeveragedCurrency: [0], implodeHostname: [0], convertTypeToAccount: [0],
    checkRequiredMarginArgument: [2], handleMaxEntriesPerRequestAndParams: [0], fetchPaginatedCallDynamic: [0, 1],
    safeDeterministicCall: [0], fetchPaginatedCallDeterministic: [0, 1], fetchRestOrderBookSafe: [0],
    checkProxyUrlSettings: [0, 1], checkAddress: [0, 1, 2], networkCodeToId: [1], networkIdToCode: [0, 1],
    handleParamString: [2], getSymbolsForMarketType: [0, 1], safeCurrency: [0], handleOptionStringAndParams: [3],
    currencyToPrecision: [2], safeSymbol: [3], handleTriggerDirectionAndParams: [1], parseMarginModes: [2],
    parseLeverages: [2], parseConversions: [2, 3], parseMarginModifications: [2], borrowMargin: [2], waitForTransactionReceipt: [1],
};
const nullableStrings: Record<string, number[]> = {
    featuresMapper: [1], calculateFeeWithRate: [0, 1, 2], calculateFee: [0, 1, 2], repayIsolatedMargin: [0],
    borrowIsolatedMargin: [0], handleOptionAndParams2: [2, 3], handleOptionStringAndParams2: [1, 2],
    handleMarketTypeAndParams: [0], calculateRateLimiterCost: [2], setTakeProfitAndStopLossParams: [0],
    checkRequiredArgument: [0], createOHLCVObject: [0], handleUntilOption: [0], outcomeSearchQuery: [0],
    fetchOutcome: [0], padHexToEven: [0], rlpEncodeBytes: [0], signEvmTransaction: [1], repayMargin: [2],
    cancelAllSpotOrders: [0], cancelAllContractOrders: [0], fetchMyLiquidations: [0], fetchFundingHistory: [0],
};

function stringParam(m: IRMethod, p: IRParam, i: number): string {
    const { name } = m;
    if (Object.hasOwn(boxedStrings, name) && boxedStrings[name].includes(i)) return 'object';
    if (Object.hasOwn(nullableStrings, name) && nullableStrings[name].includes(i)) return 'string?';
    if (name.startsWith('unWatch') && p.name === 'symbol') return 'string?';
    if (!p.rawTypeName) return p.name === 'timeframe' ? 'string' : 'object';
    if (p.rawTypeName !== 'Str') return p.rawTypeName === 'MarketType | undefined' ? 'object' : 'string';
    if (m.isAsync) {
        if (!p.defaultValue || name === 'fetchWebEndpoint' || name === 'fetchPaginatedCallCursor' || name === 'fetchPaginatedCallIncremental') return 'string?';
        return 'string';
    }
    if (p.name === 'code' || p.name === 'marketIdKey' || p.name === 'requestBody' || (name === 'safeMarket' && p.name !== 'delimiter')
        || ['costToPrecision', 'priceToPrecision', 'amountToPrecision'].includes(name)) return 'string';
    if (p.defaultValue || name.endsWith('ToPredictionPrecision') || name.startsWith('convertExpireDate')
        || ['findTimeframe', 'orderbookChecksumMessage', 'selectNetworkKeyFromNetworks', 'feeToPrecision',
            'integerPrecisionToAmount', 'convertMarketIdExpireDate'].includes(name)) return 'string?';
    return 'object';
}

const boxedDicts = new Set([
    'parseCurrency', 'parseMarket', 'parseTrade', 'parseFundingRateHistory', 'parseWsTrade', 'parseWsOrder', 'parseWsOrderTrade',
    'afterConstruct', 'featuresMapper', 'parseAccounts', 'parseTradesHelper', 'parseTrades', 'parseTransactions', 'fetch2',
    'request', 'handleMarketTypeAndParams', 'handleSubTypeAndParams', 'handleMarginModeAndParams', 'findBroadlyMatchedKey',
    'fetchContractDepositAddress', 'isPostOnly', 'handlePostOnly', 'assignDefaultDepositWithdrawFees',
    'handleUntilOption', 'applyEventFetchParams',
]);

function dictParam(name: string, p: IRParam): string {
    switch (p.rawTypeName) {
        case 'BaseExchange': return 'BaseExchange';
        case 'fetchEventsParams': return IDICT;
        case 'object': return ['handleParamString2', 'handleParamInteger', 'handleParamInteger2'].includes(name) ? IDICT : 'object';
        case 'NullableDict':
            if (name === 'handleErrors') return DICT;
            return ['getCacheIndex', 'parseFundingRate', 'findTimeframe', 'safeMarketStructure', 'isLeveragedCurrency'].includes(name) ? IDICT : 'object';
        case 'Dict':
            if (['safeCurrencyStructure', 'parseLongShortRatio', 'getSupportedMapping'].includes(name)) return DICT;
            if (name === 'loadEvents' || name === 'loadEventsHelper') return `${IDICT}?`;
            if (boxedDicts.has(name) || name.startsWith('fetchPaginatedCall') || name.startsWith('handleOption')
                || (name.startsWith('parse') && name.endsWith('Dict') && p.name !== 'params')
                || (name.startsWith('safe') && name !== 'safeNetwork' && name !== 'safeDeterministicCall')
                || (name === 'mergeBalanceAccount' && p.name === 'account')) return 'object';
            return IDICT;
        default: return 'object';
    }
}

function paramType(m: IRMethod, p: IRParam, i: number): string {
    const { name } = m;
    const t = unwrapNullable(p.type);
    if (i === 0 && (genericFilters.has(name) || genericViews.has(name))) return 'IList<T>';
    if (name === 'fetchWebEndpoint' && p.name === 'endpointMethod') return 'WebApiEndpoint<T>';
    if (name === 'setTakeProfitAndStopLossParams' && i > 0 && p.name !== 'params') return 'object';
    if (p.rawTypeName === 'Market') return ['safeTicker', 'safeSymbol', 'safeOpenInterest', 'safeOutcome', 'parsePredictionOpenInterest'].includes(name) ? 'object' : IDICT;
    if (p.rawTypeName === 'Currency') {
        if (name === 'safeLedgerEntry' || name === 'safeCurrency') return 'object';
        return ['parseDepositAddress', 'parseBorrowRate', 'parseDepositWithdrawFee', 'assignDefaultDepositWithdrawFees', 'parseOption'].includes(name) ? DICT : IDICT;
    }
    if (p.rawTypeName === 'WsOrderBook') return 'ccxt.pro.IOrderBook';
    if (p.rawTypeName === 'Client') return 'WebSocketClient';
    switch (t.kind) {
        case 'string': return stringParam(m, p, i);
        case 'dict': return dictParam(name, p);
        case 'array':
            if (name === 'findNearestCeiling') return 'IList<Int64>';
            if (name === 'parseCurrencies') return 'IReadOnlyList<object>';
            if (p.name === 'defaultValue' || (name === 'parseOrders' && p.name === 'orders')) return 'object';
            return ILIST;
        case 'bool':
            if (['safeBool', 'handleOptionBoolAndParams', 'handleOptionBoolAndParams2', 'fetchWebEndpoint'].includes(name)) return 'object';
            return p.defaultValue || name === 'setSandboxMode' || p.name.startsWith('exchangeSpecific') ? 'bool?' : 'bool';
        case 'int':
            if (p.rawTypeName === 'int') return name === 'setLeverage' ? 'Int64' : name === 'handleErrors' ? 'Int64?' : 'object';
            return p.defaultValue && !['since', 'limit', 'timeout'].includes(p.name) ? 'object' : 'Int64?';
        case 'float':
            if (name === 'buildOHLCVC') return 'Int64?';
            if (name === 'findNearestCeiling') return 'Int64';
            if (['isRoundNumber', 'calculateFee', 'borrowMargin', 'handleUntilOption'].includes(name)) return 'double?';
            if (!m.isAsync || ['fetchBorrowRate', 'withdrawWs', 'sendEvmTransaction'].includes(name)) return 'object';
            if ((name.endsWith('Ws') || name === 'createTrailingAmountOrder') && !['price', 'amount', 'cost'].includes(p.name)) return 'object';
            return p.rawTypeName === 'Num' ? 'double?' : 'double';
        case 'union':
            if (p.name === 'objects') return name === 'filterByArrayADLRanks' ? 'IList<ccxt.ADL>' : ILIST;
            return 'object';
        case 'any':
            if (p.name === 'bookside') return 'ccxt.pro.IOrderBookSide';
            if (p.name === 'client') return 'WebSocketClient';
            if (name === 'parseLedger') return 'IReadOnlyList<object>';
            if (name === 'parseTradingViewOHLCV') return DICT;
            if (name === 'amountToPredictionPrecision' || name === 'priceToPredictionPrecision') return 'double?';
            if (i === 0 && ['setMarkets', 'reduceFeesByCurrency', 'parseOrderBookBidsAsks', 'parseOrderBookBidsAsksL3',
                'getListFromObjectValues', 'filterOutByArray', 'parseAllGreeks'].includes(name)) return ILIST;
            return 'object';
        default: return 'object';
    }
}

const listViews = new Set([
    'parseMarkets', 'marketIds', 'currencyIds', 'marketsForSymbols', 'marketSymbols', 'marketCodes', 'filterByKey',
    'filterBySymbol', 'parseOHLCV', 'parseOHLCVs', 'parsePositions', 'parseTradesHelper', 'parseWsTrades', 'parseTransactions',
    'filterBySymbolsSinceLimit', 'filterEventsByStatus', 'filterEventsBySearchIn', 'filterEventsByTags',
]);
const boxedResults = new Set([
    'marketOrNull', 'featuresMapper', 'parseTradingViewOHLCV', 'filterByArrayPositions', 'filterByOutcomesSinceLimit',
    'parseOrderBookBidAskL3', 'getSymbolsForMarketType', 'isTriggerOrder', 'calculateFee', 'filterByArrayTickers',
    'setEvents', 'parseTickersList', 'parseTickersDict', 'parseToNumeric', 'findNearestCeiling',
]);

function resultType(m: IRMethod): string {
    const { name } = m;
    const result = m.returnType.kind === 'promise' ? m.returnType.inner : m.returnType;
    const t = unwrapNullable(result);
    if (boxedResults.has(name)) return 'object';
    if (listViews.has(name)) return ILIST;
    switch (name) {
        case 'setMarketsFromExchange': return 'BaseExchange';
        case 'setMarkets': case 'safeDict': case 'safeDict2': case 'safeDictN':
        case 'safeOutcome': case 'outcome': case 'loadOutcome': return IDICT;
        case 'parseDepositWithdrawFee': case 'getDescribeForExtendedWsExchange': case 'waitForTransactionReceipt': return DICT;
        case 'parseBorrowRateHistory': return `List<${DICT}>`;
        case 'applyEventFetchParams': return 'List<ccxt.PredictionEvent>';
        case 'parseTickers': return 'Dictionary<string, ccxt.Ticker>';
        case 'createOHLCVObject': return OHLCV_MAP;
        case 'parseAllGreeks': case 'parseOptionChain': return `ccxt.${m.rawReturnTypeName}`;
        case 'getCacheIndex': case 'nonce': return 'Int64';
        case 'parseToInt': case 'incrementingNonce': return 'Int64?';
        case 'getSupportedMapping': return 'string';
    }
    switch (t.kind) {
        case 'void': return 'void';
        case 'string': return 'string?';
        case 'bool': return result.kind === 'nullable' ? 'bool?' : 'bool';
        case 'int': return 'Int64?';
        case 'float': return 'double?';
        case 'dict': return m.isAsync ? 'object' : DICT;
        case 'class':
        case 'struct':
            return ['Order', 'Trade', 'Ticker', 'OrderBook', 'OrderBookL3'].includes(t.name) && name !== 'parseWsOrderTrade' ? `ccxt.${t.name}` : DICT;
        case 'array': return t.elem.kind === 'struct' && !m.isAsync ? `List<ccxt.${t.elem.name}>` : 'List<object>';
        case 'tuple':
            if (name.startsWith('handleOptionIntegerAndParams')) return '(Int64?, object)';
            if (name.startsWith('handleOptionBoolAndParams')) return `(bool?, ${IDICT})`;
            if (name.startsWith('handleOptionStringAndParams') || name === 'handleNetworkCodeAndParams' || name === 'handleMarginModeAndParams') return `(string?, ${IDICT})`;
            if (name === 'handleMaxEntriesPerRequestAndParams') return `(Int64?, ${IDICT})`;
            if (name === 'handleTriggerPricesAndParams') return `(string?, string?, string?, ${IDICT})`;
            return 'List<object>';
        default: return 'object';
    }
}

export function baseSignature(m: IRMethod, owner: string, cores: CSharpCoreConfig): MethodSignature {
    const { name, isAsync, isOverride } = m;
    const core = isAsync ? asyncCore(name, owner === 'PredictionExchange', cores) : undefined;
    const delegates = endpoints(name);
    const generic = delegates.length > 0 || genericFilters.has(name) || genericViews.has(name) || name === 'fetchWebEndpoint';
    const resolvedParams: MethodSignature['resolvedParams'] = m.params.map((p, i) => ({
        name: csharpIdent(p.name), type: paramType(m, p, i), irParam: p,
        defaultVal: p.defaultValue !== undefined ? 'null' : undefined,
    }));
    if (delegates.length) resolvedParams.splice(1, 0, ...delegates);
    const coreSuffix = name === 'fetchPaginatedCallCursor' || name === 'fetchPaginatedCallDeterministic';
    const csName = core ? name[0].toUpperCase() + name.slice(1) : csharpIdent(name) + (coreSuffix ? 'Core' : '');
    const inner = delegates.length || genericFilters.has(name) ? 'List<T>' : genericViews.has(name) ? 'IList<T>'
        : core ?? (!isAsync && Object.hasOwn(cores.sync, name) ? cores.sync[name] : resultType(m));
    return {
        csName, isAsync, isOverride, typeParams: generic ? '<T>' : undefined,
        polymorphicListParam: polymorphicLists.has(name) ? m.params[0].name : undefined,
        returnCs: isAsync ? (inner === 'void' ? 'Task' : `Task<${inner}>`) : inner,
        resolvedParams, paramTypes: resolvedParams.map(p => p.type), paramDefaults: resolvedParams.map(p => p.defaultVal),
    };
}
