// Exact Rust runtime contracts from rust/ccxt-common/src/{exchange,exchange_stubs,exchange_generated,types}.rs.

import { isNullableType, unwrapNullable, type IRMethod, type IRParam, type IRType } from '../../types.js';
import { irTypeToRustTy, rustIdent, rustMethodIdent, rustTyToSyntax, type RustTy } from './types.js';

// ---------------------------------------------------------------------------
// Typed unified methods & Rust Result<T> return mapping
// ---------------------------------------------------------------------------

export const TYPED_UNIFIED_METHODS = new Set<string>([
    'loadMarkets', 'market', 'setSandboxMode',
    'fetchTime', 'fetchStatus', 'fetchMarkets', 'fetchCurrencies',
    'fetchTicker', 'fetchTickers', 'fetchBidsAsks', 'fetchLastPrices',
    'fetchOrderBook', 'fetchOrderBooks', 'fetchL2OrderBook',
    'fetchTrades', 'fetchOHLCV', 'fetchOHLCVs',
    'fetchBalance', 'fetchFreeBalance', 'fetchUsedBalance', 'fetchTotalBalance',
    'fetchOrder', 'fetchOrders', 'fetchOpenOrders', 'fetchClosedOrders',
    'fetchCanceledOrders', 'fetchCanceledAndClosedOrders', 'fetchMyTrades',
    'fetchOrderTrades', 'fetchOpenOrder', 'fetchClosedOrder',
    'createOrder', 'createOrders', 'editOrder', 'editOrders',
    'cancelOrder', 'cancelOrders', 'cancelAllOrders', 'cancelAllOrdersAfter',
    'fetchPositions', 'fetchPosition', 'fetchPositionHistory', 'fetchPositionsHistory',
    'fetchPositionsRisk', 'fetchPositionsADLRank', 'fetchPositionADLRank',
    'closePosition', 'closeAllPositions',
    'fetchFundingRate', 'fetchFundingRates', 'fetchFundingRateHistory',
    'fetchFundingHistory', 'fetchFundingIntervals',
    'fetchLeverage', 'fetchLeverages', 'setLeverage',
    'fetchLeverageTiers', 'fetchMarketLeverageTiers',
    'setMarginMode', 'setPositionMode', 'fetchMarginMode', 'fetchMarginModes',
    'addMargin', 'reduceMargin', 'setMargin', 'fetchMarginAdjustmentHistory',
    'fetchOpenInterest', 'fetchOpenInterests', 'fetchOpenInterestHistory',
    'fetchMarkPrice', 'fetchMarkPrices', 'fetchMarkOHLCV', 'fetchIndexOHLCV', 'fetchPremiumIndexOHLCV',
    'fetchLiquidations', 'fetchMyLiquidations',
    'fetchLedger', 'fetchLedgerEntry',
    'fetchDeposits', 'fetchWithdrawals', 'fetchDepositsWithdrawals', 'fetchTransactions',
    'fetchDeposit', 'fetchWithdrawal', 'fetchDepositAddress', 'fetchDepositAddresses',
    'fetchDepositAddressesByNetwork', 'createDepositAddress',
    'transfer', 'fetchTransfers', 'fetchTransfer', 'withdraw',
    'fetchTradingFee', 'fetchTradingFees', 'fetchTransactionFee', 'fetchTransactionFees',
    'fetchDepositWithdrawFee', 'fetchDepositWithdrawFees', 'fetchTradingLimits',
    'fetchAccounts', 'fetchAccount', 'fetchCrossBorrowRates', 'fetchIsolatedBorrowRates',
    'fetchBorrowInterest', 'fetchBorrowRateHistories', 'fetchBorrowRateHistory',
    'fetchLongShortRatio', 'fetchLongShortRatioHistory',
    'borrowCrossMargin', 'repayCrossMargin', 'borrowIsolatedMargin', 'repayIsolatedMargin',
    'borrowMargin', 'repayMargin',
    'fetchConvertCurrencies', 'fetchConvertQuote', 'createConvertTrade',
    'fetchConvertTrade', 'fetchConvertTradeHistory',
    'enableDemoTrading',
    'watchTicker', 'watchTickers', 'unWatchTicker', 'unWatchTickers',
    'watchBidsAsks', 'unWatchBidsAsks',
    'watchOrderBook', 'watchOrderBookForSymbols', 'unWatchOrderBook', 'unWatchOrderBookForSymbols',
    'watchTrades', 'watchTradesForSymbols', 'unWatchTrades', 'unWatchTradesForSymbols',
    'watchOHLCV', 'watchOHLCVForSymbols', 'unWatchOHLCV', 'unWatchOHLCVForSymbols',
    'watchBalance', 'unWatchBalance',
    'watchOrders', 'watchOrdersForSymbols', 'unWatchOrders', 'unWatchOrdersForSymbols',
    'watchMyTrades', 'watchMyTradesForSymbols', 'unWatchMyTrades', 'unWatchMyTradesForSymbols',
    'watchPositions', 'watchPositionForSymbols', 'watchPosition', 'unWatchPositions',
    'watchLiquidations', 'watchLiquidationsForSymbols', 'watchMyLiquidations', 'watchMyLiquidationsForSymbols',
    'watchFundingRate', 'watchFundingRates', 'watchFundingRatesForSymbols', 'unWatchFundingRate',
    'watchMarkPrice', 'watchMarkPrices',
]);

