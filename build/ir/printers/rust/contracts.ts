// Rust contracts from rust/ccxt-common/src/{exchange,exchange_stubs,exchange_generated,prediction_exchange_generated,types}.rs.

import { isNullableType, unwrapNullable, type IRMethod, type IRParam, type IRType } from '../../types.js';
import { coerce, irTypeToRustTy, rustIdent, rustMethodIdent, rustTyToSyntax, typed, type RustTy } from './types.js';

// ---------------------------------------------------------------------------
// Typed unified methods & Rust Result<T> return mapping
// ---------------------------------------------------------------------------

// Group by the *Rust* contract: some TS overrides omit the annotation or
// declare a different result (e.g. setLeverage, fetchStatus, fetchMarketsWs).
// Only the public methods belong here, not the Rust-only _non_virtual shims.
const UNIFIED_METHODS_BY_RESULT: Record<string, string[]> = {
    void: ['setSandboxMode', 'enableDemoTrading'],
    Int: ['fetchTime'],
    Str: ['fetchOrderStatus'],
    Dict: ['fetchTradingLimits', 'setLeverage', 'setPositionMode', 'setMarginMode', 'fetchTransactionFees', 'cancelAllOrdersAfter'],
    any: [
        'unWatchOrders', 'unWatchTrades', 'unWatchTradesForSymbols', 'unWatchOHLCV', 'unWatchOHLCVForSymbols',
        'unWatchOrderBook', 'unWatchOrderBookForSymbols', 'unWatchPositions', 'unWatchTicker', 'unWatchTickers',
        'unWatchMarkPrice', 'unWatchMarkPrices', 'unWatchFundingRate', 'unWatchFundingRates', 'unWatchMyTrades', 'unWatchBidsAsks',
    ],
    Status: ['fetchStatus'],
    Markets: ['loadMarkets'],
    Market: ['market'],
    'Market[]': ['fetchMarkets', 'fetchMarketsWs'],
    Currencies: ['fetchCurrencies', 'fetchCurrenciesWs', 'fetchConvertCurrencies'],
    Ticker: ['fetchTicker', 'fetchTickerWs', 'fetchMarkPrice', 'watchTicker', 'watchMarkPrice'],
    Tickers: [
        'fetchTickers', 'fetchTickersWs', 'fetchSpotTickers', 'fetchContractTickers', 'fetchBidsAsks', 'fetchMarkPrices',
        'watchTickers', 'watchBidsAsks', 'watchMarkPrices',
    ],
    LastPrices: ['fetchLastPrices'],
    OrderBook: ['fetchOrderBook', 'fetchOrderBookWs', 'watchOrderBook', 'watchOrderBookForSymbols'],
    OrderBooks: ['fetchOrderBooks'],
    OrderBookL3: ['fetchL3OrderBook'],
    'Trade[]': [
        'fetchTrades', 'fetchTradesWs', 'fetchMyTrades', 'fetchMyTradesWs', 'fetchOrderTrades',
        'watchTrades', 'watchTradesForSymbols', 'watchMyTrades', 'watchMyTradesForSymbols',
    ],
    'OHLCV[]': [
        'fetchOHLCV', 'fetchSpotOHLCV', 'fetchContractOHLCV', 'fetchOHLCVWs', 'watchOHLCV',
        'fetchMarkOHLCV', 'fetchIndexOHLCV', 'fetchPremiumIndexOHLCV',
    ],
    OHLCVsBySymbol: ['watchOHLCVForSymbols'],
    Balances: ['fetchBalance', 'fetchBalanceWs', 'watchBalance', 'fetchPartialBalance', 'fetchFreeBalance', 'fetchUsedBalance', 'fetchTotalBalance'],
    Order: [
        'fetchOrder', 'fetchOpenOrder', 'fetchClosedOrder', 'fetchOrderWithClientOrderId', 'fetchUnifiedOrder',
        'createOrder', 'createTwapOrder', 'createLimitOrder', 'createLimitBuyOrder', 'createLimitSellOrder',
        'createMarketOrder', 'createMarketBuyOrder', 'createMarketSellOrder',
        'createMarketOrderWithCost', 'createMarketBuyOrderWithCost', 'createMarketSellOrderWithCost',
        'createPostOnlyOrder', 'createReduceOnlyOrder', 'createStopOrder', 'createStopLimitOrder', 'createStopMarketOrder',
        'createTriggerOrder', 'createStopLossOrder', 'createTakeProfitOrder', 'createOrderWithTakeProfitAndStopLoss',
        'createTrailingAmountOrder', 'createTrailingPercentOrder', 'closePosition',
        'editOrder', 'editLimitOrder', 'editLimitBuyOrder', 'editLimitSellOrder', 'editOrderWithClientOrderId',
        'cancelOrder', 'cancelSpotOrder', 'cancelContractOrder', 'cancelOrderWithClientOrderId', 'cancelUnifiedOrder',
        'fetchOrderWs', 'editOrderWs', 'cancelOrderWs', 'createOrderWs', 'createLimitOrderWs',
        'createLimitBuyOrderWs', 'createLimitSellOrderWs', 'createMarketOrderWs', 'createMarketOrderWithCostWs',
        'createMarketBuyOrderWs', 'createMarketSellOrderWs', 'createPostOnlyOrderWs', 'createReduceOnlyOrderWs',
        'createStopOrderWs', 'createStopLimitOrderWs', 'createStopMarketOrderWs', 'createTriggerOrderWs',
        'createStopLossOrderWs', 'createTakeProfitOrderWs', 'createOrderWithTakeProfitAndStopLossWs',
        'createTrailingAmountOrderWs', 'createTrailingPercentOrderWs',
    ],
    'Order[]': [
        'fetchOrders', 'fetchOpenOrders', 'fetchClosedOrders', 'fetchCanceledOrders', 'fetchCanceledAndClosedOrders',
        'createOrders', 'createSpotOrders', 'createContractOrders', 'editOrders', 'cancelOrders', 'cancelOrdersForSymbols',
        'cancelOrdersWithClientOrderIds', 'cancelAllOrders', 'cancelAllSpotOrders', 'cancelAllContractOrders',
        'watchOrders', 'watchOrdersForSymbols', 'createOrdersWs', 'cancelOrdersWs', 'cancelAllOrdersWs',
        'fetchOrdersWs', 'fetchOpenOrdersWs', 'fetchClosedOrdersWs', 'fetchOrdersByStatusWs',
    ],
    Position: ['fetchPosition', 'watchPosition'],
    'Position[]': [
        'fetchPositions', 'fetchPositionHistory', 'fetchPositionsHistory', 'fetchPositionsRisk', 'closeAllPositions',
        'fetchPositionsForSymbol', 'fetchPositionsForSymbolWs', 'fetchPositionWs', 'fetchPositionsWs', 'watchPositions', 'watchPositionForSymbols',
    ],
    PositionModeInfo: ['fetchPositionMode'],
    ADL: ['fetchADLRank', 'fetchPositionADLRank', 'watchADLRank', 'watchPositionADLRank'],
    'ADL[]': ['fetchPositionsADLRank', 'watchPositionsADLRank'],
    ADLEvent: ['watchADLEvent', 'watchMyADLEvent'],
    'ADLEvent[]': ['watchADLEvents', 'watchMyADLEvents'],
    FundingRate: ['fetchFundingRate', 'fetchFundingInterval', 'watchFundingRate'],
    FundingRates: ['fetchFundingRates', 'fetchFundingIntervals', 'watchFundingRates', 'watchFundingRatesForSymbols'],
    'FundingRateHistory[]': ['fetchFundingRateHistory'],
    'FundingHistory[]': ['fetchFundingHistory'],
    Leverage: ['fetchLeverage'],
    Leverages: ['fetchLeverages'],
    LeverageTiers: ['fetchLeverageTiers'],
    'LeverageTier[]': ['fetchMarketLeverageTiers'],
    MarginMode: ['fetchMarginMode'],
    MarginModes: ['fetchMarginModes'],
    MarginModification: ['addMargin', 'reduceMargin', 'setMargin'],
    'MarginModification[]': ['fetchMarginAdjustmentHistory'],
    OpenInterest: ['fetchOpenInterest'],
    OpenInterests: ['fetchOpenInterests'],
    'OpenInterest[]': ['fetchOpenInterestHistory'],
    'Liquidation[]': [
        'fetchLiquidations', 'fetchMyLiquidations', 'watchLiquidations', 'watchLiquidationsForSymbols',
        'watchMyLiquidations', 'watchMyLiquidationsForSymbols',
    ],
    Greeks: ['fetchGreeks'],
    AllGreeks: ['fetchAllGreeks'],
    OptionContract: ['fetchOption'],
    OptionChain: ['fetchOptionChain'],
    'Account[]': ['fetchAccounts'],
    'LedgerEntry[]': ['fetchLedger'],
    LedgerEntry: ['fetchLedgerEntry'],
    Transaction: ['fetchDeposit', 'fetchWithdrawal', 'withdraw', 'withdrawWs'],
    'Transaction[]': ['fetchDeposits', 'fetchWithdrawals', 'fetchDepositsWithdrawals', 'fetchTransactions', 'fetchDepositsWs', 'fetchWithdrawalsWs'],
    DepositAddress: ['fetchDepositAddress', 'createDepositAddress', 'fetchContractDepositAddress'],
    'DepositAddress[]': ['fetchDepositAddresses'],
    DepositAddresses: ['fetchDepositAddressesByNetwork'],
    Transfer: ['transfer', 'fetchTransfer'],
    'Transfer[]': ['fetchTransfers'],
    TradingFee: ['fetchTradingFee'],
    TradingFees: ['fetchTradingFees', 'fetchTradingFeesWs'],
    DepositWithdrawFee: ['fetchDepositWithdrawFee'],
    DepositWithdrawFees: ['fetchDepositWithdrawFees'],
    BorrowRate: ['fetchCrossBorrowRate'],
    CrossBorrowRates: ['fetchCrossBorrowRates'],
    IsolatedBorrowRate: ['fetchIsolatedBorrowRate'],
    IsolatedBorrowRates: ['fetchIsolatedBorrowRates'],
    'BorrowInterest[]': ['fetchBorrowInterest'],
    LongShortRatio: ['fetchLongShortRatio'],
    'LongShortRatio[]': ['fetchLongShortRatioHistory'],
    MarginLoan: ['borrowCrossMargin', 'repayCrossMargin', 'borrowIsolatedMargin', 'repayIsolatedMargin', 'borrowMargin', 'repayMargin'],
    Conversion: ['fetchConvertQuote', 'createConvertTrade', 'fetchConvertTrade'],
    'Conversion[]': ['fetchConvertTradeHistory'],
    PredictionEvent: ['fetchEvent'],
    'PredictionEvent[]': ['fetchEvents'],
    'PredictionSettlement[]': ['fetchSettlements'],
};

const unifiedResults = new Map<string, string>();
const resultRecords = new Set<string>(['Currency']);
for (const [result, methods] of Object.entries(UNIFIED_METHODS_BY_RESULT)) {
    for (const method of methods) unifiedResults.set(method, result);
    if (!['void', 'Int', 'Str', 'Dict', 'any'].includes(result)) {
        resultRecords.add(result.endsWith('[]') ? result.slice(0, -2) : result);
    }
}
export const TYPED_UNIFIED_METHODS = new Set(unifiedResults.keys());

