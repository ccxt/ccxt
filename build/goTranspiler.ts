import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path, { basename, resolve } from 'node:path';
import { assertNoForbiddenHelpers, FORBIDDEN_HELPERS_BY_LANG } from './ir/forbiddenHelpers.js';
import log from 'ololog';
import errorHierarchy from '../js/src/base/errorHierarchy.js';
import { checkCreateFolder, writeFile } from './fsLocal.js';
import { goPredictionEndpointBodySelfTest } from './go-pred-endpoint.js';
import { filterDirtyExchangeFiles, isMainEntry, skipUpToDateStage, testStageInputs } from './transpile.js';
import { createInMemoryIRProgram, createIRProgram, type IRProgramContext } from './ir/program.js';
import { lowerSourceFile } from './ir/lower.js';
import type { IRMethod, IRType } from './ir/types.js';
import { capitalize, GoPrinter, safeGoName, type GoMethodSig } from './ir/printers/go.js';
import { printGoBase } from './ir/printers/go/basePrinter.js';
import { GoTestPrinter, type GoTestMode } from './ir/printers/go/testPrinter.js';

const TS_BASE_FILE = './ts/src/base/Exchange.ts';
const PREDICTION_BASE_FILE = './ts/src/base/PredictionExchange.ts';
const BASE_INPUTS = [TS_BASE_FILE, './ts/src/base/types.ts', './exchanges.json'];
const EXCHANGES_FOLDER = './go/v4';
const BASE_METHODS_FILE = `${EXCHANGES_FOLDER}/exchange_generated.go`;
const GLOBAL_WRAPPER_FILE = `${EXCHANGES_FOLDER}/exchange_wrappers.go`;
const TYPED_INTERFACE_FILE = `${EXCHANGES_FOLDER}/exchange_typed_interface.go`;
const TYPED_WS_INTERFACE_FILE = `${EXCHANGES_FOLDER}/pro/exchange_typed_interface.go`;
const ERRORS_FILE = `${EXCHANGES_FOLDER}/exchange_errors.go`;
const BASE_TESTS_FOLDER = './go/tests/base';
const CCXT_IMPORT = 'import ccxt "github.com/ccxt/ccxt/go/v4"';
const GO_FORBIDDEN_HELPERS = new Set(FORBIDDEN_HELPERS_BY_LANG.go);
const exchanges: { ids: string[], ws: string[], prediction: string[], predictionWs: string[] } = JSON.parse(fs.readFileSync('./exchanges.json', 'utf8'));
const { ids: exchangeIds, ws: exchangeIdsWs, prediction: predictionIds = [], predictionWs: predictionWsIds = [] } = exchanges;
const GO_PREDICTION_STRUCT_FIELDS: [string, string][] = [
    ['BaseExchange', ''], ['Outcomes', 'map[string]any'], ['Outcomes_by_id', 'map[string]any'], ['Events', 'map[string]any'],
    ['Events_by_slug', 'map[string]any'], ['ReloadingEvents', 'bool'], ['EventsLoading', 'any'],
];

function missingBaseOptions(names: Iterable<string>, existing: string): boolean {
    return [...names].some(name => !existing.includes(`type ${name}OptionsStruct struct`));
}

// Methods dispatched through DerivedExchange, grouped by async vs synchronous ABI.
const VIRTUAL_BASE_METHODS: Record<string, boolean> = Object.fromEntries([
    ...('cancelOrder cancelOrdersWithClientOrderIds cancelOrderWithClient createOrder editOrder editOrderWithClientOrderId fetchAccounts'
        + ' fetchEvents fetchOutcome fetchOutcomes fetchBalance fetchClosedOrders fetchDepositAddressesByNetwork fetchDeposits'
        + ' fetchDepositsWithdrawals fetchDepositWithdrawFees fetchFundingInterval fetchFundingIntervals fetchFundingRates fetchL2OrderBook'
        + ' fetchL3OrderBook fetchLeverage fetchLeverages fetchLeverageTiers fetchMarginMode fetchMarginModes fetchMyTrades fetchOHLCV'
        + ' fetchOpenOrders fetchTradingFees fetchOption fetchOrder fetchOrderWithClientOrderId fetchOrderBook fetchOrderBooks fetchOrders'
        + ' fetchOrderTrades fetchPositionsHistory fetchStatus fetchTicker fetchTickers fetchTime fetchTrades fetchTransactions'
        + ' fetchWithdrawals signIn cancelAllOrdersWs cancelOrdersWs cancelOrderWs createLimitBuyOrderWs createLimitOrderWs'
        + ' createLimitSellOrderWs createMarketBuyOrderWs createMarketOrderWithCostWs createMarketOrderWs createMarketSellOrderWs'
        + ' createOrdersWs createOrderWithTakeProfitAndStopLossWs createOrderWs createPostOnlyOrderWs createReduceOnlyOrderWs'
        + ' createStopLimitOrderWs createStopLossOrderWs createStopMarketOrderWs createStopOrderWs createTakeProfitOrderWs'
        + ' createTrailingAmountOrderWs createTrailingPercentOrderWs createTriggerOrderWs editOrderWs fetchBalanceWs fetchClosedOrdersWs'
        + ' fetchDepositsWs fetchMyTradesWs fetchOHLCVWs fetchOpenOrdersWs fetchOrderBookWs fetchOrdersByStatusWs fetchOrdersWs fetchOrderWs'
        + ' fetchOpenInterests fetchPositionsForSymbolWs fetchPositionsWs fetchPositionWs fetchTickersWs fetchTickerWs fetchTradesWs'
        + ' fetchTradingFeesWs fetchWithdrawalsWs unWatchBidsAsks unWatchMyTrades unWatchOHLCV watchBalance watchBidsAsks watchLiquidations'
        + ' watchMarkPrice watchMarkPrices watchMyLiquidations watchMyLiquidationsForSymbols watchMyTrades watchOHLCV watchOHLCVForSymbols'
        + ' watchOrderBook watchOrderBookForSymbols watchOrders watchOrdersForSymbols watchPosition watchPositions watchTicker watchTickers'
        + ' watchTrades watchTradesForSymbols withdrawWs fetchPositionsADLRank watchADLRank watchPositionADLRank watchPositionsADLRank'
        + ' watchADLEvent watchADLEvents watchMyADLEvent watchMyADLEvents').split(' ').map(name => [name, true]),
    ...('createExpiredOptionMarket signEvmTransaction parseAccount parseBalance parseOrderBookBidsAsks parseBorrowInterest parseBorrowRate'
        + ' parseCurrency parseDeposit parseDepositAddress parseDepositStatus parseDepositWithdrawFee parseFundingRate parseFundingRateHistory'
        + ' parseIncome parseLedgerEntry parseLiquidation parseMarginMode parseMarginModification parseMarket parseMarketLeverageTiers'
        + ' parseOHLCV parseOpenInterest parseOption parseOrder parseOrderSide parseOrderStatus parseOrderType parsePosition parseTicker'
        + ' parseTrade parseWsTrade parseGreeks parseTransaction parseTransfer parseWithdrawal parseLeverage parseWithdrawalStatus safeMarket'
        + ' market setSandboxMode safeCurrencyCode parseConversion sign nonce handleDelta handleBookDelta parseLastPrice parseADLRank setMarkets').split(' ').map(name => [name, false]),
]);