export function tsReturnToRustResultType(rawRet: string | undefined, irType: IRType): string {
    const t = irType.kind === 'promise' ? irType.inner : irType;
    const raw = (rawRet ?? '').replace(/^Promise<(.+)>$/, '$1').trim();
    switch (raw) {
    case 'Market[]': return 'Vec<crate::types::Market>';
    case 'Market': return 'crate::types::Market';
    case 'Markets': return 'crate::types::Markets';
    case 'Currency': return 'crate::types::Currency';
    case 'Currencies': return 'crate::types::Currencies';
    case 'Ticker': return 'crate::types::Ticker';
    case 'Tickers': return 'crate::types::Tickers';
    case 'OrderBook': return 'crate::types::OrderBook';
    case 'OrderBooks': return 'crate::types::OrderBooks';
    case 'Trade': return 'crate::types::Trade';
    case 'Trade[]': return 'Vec<crate::types::Trade>';
    case 'OHLCV': return 'crate::types::OHLCV';
    case 'OHLCV[]': return 'Vec<crate::types::OHLCV>';
    case 'Balances': return 'crate::types::Balances';
    case 'Order': return 'crate::types::Order';
    case 'Order[]': return 'Vec<crate::types::Order>';
    case 'Position': return 'crate::types::Position';
    case 'Position[]': return 'Vec<crate::types::Position>';
    case 'FundingRate': return 'crate::types::FundingRate';
    case 'FundingRates': return 'crate::types::FundingRates';
    case 'FundingRateHistory': return 'crate::types::FundingRateHistory';
    case 'FundingRateHistory[]': return 'Vec<crate::types::FundingRateHistory>';
    case 'FundingHistory': return 'crate::types::FundingHistory';
    case 'FundingHistory[]': return 'Vec<crate::types::FundingHistory>';
    case 'Transaction': return 'crate::types::Transaction';
    case 'Transaction[]': return 'Vec<crate::types::Transaction>';
    case 'TransferEntry': return 'crate::types::Transfer';
    case 'TransferEntry[]': return 'Vec<crate::types::Transfer>';
    case 'LedgerEntry': return 'crate::types::LedgerEntry';
    case 'LedgerEntry[]': return 'Vec<crate::types::LedgerEntry>';
    case 'Account': return 'crate::types::Account';
    case 'Account[]': return 'Vec<crate::types::Account>';
    case 'DepositAddress': return 'crate::types::DepositAddress';
    case 'DepositAddress[]': return 'Vec<crate::types::DepositAddress>';
    case 'TradingFeeInterface': return 'crate::types::TradingFee';
    case 'TradingFees': return 'crate::types::TradingFees';
    case 'MarginModification': return 'crate::types::MarginModification';
    case 'LeverageTiers': return 'crate::types::LeverageTiers';
    case 'LeverageTier[]': return 'Vec<crate::types::LeverageTier>';
    case 'OpenInterest': return 'crate::types::OpenInterest';
    case 'OpenInterests': return 'crate::types::OpenInterests';
    case 'Conversion': return 'crate::types::Conversion';
    case 'Conversion[]': return 'Vec<crate::types::Conversion>';
    case 'ADL': return 'crate::types::ADL';
    case 'ADL[]': return 'Vec<crate::types::ADL>';
    case 'Int': return 'Option<i64>';
    case 'Str': return 'Option<String>';
    case 'Dict': case '{}': return 'Option<crate::value::Dict>';
    case 'void': case 'undefined': return '()';
    case 'any': case 'unknown': return 'crate::Value';
    default:
        break;
    }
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
    const nullable = isNullableType(p.type) || hasDefault || raw === 'Str' || raw === 'Int' || raw === 'Num' || raw === 'Strings' || raw === 'Bool' || raw === 'NullableDict';
    const inner = unwrapNullable(p.type);

    if (raw === 'Strings' || (inner.kind === 'array' && unwrapNullable(inner.elem).kind === 'string')) {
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
    if (raw === 'Bool' || raw === 'boolean' || inner.kind === 'bool') {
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
                    fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_str)`,
                };
            }
            return {
                rustName,
                rustSigType: 'Option<&str>',
                bodyTy: 'OptString',
                prologueBind: `let mut ${rustName}: Option<String> = ${rustName}.map(str::to_owned);`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_str)`,
            };
        }
        return {
            rustName,
            rustSigType: '&str',
            bodyTy: 'String',
            prologueBind: `let mut ${rustName}: String = ${rustName}.to_string();`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(crate::Value::as_str).unwrap_or("")`,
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
}

export function deriveNonUnifiedSig(params: Array<{ name: string; type: IRType; rawTypeName?: string; defaultValue?: unknown; isOptional?: boolean }>, returnType: IRType, rawReturnTypeName: string | undefined, methodName: string, isWs: boolean): NonUnifiedMethodSig {
    const snake = rustMethodIdent(methodName);
    if (snake === 'handle_delta') {
        return { paramTys: ['SideRef', 'Value'], retTy: 'Void' };
    }
    const paramTys: RustTy[] = params.map((p) => {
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
    const retTy = irTypeToRustTy(returnType, rawReturnTypeName);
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
    exceptions: { rustField: 'exceptions', kind: 'value' },
    markets: { rustField: 'markets', kind: 'opt_dict' },
    markets_by_id: { rustField: 'markets_by_id', kind: 'opt_dict' },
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

const wrapOptDict = (call: string, retTy: RustTy): string => {
    if (retTy === 'Dict') return `Some(${call})`;
    if (retTy === 'OptDict') return call;
    return `if let Value::Dict(__d) = ${call} { Some(__d) } else { None }`;
};

const wrapOptList = (call: string, retTy: RustTy): string => {
    if (retTy === 'List') return `Some(${call})`;
    if (retTy === 'OptList') return call;
    return `if let Value::Arr(__a) = ${call} { Some(__a) } else { None }`;
};

const wrapVal = (call: string, retTy: RustTy): string => {
    if (retTy === 'Value') return call;
    if (retTy === 'Dict') return `Value::Dict(${call})`;
    if (retTy === 'OptDict') return `if let Some(__d) = ${call} { Value::Dict(__d) } else { Value::Null }`;
    if (retTy === 'List') return `Value::Arr(${call})`;
    if (retTy === 'OptList') return `if let Some(__a) = ${call} { Value::Arr(__a) } else { Value::Null }`;
    return `Value::from(${call})`;
};

const wrapOptI64 = (call: string, retTy: RustTy): string => {
    if (retTy === 'i64') return `Some(${call})`;
    if (retTy === 'OptI64') return call;
    return `(${call}).as_i64()`;
};

const wrapOptBool = (call: string, retTy: RustTy): string => {
    if (retTy === 'bool') return `Some(${call})`;
    if (retTy === 'OptBool') return call;
    return `(${call}).as_bool()`;
};

const hashMapToDict = (n: string): string => `std::sync::Arc::new((${n}).clone())`;
const optHashMapToOptDict = (n: string): string => `(if let Some(__h) = ${n} { Some(std::sync::Arc::new(__h.clone())) } else { None })`;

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
            { code: 'if let Some(Value::Dict(__d)) = optional_args.get(2) { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() }', ty: 'Dict' },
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
    /** Exact RustTy returned by the Rust base function. */
    retTy: RustTy;
    /** If true, the Rust method returns `crate::Result<T>` and needs unwrap/panic on Err. */
    unwrapResult?: boolean;
}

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
    account: { fixedArgs: [], retTy: 'Dict' },

    // ---- container / collection helpers ----
    omitZero: { fixedArgs: ['val'], retTy: 'OptString' },
    keysort: { rustName: 'keysort_t', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Dict' },
    inArray: { fixedArgs: ['in_array_needle', 'container_arg'], retTy: 'bool' },
    indexBy: { fixedArgs: ['rows', 'val'], retTy: 'Dict' },
    groupBy: { fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'Dict' },
    sortBy: { rustName: 'sort_by_t', fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'List' },
    sortBy2: { fixedArgs: ['rows', 'val', 'val'], restKind: 'slice_val', retTy: 'List' },
    filterBy: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', retTy: 'List' },
    filterBySymbol: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    filterBySinceLimit: { fixedArgs: ['rows', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterBySymbolSinceLimit: { fixedArgs: ['rows', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByCurrencySinceLimit: { fixedArgs: ['rows', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByValueSinceLimit: { fixedArgs: ['rows', 'val', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', retTy: 'List' },
    filterByArray: { fixedArgs: ['rows', 'val', 'into_val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayPositions: { fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    filterByArrayADLRanks: { rustName: 'filter_by_array_adl_ranks', fixedArgs: ['val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    arrayConcat: { rustName: 'array_concat_t', fixedArgs: ['into_val', 'into_val'], retTy: 'List' },
    arraySlice: { fixedArgs: ['rows', 'val'], restKind: 'slice_val', retTy: 'List' },
    toArray: { rustName: 'to_array_t', fixedArgs: ['into_val'], retTy: 'List' },
    unique: { fixedArgs: ['val'], retTy: 'Value' },
    sum: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },

    // ---- numbers / dates / precision / encoding / crypto ----
    parseNumber: { fixedArgs: ['scalar'], restKind: 'slice_val', retTy: 'Value' },
    parseToInt: { fixedArgs: ['scalar'], retTy: 'OptI64' },
    parseToNumeric: { fixedArgs: ['scalar'], retTy: 'Value' },
    numberToString: { fixedArgs: ['scalar'], retTy: 'OptString' },
    parsePrecision: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    parseTimeframe: { fixedArgs: ['scalar'], retTy: 'i64' },
    findTimeframe: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'OptString' },
    decimalToPrecision: { fixedArgs: ['scalar', 'val', 'val'], restKind: 'slice_val', retTy: 'Value' },
    priceToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    amountToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    costToPrecision: { fixedArgs: ['opt_str', 'scalar'], retTy: 'OptString' },
    currencyToPrecision: { fixedArgs: ['opt_str', 'val'], restKind: 'slice_val', retTy: 'OptString' },
    parse8601: { fixedArgs: ['scalar'], retTy: 'OptI64' },
    iso8601: { fixedArgs: ['scalar'], retTy: 'Value' },
    ymd: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    ymdhms: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    milliseconds: { fixedArgs: [], retTy: 'i64' },
    seconds: { fixedArgs: [], retTy: 'i64' },
    microseconds: { fixedArgs: [], retTy: 'i64' },
    nonce: { fixedArgs: [], retTy: 'i64' },
    uuid: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    uuid5: { fixedArgs: ['val', 'val'], retTy: 'Value' },
    uuid22: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    uuid16: { fixedArgs: [], restKind: 'slice_val', retTy: 'String' },
    randNumber: { fixedArgs: ['val'], retTy: 'i64' },
    parseJson: { rustName: 'parse_json_value', fixedArgs: ['val'], retTy: 'Value' },
    json: { fixedArgs: ['encode_op'], retTy: 'Value' },
    urlencode: { fixedArgs: ['encode_op'], restKind: 'slice_val', retTy: 'String' },
    urlencodeWithArrayRepeat: { fixedArgs: ['encode_op'], retTy: 'String' },
    urlencodeNested: { fixedArgs: ['encode_op'], restKind: 'slice_val', retTy: 'String' },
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
    binaryConcatArray: { fixedArgs: ['val'], retTy: 'Bytes' },
    numberToBE: { rustName: 'number_to_be', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },
    numberToLE: { rustName: 'number_to_le', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Bytes' },
    hash: { fixedArgs: ['into_val', 'str'], restKind: 'slice_val', retTy: 'String' },
    hmac: { fixedArgs: ['into_val', 'into_val', 'str'], restKind: 'slice_val', retTy: 'String' },
    ecdsa: { fixedArgs: ['str', 'str', 'str', 'opt_str'], retTy: 'Dict' },
    implodeParams: { fixedArgs: ['val', 'val'], retTy: 'String' },
    implodeHostname: { fixedArgs: ['val'], retTy: 'Value' },
    extractParams: { fixedArgs: ['val'], retTy: 'Value' },
    capitalize: { fixedArgs: ['val'], retTy: 'String' },

    // ---- market / currency / validation / params ----
    market: { fixedArgs: ['str'], retTy: 'Market', unwrapResult: true },
    marketId: { fixedArgs: ['opt_str'], retTy: 'Value' },
    marketIds: { fixedArgs: ['opt_vec_val'], retTy: 'OptList' },
    marketSymbols: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'OptList' },
    symbol: { fixedArgs: ['opt_str'], retTy: 'String' },
    currency: { fixedArgs: ['opt_str'], retTy: 'Currency' },
    currencyId: { fixedArgs: ['val'], retTy: 'Value' },
    networkCodeToId: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'Value' },
    networkIdToCode: { fixedArgs: ['opt_str', 'opt_str'], retTy: 'OptString' },
    checkRequiredCredentials: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    checkRequiredArgument: { fixedArgs: ['val', 'ref_val', 'val'], restKind: 'slice_val', retTy: 'Void' },
    checkAddress: { fixedArgs: [], restKind: 'slice_ref_val', retTy: 'Value' },
    isPostOnly: { fixedArgs: ['bool', 'bool'], restKind: 'slice_ref_val', retTy: 'bool' },
    isSandboxModeEnabled: { fixedArgs: [], retTy: 'bool' },
    throwExactlyMatchedException: { fixedArgs: ['val', 'scalar', 'err_msg'], retTy: 'Void' },
    throwBroadlyMatchedException: { fixedArgs: ['val', 'scalar', 'err_msg'], retTy: 'Void' },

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
    handleSubTypeAndParams: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },
    handleNetworkCodeAndParams: { fixedArgs: ['into_val'], retTy: 'TupleValDict' },
    handleUntilOption: { fixedArgs: ['val', 'dict', 'into_val'], restKind: 'slice_val', retTy: 'TupleDictDict' },
    handleMaxEntriesPerRequestAndParams: { fixedArgs: ['val'], restKind: 'slice_ref_val', retTy: 'TupleValDict' },
    handleMaxEntriesPerRequestUpto: { fixedArgs: ['val', 'val', 'val'], retTy: 'Value' },
    addPaginationCursorToResult: { fixedArgs: ['val', 'val', 'val'], retTy: 'Value' },
    fetchPaginatedCallDynamic: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    fetchPaginatedCallDeterministic: { fixedArgs: ['str', 'opt_str', 'opt_i64', 'opt_i64', 'opt_str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    fetchPaginatedCallCursor: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'List' },
    fetchPaginatedCallIncremental: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, retTy: 'Value' },
    checkRequiredMarginArgument: { fixedArgs: ['val', 'val', 'val'], retTy: 'Void' },
    safeNumberOmitZero: { fixedArgs: ['key_read', 'val'], restKind: 'slice_val', retTy: 'Value' },
    safeIntegerOmitZero: { fixedArgs: ['key_read', 'val'], restKind: 'slice_val', retTy: 'Value' },
    unWatch: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },

    // ---- parsers on ExchangeBase ----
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
    parsePositionsADLRanks: { rustName: 'parse_positions_adl_ranks', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    parseADLRanks: { rustName: 'parse_adl_ranks', fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },

    // ---- dYdX v4 / protobuf / EIP-712 stubs ----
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
    handleDeltas: { fixedArgs: ['side', 'ref_slice'], retTy: 'Void' },
    handleDelta: { fixedArgs: ['mut_side', 'val'], retTy: 'Void' },
    filterBySinceLimitWs: { fixedArgs: ['val'], restKind: 'slice_val', retTy: 'Value' },
    cleanUnsubscription: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', retTy: 'Void' },
    cleanCache: { fixedArgs: ['val'], retTy: 'Void' },
    client: { fixedArgs: ['opt_str'], retTy: 'Value' },
    spawn: { fixedArgs: [], restKind: 'slice_val', retTy: 'Value' },
    delay: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, retTy: 'Value' },
};

export function formatRustParamDecl(name: string, ty: RustTy): string {
    const rn = rustIdent(name);
    if (ty === 'SideRef') {
        return `${rn}: ${rustTyToSyntax(ty)}`;
    }
    return `mut ${rn}: ${rustTyToSyntax(ty)}`;
}

export function isOwnMethodMutating(m: IRMethod): boolean {
    return m.isAsync || Boolean(m.mutatesThis) || TYPED_UNIFIED_METHODS.has(m.name);
}