// Prediction orders, positions, ticks and trades use the ordinary Rust records.
const RESULT_ALIASES = new Map<string, string>([
    ['MarketInterface', 'Market'], ['Dictionary<Market>', 'Markets'], ['Balance', 'Balances'],
    ['Dictionary<Dictionary<OHLCV[]>>', 'OHLCVsBySymbol'], ['TransferEntry', 'Transfer'],
    ['TradingFeeInterface', 'TradingFee'], ['CrossBorrowRate', 'BorrowRate'], ['Option', 'OptionContract'],
    ['PredictionTicker', 'Ticker'], ['PredictionTickers', 'Tickers'], ['PredictionOrderBook', 'OrderBook'],
    ['PredictionTrade', 'Trade'], ['PredictionOrder', 'Order'], ['PredictionPosition', 'Position'],
    ['PredictionTradingFee', 'TradingFee'], ['PredictionOpenInterest', 'OpenInterest'],
]);

export function tsReturnToRustResultType(rawRet: string | undefined, irType: IRType, methodName?: string): string {
    const t = irType.kind === 'promise' ? irType.inner : irType;
    const annotation = (rawRet ?? '').trim();
    const raw = unifiedResults.get(methodName ?? '') ?? (annotation.startsWith('Promise<') && annotation.endsWith('>')
        ? annotation.slice('Promise<'.length, -1).trim() : annotation);
    switch (raw) {
    case 'Int': return 'Option<i64>';
    case 'Str': return 'Option<String>';
    case 'Dict': case '{}': return 'Option<crate::value::Dict>';
    case 'void': case 'undefined': return '()';
    case 'any': case 'unknown': return 'crate::Value';
    }
    const array = raw.endsWith('[]') || (!raw && t.kind === 'array');
    const elem = t.kind === 'array' ? t.elem : t;
    const name = raw ? (array ? raw.slice(0, -2) : raw) : (elem.kind === 'struct' ? elem.name : '');
    const record = RESULT_ALIASES.get(name) ?? name;
    if (resultRecords.has(record)) return array ? `Vec<crate::types::${record}>` : `crate::types::${record}`;
    if (t.kind === 'void') return '()';
    if (t.kind === 'dict') return 'Option<crate::value::Dict>';
    if (t.kind === 'nullable' && t.inner.kind === 'int') return 'Option<i64>';
    if (t.kind === 'nullable' && t.inner.kind === 'string') return 'Option<String>';
    return 'crate::Value';
}

// ---------------------------------------------------------------------------
// Typed unified parameter specs (NO `let mut x: Value` re-boxing!)
// ---------------------------------------------------------------------------

export interface TypedParamSpec {
    rustName: string;
    /** Exact Rust signature parameter type. */
    rustSigType: string;
    /** Local RustTy inside the method body after prologue binding. */
    bodyTy: RustTy;
    /** Binding statement emitted before `call_typed(async move { ... })`, or null if param is already owned & typed. */
    prologueBind: string | null;
    /** Expression extracting the typed Rust parameter from `args: &[crate::Value]` at `idx` (zero closures). */
    fromDynArg: (idx: number) => string;
    /** Convert a Value expression at a direct call site for structured unified parameters. */
    fromValue?: (value: string) => string;
}

export function buildTypedParamSpec(p: IRParam, isLast: boolean): TypedParamSpec {
    const rustName = rustIdent(p.name);
    const raw = (p.rawTypeName ?? '').trim();
    const isParams = isLast && (p.name === 'params' || raw === 'Dict' || raw === 'object');
    if (isParams) {
        return {
            rustName,
            rustSigType: 'impl Into<crate::Params> + Send',
            bodyTy: 'Dict',
            prologueBind: `let mut ${rustName}: crate::value::Dict = if let Value::Dict(__d) = ${rustName}.into().into_value() { __d } else { crate::value::Dict::default() };`,
            fromDynArg: (idx) => `crate::Params::from(args.get(${idx}).cloned().unwrap_or(crate::Value::Null))`,
        };
    }
    const hasDefault = p.defaultValue !== undefined || p.isOptional;
    // The required `market(symbol: Str)` and `loadMarkets(reload = false)`
    // use &str and bool respectively, not the nullable TS signature.
    const required = (p.name === 'symbol' && raw === 'Str' && !hasDefault) || p.name === 'reload';
    const nullable = !required && (isNullableType(p.type) || hasDefault || raw === 'Str' || raw === 'Int' || raw === 'Num' || raw === 'Strings' || raw === 'Bool' || raw === 'NullableDict');
    const inner = unwrapNullable(p.type);

    if (raw === 'string[][]') {
        const fromValue = (value: string): string => `(${value}).as_array().into_iter().flatten().map(crate::Value::to_opt_str_vec).map(Option::unwrap_or_default).collect::<Vec<Vec<String>>>()`;
        return {
            rustName,
            rustSigType: 'Vec<Vec<String>>',
            bodyTy: 'List',
            prologueBind: `let mut ${rustName}: crate::value::List = std::sync::Arc::new(${rustName}.into_iter().map(Some).map(Value::from).collect());`,
            fromDynArg: (idx) => fromValue(`args.get(${idx}).unwrap_or(&crate::Value::Null)`),
            fromValue,
        };
    }
    if (raw === 'OrderRequest[]' || raw === 'PredictionOrderRequest[]' || raw === 'CancellationRequest[]' || raw === 'Order') {
        const item = raw === 'CancellationRequest[]' ? 'CancellationRequest' : 'OrderRequest';
        const rustSigType = raw === 'Order' ? 'crate::types::Order' : `Vec<crate::types::${item}>`;
        const fromValue = (value: string): string => `<${rustSigType} as crate::types::FromRaw>::from_raw(${value})`;
        return {
            rustName,
            rustSigType,
            bodyTy: raw === 'Order' ? 'Value' : 'List',
            prologueBind: raw === 'Order'
                ? `let mut ${rustName} = ${rustName}.raw;`
                : `let mut ${rustName}: crate::value::List = std::sync::Arc::new(${rustName}.into_iter().map(crate::types::IntoRaw::into_raw).collect());`,
            fromDynArg: (idx) => fromValue(`args.get(${idx}).cloned().unwrap_or_default()`),
            fromValue,
        };
    }
    if (raw === 'Strings' || raw === 'string[]' || (inner.kind === 'array' && unwrapNullable(inner.elem).kind === 'string')) {
        if (nullable) {
            return {
                rustName,
                rustSigType: 'Option<Vec<String>>',
                bodyTy: 'OptList',
                prologueBind: `let mut ${rustName}: Option<crate::value::List> = if let Some(__v) = ${rustName} { Some(std::sync::Arc::new(__v.into_iter().map(Value::from).collect::<Vec<Value>>())) } else { None };`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::to_opt_str_vec)`,
            };
        }
        return {
            rustName,
            rustSigType: 'Vec<String>',
            bodyTy: 'List',
            prologueBind: `let mut ${rustName}: crate::value::List = std::sync::Arc::new(${rustName}.into_iter().map(Value::from).collect::<Vec<Value>>());`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::to_opt_str_vec).unwrap_or_default()`,
        };
    }
    if (raw === 'Int' || raw === 'int' || inner.kind === 'int') {
        if (nullable) {
            return {
                rustName,
                rustSigType: 'Option<i64>',
                bodyTy: 'OptI64',
                prologueBind: `let mut ${rustName}: Option<i64> = ${rustName};`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_i64)`,
            };
        }
        return {
            rustName,
            rustSigType: 'i64',
            bodyTy: 'i64',
            prologueBind: `let mut ${rustName}: i64 = ${rustName};`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_i64).unwrap_or(0)`,
        };
    }
    if (raw === 'Num' || raw === 'number' || inner.kind === 'float') {
        if (nullable) {
            return {
                rustName,
                rustSigType: 'Option<f64>',
                bodyTy: 'OptF64',
                prologueBind: `let mut ${rustName}: Option<f64> = ${rustName};`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_f64)`,
            };
        }
        return {
            rustName,
            rustSigType: 'f64',
            bodyTy: 'f64',
            prologueBind: `let mut ${rustName}: f64 = ${rustName};`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_f64).unwrap_or(0.0)`,
        };
    }
    if (raw === 'Bool' || raw === 'boolean' || inner.kind === 'bool' || p.name === 'reload') {
        if (nullable) {
            return {
                rustName,
                rustSigType: 'Option<bool>',
                bodyTy: 'OptBool',
                prologueBind: `let mut ${rustName}: Option<bool> = ${rustName};`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_bool)`,
            };
        }
        return {
            rustName,
            rustSigType: 'bool',
            bodyTy: 'bool',
            prologueBind: `let mut ${rustName}: bool = ${rustName};`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_bool).unwrap_or(false)`,
        };
    }
    if (raw === 'Str' || raw === 'string' || raw === 'OrderType' || raw === 'OrderSide' || inner.kind === 'string' || p.name === 'timeframe') {
        // Dynamic callers can supply numeric IDs. Borrow strings and retain
        // the decimal text of numbers for the duration of the awaited call.
        const fromText = (idx: number) => `args.get(${idx}).and_then(crate::Value::as_text).as_deref()`;
        // Note: if parameter has a non-null string default (e.g. timeframe: string = '1m'),
        // Rust unified signature takes Option<&str>, and body binds owned String with default!
        if (nullable) {
            if (p.defaultValue && p.defaultValue.kind === 'strLit') {
                const defLit = JSON.stringify(p.defaultValue.value);
                return {
                    rustName,
                    rustSigType: 'Option<&str>',
                    bodyTy: 'String',
                    prologueBind: `let mut ${rustName}: String = ${rustName}.unwrap_or(${defLit}).to_string();`,
                    fromDynArg: fromText,
                };
            }
            return {
                rustName,
                rustSigType: 'Option<&str>',
                bodyTy: 'OptString',
                prologueBind: `let mut ${rustName}: Option<String> = ${rustName}.map(str::to_owned);`,
                fromDynArg: fromText,
            };
        }
        return {
            rustName,
            rustSigType: '&str',
            bodyTy: 'String',
            prologueBind: `let mut ${rustName}: String = ${rustName}.to_string();`,
            fromDynArg: (idx) => `${fromText(idx)}.unwrap_or_default()`,
        };
    }
    return {
        rustName,
        rustSigType: 'Value',
        bodyTy: 'Value',
        prologueBind: `let mut ${rustName}: Value = ${rustName};`,
        fromDynArg: (idx) => `args.get(${idx}).cloned().unwrap_or(crate::Value::Null)`,
    };
}

// ---------------------------------------------------------------------------
// Non-unified inherent method signature derivation (shared by def & call sites)
// ---------------------------------------------------------------------------

export interface NonUnifiedMethodSig {
    paramTys: RustTy[];
    retTy: RustTy;
    /** Base traits pack the TS parameters after fixedArgs into optional_args. */
    fixedArgs?: BaseDefArgKind[];
    restKind?: BaseCallSpec['restKind'];
    /** Trait output when it differs from the body/call carrier retTy. */
    nativeRetType?: string;
    isAsync?: boolean;
    mutSelf?: boolean;
    boxed?: boolean;
}