// This order also determines the inherited wrappers in the prediction package.
const INTERFACE_METHODS = [
    'cancelOrders', 'cancelOrdersWithClientOrderIds', 'cancelAllOrders', 'cancelAllOrdersAfter', 'cancelOrder',
    'cancelOrderWithClientOrderId', 'cancelOrdersForSymbols', 'closePosition', 'createConvertTrade',
    'createDepositAddress', 'createLimitBuyOrder', 'createLimitOrder', 'createLimitSellOrder', 'createMarketBuyOrder',
    'createMarketBuyOrderWithCost', 'createMarketOrder', 'createMarketOrderWithCost', 'createMarketSellOrder',
    'createMarketSellOrderWithCost', 'createOrder', 'createOrders', 'createOrderWithTakeProfitAndStopLoss',
    'createPostOnlyOrder', 'createReduceOnlyOrder', 'createStopLimitOrder', 'createStopLossOrder',
    'createStopMarketOrder', 'createStopOrder', 'createTakeProfitOrder', 'createTrailingAmountOrder',
    'createTrailingPercentOrder', 'createTriggerOrder', 'editLimitBuyOrder', 'editLimitOrder', 'editLimitSellOrder',
    'editOrder', 'editOrderWithClientOrderId', 'editOrders', 'fetchAccounts', 'fetchAllGreeks', 'fetchBalance',
    'fetchBidsAsks', 'fetchBorrowInterest', 'fetchBorrowRate', 'fetchCanceledAndClosedOrders', 'fetchClosedOrders',
    'fetchConvertCurrencies', 'fetchConvertQuote', 'fetchConvertTrade', 'fetchConvertTradeHistory',
    'fetchCrossBorrowRate', 'fetchCrossBorrowRates', 'fetchCurrencies', 'fetchDepositAddress', 'fetchDepositAddresses',
    'fetchDepositAddressesByNetwork', 'fetchDeposits', 'fetchDepositsWithdrawals', 'fetchDepositWithdrawFee',
    'fetchDepositWithdrawFees', 'fetchFreeBalance', 'fetchFundingHistory', 'fetchFundingInterval',
    'fetchFundingIntervals', 'fetchFundingRate', 'fetchFundingRateHistory', 'fetchFundingRates', 'fetchGreeks',
    'fetchIndexOHLCV', 'fetchIsolatedBorrowRate', 'fetchIsolatedBorrowRates', 'fetchLastPrices', 'fetchLedger',
    'fetchLedgerEntry', 'fetchLeverage', 'fetchLeverages', 'fetchLeverageTiers', 'fetchLiquidations',
    'fetchLongShortRatio', 'fetchLongShortRatioHistory', 'fetchMarginAdjustmentHistory', 'fetchMarginMode',
    'fetchMarginModes', 'fetchMarketLeverageTiers', 'fetchMarkets', 'fetchMarkOHLCV', 'fetchMarkPrice',
    'fetchMarkPrices', 'fetchMyLiquidations', 'fetchMyTrades', 'fetchOHLCV', 'fetchOpenInterest',
    'fetchOpenInterestHistory', 'fetchOpenInterests', 'fetchOpenOrders', 'fetchOption', 'fetchOptionChain',
    'fetchOrder', 'fetchOrderWithClientOrderId', 'fetchOrderBook', 'fetchOrderBooks', 'fetchOrders', 'fetchOrderStatus',
    'fetchOrderTrades', 'fetchPaymentMethods', 'fetchPosition', 'fetchPositionHistory', 'fetchPositionMode',
    'fetchPositions', 'fetchPositionsForSymbol', 'fetchPositionsHistory', 'fetchPositionsRisk',
    'fetchPremiumIndexOHLCV', 'fetchStatus', 'fetchTicker', 'fetchTickers', 'fetchTime', 'fetchTrades',
    'fetchTradingFee', 'fetchTradingFees', 'fetchTradingLimits', 'fetchTransactionFee', 'fetchTransactionFees',
    'fetchTransactions', 'fetchTransfer', 'fetchTransfers', 'fetchWithdrawals',
    'setMargin', 'setMarginMode', 'setPositionMode', 'transfer', 'withdraw',
    'cancelAllOrdersWs', 'cancelOrdersWs', 'cancelOrderWs', 'createLimitBuyOrderWs', 'createLimitOrderWs',
    'createLimitSellOrderWs', 'createMarketBuyOrderWs', 'createMarketOrderWithCostWs', 'createMarketOrderWs',
    'createMarketSellOrderWs', 'createOrdersWs', 'createOrderWithTakeProfitAndStopLossWs', 'createOrderWs',
    'createPostOnlyOrderWs', 'createReduceOnlyOrderWs', 'createStopLimitOrderWs', 'createStopLossOrderWs',
    'createStopMarketOrderWs', 'createStopOrderWs', 'createTakeProfitOrderWs', 'createTrailingAmountOrderWs',
    'createTrailingPercentOrderWs', 'createTriggerOrderWs', 'editOrderWs', 'fetchBalanceWs', 'fetchClosedOrdersWs',
    'fetchDepositsWs', 'fetchMyTradesWs', 'fetchOHLCVWs', 'fetchOpenOrdersWs', 'fetchOrderBookWs', 'fetchOrdersByStatusWs',
    'fetchOrdersWs', 'fetchOrderWs', 'fetchPositionsForSymbolWs', 'fetchPositionsWs', 'fetchPositionWs',
    'fetchTickersWs', 'fetchTickerWs', 'fetchTradesWs', 'fetchTradingFeesWs', 'fetchWithdrawalsWs', 'unWatchBidsAsks',
    'unWatchMyTrades', 'unWatchOHLCV', 'unWatchOHLCVForSymbols', 'unWatchOrderBook', 'unWatchOrderBookForSymbols', 'unWatchOrders',
    'unWatchTicker', 'unWatchTickers', 'unWatchTrades', 'unWatchTradesForSymbols', 'watchBalance', 'watchBidsAsks',
    'watchLiquidations', 'watchMarkPrice', 'watchMarkPrices', 'watchMyLiquidations', 'watchMyLiquidationsForSymbols',
    'watchMyTrades', 'watchOHLCV', 'watchOHLCVForSymbols', 'watchOrderBook', 'watchOrderBookForSymbols', 'watchOrders',
    'watchOrdersForSymbols', 'watchPosition', 'watchPositions', 'watchADLRank', 'watchPositionADLRank', 'watchPositionsADLRank', 'watchTicker', 'watchTickers', 'watchTrades',
    'watchADLEvent', 'watchADLEvents', 'watchMyADLEvent', 'watchMyADLEvents',
    'watchTradesForSymbols', 'withdrawWs',
];
const WRAPPER_PREFIXES = ['fetch', 'create', 'edit', 'cancel', 'closePosition', 'setP', 'setM', 'setL', 'transfer', 'withdraw', 'watch', 'unWatch'];
const INTERNAL_METHODS = new Set([
    'createOrderRequest', 'editOrderRequest', 'cancelOrdersRequest', 'cancelAllOrdersRequest', 'createContractOrder', 'createSpotOrder',
    'createSwapOrder', 'createVault', 'fetch', 'fetchCurrenciesWs', 'fetchMarketsWs', 'fetchOrderBookHelper', 'fetchPortfolioDetails',
    'setPositionCache', 'setPositionsCache', 'setLastRequest', 'setLastRestRequestTimestamp', 'setProperty', 'setProxyAgents', 'setSandBoxMode',
    'unWatch', 'unWatchChannel', 'unWatchMultiple', 'unWatchPrivate', 'unWatchPublic', 'unWatchPublicMultiple', 'unWatchTopics', 'watch',
    'watchMany', 'watchMultiHelper', 'watchMultiple', 'watchMultipleSubscription', 'watchMultipleWrapper', 'watchMultiRequest', 'watchMultiTicker',
    'watchMultiTickerHelper', 'watchPrivate', 'watchPrivateMultiple', 'watchPrivateRequest', 'watchPrivateSubscribe', 'watchPublic',
    'watchPublicMultiple', 'watchSpotPrivate', 'watchStockMarketStream', 'watchSwapPrivate', 'watchSpotPublic', 'watchSwapPublic', 'watchTopics',
    'unWatchChannels',
]);

function writeGo(file: string, content: string) {
    assertNoForbiddenHelpers(content, 'go', GO_FORBIDDEN_HELPERS, file);
    if (!fs.existsSync(file)) checkCreateFolder(file);
    writeFile(file, content);
}

// Only the driver's own declarations need a header. Printer output is already final Go.
function normalizeGoFileHeader(...sections: string[]): string {
    return sections.filter(Boolean).join('\n\n') + '\n';
}

function sourceFile(ctx: IRProgramContext, file: string) {
    const source = ctx.program.getSourceFile(resolve(file));
    if (!source) throw new Error(`[go-ir] Source file not found in TS program: ${file}`);
    return source;
}

function goChan3File(): Record<string, string> {
    return JSON.parse(fs.readFileSync(new URL('./go-chan-tables.json', import.meta.url), 'utf8')).async;
}