export function deriveNonUnifiedSig(params: Array<{ name: string; type: IRType; rawTypeName?: string; defaultValue?: unknown; isOptional?: boolean }>, returnType: IRType, rawReturnTypeName: string | undefined, methodName: string, isWs: boolean): NonUnifiedMethodSig {
    const snake = rustMethodIdent(methodName);
    if (snake === 'handle_delta') {
        return { paramTys: ['SideRef', 'Value'], retTy: 'Void' };
    }
    const paramTys: RustTy[] = params.map((p, index) => {
        // Unlike unified options, the transport's fourth argument is the raw
        // endpoint payload. Batch endpoints supply an array despite TS's Dict.
        if (index === 3 && (snake === 'sign' || snake === 'request' || snake === 'fetch2')) {
            return 'Value';
        }
        const pt = unwrapNullable(p.type);
        if ((pt.kind === 'class' && pt.name === 'Client') || (isWs && p.name === 'client')) {
            return 'ClientHandle';
        }
        if (pt.kind === 'class' && pt.name === 'OrderBookSide') {
            return 'Side';
        }
        let ty = irTypeToRustTy(p.type, p.rawTypeName);
        if (p.defaultValue !== undefined || p.isOptional) {
            // Keep non-null default types (like `priceKey: number = 0`, `bidsKey: string = 'bids'`, `params: Dict = {}`)
            // as their base type; call sites pass defaults when omitted.
            if ((p.defaultValue as { kind?: string } | undefined)?.kind === 'nullLit') {
                ty = makeOptionalTyIfNotAlready(ty);
            }
        }
        return ty;
    });
    // The WS loader accepts only integer indices. REST snapshot parsers
    // return plain records, never the live shared order-book marker.
    if (methodName === 'getCacheIndex') return { paramTys, retTy: 'i64' };
    if (methodName === 'parseOrderBook') return { paramTys, retTy: 'Dict' };
    // Prediction venues annotate this override Promise<any>, but the base
    // and its super shim both return the optional market, not a Result.
    const retTy = methodName === 'fetchOutcome' ? 'OptMarket' : irTypeToRustTy(returnType, rawReturnTypeName);
    return { paramTys, retTy };
}

function makeOptionalTyIfNotAlready(ty: RustTy): RustTy {
    switch (ty) {
    case 'String': return 'OptString';
    case 'i64': return 'OptI64';
    case 'f64': return 'OptF64';
    case 'bool': return 'OptBool';
    case 'Dict': return 'OptDict';
    case 'List': return 'OptList';
    case 'Bytes': return 'OptBytes';
    case 'Market': return 'OptMarket';
    case 'Currency': return 'OptCurrency';
    case 'Cache': return 'OptCache';
    case 'Book': return 'OptBook';
    default: return ty;
    }
}

/** Extract a typed non-unified argument from `args: &[crate::Value]` (for `call_dynamic` / `dispatch_ws_handler`). */
export function dynArgExtract(ty: RustTy, idx: number, copiedRef: boolean): string {
    const getVal = copiedRef
        ? `args.get(${idx}).copied().cloned().unwrap_or(crate::Value::Null)`
        : `args.get(${idx}).cloned().unwrap_or(crate::Value::Null)`;
    const getRef = copiedRef
        ? `args.get(${idx}).copied().unwrap_or(&crate::Value::Null)`
        : `args.get(${idx}).unwrap_or(&crate::Value::Null)`;
    switch (ty) {
    case 'Value': return getVal;
    case 'String': return `(${getRef}).as_text().as_deref().unwrap_or("").to_string()`;
    case 'OptString': return `(${getRef}).as_text().map(std::borrow::Cow::into_owned)`;
    case 'i64': return `(${getRef}).as_i64().unwrap_or(0)`;
    case 'OptI64': return `(${getRef}).as_i64()`;
    case 'f64': return `(${getRef}).as_f64().unwrap_or(0.0)`;
    case 'OptF64': return `(${getRef}).as_f64()`;
    case 'bool': return `(${getRef}).as_bool().unwrap_or(false)`;
    case 'OptBool': return `(${getRef}).as_bool()`;
    case 'Dict': return `(if let Value::Dict(__d) = ${getRef} { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() })`;
    case 'OptDict': return `(if let Value::Dict(__d) = ${getRef} { Some(std::sync::Arc::clone(__d)) } else { None })`;
    case 'List': return `(if let Value::Arr(__a) = ${getRef} { std::sync::Arc::clone(__a) } else { crate::value::List::default() })`;
    case 'OptList': return `(if let Value::Arr(__a) = ${getRef} { Some(std::sync::Arc::clone(__a)) } else { None })`;
    case 'Bytes': return `(if let Value::Arr(__a) = ${getRef} { crate::value::Bytes(std::sync::Arc::clone(__a)) } else { crate::value::Bytes::default() })`;
    case 'OptBytes': return `(if let Value::Arr(__a) = ${getRef} { Some(crate::value::Bytes(std::sync::Arc::clone(__a))) } else { None })`;
    case 'Market': return `crate::types::Market::from_value(${getVal})`;
    case 'OptMarket': return `(if matches!(${getRef}, Value::Null) { None } else { Some(crate::types::Market::from_value(${getVal})) })`;
    case 'Currency': return `crate::types::Currency::from_value(${getVal})`;
    case 'OptCurrency': return `(if matches!(${getRef}, Value::Null) { None } else { Some(crate::types::Currency::from_value(${getVal})) })`;
    case 'ClientHandle': return `crate::pro::ws_client::ClientHandle::from_value(${getRef})`;
    case 'Side': return `crate::pro::order_book::Side::of(${getVal})`;
    case 'SideRef': return `&mut crate::pro::order_book::Side::of(${getVal})`;
    case 'OptCache': return `Option::<crate::pro::cache::Cache>::from(${getVal})`;
    case 'OptBook': return `Option::<crate::pro::order_book::Book>::from(${getVal})`;
    default: return getVal;
    }
}

// ---------------------------------------------------------------------------
// Exchange struct fields (rust/ccxt-common/src/exchange.rs)
// ---------------------------------------------------------------------------

export type ExchangeFieldKind =
    | 'opt_string'
    | 'dict'
    | 'opt_dict'
    | 'list'
    | 'value'
    | 'book_map'
    | 'cache_map'
    | 'cache_shelf'
    | 'opt_cache';

export const EXCHANGE_FIELDS: Record<string, { rustField: string; kind: ExchangeFieldKind }> = {
    id: { rustField: 'id', kind: 'value' },
    apiKey: { rustField: 'apiKey', kind: 'opt_string' },
    secret: { rustField: 'secret', kind: 'opt_string' },
    password: { rustField: 'password', kind: 'value' },
    uid: { rustField: 'uid', kind: 'value' },
    walletAddress: { rustField: 'walletAddress', kind: 'opt_string' },
    privateKey: { rustField: 'privateKey', kind: 'value' },
    newUpdates: { rustField: 'newUpdates', kind: 'value' },
    options: { rustField: 'options', kind: 'dict' },
    urls: { rustField: 'urls', kind: 'dict' },
    headers: { rustField: 'headers', kind: 'value' },
    exceptions: { rustField: 'exceptions', kind: 'value' },
    markets: { rustField: 'markets', kind: 'opt_dict' },
    markets_by_id: { rustField: 'markets_by_id', kind: 'opt_dict' },
    // PredictionExchange embeds Exchange; these fields belong to the outer struct.
    outcomes: { rustField: 'exchange.outcomes', kind: 'opt_dict' },
    outcomes_by_id: { rustField: 'exchange.outcomes_by_id', kind: 'value' },
    events: { rustField: 'exchange.events', kind: 'value' },
    events_by_slug: { rustField: 'exchange.events_by_slug', kind: 'value' },
    currencies: { rustField: 'currencies', kind: 'dict' },
    currencies_by_id: { rustField: 'currencies_by_id', kind: 'opt_dict' },
    symbols: { rustField: 'symbols', kind: 'list' },
    timeframes: { rustField: 'timeframes', kind: 'opt_dict' },
    networkAliases: { rustField: 'networkAliases', kind: 'dict' },
    httpExceptions: { rustField: 'httpExceptions', kind: 'dict' },
    userAgents: { rustField: 'userAgents', kind: 'dict' },
    fetchHistoryCache: { rustField: 'fetchHistoryCache', kind: 'list' },
    has: { rustField: 'has', kind: 'dict' },
    fees: { rustField: 'fees', kind: 'dict' },
    precisionMode: { rustField: 'precisionMode', kind: 'value' },
    paddingMode: { rustField: 'paddingMode', kind: 'value' },
    orderbooks: { rustField: 'orderbooks', kind: 'book_map' },
    ohlcvs: { rustField: 'ohlcvs', kind: 'cache_shelf' },
    trades: { rustField: 'trades', kind: 'cache_map' },
    positionsByType: { rustField: 'positionsByType', kind: 'cache_map' },
    orders: { rustField: 'orders', kind: 'opt_cache' },
    myTrades: { rustField: 'myTrades', kind: 'opt_cache' },
    tickers: { rustField: 'tickers', kind: 'dict' },
    balance: { rustField: 'balance', kind: 'dict' },
    positions: { rustField: 'positions', kind: 'opt_cache' },
    fundingRates: { rustField: 'fundingRates', kind: 'value' },
    bidsasks: { rustField: 'bidsasks', kind: 'value' },
    liquidations: { rustField: 'liquidations', kind: 'opt_cache' },
    myLiquidations: { rustField: 'myLiquidations', kind: 'opt_cache' },
    triggerOrders: { rustField: 'triggerOrders', kind: 'opt_cache' },
};

// ---------------------------------------------------------------------------
// Market & Currency struct fields (rust/ccxt-common/src/types.rs)
// ---------------------------------------------------------------------------

export const MARKET_FIELDS: Record<string, { rustField: string; ty: RustTy }> = {
    id: { rustField: 'id', ty: 'OptString' },
    symbol: { rustField: 'symbol', ty: 'String' },
    base: { rustField: 'base', ty: 'String' },
    quote: { rustField: 'quote', ty: 'String' },
    settle: { rustField: 'settle', ty: 'OptString' },
    baseId: { rustField: 'base_id', ty: 'OptString' },
    quoteId: { rustField: 'quote_id', ty: 'OptString' },
    settleId: { rustField: 'settle_id', ty: 'OptString' },
    type: { rustField: 'market_type', ty: 'String' },
    spot: { rustField: 'spot', ty: 'bool' },
    margin: { rustField: 'margin', ty: 'OptBool' },
    swap: { rustField: 'swap', ty: 'bool' },
    future: { rustField: 'future', ty: 'bool' },
    option: { rustField: 'option', ty: 'bool' },
    cfd: { rustField: 'cfd', ty: 'OptBool' },
    tokenized: { rustField: 'tokenized', ty: 'OptBool' },
    active: { rustField: 'active', ty: 'OptBool' },
    contract: { rustField: 'contract', ty: 'bool' },
    linear: { rustField: 'linear', ty: 'OptBool' },
    inverse: { rustField: 'inverse', ty: 'OptBool' },
    subType: { rustField: 'sub_type', ty: 'OptString' },
    index: { rustField: 'index', ty: 'OptBool' },
    stock: { rustField: 'stock', ty: 'OptBool' },
    prediction: { rustField: 'prediction', ty: 'OptBool' },
    quanto: { rustField: 'quanto', ty: 'OptBool' },
    contractSize: { rustField: 'contract_size', ty: 'OptF64' },
    expiry: { rustField: 'expiry', ty: 'OptI64' },
    expiryDatetime: { rustField: 'expiry_datetime', ty: 'OptString' },
    strike: { rustField: 'strike', ty: 'OptF64' },
    optionType: { rustField: 'option_type', ty: 'OptString' },
    product: { rustField: 'product', ty: 'OptString' },
    created: { rustField: 'created', ty: 'OptI64' },
    taker: { rustField: 'taker', ty: 'OptF64' },
    maker: { rustField: 'maker', ty: 'OptF64' },
};

export const CURRENCY_FIELDS: Record<string, { rustField: string; ty: RustTy }> = {
    id: { rustField: 'id', ty: 'OptString' },
    code: { rustField: 'code', ty: 'OptString' },
    name: { rustField: 'name', ty: 'OptString' },
    active: { rustField: 'active', ty: 'OptBool' },
    precision: { rustField: 'precision', ty: 'OptF64' },
};

// ---------------------------------------------------------------------------
// DerivedExchange trait slots (zero closures, zero `match Value::`)
// ---------------------------------------------------------------------------

export interface DerivedSlotSpec {
    rustName: string;
    mutSelf: boolean;
    paramsSig: string;
    retType: string;
    /** Trait parameter types (for adapting into the inherent method's typed params). */
    traitArgs: Array<{ code: string; ty: RustTy }>;
    /** Convert the inherent method's return expr + RustTy to the trait's `retType`. */
    wrapReturn: (call: string, retTy: RustTy) => string;
}

const wrapOptDict = (call: string, retTy: RustTy): string => coerce(typed(call, retTy), 'OptDict');

const wrapOptList = (call: string, retTy: RustTy): string => coerce(typed(call, retTy), 'OptList');

const wrapVal = (call: string, retTy: RustTy): string => coerce(typed(call, retTy), 'Value');

const wrapOptI64 = (call: string, retTy: RustTy): string => coerce(typed(call, retTy), 'OptI64');

const wrapOptBool = (call: string, retTy: RustTy): string => coerce(typed(call, retTy), 'OptBool');

const hashMapToDict = (n: string): string => `std::sync::Arc::new((${n}).clone())`;
const optHashMapToOptDict = (n: string): string => `(if let Some(__h) = ${n} { Some(std::sync::Arc::new(__h.clone())) } else { None })`;

function predictionParserSlot(rustName: string, arg: string): DerivedSlotSpec {
    return {
        rustName, mutSelf: false,
        paramsSig: `${arg}: Option<&crate::value::Dict>, market: Option<&crate::types::Market>`,
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: `${arg}.cloned()`, ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    };
}