function goChan3Lookup(channels: Record<string, string>, receiver: string, method: string) {
    return (channels[`${receiver}.${method}`] ?? channels[method])?.replace(/\?$/, '');
}

// Implicit API declarations, not the awaiting expression, own the channel contract.
function h141g02ApiStubs(folder: string, qualifier: string) {
    const byVenue = new Map<string, Map<string, string>>();
    const sig = /^func \(this \*(\w+)\) (\w+)\(args \.\.\.any\) <-chan (?:ccxt\.)?(EndpointResult|AsyncResult)\[(.+)\] \{$/gm;
    for (const file of fs.readdirSync(folder).filter(name => name.endsWith('_api.go'))) {
        const source = fs.readFileSync(path.join(folder, file), 'utf8');
        for (const [, venue, method, carrier, elem] of source.matchAll(sig)) {
            if (!byVenue.has(venue)) byVenue.set(venue, new Map());
            byVenue.get(venue)!.set(method, `<-chan ${qualifier}${carrier}[${elem.trim()}]`);
        }
    }
    return byVenue;
}

// Keep only the public wrapper's view of the printer's method plan.
type GoWrapperCore = Pick<GoMethodSig, 'requiredCount' | 'params' | 'retGoType'>;
type GoPredictionBase = Map<string, { method: IRMethod, core: GoWrapperCore }>;
interface WrapperParam { name: string; type: string; optional: boolean; goType?: string }
interface WrapperMethod { name: string; returnType: string; parameters: WrapperParam[]; comments?: IRMethod['comments'] }

const STRUCT_MAPS: Record<string, string> = {
    Ticker: 'Tickers', FundingRate: 'FundingRates', OpenInterest: 'OpenInterests', TradingFeeInterface: 'TradingFees',
    Leverage: 'Leverages', MarginMode: 'MarginModes', IsolatedBorrowRate: 'IsolatedBorrowRates', LastPrice: 'LastPrices',
    DepositWithdrawFee: 'DepositWithdrawFees', DepositAddress: 'DepositAddresses', CrossBorrowRate: 'CrossBorrowRates',
    OrderBook: 'OrderBooks', Greeks: 'AllGreeks', Option: 'OptionChain', PredictionTicker: 'PredictionTickers',
    PredictionOutcome: 'PredictionOutcomes', PredictionEvent: 'PredictionEvents', Currency: 'Currencies', Balance: 'Balances',
};
const MAP_FIELDS: Record<string, string> = { AllGreeks: 'Greeks', OptionChain: 'Chains', PredictionTickers: 'Tickers' };
const STRUCT_TYPES = new Set([
    'DepositAddress', 'FundingRate', 'Leverage', 'MarginMode', 'Greeks', 'Option', 'Conversion', 'BorrowInterest', 'LongShortRatio',
    'FundingRateHistory', 'Trade', 'Order', 'Position', 'LedgerEntry', 'OpenInterest', 'Ticker', 'Transaction', 'TransferEntry',
    'TradingFeeInterface', 'MarginModification', 'Liquidation', 'ADL', 'ADLEvent', 'CrossBorrowRate', 'IsolatedBorrowRate', 'LastPrice',
    'FundingHistory', 'LeverageTier', 'Status', 'PositionModeInfo', 'DepositWithdrawFee', 'Account', 'OrderBook', 'OrderBookL3',
    'MarginLoan', 'Balance', 'Balances', 'LeverageTiers', 'MarketInterface', 'Currency', 'Currencies', 'PredictionTicker',
    'PredictionOrder', 'PredictionTrade', 'PredictionPosition', 'PredictionOrderBook', 'PredictionTradingFee', 'PredictionOpenInterest',
    'PredictionEvent', 'PredictionSettlement', 'PredictionOutcome',
]);
const LIST_CONVERTERS: Record<string, string> = {
    ...Object.fromEntries([
        'Trade', 'Order', 'OHLCV', 'Position', 'Transaction', 'OpenInterest', 'Conversion', 'Liquidation', 'BorrowInterest',
        'LeverageTier', 'MarginModification', 'LongShortRatio', 'ADL', 'ADLEvent', 'Account', 'PredictionOrder', 'PredictionTrade',
        'PredictionPosition', 'PredictionEvent', 'PredictionSettlement', 'MarketInterface',
    ].map(t => [t, `${t}sToList`])),
    LedgerEntry: 'LedgerEntriesToList', DepositAddress: 'DepositAddressesToList', TransferEntry: 'TransferEntriesToList',
    FundingHistory: 'FundingHistoriesToList', FundingRateHistory: 'FundingRateHistoriesToList',
    'map[string]any': 'MapSliceToList', string: 'StringSliceToList',
};
const SLICE_CONVERSIONS: Record<string, string> = {
    'OrderRequest[]': 'ConvertOrderRequestListToArray', 'CancellationRequest[]': 'ConvertCancellationRequestListToArray',
    'string[][]': 'ConvertStringMatrixToArray', 'string[]': 'StringSliceToList',
};
// Inherited prediction methods don't have a signature in the derived class's plan.
const SLICE_PARAMS: Record<string, string> = {
    watchOrderBookForSymbols: '[]any', watchTradesForSymbols: '[]any', watchOHLCVForSymbols: '[][]any', unWatchOHLCVForSymbols: '[][]any',
    createOrders: '[]map[string]any', cancelOrdersForSymbols: '[]map[string]any', editOrders: '[]map[string]any', createOrdersWs: '[]map[string]any',
    unWatchTradesForSymbols: '[]string', unWatchOrderBookForSymbols: '[]string', fetchOutcomes: '[]string', cancelOrders: '[]string',
    cancelOrdersWs: '[]string', watchMyTradesForSymbols: '[]string', watchFundingRatesForSymbols: '[]string', watchLiquidationsForSymbols: '[]string',
    watchMyLiquidationsForSymbols: '[]string', watchOrdersForSymbols: '[]string',
};

function goWrapperTypeName(type: IRType): string {
    switch (type.kind) {
        case 'promise': return `Promise<${goWrapperTypeName(type.inner)}>`;
        case 'nullable': return goWrapperTypeName(type.inner);
        case 'class': case 'struct': return type.name;
        case 'array': return `${goWrapperTypeName(type.elem)}[]`;
        case 'dict': return type.value.kind === 'any' ? 'Dict' : `Dictionary<${goWrapperTypeName(type.value)}>`;
        case 'union': return type.members.map(goWrapperTypeName).join(' | ');
        case 'float': return 'number';
        case 'bool': return 'boolean';
        case 'int': case 'string': return type.kind;
        default: return 'any';
    }
}

function wrapperMethod(method: IRMethod, core: GoWrapperCore, inherited = false): WrapperMethod {
    const returnType = method.rawReturnTypeName ?? method.baseRawReturnTypeName ?? goWrapperTypeName(method.returnType);
    const parameters = method.params.map((param, i) => {
        const type = param.rawTypeName ?? goWrapperTypeName(param.type);
        // Only an own params bag is optional among defaulted dictionaries.
        const optional = param.name === 'params' && type === 'Dict' ? !inherited : param.isOptional && param.defaultValue?.kind !== 'dictLit';
        const slot = i < core.requiredCount ? core.params[i] : undefined;
        const decided = slot?.wrapperType ?? slot?.goType;
        const goType = decided && decided !== 'any' ? decided.replaceAll('ccxt.', '') : undefined;
        return { name: param.name, type, optional, goType };
    });
    return { name: method.name, returnType, parameters, comments: method.comments };
}

const TYPE_NAMES: Record<string, string> = {
    OrderType: 'string', OrderSide: 'string', fetchEventsParams: 'map[string]interface{}', NullableDict: 'map[string]any',
    Market: 'MarketInterface', DefaultType: 'string', DefaultSubType: 'string', Strings: '[]string', Object: 'map[string]any',
    'Dictionary<any>': 'map[string]any', Dict: 'map[string]any', ExchangeOptions: 'map[string]any', Str: 'string',
    StringLiteral: 'string', StringLiteralType: 'string', Num: 'float64', number: 'float64', NumericLiteral: 'float64',
    NumericLiteralType: 'float64', boolean: 'bool', BooleanLiteral: 'bool', BooleanLiteralType: 'bool', Bool: 'bool',
};

// Public wrappers preserve named annotations even when the core consumes maps or []any.
function jsTypeToGo(name: string, type: string, isReturn = false): string {
    if (type.startsWith('Promise<') && type.endsWith('>')) type = type.slice(8, -1);
    if (type.trim().startsWith('{')) return type.trim().endsWith('[]') ? '[]map[string]any' : 'map[string]any';
    if (type.includes(' | ') && !type.includes('<')) {
        const members = type.split(' | ').map(m => m.trim()).filter(m => !['undefined', 'null', 'Undefined'].includes(m));
        if (isReturn && new Set(members.map(m => jsTypeToGo(name, m, isReturn))).size > 1) return 'any';
        type = members[0] ?? 'any';
    }
    if (type === 'Undefined') return 'any';
    if (type === 'List') type = 'any[]';
    if (type === 'string[][]') return '[][]string';
    const prefix = type.endsWith('[]') ? '[]' : '';
    if (prefix) type = type.slice(0, -2);
    if (type === 'any' || type === 'unknown') return prefix + (isReturn && !name.startsWith('fetchPaginatedCall') ? 'map[string]any' : 'any');
    if (type.toLowerCase() === 'int') return prefix + 'int64';
    if (type.startsWith('"') || type.startsWith("'")) return prefix + 'string';
    if (TYPE_NAMES[type]) return prefix + TYPE_NAMES[type];
    if (type.startsWith('Dictionary<')) return `${prefix}map[string]${jsTypeToGo(name, type.slice(11, -1).trim())}`;
    return prefix + type;
}

function qualifyBaseGoType(type: string): string {
    const start = Math.max(type.lastIndexOf(']'), type.lastIndexOf('*')) + 1;
    const name = type.slice(start);
    return name[0] >= 'A' && name[0] <= 'Z' ? `${type.slice(0, start)}ccxt.${name}` : type;
}

function rowConverter(param: WrapperParam): string | undefined {
    if (param.goType !== 'map[string]any' || !LIST_CONVERTERS[param.type] || ['string', 'OHLCV'].includes(param.type)) return;
    return param.type === 'map[string]any' ? 'MapElementToMap' : `${param.type}ToMap`;
}

function positionalType(method: string, param: WrapperParam): string {
    const { type, goType } = param;
    const slice = goType && ['[]any', '[][]any', '[]map[string]any'].includes(goType)
        && (/(?:OrderRequest|CancellationRequest|string\[\])\[\]$/.test(type) || (type === 'string[]' && SLICE_PARAMS[method] === '[]any'));
    return goType && !slice && !rowConverter(param) ? goType : jsTypeToGo(param.name, type);
}

function emptyReturnValue(type: string): string {
    if (type.startsWith('[]') || type === 'any') return 'nil';
    if (type.includes('int64')) return '-1';
    if (type.includes('float64')) return 'float64(-1)';
    if (type === 'string') return '""';
    return type === 'bool' ? 'false' : `${type}{}`;
}

// Receive exactly once. Conversions are planned against the channel element, not printed code.
function irWrapperAwaitBody(call: string, method: string, coreType: string, resultType: string, q: string): string[] {
    const out = [`\tr := <-${call}`, '\tif r.Err != nil {', `\t\treturn ${emptyReturnValue(resultType)}, r.Err`, '\t}'];
    if (resultType === 'any') return [...out, '\treturn r.Value, nil'];
    const target = resultType.replaceAll('ccxt.', '');
    const source = coreType.replaceAll('ccxt.', '');
    if (source === '*' + target) {
        const zero = target === 'string' ? '"<nil>"' : (target === 'bool' ? 'false' : '0');
        out.push(`\tvar res ${resultType} = ${zero}`, '\tif r.Value != nil {', '\t\tres = *r.Value', '\t}');
    } else {
        let value = 'r.Value';
        const elem = source.startsWith('map[string]') ? source.slice('map[string]'.length) : '';
        const struct = STRUCT_TYPES.has(source) ? source : source === 'map[string]map[string][]OHLCV' ? 'OHLCVForSymbolsMap'
            : STRUCT_MAPS[elem] && elem !== 'Currency' && elem !== 'Balance' ? `${elem}Map` : undefined;
        if (STRUCT_MAPS[elem] === target) {
            value = `${resultType}{${MAP_FIELDS[target] ?? target}: r.Value}`;
        } else if (target === 'map[string]any' && struct) {
            value = `${q}StructResultMap(r.Value, ${q}${struct}ToMap)`;
        } else if (source !== target) {
            if (method.startsWith('watchOrderBook')) value = `${q}New${target}FromWs(r.Value)`;
            else if (target === 'map[string]map[string][]OHLCV') value = `${q}NewOHLCVForSymbolsMap(r.Value)`;
            else if (target === '[]map[string]any') value = `${q}MapSliceFromList(r.Value)`;
            else if (target.startsWith('[]')) {
                const converter = source.startsWith('[]') && LIST_CONVERTERS[source.slice(2)];
                const rows = converter ? `${q}${converter}(r.Value)` : 'r.Value';
                value = `${q}New${capitalize(target.slice(2))}Array(${rows})`;
            } else if (source === 'any' && target === 'map[string]any') {
                out.push(`\tres, _ := r.Value.(${resultType})`);
                return [...out, '\treturn res, nil'];
            }
            else if (struct) value = `${q}New${target}(${q}${struct}ToMap(r.Value))`;
            else value = `${q}New${target}(r.Value)`;
        }
        out.push(`\tvar res ${resultType} = ${value}`);
    }
    return [...out, '\treturn res, nil'];
}

interface GoError { name: string; parent: string; family: string[] }

function goTypedErrARtErrorParentsDecl(errors: GoError[]): string {
    const width = Math.max(...errors.map(e => e.name.length)) + 4;
    const rows = errors.map(({ name, parent }) => `\t${`"${name}":`.padEnd(width)}"${parent}",`);
    return ['var ErrorParents = map[ErrorType]ErrorType{', ...rows, '}'].join('\n');
}

function goErrorFamilyDecls(errors: GoError[]): string[] {
    return errors.map(({ name, family }) => {
        const width = Math.max(...family.map(member => member.length)) + 4;
        const rows = family.map(member => `\t${`"${member}":`.padEnd(width)}true,`);
        return [`var ${name}Family = map[ErrorType]bool{`, ...rows, '}'].join('\n');
    });
}

class NewTranspiler {
    private readonly channels = goChan3File();
    private readonly baseSignatures = new Map<string, string>();
    private readonly options = new Map<string, { fields: Set<string>, declaration: string, local: boolean }>();
    private base?: ReturnType<typeof printGoBase>;
    private baseSetters?: Set<string>;
    private isPrediction = false;
    private skippedUnchangedExchanges = false;

    constructor(private readonly requested: string[], private readonly noTests = false, private readonly baseTestsOnly = false) {}

    destroy() {
        this.base = undefined;
        this.baseSetters = undefined;
        this.baseSignatures.clear();
        this.options.clear();
    }

    createGeneratedHeader() {
        return '// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:\n'
            + '// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code';
    }

    transpileErrorHierarchy(force = true) {
        if (skipUpToDateStage('go', 'error hierarchy', force, ['./js/src/base/errorHierarchy.js'], [ERRORS_FILE])) return;
        const errors: GoError[] = [];
        const visit = (nodes: object, parent: string): string[] => {
            const descendants: string[] = [];
            for (const [name, children] of Object.entries(nodes)) {
                const family = [name];
                errors.push({ name, parent, family });
                family.push(...visit(children, name));
                descendants.push(...family);
            }
            return descendants;
        };
        visit(errorHierarchy.BaseError, 'BaseError');
        const constructors = errors.map(({ name }) => `func ${name}(v ...any) error {\n\treturn NewError("${name}", v...)\n}`);
        const factory = [
            ...constructors, 'func CreateError(err string, v ...any) error {', '\tswitch err {',
            ...errors.map(({ name }) => `\tcase "${name}":\n\t\treturn ${name}(v...)`),
            '\tdefault:', '\t\treturn NewError(err, v...)', '\t}', '}',
        ].join('\n');
        const width = Math.max(...errors.map(({ name }) => name.length)) + 'ErrType'.length + 1;
        const constants = errors.map(({ name }) => `\t${(name + 'ErrType').padEnd(width)}ErrorType = "${name}"`);
        writeGo(ERRORS_FILE, normalizeGoFileHeader('package ccxt', this.createGeneratedHeader(), factory,
            ['const (', ...constants, ')'].join('\n'), goTypedErrARtErrorParentsDecl(errors), ...goErrorFamilyDecls(errors)));
    }

    shouldCreateWrapper(method: IRMethod, ws: boolean): boolean {
        if (!method.isAsync && method.returnType.kind !== 'promise') return false;
        const name = method.name;
        if (INTERNAL_METHODS.has(name) || name.toLowerCase().includes('uta')) return false;
        if (ws && ['Snapshot', 'Subscription', 'Cache'].some(part => name.includes(part))) return false;
        return WRAPPER_PREFIXES.some(prefix => name.startsWith(prefix));
    }

    // When the base is up to date, a standalone prediction build can still
    // reuse its setters. Never assume a same-named option has the same fields.
    private hasBaseSetters(name: string, fields: string[]) {
        if (!this.baseSetters) {
            const file = `${EXCHANGES_FOLDER}/exchange_wrapper_structs.go`;
            const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
            this.baseSetters = new Set(Array.from(text.matchAll(/^func (With\w+)\(/gm), m => m[1]));
        }
        return fields.every(field => this.baseSetters!.has(`With${name}${field}`));
    }

    createOptionsStruct(name: string, params: WrapperParam[], ws: boolean) {
        const optional = params.filter(p => p.optional);
        if (!optional.length || (params.length === 1 && params[0].name === 'params')) return;
        const fields = optional.map(p => capitalize(p.name));
        const existing = this.options.get(name);
        if (existing && (!this.isPrediction || fields.every(field => existing.fields.has(field)))) return;
        if (this.isPrediction && !existing && (this.skippedUnchangedExchanges || !this.baseSignatures.size) && this.hasBaseSetters(name, fields)) return;
        const options = `${name}Options`;
        const struct = `${options}Struct`;
        let declaration: string;
        if (ws) {
            declaration = [
                `type ${struct} = ccxt.${struct}`, `type ${options} = ccxt.${options}`, '',
                ...fields.map(field => `var With${name}${field} = ccxt.With${name}${field}`),
            ].join('\n');
        } else {
            const width = Math.max(...fields.map(field => field.length)) + 1;
            const types = optional.map(param => {
                const type = jsTypeToGo(param.name, param.type);
                return this.isPrediction ? qualifyBaseGoType(type) : type;
            });
            declaration = [
                `type ${struct} struct {`, ...fields.map((field, i) => `\t${field.padEnd(width)}*${types[i]}`), '}', '',
                `type ${options} func(opts *${struct})`,
                ...optional.map((param, i) => {
                    const arg = safeGoName(param.name);
                    return [
                        '', `func With${name}${fields[i]}(${arg} ${types[i]}) ${options} {`,
                        `\treturn func(opts *${struct}) {`, `\t\topts.${fields[i]} = &${arg}`, '\t}', '}',
                    ].join('\n');
                }),
            ].join('\n');
        }
        this.options.set(name, { fields: new Set(fields), declaration, local: this.isPrediction && !ws });
    }

    private wrapperArgument(method: string, param: WrapperParam, index: number, core: GoWrapperCore, q: string, concreteParams: boolean): string {
        const name = safeGoName(param.name);
        const slot = core.params[index]?.goType ?? (index === 0 ? SLICE_PARAMS[method] : undefined);
        if (!param.optional && slot === `*${param.goType}`) return `&${name}`;
        if (method === 'createOrders' && param.name === 'orders') {
            const request = this.isPrediction ? 'PredictionOrderRequest' : 'OrderRequest';
            return `${q}Convert${request}ListTo${slot === '[]any' ? 'Array' : 'MapRows'}(orders)`;
        }
        if (index === 0 && param.type === 'OrderRequest[]' && slot === '[]map[string]any') return `${q}ConvertOrderRequestListToMapRows(${name})`;
        if (index === 0 && SLICE_CONVERSIONS[param.type] && SLICE_PARAMS[method] && ['[]any', '[][]any', '[]map[string]any'].includes(slot)) {
            const rows = `${q}${SLICE_CONVERSIONS[param.type]}(${name})`;
            if (slot === '[]any' && param.type === 'string[][]') return `${q}AnyMatrixToList(${rows})`;
            if (slot === '[]any' && param.type === 'CancellationRequest[]') return `${q}MapSliceToList(${rows})`;
            return rows;
        }
        const converter = rowConverter(param);
        if (converter) return `${q}${converter}(${name})`;
        if (!param.optional) return name;
        if (concreteParams && name === 'params') return 'paramsArg';
        if (method === 'fetchPaginatedCallDynamic' && name === 'removeRepeated') return 'removeRepeatedArg';
        return `opts.${capitalize(param.name)}`;
    }

    private wrapperReturnType(name: string, type: string, core: GoWrapperCore): string {
        if (name.startsWith('createOrdersWs') || name.startsWith('fetchOrdersByStatusWs')) return '[]Order';
        if (name.startsWith('withdrawWs')) return 'Transaction';
        if (name.startsWith('watchOrderBook')) return this.isPrediction ? 'PredictionOrderBook' : 'OrderBook';
        if (name.startsWith('unWatch')) return 'any';
        if (name === 'fetchTime') return 'int64';
        const result = jsTypeToGo(name, type, true);
        return result === 'float64' && core.retGoType === '*int64' ? 'int64' : result;
    }

    createWrapper(exchange: string, method: WrapperMethod, ws: boolean, core: GoWrapperCore): string {
        const { name, parameters } = method;
        const cap = capitalize(name);
        const q = ws || this.isPrediction ? 'ccxt.' : '';
        const result = this.wrapperReturnType(name, method.returnType, core);
        const returnType = q ? qualifyBaseGoType(result) : result;
        const variadic = parameters.length === 1 && parameters[0].name === 'params' && parameters[0].optional;
        const useOptions = !variadic && parameters.some(p => p.optional);
        if (useOptions) this.createOptionsStruct(cap, parameters, ws);
        const options = (this.isPrediction && this.options.get(cap)?.local ? '' : q) + cap + 'Options';
        const args = parameters.filter(p => !p.optional).map(param => {
            const type = positionalType(name, param);
            return `${safeGoName(param.name)} ${q ? qualifyBaseGoType(type) : type}`;
        });
        if (variadic) args.push('params ...any');
        if (useOptions) args.push(`options ...${options}`);
        const signature = `${cap}(${args.join(', ')}) (${returnType}, error)`;
        const base = exchange === 'Exchange';
        if (base) this.baseSignatures.set(name, signature);
        const receiver = base && !this.base!.exchangeTierMethods.has(name) ? 'BaseExchange' : capitalize(exchange);
        const docs: string[] = [];
        if (!base) {
            for (const comment of method.comments?.leading ?? []) {
                if (comment.kind !== 'jsdoc') continue;
                for (const line of comment.text.split('\n')) {
                    const text = line.trim();
                    if (text) docs.push(text.startsWith('*') ? ' ' + text : text);
                }
            }
        }
        // gofmt separates a documented declaration from the previous one with a blank line.
        const lines = [...(docs.length ? ['', ...docs] : []), `func (this *${receiver}) ${signature} {`];
        const dynamic = name === 'fetchPaginatedCallDynamic';
        const concreteParams = dynamic || core.params.slice(0, core.requiredCount).some((p, i) => p.goType === 'map[string]any' && parameters[i]?.name === 'params');
        if (useOptions) {
            lines.push('', `\topts := ${options}Struct{}`, '', '\tfor _, opt := range options {', '\t\topt(&opts)', '\t}');
            if (concreteParams && parameters.some(p => p.name === 'params' && p.optional)) {
                lines.push('\tparamsArg := map[string]any{}', '\tif opts.Params != nil {', '\t\tparamsArg = *opts.Params', '\t}');
            }
            if (dynamic) lines.push('\tremoveRepeatedArg := true', '\tif opts.RemoveRepeated != nil {', '\t\tremoveRepeatedArg = *opts.RemoveRepeated', '\t}');
        }
        const callArgs = variadic ? 'params...' : parameters.map((p, i) => this.wrapperArgument(name, p, i, core, q, concreteParams)).join(', ');
        lines.push(...irWrapperAwaitBody(`this.${cap}Async(${callArgs})`, name, core.retGoType, returnType, q), '}');
        return lines.join('\n');
    }

    createGoWrappers(exchange: string, methods: IRMethod[], cores: ReadonlyMap<string, GoWrapperCore>, predictionBase: GoPredictionBase, ws: boolean): string {
        const emit = (method: IRMethod, inherited?: GoWrapperCore) => {
            if (!this.shouldCreateWrapper(method, ws)) return '';
            const core = inherited ?? cores.get(method.name);
            if (!core) throw new Error(`[go-ir] Missing core signature for ${exchange}.${method.name}`);
            return this.createWrapper(exchange, wrapperMethod(method, core, !!inherited), ws, core);
        };
        const own = methods.map(method => emit(method)).filter(Boolean).join('\n');
        const sections = ['// typed methods', own];
        if (predictionBase.size && !ws) {
            const names = new Set(methods.map(method => method.name));
            const inherited = INTERFACE_METHODS.map(name => {
                const base = predictionBase.get(name);
                return base && !names.has(name) ? emit(base.method, base.core) : '';
            }).filter(Boolean).join('\n');
            if (inherited) sections.push('', '// prediction-typed methods from base', inherited);
        }
        return sections.join('\n').trimEnd();
    }

    createBaseGoWrappers(base: ReturnType<typeof printGoBase>, ws: boolean) {
        const wrappers: string[] = [];
        const emit = (method: WrapperMethod, core: GoWrapperCore) => {
            // Pro only needs aliases. The shared Exchange interface belongs to ccxt.
            if (ws) this.createOptionsStruct(capitalize(method.name), method.parameters, true);
            else wrappers.push(this.createWrapper('Exchange', method, false, core));
        };
        // These hand-written async cores precede the transpilation marker.
        for (const [name, returnType] of [['fetchCurrencies', 'Promise<Currencies>'], ['fetchMarkets', 'Promise<Market[]>']]) {
            const retGoType = this.channels[capitalize(name)];
            if (!retGoType) throw new Error(`[go-ir] Missing runtime channel for Exchange.${name}`);
            emit({ name, returnType, parameters: [{ name: 'params', type: 'Dict', optional: true }] }, { requiredCount: 0, params: [], retGoType });
        }
        for (const method of base.methods) {
            if (!this.shouldCreateWrapper(method, ws)) continue;
            const core = base.cores.get(method.name);
            if (!core) throw new Error(`[go-ir] Missing core signature for Exchange.${method.name}`);
            emit(wrapperMethod(method, core), core);
        }
        if (ws) return;
        const loadMarkets = `func (this *BaseExchange) LoadMarkets(params ...any) (map[string]MarketInterface, error) {
\treload := false
\tif len(params) > 0 {
\t\tif b, ok := params[0].(bool); ok {
\t\t\treload = b
\t\t}
\t}
\tparamsMap := map[string]any{}
\tif len(params) > 1 {
\t\tif m, ok := params[1].(map[string]any); ok && m != nil {
\t\t\tparamsMap = m
\t\t}
\t}
\tr := <-this.LoadMarketsAsync(reload, paramsMap)
\tif r.Err != nil {
\t\treturn nil, r.Err
\t}
\tvar res map[string]MarketInterface = NewMarketsMap(r.Value)
\treturn res, nil
}`;
        writeGo(GLOBAL_WRAPPER_FILE, normalizeGoFileHeader('package ccxt', loadMarkets, this.createGeneratedHeader(), wrappers.join('\n')));
    }

    transpileBaseMethods(ws = false, force = true) {
        const outputs = ws ? [BASE_METHODS_FILE] : [BASE_METHODS_FILE, GLOBAL_WRAPPER_FILE];
        if (skipUpToDateStage('go', 'base methods', force, BASE_INPUTS, outputs)) {
            this.skippedUnchangedExchanges = true;
            return;
        }
        if (!this.base) {
            this.base = printGoBase(TS_BASE_FILE, VIRTUAL_BASE_METHODS);
            writeGo(BASE_METHODS_FILE, this.base.content);
        }
        if (ws || !this.baseSignatures.size) this.createBaseGoWrappers(this.base, ws);
    }

    transpilePredictionBaseMethods(force = true) {
        const file = `${EXCHANGES_FOLDER}/exchange_prediction.go`;
        if (skipUpToDateStage('go', 'prediction base methods', force, [PREDICTION_BASE_FILE, TS_BASE_FILE, './ts/src/base/types.ts'], [file])) return;
        writeGo(file, printGoBase(PREDICTION_BASE_FILE, VIRTUAL_BASE_METHODS, GO_PREDICTION_STRUCT_FIELDS).content);
    }

    createDynamicInstanceFile(ws: boolean, prediction: boolean, force: boolean) {
        const subFolder = ws ? '/pro' : prediction ? '/prediction' : '';
        const file = `${EXCHANGES_FOLDER}${subFolder}/exchange_dynamic.go`;
        if (skipUpToDateStage('go', `dynamic instance file (${subFolder || '/v4'})`, force, ['./exchanges.json'], [file])) return;
        const ids = ws ? exchangeIdsWs : prediction ? predictionIds : ['Exchange', ...exchangeIds];
        const cases = ids.map(id => id === 'Exchange'
            ? '\tcase "Exchange":\n\t\tExchangeItf := NewExchange()\n\t\tExchangeItf.Init(exchangeArgs)\n\t\treturn ExchangeItf, true'
            : `\tcase "${id}":\n\t\t${id}Itf := New${capitalize(id)}(exchangeArgs)\n\t\treturn ${id}Itf, true`);
        const body = [
            `func DynamicallyCreateInstance(exchangeId string, exchangeArgs map[string]any) (${subFolder ? 'ccxt.' : ''}ICoreExchange, bool) {`,
            '\tswitch exchangeId {', ...cases, '\tdefault:', '\t\treturn nil, false', '\t}', '}',
        ].join('\n');
        writeGo(file, normalizeGoFileHeader(`package ccxt${subFolder.slice(1)}`, subFolder ? CCXT_IMPORT : '', this.createGeneratedHeader(), body));
    }

    goCreateExchangeDecl(ids: string[], returnType: string): string {
        const cases = ids.map(id => {
            const ctor = id === 'exchange' ? '&Exchange{}' : `New${capitalize(id)}(options)`;
            return `\tcase "${id}":\n\t\titf := ${ctor}\n\t\treturn itf`;
        });
        return [
            `func CreateExchange(exchangeId string, options map[string]any) ${returnType} {`,
            '\texchangeId = strings.ToLower(exchangeId)', '\tswitch exchangeId {', ...cases, '\tdefault:', '\t\treturn nil', '\t}', '}',
        ].join('\n');
    }

    createTypedInterfaceFile(force: boolean) {
        if (skipUpToDateStage('go', 'typed interface file', force, BASE_INPUTS, [TYPED_INTERFACE_FILE])) return;
        // Rehydrate metadata if the base stage was skipped by the mtime gate.
        if (!this.baseSignatures.size) this.transpileBaseMethods();
        const methods = [...this.baseSignatures].filter(([name]) => INTERFACE_METHODS.includes(name)).map(([, signature]) => `\t${signature}`);
        const iface = ['type IExchange interface {', '\tIBaseExchange', ...methods, '}'].join('\n');
        writeGo(TYPED_INTERFACE_FILE, normalizeGoFileHeader('package ccxt', 'import "strings"', this.createGeneratedHeader(), iface,
            this.goCreateExchangeDecl(['exchange', ...exchangeIds], 'IExchange')));
    }

    createWsTypedInterfaceFile(force: boolean) {
        if (skipUpToDateStage('go', 'ws typed interface file', force, ['./exchanges.json'], [TYPED_WS_INTERFACE_FILE])) return;
        const imports = 'import (\n\tccxt "github.com/ccxt/ccxt/go/v4"\n\t"strings"\n)';
        const iface = 'type IExchange interface {\n\tccxt.IExchange\n}';
        writeGo(TYPED_WS_INTERFACE_FILE, normalizeGoFileHeader('package ccxtpro', imports, this.createGeneratedHeader(), iface,
            this.goCreateExchangeDecl(exchangeIdsWs, 'ccxt.IExchange')));
    }

    transpileProTypes(force: boolean) {
        const file = `${EXCHANGES_FOLDER}/exchange_types.go`;
        const output = `${EXCHANGES_FOLDER}/pro/exchange_types.go`;
        if (skipUpToDateStage('go', 'pro types', force, [file], [output])) return;
        const structs = fs.readFileSync(file, 'utf8').matchAll(/^type\s+(\w+)\s+struct\s*{/gm);
        const aliases = Array.from(structs, ([, name]) => `type ${name} = ccxt.${name}`);
        writeGo(output, normalizeGoFileHeader('package ccxtpro', CCXT_IMPORT, this.createGeneratedHeader(), aliases.join('\n')));
    }

    safeOptionsStructFile(folder: string, namespace: string, ws: boolean) {
        const declarations = [...this.options.values()].filter(option => !this.isPrediction || option.local).map(option => option.declaration);
        if (!ws && !this.isPrediction) declarations.unshift('type Options struct {\n\tParams *map[string]any\n}');
        writeGo(`${folder}/exchange_wrapper_structs.go`, normalizeGoFileHeader(`package ${namespace}`, ws && !this.isPrediction ? CCXT_IMPORT : '',
            this.createGeneratedHeader(), ...declarations));
    }

    private predictionBase(ctx: IRProgramContext): GoPredictionBase {
        const source = sourceFile(ctx, PREDICTION_BASE_FILE);
        const minStartPos = source.text.indexOf('METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT');
        if (minStartPos < 0) throw new Error(`[go-ir] Missing base methods delimiter in ${PREDICTION_BASE_FILE}`);
        const mod = lowerSourceFile(source, ctx.checker, { strict: true, isPrediction: true, minStartPos });
        const inherited: GoPredictionBase = new Map();
        for (const method of mod.classes[0].methods) {
            const retGoType = goChan3Lookup(this.channels, 'Prediction', capitalize(method.name)) ?? 'any';
            inherited.set(method.name, { method, core: { retGoType, requiredCount: 0, params: [] } });
        }
        return inherited;
    }

    transpileDerivedExchangeFiles(ids: string[], ws: boolean, prediction: boolean, force: boolean) {
        const subFolder = (prediction ? '/prediction' : '') + (ws ? '/pro' : '');
        const tsFolder = `./ts/src${subFolder}`;
        const goFolder = EXCHANGES_FOLDER + subFolder;
        const namespace = 'ccxt' + (prediction ? 'prediction' : '') + (ws ? 'pro' : '');
        const files = ids.map(id => `${id}.ts`);
        const dirty = filterDirtyExchangeFiles('go', files, force, file => ({
            tsPath: `${tsFolder}/${file}`, outputs: [`${goFolder}/${basename(file, '.ts')}.go`],
        }));
        if (dirty.length < files.length) this.skippedUnchangedExchanges = true;
        if (!dirty.length) return;
        log.blue('[go-ir] Transpiling', dirty.length, 'exchanges in', tsFolder);
        const paths = dirty.map(file => resolve(tsFolder, file));
        const ctx = createIRProgram(prediction ? [...paths, resolve(PREDICTION_BASE_FILE)] : paths);
        const inherited = prediction ? this.predictionBase(ctx) : new Map();
        const apiFolder = prediction ? `${EXCHANGES_FOLDER}/prediction` : EXCHANGES_FOLDER;
        const byVenue = h141g02ApiStubs(apiFolder, prediction || ws ? 'ccxt.' : '');
        const printer = new GoPrinter();
        this.isPrediction = prediction;
        for (const file of paths) {
            const mod = lowerSourceFile(sourceFile(ctx, file), ctx.checker, { strict: true, isWs: ws, isPrediction: prediction });
            const exchange = basename(file, '.ts');
            // Rendering wrappers registers this venue's shared options. Don't
            // silently write a partial registry if the callback is skipped.
            let registered = false;
            const typedWrappers = (cores: ReadonlyMap<string, GoMethodSig>) => {
                registered = true;
                return this.createGoWrappers(exchange, mod.classes[0].methods, cores, inherited, ws);
            };
            const code = printer.printModule(mod, { namespace, typedWrappers, apiChannels: byVenue.get(capitalize(exchange)) });
            if (!registered) throw new Error(`[go-ir] GoPrinter did not call typedWrappers for ${file}`);
            writeGo(`${goFolder}/${exchange}.go`, code);
        }
        if (this.skippedUnchangedExchanges) {
            log.bright.cyan('[go] Keeping exchange_wrapper_structs.go from the previous full run (incremental run, pass --force to regenerate)');
        } else if (prediction || !this.requested.length) {
            this.safeOptionsStructFile(goFolder, namespace, ws);
        }
        this.isPrediction = false;
    }

    transpileTests(force = true) {
        if (this.noTests) return;
        const testFile = (source: string, mode: GoTestMode, goFile = `${BASE_TESTS_FOLDER}/${basename(source, '.ts')}.go`) => ({
            tsFile: resolve('./ts/src', source), isWs: source.startsWith('pro/'), mode, goFile,
        });
        const list = (folder: string, mode: GoTestMode, exclude: string[] = []) => fs.readdirSync(resolve('./ts/src', folder))
            .filter(name => name.endsWith('.ts') && !exclude.includes(name))
            .map(name => testFile(`${folder}/${name}`, mode));
        const base = list('test/base', 'base', ['test.cryptography.ts'])
            .filter(file => !fs.readFileSync(file.tsFile, 'utf8').includes('// NO_AUTO_TRANSPILE'));
        const exchange = [
            ...list('test/Exchange/base', 'exchange', ['test.throttle.ts']),
            ...list('test/Exchange', 'exchange', ['test.proxies.ts', 'test.fetchLastPrices.ts', 'test.createOrder.ts']),
        ];
        const ws = list('pro/test/Exchange', 'exchange');
        const stages = [
            { name: 'base tests', files: base },
            { name: 'crypto test', files: [testFile('test/base/test.cryptography.ts', 'base')] },
            { name: 'ws orderbook test', files: [testFile('pro/test/base/test.orderBook.ts', 'cache', `${BASE_TESTS_FOLDER}/cache/orderbook.go`)] },
            { name: 'ws cache test', files: [testFile('pro/test/base/test.cache.ts', 'cache', `${BASE_TESTS_FOLDER}/cache/cache.go`)] },
            { name: 'exchange tests', files: [testFile('test/tests.ts', 'main', `${BASE_TESTS_FOLDER}/tests.go`), ...exchange], skip: this.baseTestsOnly },
            { name: 'ws exchange tests', files: ws, skip: this.baseTestsOnly },
        ];
        const inputs = [...testStageInputs(), './build/ir/printers/go/testPrinter.ts'];
        const pending = stages.filter(({ name, files, skip }) => !skip && !skipUpToDateStage('go', name, force, inputs, files.map(file => file.goFile)));
        const registryFile = `${BASE_TESTS_FOLDER}/test.functions.go`;
        const writeRegistry = !skipUpToDateStage('go', 'functions map file', force, inputs, [registryFile]);
        if (!pending.length && !writeRegistry) return;

        // Stage gates control writes only: the printer and registry need every test signature.
        const tests = stages.flatMap(stage => stage.files);
        const ctx = createIRProgram(tests.map(test => test.tsFile));
        const modules = new Map(tests.map(test => [test, lowerSourceFile(sourceFile(ctx, test.tsFile), ctx.checker, { strict: false, isWs: test.isWs })] as const));
        const moduleFor = (test: ReturnType<typeof testFile>) => modules.get(test)!;
        const printer = new GoTestPrinter([...modules.values()], this.createGeneratedHeader());
        const write = (file: string, content: string) => {
            checkCreateFolder(file);
            writeFile(file, content);
        };
        for (const { files } of pending) {
            for (const test of files) write(test.goFile, printer.print(moduleFor(test), test.mode));
        }
        if (writeRegistry) write(registryFile, printer.registry([...base, ...exchange].map(moduleFor), ws.map(moduleFor)));
    }

    transpileWS(force: boolean, prediction = false) {
        if (prediction && !fs.existsSync('./ts/src/prediction/pro')) return;
        // Pro has its own registry, independent of REST and prediction.
        this.options.clear();
        const available = prediction ? predictionWsIds : exchangeIdsWs;
        const ids = this.requested.length ? this.requested.filter(id => available.includes(id)) : available;
        force ||= this.requested.length > 0;
        this.transpileBaseMethods(true, force);
        this.transpileDerivedExchangeFiles(ids, true, prediction, force);
        if (prediction) return;
        this.createDynamicInstanceFile(true, false, force);
        this.transpileProTypes(force);
        this.createWsTypedInterfaceFile(force);
    }

    transpileEverything(force: boolean, prediction = false, examplesOnly = false) {
        const single = this.requested.length === 1;
        force ||= single;
        if (prediction && this.requested.length && !this.requested.some(id => predictionIds.includes(id))) return;
        this.transpileBaseMethods(false, force);
        if (!single && !prediction) {
            this.transpilePredictionBaseMethods(force);
            this.createDynamicInstanceFile(false, false, force);
            this.createTypedInterfaceFile(force);
            const optionsFile = `${EXCHANGES_FOLDER}/exchange_wrapper_structs.go`;
            const existing = fs.existsSync(optionsFile) ? fs.readFileSync(optionsFile, 'utf8') : '';
            const typedInterface = fs.readFileSync(TYPED_INTERFACE_FILE, 'utf8');
            const referencedOptions = Array.from(typedInterface.matchAll(/\b(\w+)Options\b/g), match => match[1]);
            if (missingBaseOptions([...this.options.keys(), ...referencedOptions], existing)) {
                log.bright.cyan('[go] Base options changed; rebuilding the shared options registry');
                force = true;
                this.skippedUnchangedExchanges = false;
            }
        }
        if (!examplesOnly) {
            // Prediction's option declarations are shared: a scoped build must still collect all of them.
            const ids = prediction ? predictionIds : this.requested.length ? this.requested.filter(id => exchangeIds.includes(id)) : exchangeIds;
            this.transpileDerivedExchangeFiles(ids, false, prediction, force);
        }
        if (prediction) {
            this.createDynamicInstanceFile(false, true, force);
            return;
        }
        if (single) return;
        this.transpileEverything(force, true);
        this.transpileTests(force);
        this.transpileErrorHierarchy(force);
        log.bright.green('Transpiled successfully.');
    }
}

// Formatting is a read-only CI check, never a step in code generation.
function resolveGofmt() {
    const candidates = [process.env.CCXT_GOFMT, 'gofmt', process.env.GOROOT && path.join(process.env.GOROOT, 'bin', 'gofmt'), '/usr/local/go/bin/gofmt'];
    return candidates.find(binary => binary && spawnSync(binary, [], { input: 'package x\n', windowsHide: true }).status === 0);
}

function gofmtListFiles(binary: string, targets: string[]) {
    const res = spawnSync(binary, ['-l', ...targets], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
    if (res.error) throw res.error;
    const files = res.stdout.split('\n').map(line => line.trim()).filter(Boolean);
    return { files, status: res.status, stderr: res.stderr.trim() };
}

function runGofmtGate(explicit: string[]) {
    const targets = explicit.length ? explicit : ['go/v4', 'go/tests'].filter(target => fs.existsSync(target));
    if (!targets.length) { console.error('--check-gofmt: nothing to check, no emitted go tree here (go/v4, go/tests)'); process.exit(2); }
    const gofmt = resolveGofmt();
    if (!gofmt) { console.error('--check-gofmt: gofmt not found (looked at $CCXT_GOFMT, PATH, $GOROOT/bin, /usr/local/go/bin)'); process.exit(2); }
    const listed = gofmtListFiles(gofmt, targets);
    if (listed.files.length || listed.status !== 0) {
        console.error('--check-gofmt:', listed.files.length ? `${listed.files.length} file(s) are not gofmt-clean:` : `gofmt exited ${listed.status}:`);
        for (const file of listed.files) console.error('  ' + file);
        if (listed.stderr) console.error(listed.stderr);
        process.exit(1);
    }
    console.log(`--check-gofmt: clean (${gofmt} -l ${targets.join(' ')})`);
}

function selfTest(driver: NewTranspiler) {
    assert.deepEqual(goPredictionEndpointBodySelfTest(), []);
    assert.equal(missingBaseOptions(['WatchADLRank'], ''), true);
    assert.equal(missingBaseOptions(['WatchADLRank'], 'type WatchADLRankOptionsStruct struct {'), false);
    const src = `export default class demo extends Exchange {
        getCount(): number { return 7; }
        getBroad(): Dict {
            return {
                'Invalid InstrumentId': 1,
                'This endpoint requires 2FACode along with the payload': 2,
            };
        }
        async fetchCount(limit: number = 1): Promise<number> { return limit; }
    }
    function testDemo() { const n = 7; }
    function testSetup(exchangeId: string) { const exchange = initExchange(exchangeId, {}, false); }`;
    const { sourceFile, checker } = createInMemoryIRProgram(src, 'ts/src/demo.ts');
    const mod = lowerSourceFile(sourceFile, checker, { strict: true });
    const code = new GoPrinter().printModule(mod, {
        typedWrappers: cores => driver.createGoWrappers('demo', mod.classes[0].methods, cores, new Map(), false),
    });
    assert.match(code, /func \(this \*Demo\) GetCount\(\) int64 \{\n\treturn 7\n\}/);
    assert.ok(code.includes('"Invalid InstrumentId": 1,\n\t\t"This endpoint requires 2FACode along with the payload": 2,'));
    assert.ok(code.includes('FetchCount(options ...FetchCountOptions) (float64, error) {\n\n\topts := FetchCountOptionsStruct{}\n\n'));
    assert.ok(code.includes('r := <-this.FetchCountAsync(opts.Limit)'));
    const tests = new GoTestPrinter([mod], driver.createGeneratedHeader()).print(mod, 'base');
    assert.match(tests, /func TestDemo\(\)/);
    assert.ok(tests.includes('InitExchange(*exchangeId, map[string]any{}, false)'));
    const gofmt = resolveGofmt();
    if (gofmt) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccxt-check-gofmt-'));
        try {
            fs.writeFileSync(path.join(dir, 'clean.go'), code);
            fs.writeFileSync(path.join(dir, 'dirty.go'), 'package x\n\nfunc F()  int {\n        return 1\n}\n');
            const listed = gofmtListFiles(gofmt, [dir]);
            assert.equal(listed.status, 0, listed.stderr);
            assert.deepEqual(listed.files.map(file => basename(file)), ['dirty.go']);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    console.log('SELF-TEST PASSED');
}

function runMain() {
    const has = (flag: string) => process.argv.includes(flag);
    const requested = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
    if (has('--check-gofmt') && !has('--self-test')) return runGofmtGate(requested);
    const predictionOnly = requested.length > 0 && requested.every(id => predictionIds.includes(id) && !exchangeIds.includes(id));
    const prediction = has('--prediction') || predictionOnly;
    const force = has('--force');
    const both = has('--rest-and-ws');
    const driver = new NewTranspiler(requested, has('--noTests'), has('--baseTests'));
    try {
        if (has('--self-test')) {
            selfTest(driver);
        } else if (has('--baseClass')) {
            driver.transpileBaseMethods();
            driver.transpilePredictionBaseMethods();
        } else if (both || has('--ws')) {
            if (both) driver.transpileEverything(force, prediction, has('--examples'));
            if (!prediction) driver.transpileWS(force);
            if (prediction || !requested.length) driver.transpileWS(force, true);
        } else if (has('--test') || has('--tests') || has('--baseTests')) {
            driver.transpileTests();
        } else {
            driver.transpileEverything(force, prediction, has('--examples'));
        }
    } finally {
        driver.destroy();
    }
}

if (isMainEntry(import.meta.url)) runMain();