export const DERIVED_EXCHANGE_SLOTS: Record<string, DerivedSlotSpec> = {
    parse_ticker: {
        rustName: 'parse_ticker', mutSelf: false,
        paramsSig: 'ticker: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'ticker.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_trade: {
        rustName: 'parse_trade', mutSelf: false,
        paramsSig: 'trade: impl Into<Value>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'trade.into()', ty: 'Value' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_order: {
        rustName: 'parse_order', mutSelf: false,
        paramsSig: 'order: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'order.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_market: {
        rustName: 'parse_market', mutSelf: false,
        paramsSig: 'market: impl Into<Value>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [{ code: 'market.into()', ty: 'Value' }],
        wrapReturn: wrapOptDict,
    },
    parse_ohlcv: {
        rustName: 'parse_ohlcv', mutSelf: false,
        paramsSig: 'ohlcv: Value, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::List>',
        traitArgs: [
            { code: 'ohlcv', ty: 'Value' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptList,
    },
    parse_order_book: {
        rustName: 'parse_order_book', mutSelf: false,
        paramsSig: 'ob: impl Into<Value>, symbol: Value, optional_args: &[Value]',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'ob.into()', ty: 'Value' },
            { code: 'symbol', ty: 'Value' },
            { code: 'optional_args.get(0).cloned().unwrap_or(Value::Null)', ty: 'Value' },
            { code: 'optional_args.get(1).cloned().unwrap_or(Value::Null)', ty: 'Value' },
            { code: 'optional_args.get(2).cloned().unwrap_or(Value::Null)', ty: 'Value' },
            { code: 'optional_args.get(3).cloned().unwrap_or(Value::Null)', ty: 'Value' },
            { code: 'optional_args.get(4).cloned().unwrap_or(Value::Null)', ty: 'Value' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_balance: {
        rustName: 'parse_balance', mutSelf: false,
        paramsSig: 'response: Option<&crate::value::Dict>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [{ code: 'response.cloned()', ty: 'OptDict' }],
        wrapReturn: wrapOptDict,
    },
    parse_position: {
        rustName: 'parse_position', mutSelf: false,
        paramsSig: 'position: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'position.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_funding_rate: {
        rustName: 'parse_funding_rate', mutSelf: false,
        paramsSig: 'rate: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'rate.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_deposit: {
        rustName: 'parse_deposit', mutSelf: false,
        paramsSig: 'tx: Value, currency: Option<&crate::types::Currency>',
        retType: 'Value',
        traitArgs: [
            { code: 'tx', ty: 'Value' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapVal,
    },
    parse_deposit_address: {
        rustName: 'parse_deposit_address', mutSelf: false,
        paramsSig: 'addr: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'addr.cloned()', ty: 'OptDict' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_last_price: {
        rustName: 'parse_last_price', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'entry.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_withdrawal: {
        rustName: 'parse_withdrawal', mutSelf: false,
        paramsSig: 'tx: Value, currency: Option<&crate::types::Currency>',
        retType: 'Value',
        traitArgs: [
            { code: 'tx', ty: 'Value' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapVal,
    },
    parse_ledger_entry: {
        rustName: 'parse_ledger_entry', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'entry.cloned()', ty: 'OptDict' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_transfer: {
        rustName: 'parse_transfer', mutSelf: false,
        paramsSig: 'transfer: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'transfer.cloned()', ty: 'OptDict' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_currency: {
        rustName: 'parse_currency', mutSelf: true,
        paramsSig: 'currency: impl Into<Value>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [{ code: 'currency.into()', ty: 'Value' }],
        wrapReturn: wrapOptDict,
    },
    parse_bid_ask: {
        rustName: 'parse_bid_ask', mutSelf: false,
        paramsSig: 'bidask: Value, price_key: Value, amount_key: Value, market: Option<&crate::types::Market>',
        retType: 'Value',
        traitArgs: [
            { code: 'bidask', ty: 'Value' },
            { code: 'price_key', ty: 'Value' },
            { code: 'amount_key', ty: 'Value' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapVal,
    },
    parse_open_interest: {
        rustName: 'parse_open_interest', mutSelf: false,
        paramsSig: 'interest: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'interest.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_liquidation: {
        rustName: 'parse_liquidation', mutSelf: false,
        paramsSig: 'liquidation: Value, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'liquidation', ty: 'Value' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_funding_rate_history: {
        rustName: 'parse_funding_rate_history', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'entry.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_margin_modification: {
        rustName: 'parse_margin_modification', mutSelf: false,
        paramsSig: 'data: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'data.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_account: {
        rustName: 'parse_account', mutSelf: false,
        paramsSig: 'account: Option<&crate::value::Dict>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [{ code: 'account.cloned()', ty: 'OptDict' }],
        wrapReturn: wrapOptDict,
    },
    parse_my_trade: {
        rustName: 'parse_my_trade', mutSelf: false,
        paramsSig: 'trade: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'trade.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_transaction: {
        rustName: 'parse_transaction', mutSelf: false,
        paramsSig: 'transaction: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'transaction.cloned()', ty: 'OptDict' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_borrow_interest: {
        rustName: 'parse_borrow_interest', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'info.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_adl_rank: {
        rustName: 'parse_adl_rank', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'info.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_income: {
        rustName: 'parse_income', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'info.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_greeks: {
        rustName: 'parse_greeks', mutSelf: false,
        paramsSig: 'greeks: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'greeks.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_margin_mode: {
        rustName: 'parse_margin_mode', mutSelf: false,
        paramsSig: 'margin_mode: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'margin_mode.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_conversion: {
        rustName: 'parse_conversion', mutSelf: false,
        paramsSig: 'conversion: Option<&crate::value::Dict>, from_currency: Option<&crate::types::Currency>, to_currency: Option<&crate::types::Currency>',
        retType: 'Value',
        traitArgs: [
            { code: 'conversion.cloned()', ty: 'OptDict' },
            { code: 'from_currency', ty: 'OptCurrencyRef' },
            { code: 'to_currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapVal,
    },
    parse_borrow_rate: {
        rustName: 'parse_borrow_rate', mutSelf: false,
        paramsSig: 'info: Value, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'info', ty: 'Value' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_leverage: {
        rustName: 'parse_leverage', mutSelf: false,
        paramsSig: 'leverage: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'leverage.cloned()', ty: 'OptDict' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    parse_market_leverage_tiers: {
        rustName: 'parse_market_leverage_tiers', mutSelf: false,
        paramsSig: 'info: impl Into<Value>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::List>',
        traitArgs: [
            { code: 'info.into()', ty: 'Value' },
            { code: 'market', ty: 'OptMarketRef' },
        ],
        wrapReturn: wrapOptList,
    },
    parse_deposit_withdraw_fee: {
        rustName: 'parse_deposit_withdraw_fee', mutSelf: false,
        paramsSig: 'fee: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'fee.cloned()', ty: 'OptDict' },
            { code: 'currency', ty: 'OptCurrencyRef' },
        ],
        wrapReturn: wrapOptDict,
    },
    create_expired_option_market: {
        rustName: 'create_expired_option_market', mutSelf: false,
        paramsSig: 'symbol: Value',
        retType: 'Value',
        traitArgs: [{ code: 'symbol', ty: 'Value' }],
        wrapReturn: wrapVal,
    },
    market: {
        rustName: 'market', mutSelf: false,
        paramsSig: 'symbol: &str',
        retType: 'crate::Result<crate::types::Market>',
        traitArgs: [{ code: 'symbol', ty: 'StrRef' }],
        wrapReturn: (c) => c,
    },
    parse_prediction_trade: predictionParserSlot('parse_prediction_trade', 'trade'),
    parse_prediction_order: predictionParserSlot('parse_prediction_order', 'order'),
    parse_prediction_position: predictionParserSlot('parse_prediction_position', 'position'),
    parse_prediction_ticker: predictionParserSlot('parse_prediction_ticker', 'ticker'),
    parse_prediction_open_interest: predictionParserSlot('parse_prediction_open_interest', 'interest'),
    nonce: {
        rustName: 'nonce', mutSelf: false,
        paramsSig: '',
        retType: 'Option<i64>',
        traitArgs: [],
        wrapReturn: wrapOptI64,
    },
    sign: {
        rustName: 'sign', mutSelf: true,
        paramsSig: 'path: &str, optional_args: &[Value]',
        retType: 'Option<crate::value::Dict>',
        traitArgs: [
            { code: 'path', ty: 'StrRef' },
            { code: 'optional_args.get(0).cloned().unwrap_or(Value::Str("public".into()))', ty: 'Value' },
            { code: 'optional_args.get(1).and_then(Value::as_str).unwrap_or("GET").to_string()', ty: 'String' },
            { code: 'if let Some(params) = optional_args.get(2) { params.clone() } else { Value::Dict(Default::default()) }', ty: 'Value' },
            { code: 'optional_args.get(3).cloned().unwrap_or(Value::Null)', ty: 'Value' },
            { code: 'optional_args.get(4).cloned().unwrap_or(Value::Null)', ty: 'Value' },
        ],
        wrapReturn: wrapOptDict,
    },
    handle_errors: {
        rustName: 'handle_errors', mutSelf: true,
        paramsSig: 'code: i64, reason: &str, url: &str, method: &str, headers: &crate::value::HashMap<String, Value>, body: &str, response: Value, request_headers: Option<&crate::value::HashMap<String, Value>>, request_body: Option<&str>',
        retType: 'Option<bool>',
        traitArgs: [
            { code: 'code', ty: 'i64' },
            { code: 'reason', ty: 'StrRef' },
            { code: 'url', ty: 'StrRef' },
            { code: 'method', ty: 'StrRef' },
            { code: hashMapToDict('headers'), ty: 'Dict' },
            { code: 'body', ty: 'StrRef' },
            { code: 'response', ty: 'Value' },
            { code: optHashMapToOptDict('request_headers'), ty: 'OptDict' },
            { code: 'request_body', ty: 'OptStrRef' },
        ],
        wrapReturn: wrapOptBool,
    },
    set_sandbox_mode: {
        rustName: 'set_sandbox_mode', mutSelf: true,
        paramsSig: 'enabled: bool',
        retType: 'crate::Result<()>',
        traitArgs: [{ code: 'enabled', ty: 'bool' }],
        wrapReturn: (c) => c,
    },
};

// ---------------------------------------------------------------------------
// Error constructors & mutating base methods
// ---------------------------------------------------------------------------

export const ERROR_CONSTRUCTORS: Record<string, string> = {
    ExchangeError: 'exchange_error',
    AuthenticationError: 'authentication_error',
    PermissionDenied: 'permission_denied',
    AccountNotEnabled: 'account_not_enabled',
    AccountSuspended: 'account_suspended',
    ArgumentsRequired: 'arguments_required',
    BadRequest: 'bad_request',
    BadSymbol: 'bad_symbol',
    OperationRejected: 'operation_rejected',
    NoChange: 'no_change',
    MarginModeAlreadySet: 'margin_mode_already_set',
    MarketClosed: 'market_closed',
    ManualInteractionNeeded: 'manual_interaction_needed',
    RestrictedLocation: 'restricted_location',
    InsufficientFunds: 'insufficient_funds',
    InvalidAddress: 'invalid_address',
    AddressPending: 'address_pending',
    InvalidOrder: 'invalid_order',
    OrderNotFound: 'order_not_found',
    OrderNotCached: 'order_not_cached',
    OrderImmediatelyFillable: 'order_immediately_fillable',
    OrderNotFillable: 'order_not_fillable',
    DuplicateOrderId: 'duplicate_order_id',
    ContractUnavailable: 'contract_unavailable',
    NotSupported: 'not_supported',
    InvalidProxySettings: 'invalid_proxy_settings',
    ExchangeClosedByUser: 'exchange_closed_by_user',
    OperationFailed: 'operation_failed',
    NetworkError: 'network_error',
    DDoSProtection: 'd_do_s_protection',
    RateLimitExceeded: 'rate_limit_exceeded',
    ExchangeNotAvailable: 'exchange_not_available',
    OnMaintenance: 'on_maintenance',
    InvalidNonce: 'invalid_nonce',
    ChecksumError: 'checksum_error',
    RequestTimeout: 'request_timeout',
    BadResponse: 'bad_response',
    NullResponse: 'null_response',
    CancelPending: 'cancel_pending',
    UnsubscribeError: 'unsubscribe_error',
    CreateError: 'create_error',
};

export const BASE_MUT_SELF_METHODS = new Set<string>([
    'afterConstruct', 'applyConfig', 'buildImplicitApi', 'call', 'callDynamicChecked',
    'callMethod', 'cleanCache', 'cleanRestData', 'cleanWsData', 'client', 'delay',
    'enableDemoTrading', 'fetch', 'fetch2', 'fetchPaginatedCallCursor',
    'fetchPaginatedCallDeterministic', 'fetchPaginatedCallDynamic', 'fetchPaginatedCallIncremental',
    'handleErrors', 'incrementingNonce', 'loadAccounts', 'loadMarkets', 'loadTimeDifference',
    'loadTradingLimits', 'parseCurrencies', 'parseCurrency', 'request', 'safeDeterministicCall',
    'setMarkets', 'setMarketsFromExchange', 'setSandboxMode', 'sign', 'signIn',
    'unWatch', 'watch', 'watchMultiple',
    'fetchRestOrderBookSafe', 'fetchWebEndpoint', 'fetchL2OrderBook', 'fetchTransactionFee',
    'isUTAEnabled', 'loadMarketsAndSignIn', 'setValidateServerSsl',
    'applyEventFetchParams', 'setEvents', 'loadEventsHelper', 'loadEvents', 'indexMarketOutcomes', 'populateOutcomes',
    'indexEventOutcomes', 'loadOutcomes', 'fetchOutcomes', 'loadOutcome', 'fetchOutcome',
    'ethRpc', 'sendEvmTransaction', 'waitForTransactionReceipt',
]);

// ---------------------------------------------------------------------------
// Typed ExchangeBase / ExchangeRuntime / ExchangeStubs call specs
// ---------------------------------------------------------------------------

export type BaseArgKind =
    | 'val'           // Value
    | 'ref_val'       // &Value
    | 'into_val'      // impl Into<Value>
    | 'key_read'      // impl KeyRead
    | 'scalar'        // impl ScalarArg
    | 'rows'          // impl Rows
    | 'extend_head'   // impl ExtendHead
    | 'omit_source'   // impl OmitSource
    | 'encode_op'     // impl EncodeOperand
    | 'bytes'         // impl Borrow<crate::value::Bytes>
    | 'err_msg'       // impl ToErrorMessage
    | 'ws_hash_list'  // impl WsHashList
    | 'in_array_needle' // impl InArrayNeedle
    | 'container_arg' // impl ContainerArg
    | 'str'           // &str
    | 'opt_str'       // Option<&str>
    | 'opt_market'    // Option<&crate::types::Market>
    | 'opt_currency'  // Option<&crate::types::Currency>
    | 'bool'          // bool
    | 'i64'           // i64
    | 'opt_i64'       // Option<i64>
    | 'f64'           // f64
    | 'opt_f64'       // Option<f64>
    | 'dict'          // crate::value::Dict
    | 'opt_dict'      // Option<&crate::value::Dict>
    | 'ref_map'       // &indexmap::IndexMap<String, Value>
    | 'opt_ref_map'   // Option<&indexmap::IndexMap<String, Value>>
    | 'list'          // crate::value::List
    | 'opt_vec_val'   // Option<&Vec<Value>>
    | 'ref_slice'     // &[Value]
    | 'side'          // crate::pro::order_book::Side
    | 'mut_side';     // &mut crate::pro::order_book::Side

export interface BaseCallSpec {
    rustName?: string;
    fixedArgs: BaseArgKind[];
    restKind?: 'slice_val' | 'slice_ref_val';
    isAsync?: boolean;
    /** RustTy of the call expression after any result adaptation. */
    retTy: RustTy;
    /** Native trait result before wrapResult, when not expressible as a RustTy. */
    nativeRetType?: string;
    /** Adapt a native result not represented in RustTy to the indicated type. */
    wrapResult?: (call: string) => string;
    /** If true, the Rust method returns `crate::Result<T>` and needs unwrap/panic on Err. */
    unwrapResult?: boolean;
    /** Emit a fallible `try_` entry point for synchronous catch blocks. */
    tryHelper?: boolean;
}

// Nonvirtual base methods exposed by ExchangeRuntime and PredictionRuntime.
export const SUPER_CALL_SPECS: Record<string, BaseCallSpec> = {
    describe: { fixedArgs: [], retTy: 'Dict' },
    setSandboxMode: { fixedArgs: ['bool'], retTy: 'Void' },
    safeMarket: { fixedArgs: ['opt_str', 'opt_market', 'val', 'val'], retTy: 'Market' },
    handleMarketTypeAndParams: { fixedArgs: ['val', 'opt_market', 'val', 'val'], retTy: 'TupleValDict' },
    market: { fixedArgs: ['val'], retTy: 'Value' },
    handleMarginModeAndParams: { fixedArgs: ['val', 'val', 'val'], retTy: 'TupleValDict' },
    safeCurrencyCode: { fixedArgs: ['opt_str', 'opt_currency'], retTy: 'OptString' },
    setMarkets: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    networkIdToCode: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'OptString' },
    networkCodeToId: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'Value' },
    fetchDepositAddress: { fixedArgs: ['val', 'val'], isAsync: true, retTy: 'Value' },
    loadMarkets: { fixedArgs: ['val', 'val'], isAsync: true, retTy: 'Value' },
    fetchOutcome: { fixedArgs: ['val'], isAsync: true, retTy: 'OptMarket' },
    fetchOHLCV: { fixedArgs: ['val', 'val', 'val', 'val', 'val'], isAsync: true, retTy: 'Value' },
};

export const BASE_CALL_SPECS: Record<string, BaseCallSpec> = {
    // ---- safe structured helpers ----
    safeMarket: { fixedArgs: ['opt_str', 'opt_market'], restKind: 'slice_val', retTy: 'Market' },
    safeSymbol: { fixedArgs: ['opt_str', 'opt_market'], restKind: 'slice_val', retTy: 'Value' },
    safeCurrency: { fixedArgs: ['opt_str'], restKind: 'slice_val', retTy: 'Currency' },
    safeCurrencyCode: { fixedArgs: ['opt_str', 'opt_currency'], retTy: 'OptString' },
    safeMarketStructure: { fixedArgs: [], restKind: 'slice_val', retTy: 'Dict' },
    safeCurrencyStructure: { fixedArgs: ['val'], retTy: 'Dict' },
    safeOrder: { fixedArgs: ['extend_head', 'opt_market'], retTy: 'Dict' },
    safeTrade: { fixedArgs: ['dict', 'opt_market'], retTy: 'Dict' },
    safeTicker: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    safeBalance: { fixedArgs: ['extend_head'], retTy: 'Dict' },
    safePosition: { fixedArgs: ['dict'], retTy: 'Dict' },
    safeOpenInterest: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    safeLedgerEntry: { fixedArgs: ['key_read', 'opt_currency'], retTy: 'Dict' },
    safeLiquidation: { fixedArgs: ['dict'], restKind: 'slice_val', retTy: 'Dict' },
    safeStringList: { fixedArgs: ['key_read', 'val'], retTy: 'OptList' },
    safeNetwork: { fixedArgs: ['val'], retTy: 'Value' },
    calculateFee: { fixedArgs: ['str', 'val', 'str', 'f64', 'f64'], restKind: 'slice_val', retTy: 'Value' },
    createSafeDictionary: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    mergeBalanceAccount: { fixedArgs: ['dict', 'val', 'val'], retTy: 'Dict' },
    assignDefaultDepositWithdrawFees: { fixedArgs: ['dict'], restKind: 'slice_val', retTy: 'Dict' },
    depositWithdrawFee: { fixedArgs: ['val'], retTy: 'Value' },
    account: { fixedArgs: [], retTy: 'Dict' },

    // ---- container / collection helpers ----
    omitZero: { fixedArgs: ['val'], retTy: 'OptString' },
    keysort: { rustName: 'keysort_t', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Dict' },
    inArray: { fixedArgs: ['in_array_needle', 'container_arg'], retTy: 'bool' },
    isEmpty: { fixedArgs: ['container_arg'], retTy: 'Value' },
    isEmptyString: { fixedArgs: ['ref_val'], retTy: 'Value' },
    getListFromArrayIndex: { fixedArgs: ['rows', 'val'], retTy: 'List' },
    getListFromObjectValues: { fixedArgs: ['rows', 'val'], retTy: 'List' },
    removeKeysFromDict: { fixedArgs: ['val', 'val'], retTy: 'Dict' },
    addKeyInArrayItems: { fixedArgs: ['val', 'val'], retTy: 'List' },
    sort: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List' },
    indexBy: { fixedArgs: ['rows', 'val'], retTy: 'Dict' },
    groupBy: { fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'Dict' },
    sortBy: { rustName: 'sort_by_t', fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'List' },
    sortBy2: { fixedArgs: ['rows', 'val', 'val'], restKind: 'slice_val', retTy: 'List' },
    filterBy: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', retTy: 'List' },
    filterByLimit: { fixedArgs: ['list'], restKind: 'slice_val', retTy: 'List' },
    filterBySymbol: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    filterBySinceLimit: { fixedArgs: ['rows', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterBySymbolSinceLimit: { fixedArgs: ['rows', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterBySymbolsSinceLimit: { fixedArgs: ['rows', 'into_val', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByCurrencySinceLimit: { fixedArgs: ['rows', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByValueSinceLimit: { fixedArgs: ['rows', 'val', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByArray: { fixedArgs: ['rows', 'val', 'into_val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayList: { fixedArgs: ['rows', 'val', 'into_val'], retTy: 'List' },
    filterByArrayDict: { fixedArgs: ['rows', 'val', 'into_val'], retTy: 'Dict' },
    filterOutByArray: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayTickers: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayPositions: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayADLRanks: { rustName: 'filter_by_array_adl_ranks', fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    arrayConcat: { rustName: 'array_concat_t', fixedArgs: ['into_val', 'into_val'], retTy: 'List' },
    arraysConcat: { fixedArgs: ['val'], retTy: 'List' },
    arraySlice: { fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'List' },
    toArray: { rustName: 'to_array_t', fixedArgs: ['into_val'], retTy: 'List' },
    unique: { fixedArgs: ['val'], retTy: 'Value' },
    // Exchange::sum has no fixed operand, even for one or two TS arguments.
    sum: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },

    // ---- numbers / dates / precision / encoding / crypto ----
    parseNumber: { fixedArgs: ['scalar'], restKind: 'slice_val', retTy: 'Value' },
    parseToInt: { fixedArgs: ['scalar'], retTy: 'OptI64' },
    parseToNumeric: { fixedArgs: ['scalar'], retTy: 'Value' },
    numberToString: { fixedArgs: ['scalar'], retTy: 'OptString' },
    parsePrecision: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    precisionFromString: { fixedArgs: ['val'], retTy: 'i64' },
    integerPrecisionToAmount: { fixedArgs: ['val'], retTy: 'Value' },
    feeToPrecision: { fixedArgs: ['opt_str', 'val'], retTy: 'OptString' },
    convertToBigInt: { fixedArgs: ['val'], retTy: 'Value' },
    intToBase16: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'String' },
    parseTimeframe: { fixedArgs: ['scalar'], retTy: 'i64' },
    findTimeframe: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'OptString' },
    decimalToPrecision: { fixedArgs: ['scalar', 'val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    priceToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    amountToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    costToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    currencyToPrecision: { fixedArgs: ['opt_str', 'val'], restKind: 'slice_val', retTy: 'OptString' },
    parse8601: { fixedArgs: ['scalar'], retTy: 'OptI64' },
    parseDate: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    convertExpireDate: { fixedArgs: ['opt_str'], retTy: 'Value' },
    convertMarketIdExpireDate: { fixedArgs: ['opt_str'], retTy: 'Value' },
    convertExpireDateToMarketIdDate: { fixedArgs: ['opt_str'], retTy: 'Value' },
    iso8601: { fixedArgs: ['scalar'], retTy: 'Value' },
    ymd: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    ymdhms: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    yymmdd: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    yyyymmdd: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    milliseconds: { fixedArgs: [], retTy: 'i64' },
    seconds: { fixedArgs: [], retTy: 'i64' },
    microseconds: { fixedArgs: [], retTy: 'i64' },
    nonce: { fixedArgs: [], retTy: 'i64' },
    incrementingNonce: { fixedArgs: [], retTy: 'i64' },
    uuid: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    uuid5: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    uuid22: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    uuid16: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    randNumber: { fixedArgs: ['val'], retTy: 'i64' },
    parseJson: { rustName: 'parse_json_value', fixedArgs: ['val'], retTy: 'Value' },
    isJsonEncodedObject: { fixedArgs: [], restKind: 'slice_val', retTy: 'bool' },
    strip: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    packb: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },
    crc32: { fixedArgs: ['str', 'bool'], retTy: 'i64' },
    randomBytes: { fixedArgs: ['val'], retTy: 'String' },
    json: { fixedArgs: ['encode_op'], retTy: 'Value' },
    urlencode: { fixedArgs: ['encode_op'], restKind: 'slice_val', retTy: 'String' },
    urlencodeWithArrayRepeat: { fixedArgs: ['encode_op'], retTy: 'String' },
    urlencodeNested: { fixedArgs: ['encode_op'], restKind: 'slice_val', retTy: 'String' },
    urlencodeBase64: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    encodeURIComponent: { rustName: 'encode_uri_component', fixedArgs: ['val'], retTy: 'Value' },
    rawencode: { fixedArgs: ['encode_op'], restKind: 'slice_val', retTy: 'String' },
    encode: { fixedArgs: ['scalar'], retTy: 'Bytes' },
    decode: { fixedArgs: ['into_val'], retTy: 'Value' },
    stringToBase64: { fixedArgs: ['scalar'], restKind: 'slice_val', retTy: 'String' },
    base64ToBinary: { fixedArgs: ['scalar'], restKind: 'slice_val', retTy: 'Bytes' },
    binaryToBase64: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'String' },
    binaryToBase16: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'String' },
    base16ToBinary: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },
    binaryConcat: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Bytes' },
    binaryLength: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'i64' },
    binaryToString: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'String' },
    binaryToBase58: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'String' },
    base58ToBinary: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },
    numberToBE: { rustName: 'number_to_be', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },

    hash: { fixedArgs: ['into_val', 'str'], restKind: 'slice_val', retTy: 'String' },
    hmac: { fixedArgs: ['into_val', 'into_val', 'str'], restKind: 'slice_val', retTy: 'String' },
    totp: { fixedArgs: ['str'], retTy: 'String' },
    rsa: { fixedArgs: ['str', 'str', 'str'], retTy: 'String' },
    eddsa: { fixedArgs: ['bytes', 'encode_op', 'str'], retTy: 'String' },
    jwt: { fixedArgs: ['ref_map', 'encode_op', 'str', 'bool', 'opt_ref_map'], retTy: 'String' },
    ecdsa: { fixedArgs: ['str', 'str', 'str', 'opt_str'], retTy: 'Dict' },
    implodeParams: { fixedArgs: ['val', 'val'], retTy: 'String' },
    implodeHostname: { fixedArgs: ['val'], retTy: 'Value' },
    extractParams: { fixedArgs: ['val'], retTy: 'Value' },
    capitalize: { fixedArgs: ['val'], retTy: 'String' },

    // ---- market / currency / validation / params ----
    market: { fixedArgs: ['str'], retTy: 'Market', unwrapResult: true },
    marketOrNull: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    getMarketFromSymbols: { fixedArgs: ['opt_vec_val'], retTy: 'OptMarket' },
    marketCodes: { fixedArgs: [], restKind: 'slice_val', retTy: 'OptList' },
    createExpiredOptionMarket: { fixedArgs: ['val'], retTy: 'Value' },
    setMarkets: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    marketId: { fixedArgs: ['opt_str'], retTy: 'Value' },
    marketIds: { fixedArgs: ['opt_vec_val'], retTy: 'OptList' },
    marketSymbols: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'OptList' },
    symbol: { fixedArgs: ['opt_str'], retTy: 'String' },
    currency: { fixedArgs: ['opt_str'], retTy: 'Currency' },
    currencyId: { fixedArgs: ['val'], retTy: 'Value' },
    currencyIds: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    isLeveragedCurrency: { fixedArgs: ['str'], restKind: 'slice_val', retTy: 'Value' },
    getSupportedMapping: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    selectNetworkKeyFromNetworks: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    networkCodeToId: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'Value' },
    networkIdToCode: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'OptString' },
    checkRequiredCredentials: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    checkRequiredArgument: { fixedArgs: ['val', 'ref_val', 'val'], restKind: 'slice_val', retTy: 'Void' },
    checkAddress: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'Value', tryHelper: true },
    orderbookChecksumMessage: { fixedArgs: ['val'], retTy: 'Value', tryHelper: true },
    isPostOnly: { fixedArgs: ['bool', 'bool'], restKind: 'slice_ref_val', retTy: 'bool' },
    isSandboxModeEnabled: { fixedArgs: [], retTy: 'bool' },
    setSandboxMode: { fixedArgs: ['bool'], retTy: 'Void', unwrapResult: true },
    enableDemoTrading: { fixedArgs: ['bool'], retTy: 'Void', unwrapResult: true },
    setValidateServerSsl: { fixedArgs: ['val'], retTy: 'Void' },
    requireValue: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    setProperty: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    exceptionMessage: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    sign: { fixedArgs: ['str'], restKind: 'slice_val', retTy: 'Dict' },
    handleErrors: { fixedArgs: ['i64', 'str', 'str', 'str', 'ref_map', 'str', 'val', 'opt_ref_map', 'opt_str'], retTy: 'OptBool' },
    log: { fixedArgs: ['val'], retTy: 'Void' },
    throwExactlyMatchedException: { fixedArgs: ['val', 'scalar', 'err_msg'], retTy: 'Void', tryHelper: true },
    throwBroadlyMatchedException: { fixedArgs: ['val', 'scalar', 'err_msg'], retTy: 'Void', tryHelper: true },

    // ---- handle*AndParams (native tuples!) ----
    handleParamString: { fixedArgs: ['into_val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleParamString2: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleParamBool: { fixedArgs: ['into_val', 'val'], restKind: 'slice_val', retTy: 'TupleOptBoolDict' },
    handleParamBool2: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptBoolDict' },
    handleParamInteger: { fixedArgs: ['into_val', 'val'], restKind: 'slice_val', retTy: 'TupleOptI64Dict' },
    handleParamInteger2: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptI64Dict' },
    handleOption: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    handleOptionAndParams: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleOptionAndParams2: { fixedArgs: ['into_val', 'val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleOptionStringAndParams: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleOptionStringAndParams2: { fixedArgs: ['into_val', 'val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleOptionBoolAndParams: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptBoolDict' },
    handleOptionBoolAndParams2: { fixedArgs: ['into_val', 'val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptBoolDict' },
    handleOptionIntegerAndParams: { fixedArgs: ['into_val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptI64Dict' },
    handleOptionIntegerAndParams2: { fixedArgs: ['into_val', 'val', 'val', 'val'], restKind: 'slice_val', retTy: 'TupleOptI64Dict' },
    handleMarketTypeAndParams: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },
    handleMarginModeAndParams: { fixedArgs: ['val'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },
    handlePostOnly: { fixedArgs: ['bool', 'bool'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleTimeInForce: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    handleTriggerDirectionAndParams: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'TupleValDict' },
    handleTriggerPricesAndParams: {
        fixedArgs: ['val', 'into_val'], restKind: 'slice_val', retTy: 'List',
        nativeRetType: '(Option<String>, Option<String>, Option<String>, crate::value::Dict)',
        // The TS four-tuple is also consumed by index, unlike the two-slot handle* pairs.
        wrapResult: (call) => `{ let (__trigger, __stop, __take, __params) = ${call}; std::sync::Arc::new(vec![Value::from(__trigger), Value::from(__stop), Value::from(__take), Value::Dict(__params)]) }`,
    },
    handleSubTypeAndParams: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },
    handleNetworkCodeAndParams: { fixedArgs: ['into_val'], retTy: 'TupleValDict' },
    handleUntilOption: { fixedArgs: ['val', 'dict', 'into_val'], restKind: 'slice_val', retTy: 'TupleDictDict' },
    handleMaxEntriesPerRequestAndParams: { fixedArgs: ['val'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },

    // ---- REST runtime and asynchronous ExchangeBase helpers ----
    afterConstruct: { fixedArgs: [], restKind: 'slice_val', retTy: 'Void' },
    fetch: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetch2: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    request: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetchWebEndpoint: { fixedArgs: ['val', 'val', 'bool'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetchRestOrderBookSafe: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetchL2OrderBook: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetchTransactionFee: { fixedArgs: ['str'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    loadAccounts: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    loadMarketsAndSignIn: { fixedArgs: [], isAsync: true, retTy: 'Value' },
    loadTradingLimits: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    safeDeterministicCall: { fixedArgs: ['str'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    loadTimeDifference: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    signIn: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    isUTAEnabled: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    futuresTransfer: { fixedArgs: ['str', 'val', 'val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    fetchPaginatedCallDynamic: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    fetchPaginatedCallDeterministic: { fixedArgs: ['str', 'opt_str', 'opt_i64', 'opt_i64', 'opt_str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    fetchPaginatedCallCursor: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'List' },
    fetchPaginatedCallIncremental: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    checkRequiredMarginArgument: { fixedArgs: ['val', 'val', 'val'], retTy: 'Void' },
    safeNumberOmitZero: { fixedArgs: ['key_read', 'val'], restKind: 'slice_val', retTy: 'Value' },
    safeIntegerOmitZero: { fixedArgs: ['key_read', 'val'], restKind: 'slice_val', retTy: 'Value' },
    unWatch: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },

    // ---- parsers on ExchangeBase ----
    parseMarket: { fixedArgs: ['val'], retTy: 'Dict' },
    parseCurrency: { fixedArgs: ['val'], retTy: 'Dict' },
    parseBalance: { fixedArgs: ['val'], retTy: 'Dict' },
    parseAccount: { fixedArgs: ['val'], retTy: 'Dict' },
    parseOrder: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseTrade: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseTicker: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePosition: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseFundingRate: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseFundingRateHistory: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseOpenInterest: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseLiquidation: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseLastPrice: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseGreeks: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseMarginMode: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseMarginModification: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseLeverage: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseIncome: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseADLRank: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseBorrowInterest: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parseMarketLeverageTiers: { fixedArgs: ['into_val', 'opt_market'], retTy: 'List' },
    parseOHLCV: { fixedArgs: ['val', 'opt_market'], retTy: 'List' },
    parseTransfer: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseTransaction: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseDepositAddress: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseDepositWithdrawFee: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseLedgerEntry: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseBorrowRate: { fixedArgs: ['val', 'opt_currency'], retTy: 'Dict' },
    parseConversion: { fixedArgs: ['val', 'opt_currency', 'opt_currency'], retTy: 'Value' },
    parseMarkets: { fixedArgs: ['into_val'], retTy: 'List' },
    parseCurrencies: { fixedArgs: ['into_val'], retTy: 'Dict' },
    parseTickers: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseTrades: { fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_ref_val', retTy: 'List' },
    parseOrders: { fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_ref_val', retTy: 'List' },
    parseOHLCVs: { rustName: 'parse_ohlc_vs', fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_val', retTy: 'List' },
    parseOrderBook: { fixedArgs: ['into_val', 'val'], restKind: 'slice_val', retTy: 'Dict' },
    parseOrderBookBidAsk: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List' },
    parsePositions: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'List' },
    parseFundingRates: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseFundingRateHistories: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseTransfers: { fixedArgs: ['into_val', 'opt_currency'], restKind: 'slice_val', retTy: 'List' },
    parseTransactions: { fixedArgs: ['into_val', 'opt_currency'], restKind: 'slice_ref_val', retTy: 'List' },
    parseLedger: { fixedArgs: ['into_val', 'opt_currency'], restKind: 'slice_ref_val', retTy: 'List' },
    parseAccounts: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseConversions: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseLeverageTiers: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Dict' },
    parseADLRanks: { rustName: 'parse_adl_ranks', fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseIncomes: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseDepositAddresses: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseDepositWithdrawFees: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseLastPrices: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseLeverages: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseMarginModes: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseMarginModifications: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'List' },
    parseOpenInterests: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseOpenInterestsHistory: { fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_val', retTy: 'Value' },
    parseLiquidations: { fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_val', retTy: 'Value' },
    parseWsTrades: { fixedArgs: ['into_val', 'opt_market'], restKind: 'slice_val', retTy: 'Value' },
    parseBorrowInterests: { fixedArgs: ['into_val', 'opt_market'], retTy: 'List' },
    parseBorrowRateHistory: { fixedArgs: ['into_val', 'val', 'val', 'val'], retTy: 'List' },
    parseIsolatedBorrowRates: { fixedArgs: ['into_val'], retTy: 'Value' },
    parseAllGreeks: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'Value' },
    parseOption: { fixedArgs: ['val', 'opt_currency'], restKind: 'slice_val', retTy: 'Dict' },
    parseOptionChain: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    parseLongShortRatioHistory: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    parseOrderBookBidsAsks: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'List' },
    parseOrderBookL3: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    parseTradingViewOHLCV: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_val', retTy: 'Value' },
    convertTradingViewToOHLCV: { fixedArgs: ['into_val'], restKind: 'slice_val', retTy: 'List' },
    buildOHLCVC: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    createOHLCVObject: { fixedArgs: ['val', 'val', 'val'], retTy: 'Value' },
    createCcxtTradeId: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },

    // ---- PredictionBase (the unified results are in UNIFIED_METHODS_BY_RESULT) ----
    isPrediction: { fixedArgs: [], retTy: 'Value' },
    parseSearchQueries: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'List' },
    requireEventQuery: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'Value' },
    applyEventFetchParams: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    filterEventsByStatus: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    filterEventsBySearchIn: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    normalizeTagKey: { fixedArgs: ['val'], retTy: 'Value' },
    filterEventsByTags: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    setEvents: { fixedArgs: ['val'], retTy: 'Value' },
    eventsList: { fixedArgs: [], retTy: 'Value' },
    loadEventsHelper: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    loadEvents: { fixedArgs: [], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    getEvent: { fixedArgs: ['val'], retTy: 'Value' },
    outcome: { fixedArgs: ['opt_str'], retTy: 'OptMarket' },
    hasOutcome: { fixedArgs: ['opt_str'], retTy: 'Value' },
    safeOutcome: { fixedArgs: ['opt_str', 'opt_market'], retTy: 'OptMarket' },
    safeOutcomeSymbol: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    shortenSlug: { fixedArgs: ['val'], retTy: 'String' },
    slugToMarketSymbol: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    slugToOutcomeSymbol: { fixedArgs: ['val', 'val', 'val'], retTy: 'Value' },
    indexMarketOutcomes: { fixedArgs: ['val'], retTy: 'Void' },
    populateOutcomes: { fixedArgs: [], retTy: 'Void' },
    indexEventOutcomes: { fixedArgs: ['val'], retTy: 'Void' },
    loadOutcomes: { fixedArgs: [], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    fetchOutcomes: { fixedArgs: ['ref_slice'], isAsync: true, retTy: 'Value' },
    loadOutcome: { fixedArgs: ['opt_str'], restKind: 'slice_val', isAsync: true, retTy: 'OptMarket' },
    outcomeSearchQuery: { fixedArgs: ['val'], retTy: 'Value' },
    fetchOutcome: { fixedArgs: ['val'], isAsync: true, retTy: 'OptMarket' },
    safePredictionOrder: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Dict' },
    safePredictionTrade: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Dict' },
    safePredictionTicker: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Dict' },
    safePredictionPosition: { fixedArgs: ['val'], retTy: 'Dict' },
    safePredictionOrderBook: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    parsePredictionTicker: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePredictionOrder: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePredictionTrade: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePredictionPosition: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePredictionOpenInterest: { fixedArgs: ['val', 'opt_market'], retTy: 'Dict' },
    parsePredictionTrades: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List' },
    parsePredictionOrders: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List' },
    parsePredictionPositions: {
        fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List',
        nativeRetType: 'Vec<crate::value::Dict>',
        // PredictionBase returns Vec<Dict>, not the Arc<Vec<Value>> of ordinary parsers.
        wrapResult: (call) => `std::sync::Arc::new((${call}).into_iter().map(Value::Dict).collect::<Vec<Value>>())`,
    },
    filterByOutcomeSinceLimit: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'List' },
    filterByOutcomesSinceLimit: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    amountToPredictionPrecision: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    priceToPredictionPrecision: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    costToPredictionPrecision: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    padHexToEven: { fixedArgs: ['val'], retTy: 'Value' },
    padHexAddress: { fixedArgs: ['val'], retTy: 'Value' },
    rlpEncodeBytes: { fixedArgs: ['val'], retTy: 'Value' },
    rlpEncodeList: { fixedArgs: ['val'], retTy: 'Value' },
    intToRlpHex: { fixedArgs: ['val'], retTy: 'Value' },
    hexToRlpBytes: { fixedArgs: ['val'], retTy: 'Value' },
    signEvmTransaction: { fixedArgs: ['ref_map', 'str'], retTy: 'String' },
    ethRpc: { fixedArgs: ['val', 'val', 'val'], isAsync: true, retTy: 'Value' },
    sendEvmTransaction: { fixedArgs: ['val', 'val', 'val', 'val', 'val', 'val', 'val'], isAsync: true, retTy: 'Value' },
    waitForTransactionReceipt: { fixedArgs: ['val', 'val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },

    // ---- dYdX v4 / protobuf / EIP-712 stubs ----
    ethAbiEncode: { fixedArgs: ['val', 'val'], retTy: 'OptBytes' },
    ethGetAddressFromPrivateKey: { fixedArgs: ['ref_val'], restKind: 'slice_val', retTy: 'String' },
    extendedStarknetSign: { fixedArgs: ['val', 'val'], retTy: 'String' },
    decodeProtoMsg: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    loadLighterLibrary: { fixedArgs: ['val', 'val', 'val', 'val', 'val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    getZKTransferSignatureObj: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    getZKContractSignatureObj: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    encodeDydxTxForSigning: { fixedArgs: ['val', 'val', 'val', 'val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    encodeDydxTxForSimulation: { fixedArgs: ['val', 'val', 'val', 'val'], retTy: 'Value' },
    encodeDydxTxRaw: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    ethEncodeStructuredData: { fixedArgs: ['val', 'val', 'val'], retTy: 'Bytes' },
    toDydxLong: { fixedArgs: ['val'], retTy: 'Value' },
    loadDydxProtos: { fixedArgs: [], isAsync: true, retTy: 'Value' },
    retrieveDydxCredentials: { fixedArgs: ['val'], retTy: 'Value' },
    lockId: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    unlockId: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    extendExchangeOptions: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },

    // ---- WS / Pro helpers ----
    watch: { fixedArgs: ['opt_str', 'opt_str', 'into_val', 'opt_str', 'into_val'], isAsync: true, retTy: 'Value' },
    watchMultiple: { fixedArgs: ['opt_str', 'ws_hash_list', 'into_val', 'ws_hash_list', 'into_val'], isAsync: true, retTy: 'Value' },
    orderBook: { fixedArgs: [], restKind: 'slice_val', retTy: 'Book' },
    countedOrderBook: { fixedArgs: [], restKind: 'slice_val', retTy: 'Book' },
    indexedOrderBook: { fixedArgs: [], restKind: 'slice_val', retTy: 'Book' },
    handleDeltas: { fixedArgs: ['side', 'ref_slice'], retTy: 'Void' },
    handleDeltasWithKeys: { fixedArgs: ['side', 'ref_slice'], restKind: 'slice_val', retTy: 'Void' },
    handleBookDeltas: { fixedArgs: ['val', 'val'], retTy: 'Void' },
    handleDelta: { fixedArgs: ['mut_side', 'val'], retTy: 'Void' },
    findMessageHashes: { fixedArgs: ['ref_val', 'val'], retTy: 'List' },
    onError: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    cleanUnsubscription: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', retTy: 'Void' },
    cleanCache: { fixedArgs: ['val'], retTy: 'Void' },
    client: { fixedArgs: ['opt_str'], retTy: 'Value' },
    spawn: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    delay: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
    sleep: { fixedArgs: ['val'], isAsync: true, retTy: 'Value' },
    initFileSystem: { fixedArgs: [], isAsync: true, retTy: 'Value' },
};

// ExchangeBase / PredictionBase definitions. The body sees the concrete RustTy
// after binding an ABI operand (e.g. Into<Value>) or unpacking optional_args.
export type BaseDefArgKind = BaseArgKind | 'borrow_val' | 'mut_book' | 'exchange' | 'exchange_base';
const BASE_DEF_ARGS: Partial<Record<BaseDefArgKind, { ty: RustTy; syntax?: string; mut?: boolean }>> = {
    val: { ty: 'Value', mut: true },
    dict: { ty: 'Dict', mut: true },
    side: { ty: 'Side', mut: true },
    mut_side: { ty: 'SideRef' },
    list: { ty: 'List' },
    str: { ty: 'StrRef' }, opt_str: { ty: 'OptStrRef' },
    opt_market: { ty: 'OptMarketRef' }, opt_currency: { ty: 'OptCurrencyRef' },
    bool: { ty: 'bool' }, i64: { ty: 'i64' }, opt_i64: { ty: 'OptI64' },
    f64: { ty: 'f64' }, opt_f64: { ty: 'OptF64' },
    ref_val: { ty: 'Value', syntax: '&Value' },
    borrow_val: { ty: 'Value', syntax: 'impl std::borrow::Borrow<Value>' },
    into_val: { ty: 'Value', syntax: 'impl Into<crate::Value>' },
    key_read: { ty: 'Value', syntax: 'impl KeyRead' },
    scalar: { ty: 'Value', syntax: 'impl crate::value::ScalarArg' },
    rows: { ty: 'Value', syntax: 'impl Rows' },
    extend_head: { ty: 'Dict', syntax: 'impl crate::value::ExtendHead' },
    err_msg: { ty: 'String', syntax: 'impl crate::exchange_errors::ToErrorMessage' },
    ref_map: { ty: 'IndexMap', syntax: '&indexmap::IndexMap<String, Value>' },
    opt_ref_map: { ty: 'OptDict', syntax: 'Option<&indexmap::IndexMap<String, Value>>' },
    opt_vec_val: { ty: 'OptList', syntax: 'Option<&Vec<Value>>' },
    ref_slice: { ty: 'VecValue', syntax: '&[crate::Value]' },
    mut_book: { ty: 'OptBook', syntax: '&mut Option<crate::pro::order_book::Book>' },
    exchange: { ty: 'RestInstance', syntax: '&crate::exchange::Exchange' },
    exchange_base: { ty: 'RestInstance', syntax: '&impl crate::exchange_generated::ExchangeBase' },
};

// A few helpers have no venue call contract. Their required TS parameters
// are dynamic except for readers, borrowed parser markets and native inputs.
function baseFixedArgs({ name, params }: IRMethod, spec?: BaseCallSpec): BaseDefArgKind[] {
    if (spec) {
        const args: BaseDefArgKind[] = [...spec.fixedArgs];
        if (name === 'isEmptyString' || name === 'throwExactlyMatchedException' || name === 'throwBroadlyMatchedException') {
            args[0] = 'borrow_val';
        }
        return args;
    }
    switch (name) {
    case 'handleBookDelta': return ['mut_book', 'val'];
    case 'setMarketsFromExchange': return ['exchange'];
    case 'getDescribeForExtendedWsExchange': return ['exchange_base', 'exchange_base', 'val'];
    case 'calculateRateLimiterCost': return ['val', 'str', 'str', 'val'];
    case 'createSubAccount': return ['str'];
    case 'parseWsOHLCVs': case 'handleTriggerAndParams': return ['into_val'];
    case 'safeDict': return ['key_read', 'into_val'];
    }
    const args: BaseDefArgKind[] = [];
    for (const p of params) {
        if (p.rawTypeName === 'Market') args.push('opt_market');
        else if (p.isOptional || p.defaultValue || p.isRest) break;
        else args.push('val');
    }
    if (name.startsWith('safe') && params[1]?.rawTypeName?.startsWith('NullableIndexType')) args[0] = 'key_read';
    return args;
}

function baseReturnTy(method: IRMethod): RustTy {
    if (method.returnType.kind === 'void') return 'Void';
    if (method.name === 'safeDictN') return 'OptDict';
    if (method.name === 'safeListN') return 'OptList';
    switch (method.rawReturnTypeName) {
    case 'Dict': case 'LongShortRatio': return 'Dict';
    case 'OHLCV': case 'Dict[]': case 'Trade[]': case 'string[]': case 'any[][]': return 'List';
    default: return 'Value';
    }
}

export function deriveBaseSig(method: IRMethod, prediction: boolean): NonUnifiedMethodSig {
    const spec = BASE_CALL_SPECS[method.name];
    const fixedArgs = baseFixedArgs(method, spec);
    const restKind = spec ? spec.restKind : fixedArgs.length < method.params.length ? 'slice_val' : undefined;
    if (fixedArgs.length > method.params.length || (!restKind && fixedArgs.length !== method.params.length)) {
        throw new Error(`Base argument contract out of sync for ${method.name}`);
    }
    const paramTys = method.params.map((_, i) => {
        if (i >= fixedArgs.length) return 'Value';
        const arg = BASE_DEF_ARGS[fixedArgs[i]];
        if (!arg) throw new Error(`Unsupported base argument ${fixedArgs[i]} in ${method.name}`);
        return arg.ty;
    });
    const retTy = spec?.retTy ?? baseReturnTy(method);
    const nativeRetType = spec?.unwrapResult ? `crate::Result<${rustTyToSyntax(retTy)}>` : spec?.nativeRetType;
    const isAsync = spec?.isAsync ?? method.isAsync;
    const mutSelf = isAsync || !!method.mutatesThis || BASE_MUT_SELF_METHODS.has(method.name) || method.name === 'featuresMapper';
    const boxed = prediction && method.name === 'loadOutcomes';
    return { paramTys, retTy, nativeRetType, fixedArgs, restKind, isAsync, mutSelf, boxed };
}

export function formatBaseSignature(method: IRMethod, sig: NonUnifiedMethodSig, prediction: boolean, name: string): string {
    if (!sig.fixedArgs) throw new Error(`Missing ${prediction ? 'Prediction' : 'Exchange'}Base plan for ${method.name}`);
    const lifetime = sig.boxed ? "'ccxt_rec " : '';
    const args = [`&${lifetime}${sig.mutSelf ? 'mut ' : ''}self`];
    sig.fixedArgs.forEach((kind, i) => {
        const arg = BASE_DEF_ARGS[kind]!;
        const id = rustIdent(method.params[i].name);
        args.push(`${arg.mut ? 'mut ' : ''}${id === 'str' ? 'str_val' : id}: ${arg.syntax ?? rustTyToSyntax(sig.paramTys[i])}`);
    });
    if (sig.restKind) {
        const elem = sig.restKind === 'slice_ref_val' ? `&${lifetime}Value` : 'Value';
        args.push(`optional_args: &${lifetime}[${elem}]`);
    }
    let ret = sig.nativeRetType ?? rustTyToSyntax(sig.retTy);
    if (sig.isAsync) {
        const future = `::std::future::Future<Output = ${ret}> + Send`;
        ret = sig.boxed ? `::std::pin::Pin<Box<dyn ${future} + 'ccxt_rec>>` : `impl ${future}`;
    }
    return `fn ${name}${sig.boxed ? "<'ccxt_rec>" : ''}(${args.join(', ')})${ret === '()' ? '' : ` -> ${ret}`}`;
}

export function formatRustParamDecl(name: string, ty: RustTy): string {
    const rn = rustIdent(name);
    if (ty === 'SideRef') {
        return `${rn}: ${rustTyToSyntax(ty)}`;
    }
    return `mut ${rn}: ${rustTyToSyntax(ty)}`;
}

export function isOwnMethodMutating(m: IRMethod): boolean {
    const slot = DERIVED_EXCHANGE_SLOTS[rustMethodIdent(m.name)];
    if (slot) return slot.mutSelf;
    return m.isAsync || Boolean(m.mutatesThis) || TYPED_UNIFIED_METHODS.has(m.name);
}
