// Thin, pure exhaustive-switch Rust printer for the shared CCXT TS6 Typed IR.
// Emits complete, idiomatic Rust files directly from IR with zero regex post-passes,
// zero ast-transpiler calls, and zero forbidden deleted runtime helper calls.

import {
    assertNever,
    isArrayIRType,
    isBytesIRType,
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
    splitCommentLines,
    type IRPrinter,
    type IRPrintOptions,
} from '../printer.js';

// ---------------------------------------------------------------------------
// Rust identifiers, keywords, string escaping, and snake_case naming
// ---------------------------------------------------------------------------

const RUST_KEYWORDS = new Set<string>([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn',
    'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in',
    'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return',
    'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type',
    'unsafe', 'use', 'where', 'while', 'abstract', 'become', 'box', 'do',
    'final', 'macro', 'override', 'priv', 'try', 'typeof', 'unsized',
    'virtual', 'yield',
]);

export function rustIdent(name: string): string {
    if (RUST_KEYWORDS.has(name)) {
        return `${name}_var`;
    }
    return name;
}

export function rustSnakeCase(name: string): string {
    if (!/[A-Z]/.test(name)) {
        return name;
    }
    // Match Rust ExchangeBase/ast-transpiler naming (e.g. parseOHLCVs -> parse_ohlc_vs,
    // fetchOHLCV -> fetch_ohlcv, safeString2 -> safe_string2, unWatchOHLCV -> un_watch_ohlcv).
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
        .toLowerCase();
}

export function rustMethodIdent(name: string): string {
    return rustIdent(rustSnakeCase(name));
}

export function rustTypeName(name: string): string {
    // Capitalize exchange class name to PascalCase struct name (dydx -> Dydx, phemex -> Phemex).
    if (name.length === 0) return name;
    return name[0].toUpperCase() + name.slice(1);
}

export function escapeRustString(value: string): string {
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
            out += `\\u{${code.toString(16)}}`;
        } else {
            out += ch;
        }
    }
    return `"${out}"`;
}

// ---------------------------------------------------------------------------
// CCXT typed unified methods & Rust trait contracts
// ---------------------------------------------------------------------------

// Typed unified methods whose public Rust signature uses typed parameters
// (&str / Option<&str> / Option<i64> / impl Into<crate::Params> + Send)
// and returns `crate::Result<T>`.
const TYPED_UNIFIED_METHODS = new Set<string>([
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

// Map TS raw return type name (unwrapped from Promise<...>) to Rust Result<T> inner type.
function tsReturnToRustResultType(rawRet: string | undefined, irType: IRType): string {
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
// Exchange struct fields & DerivedExchange trait slots
// ---------------------------------------------------------------------------

type ExchangeFieldKind =
    | 'opt_string'
    | 'dict'
    | 'opt_dict'
    | 'value'
    | 'book_map'
    | 'cache_map'
    | 'cache_shelf'
    | 'opt_cache';

// Exact field types on `rust/ccxt-common/src/exchange.rs::Exchange`.
const EXCHANGE_FIELDS: Record<string, { rustField: string; kind: ExchangeFieldKind }> = {
    id: { rustField: 'id', kind: 'value' },
    apiKey: { rustField: 'apiKey', kind: 'opt_string' },
    secret: { rustField: 'secret', kind: 'opt_string' },
    password: { rustField: 'password', kind: 'opt_string' },
    uid: { rustField: 'uid', kind: 'opt_string' },
    walletAddress: { rustField: 'walletAddress', kind: 'opt_string' },
    privateKey: { rustField: 'privateKey', kind: 'value' },
    newUpdates: { rustField: 'newUpdates', kind: 'value' },
    options: { rustField: 'options', kind: 'dict' },
    urls: { rustField: 'urls', kind: 'dict' },
    exceptions: { rustField: 'exceptions', kind: 'value' },
    markets: { rustField: 'markets', kind: 'opt_dict' },
    markets_by_id: { rustField: 'markets_by_id', kind: 'opt_dict' },
    currencies: { rustField: 'currencies', kind: 'dict' },
    currencies_by_id: { rustField: 'currencies_by_id', kind: 'dict' },
    timeframes: { rustField: 'timeframes', kind: 'opt_dict' },
    networkAliases: { rustField: 'networkAliases', kind: 'dict' },
    has: { rustField: 'has', kind: 'dict' },
    fees: { rustField: 'fees', kind: 'dict' },
    precisionMode: { rustField: 'precisionMode', kind: 'value' },
    paddingMode: { rustField: 'paddingMode', kind: 'value' },
    orderbooks: { rustField: 'orderbooks', kind: 'book_map' },
    ohlcvs: { rustField: 'ohlcvs', kind: 'cache_shelf' },
    trades: { rustField: 'trades', kind: 'cache_map' },
    orders: { rustField: 'orders', kind: 'opt_cache' },
    myTrades: { rustField: 'myTrades', kind: 'opt_cache' },
    tickers: { rustField: 'tickers', kind: 'dict' },
    balance: { rustField: 'balance', kind: 'dict' },
    positions: { rustField: 'positions', kind: 'opt_cache' },
    fundingRates: { rustField: 'fundingRates', kind: 'dict' },
    bidsasks: { rustField: 'bidsasks', kind: 'dict' },
    liquidations: { rustField: 'liquidations', kind: 'cache_map' },
    myLiquidations: { rustField: 'myLiquidations', kind: 'cache_map' },
    triggerOrders: { rustField: 'triggerOrders', kind: 'opt_cache' },
};

interface DerivedSlotSpec {
    rustName: string;
    mutSelf: boolean;
    paramsSig: string;
    retType: string;
    /** Expressions converting trait params into `Value` arguments for inherent method. */
    argExprs: string[];
    /** Wraps the inherent method call expression (`call`) to match `retType`. */
    wrapReturn: (call: string) => string;
}

const optDictToVal = (n: string): string => `${n}.cloned().map(Value::Dict).unwrap_or(Value::Null)`;
const optMarketToVal = (n: string): string => `${n}.map(Value::from).unwrap_or(Value::Null)`;
const optCurrencyToVal = (n: string): string => `${n}.map(Value::from).unwrap_or(Value::Null)`;
const hashMapToVal = (n: string): string => `Value::Map(${n}.iter().map(|(k, v)| (k.clone(), v.clone())).collect())`;
const optHashMapToVal = (n: string): string => `${n}.map(|m| Value::Map(m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())).unwrap_or(Value::Null)`;
const valToOptDict = (call: string): string => `match ${call} { Value::Dict(d) => Some(d), _ => None }`;
const valToOptList = (call: string): string => `match ${call} { Value::Arr(a) => Some(a), _ => None }`;

const DERIVED_EXCHANGE_SLOTS: Record<string, DerivedSlotSpec> = {
    parse_ticker: {
        rustName: 'parse_ticker', mutSelf: false,
        paramsSig: 'ticker: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('ticker'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_trade: {
        rustName: 'parse_trade', mutSelf: false,
        paramsSig: 'trade: impl Into<Value>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: ['trade.into()', optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_order: {
        rustName: 'parse_order', mutSelf: false,
        paramsSig: 'order: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('order'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_market: {
        rustName: 'parse_market', mutSelf: false,
        paramsSig: 'market: impl Into<Value>',
        retType: 'Option<crate::value::Dict>',
        argExprs: ['market.into()'],
        wrapReturn: valToOptDict,
    },
    parse_ohlcv: {
        rustName: 'parse_ohlcv', mutSelf: false,
        paramsSig: 'ohlcv: Value, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::List>',
        argExprs: ['ohlcv', optMarketToVal('market')],
        wrapReturn: valToOptList,
    },
    parse_order_book: {
        rustName: 'parse_order_book', mutSelf: false,
        paramsSig: 'ob: impl Into<Value>, symbol: Value, optional_args: &[Value]',
        retType: 'Option<crate::value::Dict>',
        argExprs: [
            'ob.into()',
            'symbol',
            'optional_args.get(0).cloned().unwrap_or(Value::Null)',
            'optional_args.get(1).cloned().unwrap_or(Value::Null)',
            'optional_args.get(2).cloned().unwrap_or(Value::Null)',
            'optional_args.get(3).cloned().unwrap_or(Value::Null)',
            'optional_args.get(4).cloned().unwrap_or(Value::Null)',
        ],
        wrapReturn: valToOptDict,
    },
    parse_balance: {
        rustName: 'parse_balance', mutSelf: false,
        paramsSig: 'response: Option<&crate::value::Dict>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('response')],
        wrapReturn: valToOptDict,
    },
    parse_position: {
        rustName: 'parse_position', mutSelf: false,
        paramsSig: 'position: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('position'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_funding_rate: {
        rustName: 'parse_funding_rate', mutSelf: false,
        paramsSig: 'rate: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('rate'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_deposit: {
        rustName: 'parse_deposit', mutSelf: false,
        paramsSig: 'tx: Value, currency: Option<&crate::types::Currency>',
        retType: 'Value',
        argExprs: ['tx', optCurrencyToVal('currency')],
        wrapReturn: (c) => c,
    },
    parse_deposit_address: {
        rustName: 'parse_deposit_address', mutSelf: false,
        paramsSig: 'addr: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('addr'), optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    parse_last_price: {
        rustName: 'parse_last_price', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('entry'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_withdrawal: {
        rustName: 'parse_withdrawal', mutSelf: false,
        paramsSig: 'tx: Value, currency: Option<&crate::types::Currency>',
        retType: 'Value',
        argExprs: ['tx', optCurrencyToVal('currency')],
        wrapReturn: (c) => c,
    },
    parse_ledger_entry: {
        rustName: 'parse_ledger_entry', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('entry'), optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    parse_transfer: {
        rustName: 'parse_transfer', mutSelf: false,
        paramsSig: 'transfer: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('transfer'), optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    parse_currency: {
        rustName: 'parse_currency', mutSelf: true,
        paramsSig: 'currency: impl Into<Value>',
        retType: 'Option<crate::value::Dict>',
        argExprs: ['currency.into()'],
        wrapReturn: valToOptDict,
    },
    parse_bid_ask: {
        rustName: 'parse_bid_ask', mutSelf: false,
        paramsSig: 'bidask: Value, price_key: Value, amount_key: Value, market: Option<&crate::types::Market>',
        retType: 'Value',
        argExprs: ['bidask', 'price_key', 'amount_key', optMarketToVal('market')],
        wrapReturn: (c) => c,
    },
    parse_open_interest: {
        rustName: 'parse_open_interest', mutSelf: false,
        paramsSig: 'interest: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('interest'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_liquidation: {
        rustName: 'parse_liquidation', mutSelf: false,
        paramsSig: 'liquidation: Value, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: ['liquidation', optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_funding_rate_history: {
        rustName: 'parse_funding_rate_history', mutSelf: false,
        paramsSig: 'entry: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('entry'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_margin_modification: {
        rustName: 'parse_margin_modification', mutSelf: false,
        paramsSig: 'data: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('data'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_account: {
        rustName: 'parse_account', mutSelf: false,
        paramsSig: 'account: Option<&crate::value::Dict>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('account')],
        wrapReturn: valToOptDict,
    },
    parse_my_trade: {
        rustName: 'parse_my_trade', mutSelf: false,
        paramsSig: 'trade: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('trade'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_transaction: {
        rustName: 'parse_transaction', mutSelf: false,
        paramsSig: 'transaction: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('transaction'), optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    parse_borrow_interest: {
        rustName: 'parse_borrow_interest', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('info'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_adl_rank: {
        rustName: 'parse_adl_rank', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('info'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_income: {
        rustName: 'parse_income', mutSelf: false,
        paramsSig: 'info: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('info'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_greeks: {
        rustName: 'parse_greeks', mutSelf: false,
        paramsSig: 'greeks: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('greeks'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_margin_mode: {
        rustName: 'parse_margin_mode', mutSelf: false,
        paramsSig: 'margin_mode: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('margin_mode'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_conversion: {
        rustName: 'parse_conversion', mutSelf: false,
        paramsSig: 'conversion: Option<&crate::value::Dict>, from_currency: Option<&crate::types::Currency>, to_currency: Option<&crate::types::Currency>',
        retType: 'Value',
        argExprs: [optDictToVal('conversion'), optCurrencyToVal('from_currency'), optCurrencyToVal('to_currency')],
        wrapReturn: (c) => c,
    },
    parse_borrow_rate: {
        rustName: 'parse_borrow_rate', mutSelf: false,
        paramsSig: 'info: Value, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: ['info', optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    parse_leverage: {
        rustName: 'parse_leverage', mutSelf: false,
        paramsSig: 'leverage: Option<&crate::value::Dict>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('leverage'), optMarketToVal('market')],
        wrapReturn: valToOptDict,
    },
    parse_market_leverage_tiers: {
        rustName: 'parse_market_leverage_tiers', mutSelf: false,
        paramsSig: 'info: impl Into<Value>, market: Option<&crate::types::Market>',
        retType: 'Option<crate::value::List>',
        argExprs: ['info.into()', optMarketToVal('market')],
        wrapReturn: valToOptList,
    },
    parse_deposit_withdraw_fee: {
        rustName: 'parse_deposit_withdraw_fee', mutSelf: false,
        paramsSig: 'fee: Option<&crate::value::Dict>, currency: Option<&crate::types::Currency>',
        retType: 'Option<crate::value::Dict>',
        argExprs: [optDictToVal('fee'), optCurrencyToVal('currency')],
        wrapReturn: valToOptDict,
    },
    nonce: {
        rustName: 'nonce', mutSelf: false,
        paramsSig: '',
        retType: 'Option<i64>',
        argExprs: [],
        wrapReturn: (c) => `${c}.as_i64()`,
    },
    sign: {
        rustName: 'sign', mutSelf: true,
        paramsSig: 'path: &str, optional_args: &[Value]',
        retType: 'Option<crate::value::Dict>',
        argExprs: [
            'Value::from(path)',
            'optional_args.get(0).cloned().unwrap_or(Value::Null)',
            'optional_args.get(1).cloned().unwrap_or(Value::Null)',
            'optional_args.get(2).cloned().unwrap_or(Value::Null)',
            'optional_args.get(3).cloned().unwrap_or(Value::Null)',
            'optional_args.get(4).cloned().unwrap_or(Value::Null)',
        ],
        wrapReturn: valToOptDict,
    },
    handle_errors: {
        rustName: 'handle_errors', mutSelf: true,
        paramsSig: 'code: i64, reason: &str, url: &str, method: &str, headers: &crate::value::HashMap<String, Value>, body: &str, response: Value, request_headers: Option<&crate::value::HashMap<String, Value>>, request_body: Option<&str>',
        retType: 'Option<bool>',
        argExprs: [
            'Value::Int(code)',
            'Value::from(reason)',
            'Value::from(url)',
            'Value::from(method)',
            hashMapToVal('headers'),
            'Value::from(body)',
            'response',
            optHashMapToVal('request_headers'),
            'request_body.map(Value::from).unwrap_or(Value::Null)',
        ],
        wrapReturn: (c) => `${c}.as_bool()`,
    },
    set_sandbox_mode: {
        rustName: 'set_sandbox_mode', mutSelf: true,
        paramsSig: 'enabled: bool',
        retType: 'crate::Result<()>',
        argExprs: ['enabled'],
        wrapReturn: (c) => c,
    },
};

// ---------------------------------------------------------------------------
// ExchangeBase / ExchangeRuntime / ExchangeStubs call signatures
// ---------------------------------------------------------------------------

// Error class names -> `crate::exchange_errors::<fn>` constructors.
const ERROR_CONSTRUCTORS: Record<string, string> = {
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

// Base methods on `Exchange` / `ExchangeBase` / `ExchangeRuntime` with specific Rust
// argument conventions (fixed positional args + `&[Value]` optional_args slice, or
// typed returns like `Result<T>`, `Dict`, `List`, `Option<...>`, `Market`, `Currency`, `i64`, `bool`).
type BaseArgConv =
    | 'val'           // Value
    | 'ref_val'       // &Value
    | 'str'           // &str
    | 'opt_str'       // Option<&str>
    | 'opt_market'    // Option<&crate::types::Market>
    | 'opt_currency'  // Option<&crate::types::Currency>
    | 'bool'          // bool
    | 'i64'           // i64
    | 'opt_i64'       // Option<i64>
    | 'f64'           // f64
    | 'opt_f64'       // Option<f64>
    | 'opt_strings'   // Option<Vec<String>>
    | 'strings'       // Vec<String>
    | 'params'        // impl Into<crate::Params>
    | 'ref_slice'     // &[Value]
    | 'ref_val_slice' // &[&Value]
    | 'side'          // crate::pro::order_book::Side
    | 'mut_side'      // &mut crate::pro::order_book::Side
    | 'opt_dict'      // Option<&crate::value::Dict>
    | 'dict'          // crate::value::Dict
    | 'opt_bool';     // Option<bool>

type BaseRetConv =
    | 'val'            // already Value
    | 'void'           // () -> Value::Null
    | 'from'           // Value::from(x) (Dict, String, i64, f64, bool, Bytes, Book, Cache)
    | 'from_ref'       // Value::from(&x) (Market, Currency)
    | 'list'           // Value::Arr(x)
    | 'opt_from'       // x.map(Value::from).unwrap_or(Value::Null)
    | 'opt_dict'       // x.map(Value::Dict).unwrap_or(Value::Null)
    | 'opt_list'       // x.map(Value::Arr).unwrap_or(Value::Null)
    | 'result_raw'     // crate::types::IntoRaw::into_raw(x)
    | 'result_val'     // unwrap Result<Value>
    | 'result_opt'     // unwrap Result<Option<T>>
    | 'pair_val_dict'  // (Value, Dict) -> Value::Array(vec![v, Value::Dict(d)])
    | 'pair_opt_dict'  // (Option<T>, Dict) -> Value::Array(vec![o.map(Value::from).unwrap_or(Value::Null), Value::Dict(d)])
    | 'pair_dict_dict'; // (Dict, Dict) -> Value::Array(vec![Value::Dict(a), Value::Dict(b)])

interface BaseCallSpec {
    rustName?: string;
    fixedArgs: BaseArgConv[];
    /** If set, remaining arguments are packed into `&[Value]` or `&[&Value]`. */
    restKind?: 'slice_val' | 'slice_ref_val';
    isAsync?: boolean;
    ret: BaseRetConv;
    /** If true, call as `self.method(...)` where method is a trait/exchange method that returns Result<T>. */
    unwrapResult?: boolean;
}

const BASE_CALL_SPECS: Record<string, BaseCallSpec> = {
    // ---- safe_* ----
    safeValue: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeValue2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeValueN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeString: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeString2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringLower: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringLower2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringLowerN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringUpper: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringUpper2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeStringUpperN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeInteger: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeInteger2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeIntegerN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeIntegerProduct: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeIntegerProduct2: { fixedArgs: ['ref_val', 'val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeIntegerProductN: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeTimestamp: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeTimestamp2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeTimestampN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeFloat: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeFloat2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeFloatN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeNumber: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeNumber2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeNumberN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeBool: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeBool2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeBoolN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeDict: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeDict2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeDictN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'opt_dict' },
    safeList: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeList2: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    safeListN: { fixedArgs: ['ref_val', 'val'], restKind: 'slice_val', ret: 'opt_list' },
    safeStringList: { fixedArgs: ['ref_val', 'val'], ret: 'opt_list' },
    // ---- safe structured helpers ----
    safeMarket: { fixedArgs: ['opt_str', 'opt_market'], restKind: 'slice_val', ret: 'from_ref' },
    safeSymbol: { fixedArgs: ['opt_str', 'opt_market'], restKind: 'slice_val', ret: 'val' },
    safeCurrency: { fixedArgs: ['opt_str'], restKind: 'slice_val', ret: 'from_ref' },
    safeCurrencyCode: { fixedArgs: ['opt_str', 'opt_currency'], ret: 'opt_from' },
    safeMarketStructure: { fixedArgs: [], restKind: 'slice_val', ret: 'from' },
    safeCurrencyStructure: { fixedArgs: ['val'], ret: 'from' },
    safeOrder: { fixedArgs: ['val', 'opt_market'], ret: 'from' },
    safeTrade: { fixedArgs: ['dict', 'opt_market'], ret: 'from' },
    safeTicker: { fixedArgs: ['val', 'opt_market'], ret: 'from' },
    safeBalance: { fixedArgs: ['val'], ret: 'from' },
    safePosition: { fixedArgs: ['dict'], ret: 'from' },
    safeOpenInterest: { fixedArgs: ['val', 'opt_market'], ret: 'from' },
    safeLedgerEntry: { fixedArgs: ['ref_val', 'opt_currency'], ret: 'from' },
    account: { fixedArgs: [], ret: 'from' },
    // ---- extend / omit / container / string / number helpers ----
    extend: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    deepExtend: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    omit: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'val' },
    omitZero: { fixedArgs: ['val'], ret: 'opt_from' },
    keysort: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    inArray: { fixedArgs: ['val', 'val'], ret: 'from' },
    indexBy: { fixedArgs: ['val', 'val'], ret: 'from' },
    groupBy: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'from' },
    sortBy: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'val' },
    sortBy2: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'list' },
    filterBy: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'list' },
    filterBySymbol: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    filterBySinceLimit: { fixedArgs: ['val', 'opt_i64', 'opt_i64'], restKind: 'slice_val', ret: 'list' },
    filterBySymbolSinceLimit: { fixedArgs: ['val', 'opt_str', 'opt_i64', 'opt_i64'], restKind: 'slice_val', ret: 'list' },
    filterByCurrencySinceLimit: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    filterByValueSinceLimit: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    filterByArray: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    filterByArrayPositions: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'val' },
    filterByArrayADLRanks: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'val' },
    arrayConcat: { fixedArgs: ['val', 'val'], ret: 'val' },
    toArray: { fixedArgs: ['val'], ret: 'val' },
    sum: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    // ---- numbers / dates / precision / encoding / crypto ----
    parseNumber: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseToInt: { fixedArgs: ['val'], ret: 'opt_from' },
    parseToNumeric: { fixedArgs: ['val'], ret: 'val' },
    numberToString: { fixedArgs: ['val'], ret: 'opt_from' },
    parsePrecision: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    parseTimeframe: { fixedArgs: ['val'], ret: 'from' },
    findTimeframe: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'opt_from' },
    decimalToPrecision: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    priceToPrecision: { fixedArgs: ['opt_str', 'val'], ret: 'opt_from' },
    amountToPrecision: { fixedArgs: ['opt_str', 'val'], ret: 'opt_from' },
    costToPrecision: { fixedArgs: ['opt_str', 'val'], ret: 'opt_from' },
    currencyToPrecision: { fixedArgs: ['opt_str', 'val'], ret: 'opt_from' },
    parse8601: { fixedArgs: ['val'], ret: 'opt_from' },
    iso8601: { fixedArgs: ['val'], ret: 'val' },
    ymd: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    ymdhms: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    milliseconds: { fixedArgs: [], ret: 'from' },
    seconds: { fixedArgs: [], ret: 'from' },
    microseconds: { fixedArgs: [], ret: 'from' },
    nonce: { fixedArgs: [], ret: 'from' },
    uuid: { fixedArgs: [], restKind: 'slice_val', ret: 'from' },
    uuid5: { fixedArgs: ['val', 'val'], ret: 'val' },
    uuid22: { fixedArgs: [], restKind: 'slice_val', ret: 'from' },
    uuid16: { fixedArgs: [], restKind: 'slice_val', ret: 'from' },
    randNumber: { fixedArgs: ['val'], ret: 'from' },
    parseJson: { fixedArgs: ['val'], ret: 'val' },
    json: { fixedArgs: ['val'], ret: 'val' },
    urlencode: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    urlencodeWithArrayRepeat: { fixedArgs: ['val'], ret: 'from' },
    rawencode: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    encode: { fixedArgs: ['val'], ret: 'from' },
    decode: { fixedArgs: ['val'], ret: 'val' },
    stringToBase64: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    base64ToBinary: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    binaryToBase64: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    binaryToBase16: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    base16ToBinary: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    binaryConcat: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    binaryConcatArray: { fixedArgs: ['val'], ret: 'from' },
    numberToBE: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    numberToLE: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    hash: { fixedArgs: ['val', 'str'], restKind: 'slice_val', ret: 'from' },
    hmac: { fixedArgs: ['val', 'val', 'str'], restKind: 'slice_val', ret: 'from' },
    ecdsa: { fixedArgs: ['str', 'str', 'str', 'opt_str'], ret: 'from' },
    implodeParams: { fixedArgs: ['val', 'val'], ret: 'from' },
    implodeHostname: { fixedArgs: ['val'], ret: 'val' },
    extractParams: { fixedArgs: ['val'], ret: 'val' },
    capitalize: { fixedArgs: ['val'], ret: 'from' },
    // ---- market / currency / validation / params ----
    loadMarkets: { fixedArgs: [], isAsync: true, ret: 'result_raw', unwrapResult: true },
    market: { fixedArgs: ['str'], ret: 'result_raw', unwrapResult: true },
    marketId: { fixedArgs: ['str'], ret: 'val' },
    marketIds: { fixedArgs: ['val'], ret: 'val' },
    marketSymbols: { fixedArgs: [], restKind: 'slice_ref_val', ret: 'opt_list' },
    symbol: { fixedArgs: ['opt_str'], ret: 'from' },
    currency: { fixedArgs: ['opt_str'], ret: 'from_ref' },
    currencyId: { fixedArgs: ['val'], ret: 'val' },
    networkCodeToId: { fixedArgs: ['opt_str', 'opt_str'], ret: 'val' },
    networkIdToCode: { fixedArgs: ['opt_str', 'opt_str'], ret: 'opt_from' },
    checkRequiredCredentials: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    checkRequiredArgument: { fixedArgs: ['val', 'ref_val', 'val'], restKind: 'slice_val', ret: 'void' },
    checkAddress: { fixedArgs: [], restKind: 'slice_ref_val', ret: 'val' },
    isPostOnly: { fixedArgs: ['bool', 'bool'], restKind: 'slice_ref_val', ret: 'from' },
    isSandboxModeEnabled: { fixedArgs: [], ret: 'from' },
    throwExactlyMatchedException: { fixedArgs: ['val', 'val', 'val'], ret: 'void' },
    throwBroadlyMatchedException: { fixedArgs: ['val', 'val', 'val'], ret: 'void' },
    handleParamString: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'pair_val_dict' },
    handleParamString2: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_val_dict' },
    handleParamBool: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'pair_opt_dict' },
    handleParamInteger: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'pair_opt_dict' },
    handleOptionAndParams: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_val_dict' },
    handleOptionAndParams2: { fixedArgs: ['val', 'val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_val_dict' },
    handleOptionStringAndParams: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_val_dict' },
    handleOptionBoolAndParams: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_opt_dict' },
    handleOptionIntegerAndParams: { fixedArgs: ['val', 'val', 'val'], restKind: 'slice_val', ret: 'pair_opt_dict' },
    handleMarketTypeAndParams: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', ret: 'pair_val_dict' },
    handleSubTypeAndParams: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', ret: 'pair_val_dict' },
    handleNetworkCodeAndParams: { fixedArgs: ['val'], ret: 'pair_val_dict' },
    handleUntilOption: { fixedArgs: ['val', 'dict', 'val'], restKind: 'slice_val', ret: 'pair_dict_dict' },
    handleMaxEntriesPerRequestUpto: { fixedArgs: ['val', 'val', 'val'], ret: 'val' },
    addPaginationCursorToResult: { fixedArgs: ['val', 'val', 'val'], ret: 'val' },
    fetchPaginatedCallDynamic: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, ret: 'val' },
    fetchPaginatedCallDeterministic: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, ret: 'val' },
    fetchPaginatedCallIncremental: { fixedArgs: ['str'], restKind: 'slice_ref_val', isAsync: true, ret: 'val' },
    // ---- parsers on ExchangeBase ----
    parseMarkets: { fixedArgs: ['val'], ret: 'list' },
    parseCurrencies: { fixedArgs: ['val'], ret: 'from' },
    parseTickers: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseTrades: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', ret: 'list' },
    parseOrders: { fixedArgs: ['val', 'opt_market'], restKind: 'slice_ref_val', ret: 'list' },
    parseOHLCVs: { rustName: 'parse_ohlc_vs', fixedArgs: ['val', 'opt_market'], restKind: 'slice_val', ret: 'list' },
    parseOrderBook: { fixedArgs: ['val', 'val'], restKind: 'slice_val', ret: 'from' },
    parseOrderBookBidAsk: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'list' },
    parsePositions: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'list' },
    parseFundingRates: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseFundingRateHistories: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseTransfers: { fixedArgs: ['val', 'opt_currency'], restKind: 'slice_val', ret: 'list' },
    parseTransactions: { fixedArgs: ['val', 'opt_currency'], restKind: 'slice_ref_val', ret: 'list' },
    parseLedger: { fixedArgs: ['val', 'opt_currency'], restKind: 'slice_ref_val', ret: 'list' },
    parseAccounts: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseConversions: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseLeverageTiers: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'from' },
    parsePositionsADLRanks: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    parseADLRanks: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    // ---- dYdX v4 / protobuf / EIP-712 stubs ----
    encodeDydxTxForSigning: { fixedArgs: ['val', 'val', 'val', 'val', 'val'], restKind: 'slice_val', ret: 'val' },
    encodeDydxTxForSimulation: { fixedArgs: ['val', 'val', 'val', 'val'], ret: 'val' },
    encodeDydxTxRaw: { fixedArgs: ['val', 'val'], ret: 'val' },
    ethEncodeStructuredData: { fixedArgs: ['val', 'val', 'val'], ret: 'from' },
    toDydxLong: { fixedArgs: ['val'], ret: 'val' },
    loadDydxProtos: { fixedArgs: [], isAsync: true, ret: 'val' },
    retrieveDydxCredentials: { fixedArgs: ['val'], ret: 'val' },
    lockId: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    unlockId: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    extendExchangeOptions: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    // ---- WS / Pro helpers ----
    watch: { fixedArgs: ['opt_str', 'opt_str', 'val', 'opt_str', 'val'], isAsync: true, ret: 'val' },
    watchMultiple: { fixedArgs: ['opt_str', 'val', 'val', 'val', 'val'], isAsync: true, ret: 'val' },
    orderBook: { fixedArgs: [], restKind: 'slice_val', ret: 'from' },
    handleDeltas: { fixedArgs: ['side', 'ref_slice'], ret: 'void' },
    handleDelta: { fixedArgs: ['mut_side', 'val'], ret: 'void' },
    filterBySinceLimitWs: { fixedArgs: ['val'], restKind: 'slice_val', ret: 'val' },
    cleanUnsubscription: { fixedArgs: ['ref_val', 'val', 'val'], restKind: 'slice_val', ret: 'void' },
    cleanCache: { fixedArgs: ['val'], ret: 'void' },
    client: { fixedArgs: ['opt_str'], ret: 'val' },
    spawn: { fixedArgs: [], restKind: 'slice_val', ret: 'val' },
    delay: { fixedArgs: ['val'], restKind: 'slice_val', isAsync: true, ret: 'val' },
};

// ---------------------------------------------------------------------------
// Typed unified parameter signature & Value conversion helpers
// ---------------------------------------------------------------------------

interface TypedParamSpec {
    rustName: string;
    rustType: string;
    /** Expression converting the typed Rust parameter into `Value`. */
    toValueExpr: string;
    /** Expression extracting the typed Rust parameter from `args: &[crate::Value]` at `idx`. */
    fromDynArg: (idx: number) => string;
}

function buildTypedParamSpec(p: IRParam, isLast: boolean): TypedParamSpec {
    const rustName = rustIdent(p.name);
    const raw = (p.rawTypeName ?? '').trim();
    const isParams = isLast && (p.name === 'params' || raw === 'Dict' || raw === 'object');
    if (isParams) {
        return {
            rustName,
            rustType: 'impl Into<crate::Params> + Send',
            toValueExpr: `${rustName}.into().into_value()`,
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
                rustType: 'Option<Vec<String>>',
                toValueExpr: `${rustName}.map(|v| Value::Arr(std::sync::Arc::new(v.into_iter().map(Value::from).collect()))).unwrap_or(Value::Null)`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.to_opt_str_vec())`,
            };
        }
        return {
            rustName,
            rustType: 'Vec<String>',
            toValueExpr: `Value::Arr(std::sync::Arc::new(${rustName}.into_iter().map(Value::from).collect()))`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.to_opt_str_vec()).unwrap_or_default()`,
        };
    }
    if (raw === 'Int' || raw === 'int' || inner.kind === 'int') {
        if (nullable) {
            return {
                rustName,
                rustType: 'Option<i64>',
                toValueExpr: `${rustName}.map(Value::Int).unwrap_or(Value::Null)`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_i64())`,
            };
        }
        return {
            rustName,
            rustType: 'i64',
            toValueExpr: `Value::Int(${rustName})`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_i64()).unwrap_or(0)`,
        };
    }
    if (raw === 'Num' || raw === 'number' || inner.kind === 'float') {
        if (nullable) {
            return {
                rustName,
                rustType: 'Option<f64>',
                toValueExpr: `${rustName}.map(Value::Float).unwrap_or(Value::Null)`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_f64())`,
            };
        }
        return {
            rustName,
            rustType: 'f64',
            toValueExpr: `Value::Float(${rustName})`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_f64()).unwrap_or(0.0)`,
        };
    }
    if (raw === 'Bool' || raw === 'boolean' || inner.kind === 'bool') {
        if (nullable) {
            return {
                rustName,
                rustType: 'Option<bool>',
                toValueExpr: `${rustName}.map(Value::Bool).unwrap_or(Value::Null)`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_bool())`,
            };
        }
        return {
            rustName,
            rustType: 'bool',
            toValueExpr: `Value::Bool(${rustName})`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_bool()).unwrap_or(false)`,
        };
    }
    if (raw === 'Str' || raw === 'string' || raw === 'OrderType' || raw === 'OrderSide' || inner.kind === 'string' || p.name === 'timeframe') {
        if (nullable) {
            return {
                rustName,
                rustType: 'Option<&str>',
                toValueExpr: `${rustName}.map(Value::from).unwrap_or(Value::Null)`,
                fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_str())`,
            };
        }
        return {
            rustName,
            rustType: '&str',
            toValueExpr: `Value::from(${rustName})`,
            fromDynArg: (idx) => `args.get(${idx}).and_then(|v| v.as_str()).unwrap_or("")`,
        };
    }
    return {
        rustName,
        rustType: 'Value',
        toValueExpr: rustName,
        fromDynArg: (idx) => `args.get(${idx}).cloned().unwrap_or(crate::Value::Null)`,
    };
}

function convertValToBaseArg(expr: string, conv: BaseArgConv): string {
    switch (conv) {
    case 'val': return expr;
    case 'ref_val': return `&(${expr})`;
    case 'str': return `(${expr}).as_str().unwrap_or("")`;
    case 'opt_str': return `(${expr}).as_str()`;
    case 'opt_market': return `<Option<crate::types::Market> as crate::types::FromRaw>::from_raw(${expr}).as_ref()`;
    case 'opt_currency': return `<Option<crate::types::Currency> as crate::types::FromRaw>::from_raw(${expr}).as_ref()`;
    case 'bool': return `(${expr}).as_bool().unwrap_or(false)`;
    case 'opt_bool': return `(${expr}).as_bool()`;
    case 'i64': return `(${expr}).as_i64().unwrap_or(0)`;
    case 'opt_i64': return `(${expr}).as_i64()`;
    case 'f64': return `(${expr}).as_f64().unwrap_or(0.0)`;
    case 'opt_f64': return `(${expr}).as_f64()`;
    case 'opt_strings': return `(${expr}).to_opt_str_vec()`;
    case 'strings': return `(${expr}).to_opt_str_vec().unwrap_or_default()`;
    case 'params': return `crate::Params::from(${expr})`;
    case 'ref_slice': return `(${expr}).as_array().map(|a| a.as_slice()).unwrap_or(&[])`;
    case 'ref_val_slice': return `&[]`;
    case 'side': return `crate::pro::order_book::Side::of(${expr})`;
    case 'mut_side': return `&mut crate::pro::order_book::Side::of(${expr})`;
    case 'opt_dict': return `match &(${expr}) { Value::Dict(d) => Some(d), _ => None }`;
    case 'dict': return `match ${expr} { Value::Dict(d) => d, _ => std::sync::Arc::new(indexmap::IndexMap::new()) }`;
    default:
        return assertNever(conv, 'convertValToBaseArg');
    }
}

function convertBaseRetToVal(call: string, ret: BaseRetConv): string {
    switch (ret) {
    case 'val': return call;
    case 'void': return `{ ${call}; Value::Null }`;
    case 'from': return `Value::from(${call})`;
    case 'from_ref': return `{ let __r = ${call}; Value::from(&__r) }`;
    case 'list': return `Value::Arr(${call})`;
    case 'opt_from': return `(${call}).map(Value::from).unwrap_or(Value::Null)`;
    case 'opt_dict': return `(${call}).map(Value::Dict).unwrap_or(Value::Null)`;
    case 'opt_list': return `(${call}).map(Value::Arr).unwrap_or(Value::Null)`;
    case 'result_raw': return `crate::types::IntoRaw::into_raw(${call})`;
    case 'result_val': return `crate::types::IntoRaw::into_raw(${call})`;
    case 'result_opt': return `crate::types::IntoRaw::into_raw(${call})`;
    case 'pair_val_dict': return `{ let (__a, __b) = ${call}; Value::Array(vec![__a, Value::Dict(__b)]) }`;
    case 'pair_opt_dict': return `{ let (__a, __b) = ${call}; Value::Array(vec![__a.map(Value::from).unwrap_or(Value::Null), Value::Dict(__b)]) }`;
    case 'pair_dict_dict': return `{ let (__a, __b) = ${call}; Value::Array(vec![Value::Dict(__a), Value::Dict(__b)]) }`;
    default:
        return assertNever(ret, 'convertBaseRetToVal');
    }
}

// ---------------------------------------------------------------------------
// Value-level native Rust expression builders (ZERO forbidden helpers)
// ---------------------------------------------------------------------------

function valToStrExpr(e: string): string {
    return `{ let __v = ${e}; match &__v { Value::Str(s) => s.to_string(), Value::Int(i) => i.to_string(), Value::Float(f) => f.to_string(), Value::Bool(b) => b.to_string(), Value::Null => String::new(), _ => __v.to_string() } }`;
}

function valToF64Expr(e: string): string {
    return `(${e}).as_f64().unwrap_or(0.0)`;
}

function valToI64Expr(e: string): string {
    return `(${e}).as_i64().unwrap_or(0)`;
}

function valTruthyExpr(e: string): string {
    return `match &(${e}) { Value::Null => false, Value::Bool(b) => *b, Value::Int(i) => *i != 0, Value::Float(f) => *f != 0.0 && !f.is_nan(), Value::Str(s) => !s.is_empty(), _ => true }`;
}

function valEqExpr(l: string, r: string): string {
    return `({ let (__l, __r) = (${l}, ${r}); __l == __r })`;
}

function valDictGetExpr(target: string, key: string): string {
    return `({ let __t = ${target}; let __k = ${key}; let __v = crate::value::KeyRead::read(&__t, &__k); if matches!(&__v, Value::Null) { if let (Value::Dict(__d), Value::Int(__i)) = (&__t, &__k) { __d.get(&__i.to_string()).cloned().unwrap_or(Value::Null) } else { Value::Null } } else { __v } })`;
}

function valArrGetExpr(target: string, index: string): string {
    return `({ let __t = ${target}; let __i = (${index}).as_i64().unwrap_or(-1); if __i < 0 { Value::Null } else { let __v = crate::value::KeyRead::read(&__t, &Value::Int(__i)); if matches!(&__v, Value::Null) { if let Value::Dict(__d) = &__t { __d.get(&__i.to_string()).cloned().unwrap_or(Value::Null) } else { Value::Null } } else { __v } } })`;
}

function valStrSliceExpr(target: string, start: string, end?: string): string {
    if (end === undefined) {
        return `({ let __s = ${valToStrExpr(target)}; let __chars: Vec<char> = __s.chars().collect(); let __len = __chars.len() as i64; let mut __a = (${start}).as_i64().unwrap_or(0); if __a < 0 { __a = (__len + __a).max(0); } let __a = (__a.min(__len)) as usize; Value::from(__chars[__a..].iter().collect::<String>()) })`;
    }
    return `({ let __s = ${valToStrExpr(target)}; let __chars: Vec<char> = __s.chars().collect(); let __len = __chars.len() as i64; let mut __a = (${start}).as_i64().unwrap_or(0); let mut __b = (${end}).as_i64().unwrap_or(__len); if __a < 0 { __a = (__len + __a).max(0); } if __b < 0 { __b = (__len + __b).max(0); } let __a = (__a.min(__len)) as usize; let __b = (__b.min(__len)) as usize; if __a >= __b { Value::Str("".into()) } else { Value::from(__chars[__a..__b].iter().collect::<String>()) } })`;
}

function valArrSliceExpr(target: string, start: string, end?: string): string {
    if (end === undefined) {
        return `({ let __t = ${target}; match &__t { Value::Arr(v) => { let __len = v.len() as i64; let mut __a = (${start}).as_i64().unwrap_or(0); if __a < 0 { __a = (__len + __a).max(0); } let __a = (__a.min(__len)) as usize; Value::Arr(std::sync::Arc::new(v[__a..].to_vec())) }, _ => Value::Arr(std::sync::Arc::new(Vec::new())) } })`;
    }
    return `({ let __t = ${target}; match &__t { Value::Arr(v) => { let __len = v.len() as i64; let mut __a = (${start}).as_i64().unwrap_or(0); let mut __b = (${end}).as_i64().unwrap_or(__len); if __a < 0 { __a = (__len + __a).max(0); } if __b < 0 { __b = (__len + __b).max(0); } let __a = (__a.min(__len)) as usize; let __b = (__b.min(__len)) as usize; if __a >= __b { Value::Arr(std::sync::Arc::new(Vec::new())) } else { Value::Arr(std::sync::Arc::new(v[__a..__b].to_vec())) } }, _ => Value::Arr(std::sync::Arc::new(Vec::new())) } })`;
}

function valBytesSliceExpr(target: string, start: string, end?: string): string {
    return valArrSliceExpr(target, start, end);
}

// ---------------------------------------------------------------------------
// RustPrinter — module, struct, trait impls, and method emission
// ---------------------------------------------------------------------------

interface MethodContext {
    method: IRMethod;
    isTypedUnified: boolean;
    isDescribe: boolean;
    isAsync: boolean;
    mutatesThis: boolean;
    /** Local variable names declared in this method (for clone / mut tracking). */
    locals: Set<string>;
    /** Local variables holding a native `crate::precise::Precise` instance. */
    preciseLocals: Set<string>;
    /** Local variables / params holding a WS `Client` handle Value. */
    clientLocals: Set<string>;
    /** Counter for unique temporary variable names. */
    tmpCounter: number;
    /** Inside a catch_unwind closure (try body): return/break/continue not allowed directly -> use helper flag if needed. */
    inTryBody: boolean;
    /** Current catch error variable name if inside a catch block. */
    catchVar?: string;
}

/** ExchangeBase / ExchangeRuntime methods whose Rust signature takes `&mut self`. */
const BASE_MUT_SELF_METHODS = new Set<string>([
    'afterConstruct', 'applyConfig', 'buildImplicitApi', 'call', 'callDynamicChecked',
    'callMethod', 'cleanCache', 'cleanRestData', 'cleanWsData', 'client', 'delay',
    'enableDemoTrading', 'fetch', 'fetch2', 'fetchPaginatedCallCursor',
    'fetchPaginatedCallDeterministic', 'fetchPaginatedCallDynamic', 'fetchPaginatedCallIncremental',
    'handleErrors', 'incrementingNonce', 'loadAccounts', 'loadMarkets', 'loadTimeDifference',
    'loadTradingLimits', 'parseCurrencies', 'parseCurrency', 'request', 'safeDeterministicCall',
    'setMarkets', 'setMarketsFromExchange', 'setSandboxMode', 'sign', 'signIn',
    'unWatch', 'watch', 'watchMultiple',
]);

function collectCalledThisMethods(stmts: IRStmt[], out: { own: Set<string>; hasMutBase: boolean }): void {
    const walkExpr = (e: IRExpr | undefined): void => {
        if (!e) return;
        if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef') {
            if (e.isImplicitApi || BASE_MUT_SELF_METHODS.has(e.method)) {
                out.hasMutBase = true;
            } else {
                out.own.add(e.method);
            }
        }
        for (const v of Object.values(e)) {
            if (!v || typeof v !== 'object') continue;
            if (Array.isArray(v)) {
                for (const item of v) {
                    if (item && typeof item === 'object') {
                        if ('kind' in item) walkExpr(item as IRExpr);
                        if ('expr' in item) walkExpr((item as { expr?: IRExpr }).expr);
                        if ('key' in item) walkExpr((item as { key?: IRExpr }).key);
                        if ('value' in item) walkExpr((item as { value?: IRExpr }).value);
                    }
                }
            } else if ('kind' in v) {
                walkExpr(v as IRExpr);
            }
        }
    };
    const walkStmt = (s: IRStmt | undefined): void => {
        if (!s) return;
        switch (s.kind) {
        case 'blockStmt': s.body.forEach(walkStmt); break;
        case 'ifStmt': walkExpr(s.cond); s.thenBody.forEach(walkStmt); s.elseBody?.forEach(walkStmt); break;
        case 'whileStmt': walkExpr(s.cond); s.body.forEach(walkStmt); break;
        case 'forLoop': walkStmt(s.init); walkExpr(s.cond); walkExpr(s.update); s.body.forEach(walkStmt); break;
        case 'forRange': walkExpr(s.start); walkExpr(s.end); walkExpr(s.step); s.body.forEach(walkStmt); break;
        case 'forOf': walkExpr(s.iterable); s.body.forEach(walkStmt); break;
        case 'forIn': walkExpr(s.object); s.body.forEach(walkStmt); break;
        case 'switchStmt': walkExpr(s.discr); s.cases.forEach((c) => { walkExpr(c.test); c.body.forEach(walkStmt); }); break;
        case 'tryStmt': s.tryBody.forEach(walkStmt); s.catchBody?.forEach(walkStmt); s.finallyBody?.forEach(walkStmt); break;
        case 'varDecl': walkExpr(s.init); break;
        case 'arrayDestructure': case 'objectDestructure': walkExpr(s.init); break;
        case 'assign': case 'compoundAssign': walkExpr(s.target); walkExpr(s.value); break;
        case 'returnStmt': walkExpr(s.value); break;
        case 'throwStmt': walkExpr(s.expr); break;
        case 'exprStmt': walkExpr(s.expr); break;
        case 'breakStmt': case 'continueStmt': case 'commentStmt': break;
        default: assertNever(s, 'collectCalledThisMethods');
        }
    };
    stmts.forEach(walkStmt);
}

export class RustPrinter implements IRPrinter {
    readonly lang = 'rust' as const;

    private indentUnit = '    ';
    private mod!: IRModule;
    private cls!: IRClass;
    private isWs = false;
    private structName = '';
    private parentExchangeId = '';
    private parentStructName = '';
    private ownMethods = new Map<string, IRMethod>();
    private mutatingMethods = new Set<string>();
    private ctx!: MethodContext;

    printModule(mod: IRModule, opts?: IRPrintOptions): string {
        this.indentUnit = opts?.indentUnit ?? '    ';
        this.mod = mod;
        this.isWs = mod.isWs;
        const cls = mod.classes[0];
        if (!cls) {
            return '';
        }
        this.cls = cls;
        this.structName = rustTypeName(cls.name);
        let parentId = '';
        if (cls.superClass && cls.superClass !== 'Exchange' && cls.superClass !== 'BaseExchange') {
            const imp = mod.imports.find((im) => im.defaultImport === cls.superClass);
            if (imp && imp.moduleSpecifier) {
                const m = imp.moduleSpecifier.match(/\/([a-zA-Z0-9_]+)\.(?:js|ts)$/);;
                parentId = m ? m[1] : cls.superClass.replace(/Rest$/, '');
            } else {
                parentId = cls.superClass.replace(/Rest$/, '');
            }
        }
        this.parentExchangeId = parentId;
        this.parentStructName = this.parentExchangeId ? rustTypeName(this.parentExchangeId) : '';
        this.ownMethods = new Map();
        for (const m of cls.methods) {
            this.ownMethods.set(m.name, m);
        }
        this.mutatingMethods = this.computeMutatingMethods(cls);

        const lines: string[] = [];
        const includeHeader = opts?.includeHeader ?? true;
        if (includeHeader) {
            lines.push('// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:');
            lines.push('// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code');
            lines.push('');
        }
        lines.push('#![allow(unused, non_snake_case, clippy::all)]');
        lines.push('use crate::Value;');
        lines.push('use crate::runtime::*;');
        lines.push('use crate::exchange_generated::ExchangeBase;');
        lines.push('use crate::exchange::ExchangeRuntime;');
        lines.push('use crate::exchange::CallDynamicChecked;');
        if (this.isWs) {
            lines.push('use crate::pro::*;');
            lines.push('use crate::pro::cache::{CacheStore, CacheShelves};');
        }
        lines.push('');

        this.emitStructAndCtor(lines);
        this.emitDerivedExchangeImpl(lines);
        this.emitExchangeBaseImpl(lines);
        this.emitDerefImpls(lines);
        this.emitMethodsImpl(lines);

        return lines.join('\n') + '\n';
    }

    private ind(level: number): string {
        return indentOf(level, this.indentUnit);
    }

    private freshTmp(prefix = '__t'): string {
        this.ctx.tmpCounter += 1;
        return `${prefix}_${this.ctx.tmpCounter}`;
    }

    private isTypedUnifiedMethod(m: IRMethod): boolean {
        return TYPED_UNIFIED_METHODS.has(m.name);
    }

    private computeMutatingMethods(cls: IRClass): Set<string> {
        const mutating = new Set<string>();
        const callees = new Map<string, Set<string>>();
        for (const m of cls.methods) {
            const snake = rustMethodIdent(m.name);
            if (m.name === 'describe' || snake === 'handle_delta') continue;
            const slot = DERIVED_EXCHANGE_SLOTS[snake];
            const info = { own: new Set<string>(), hasMutBase: false };
            collectCalledThisMethods(m.body, info);
            callees.set(m.name, info.own);
            if (slot && !slot.mutSelf) {
                // DerivedExchange slot signature explicitly requires `&self`
                continue;
            }
            if (this.isTypedUnifiedMethod(m) || m.isAsync || m.mutatesThis || slot?.mutSelf || info.hasMutBase) {
                mutating.add(m.name);
            }
        }
        let changed = true;
        while (changed) {
            changed = false;
            for (const [name, called] of callees.entries()) {
                if (mutating.has(name)) continue;
                const snake = rustMethodIdent(name);
                const slot = DERIVED_EXCHANGE_SLOTS[snake];
                if (slot && !slot.mutSelf) continue;
                for (const c of called) {
                    if (mutating.has(c)) {
                        mutating.add(name);
                        changed = true;
                        break;
                    }
                }
            }
        }
        return mutating;
    }

    private emitStructAndCtor(lines: string[]): void {
        const name = this.structName;
        if (this.isWs && this.parentExchangeId) {
            const parentPath = `crate::exchanges::${this.parentExchangeId}::${this.parentStructName}`;
            lines.push(`pub struct ${name} {`);
            lines.push(`    pub parent: ${parentPath},`);
            lines.push('}');
            lines.push('');
            lines.push(`impl ${name} {`);
            lines.push('    pub fn new(config: impl Into<crate::Config>) -> Self {');
            lines.push('        let config: crate::Config = config.into();');
            lines.push(`        let mut s = Self { parent: ${parentPath}::new(config) };`);
            lines.push('        s.init();');
            lines.push('        s');
            lines.push('    }');
        } else {
            lines.push(`pub struct ${name} {`);
            lines.push('    pub exchange: crate::exchange::Exchange,');
            lines.push('}');
            lines.push('');
            lines.push(`impl ${name} {`);
            lines.push('    pub fn new(config: impl Into<crate::Config>) -> Self {');
            lines.push('        let config: crate::Config = config.into();');
            lines.push('        let mut s = Self { exchange: crate::exchange::Exchange::new(config.into_option()) };');
            lines.push('        s.init();');
            lines.push('        s');
            lines.push('    }');
        }
        lines.push('');
        lines.push('    pub fn with_config(config: crate::Config) -> Self {');
        lines.push('        Self::new(config)');
        lines.push('    }');
        lines.push('');
        lines.push('    pub fn init(&mut self) {');
        lines.push(`        let described = ${name}::describe(self);`);
        lines.push('        self.initialize_properties(described);');
        lines.push('        let user_config = [std::mem::take(&mut self.userConfig)];');
        lines.push('        <Self as crate::exchange_generated::ExchangeBase>::after_construct(self, &user_config);');
        lines.push('        let [user_config] = user_config;');
        lines.push('        self.userConfig = user_config;');
        lines.push('    }');
        lines.push('');
        lines.push('    #[inline]');
        lines.push('    pub fn bind(&mut self) {}');
        lines.push('}');
        lines.push('');
    }

    private emitDerivedExchangeImpl(lines: string[]): void {
        const name = this.structName;
        lines.push(`impl crate::exchange::DerivedExchange for ${name} {`);
        if (this.isWs && this.parentExchangeId) {
            lines.push('    fn derived_parent(&self) -> Option<&impl crate::exchange_generated::ExchangeBase> { Some(&self.parent) }');
            lines.push('    fn derived_parent_mut(&mut self) -> Option<&mut impl crate::exchange_generated::ExchangeBase> { Some(&mut self.parent) }');
        }
        for (const m of this.cls.methods) {
            const snake = rustMethodIdent(m.name);
            const slot = DERIVED_EXCHANGE_SLOTS[snake];
            if (!slot) continue;
            const selfRef = slot.mutSelf ? '&mut self' : '&self';
            const paramsPart = slot.paramsSig ? `, ${slot.paramsSig}` : '';
            lines.push(`    fn ${slot.rustName}(${selfRef}${paramsPart}) -> ${slot.retType} {`);
            const nParams = m.params.length;
            const callArgs = slot.argExprs.slice(0, nParams);
            while (callArgs.length < nParams) {
                callArgs.push('Value::Null');
            }
            const call = `${name}::${snake}(self${callArgs.length ? ', ' + callArgs.join(', ') : ''})`;
            lines.push(`        ${slot.wrapReturn(call)}`);
            lines.push('    }');
        }
        lines.push('}');
        lines.push('');
    }

    private emitExchangeBaseImpl(lines: string[]): void {
        const name = this.structName;
        lines.push(`impl crate::exchange_generated::ExchangeBase for ${name} {`);
        lines.push(`    fn call_dynamic<'a>(&'a mut self, method: &'a str, args: &'a [crate::Value])`);
        lines.push(`        -> std::pin::Pin<Box<dyn std::future::Future<Output = crate::Value> + Send + 'a>>`);
        lines.push('    {');
        lines.push('        Box::pin(async move {');
        lines.push('            match method {');
        for (const m of this.cls.methods) {
            if (m.name === 'describe') continue;
            const snake = rustMethodIdent(m.name);
            const isUnified = this.isTypedUnifiedMethod(m);
            if (isUnified) {
                const specs = m.params.map((p, idx) => buildTypedParamSpec(p, idx === m.params.length - 1));
                const dynArgs = specs.map((s, idx) => s.fromDynArg(idx));
                const call = `self.${snake}(${dynArgs.join(', ')})${m.isAsync ? '.await' : ''}`;
                lines.push(`                "${snake}" => crate::types::IntoRaw::into_raw(${call}),`);
            } else if (snake === 'handle_delta') {
                lines.push(`                "handle_delta" => { self.handle_delta(&mut crate::pro::order_book::Side::of(args.get(0).cloned().unwrap_or(crate::Value::Null)), args.get(1).cloned().unwrap_or(crate::Value::Null)); crate::Value::Null },`);
            } else {
                const dynArgs = m.params.map((_, idx) => `args.get(${idx}).cloned().unwrap_or(crate::Value::Null)`);
                const call = `self.${snake}(${dynArgs.join(', ')})${m.isAsync ? '.await' : ''}`;
                if (m.returnType.kind === 'void') {
                    lines.push(`                "${snake}" => { ${call}; crate::Value::Null },`);
                } else {
                    lines.push(`                "${snake}" => ${call},`);
                }
            }
        }
        if (this.isWs && this.parentExchangeId) {
            lines.push('                _ => self.parent.call_dynamic(method, args).await,');
        } else {
            lines.push('                _ => self.call_dynamic_base(method, args).await,');
        }
        lines.push('            }');
        lines.push('        })');
        lines.push('    }');
        // Override ExchangeBase::handle_delta so base handle_deltas dispatches to Pro's override.
        if (this.ownMethods.has('handleDelta')) {
            lines.push('    fn handle_delta(&self, bookside: &mut crate::pro::order_book::Side, delta: Value) {');
            lines.push(`        ${name}::handle_delta(self, bookside, delta);`);
            lines.push('    }');
        }
        lines.push('}');
        lines.push('');
    }

    private emitDerefImpls(lines: string[]): void {
        const name = this.structName;
        const field = this.isWs && this.parentExchangeId ? 'self.parent' : 'self.exchange';
        lines.push(`impl std::ops::Deref for ${name} {`);
        lines.push('    type Target = crate::exchange::Exchange;');
        lines.push(`    fn deref(&self) -> &Self::Target { &${field} }`);
        lines.push('}');
        lines.push('');
        lines.push(`impl std::ops::DerefMut for ${name} {`);
        lines.push(`    fn deref_mut(&mut self) -> &mut Self::Target { &mut ${field} }`);
        lines.push('}');
        lines.push('');
    }

    private emitMethodsImpl(lines: string[]): void {
        const name = this.structName;
        lines.push(`impl ${name} {`);
        if (this.isWs) {
            this.emitDispatchWsHandler(lines);
        }
        for (const m of this.cls.methods) {
            this.emitMethod(lines, m);
        }
        lines.push('}');
        lines.push('');
    }

    private emitDispatchWsHandler(lines: string[]): void {
        lines.push('    pub fn dispatch_ws_handler(&mut self, __name: &impl crate::pro::cache::CacheKey, args: &[&crate::Value]) {');
        lines.push('        let __n = match __name.strict() { Some(s) => s, None => return };');
        lines.push('        match __n {');
        for (const m of this.cls.methods) {
            if (m.name === 'describe') continue;
            const snake = rustMethodIdent(m.name);
            if (m.isAsync) {
                lines.push(`            "${snake}" => crate::exchange_stubs::enqueue_spawn("${snake}", args.iter().copied().cloned().collect::<Vec<_>>()),`);
            } else if (snake === 'handle_delta') {
                lines.push(`            "handle_delta" => { self.handle_delta(&mut crate::pro::order_book::Side::of(args.get(0).copied().cloned().unwrap_or(crate::Value::Null)), args.get(1).copied().cloned().unwrap_or(crate::Value::Null)); },`);
            } else {
                const dynArgs = m.params.map((_, idx) => `args.get(${idx}).copied().cloned().unwrap_or(crate::Value::Null)`);
                lines.push(`            "${snake}" => { self.${snake}(${dynArgs.join(', ')}); },`);
            }
        }
        lines.push('            _ => {}');
        lines.push('        }');
        lines.push('    }');
        lines.push('');
    }

    private emitMethod(lines: string[], m: IRMethod): void {
        const snake = rustMethodIdent(m.name);
        const isDescribe = m.name === 'describe';
        const isUnified = this.isTypedUnifiedMethod(m);
        const isHandleDelta = snake === 'handle_delta';
        const mutatesThis = this.mutatingMethods.has(m.name);

        const clientLocals = new Set<string>();
        for (const p of m.params) {
            const pt = unwrapNullable(p.type);
            if ((pt.kind === 'class' && pt.name === 'Client') || (this.isWs && p.name === 'client')) {
                clientLocals.add(p.name);
            }
        }

        this.ctx = {
            method: m,
            isTypedUnified: isUnified,
            isDescribe,
            isAsync: m.isAsync,
            mutatesThis,
            locals: new Set(m.params.map((p) => p.name)),
            preciseLocals: new Set(),
            clientLocals,
            tmpCounter: 0,
            inTryBody: false,
        };

        if (isDescribe) {
            lines.push('    pub fn describe(&self) -> crate::value::Dict {');
            this.printStmts(lines, m.body, 2);
            lines.push('    }');
            lines.push('');
            return;
        }

        if (isUnified) {
            const specs = m.params.map((p, idx) => buildTypedParamSpec(p, idx === m.params.length - 1));
            const retInner = tsReturnToRustResultType(m.rawReturnTypeName ?? m.baseRawReturnTypeName, m.returnType);
            const paramsSig = specs.map((s) => `${s.rustName}: ${s.rustType}`).join(', ');
            const asyncKw = m.isAsync ? 'async ' : '';
            lines.push(`    pub ${asyncKw}fn ${snake}(&mut self${paramsSig ? ', ' + paramsSig : ''}) -> crate::Result<${retInner}> {`);
            for (const s of specs) {
                lines.push(`        let mut ${s.rustName}: Value = ${s.toValueExpr};`);
            }
            if (m.isAsync) {
                lines.push('        Ok(crate::types::FromRaw::from_raw(crate::runtime::call_typed(async move {');
            } else {
                lines.push('        Ok(crate::types::FromRaw::from_raw(futures::FutureExt::now_or_never(crate::runtime::call_typed(async move {');
            }
            this.emitParamDefaults(lines, m, 3);
            this.printStmts(lines, m.body, 3);
            if (!this.endsWithReturn(m.body)) {
                lines.push('            Value::Null');
            }
            if (m.isAsync) {
                lines.push('        }).await?))');
            } else {
                lines.push('        })).expect("sync method must not suspend")?))');
            }
            lines.push('    }');
            lines.push('');
            return;
        }

        if (isHandleDelta) {
            const p0 = m.params[0] ? rustIdent(m.params[0].name) : 'bookside';
            const p1 = m.params[1] ? rustIdent(m.params[1].name) : 'delta';
            lines.push(`    pub fn handle_delta(&self, ${p0}: &mut crate::pro::order_book::Side, mut ${p1}: Value) {`);
            this.printStmts(lines, m.body, 2);
            lines.push('    }');
            lines.push('');
            return;
        }

        const selfSig = mutatesThis ? '&mut self' : '&self';
        const paramsSig = m.params.map((p) => `mut ${rustIdent(p.name)}: Value`).join(', ');
        const isVoid = m.returnType.kind === 'void';
        const retSig = isVoid ? '' : ' -> Value';
        const asyncKw = m.isAsync ? 'async ' : '';
        lines.push(`    pub ${asyncKw}fn ${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''})${retSig} {`);
        this.emitParamDefaults(lines, m, 2);
        this.printStmts(lines, m.body, 2);
        if (!isVoid && !this.endsWithReturn(m.body)) {
            lines.push('        Value::Null');
        }
        lines.push('    }');
        lines.push('');
    }

    private emitParamDefaults(lines: string[], m: IRMethod, level: number): void {
        const pad = this.ind(level);
        for (const p of m.params) {
            if (!p.defaultValue || p.defaultValue.kind === 'nullLit') continue;
            const rn = rustIdent(p.name);
            lines.push(`${pad}if matches!(&${rn}, Value::Null) { ${rn} = ${this.printExpr(p.defaultValue)}; }`);
        }
    }

    private endsWithReturn(stmts: IRStmt[]): boolean {
        if (stmts.length === 0) return false;
        const last = stmts[stmts.length - 1];
        return last.kind === 'returnStmt' || last.kind === 'throwStmt';
    }

    // -----------------------------------------------------------------------
    // Statements (exhaustive switch over IRStmt)
    // -----------------------------------------------------------------------

    private printStmts(lines: string[], stmts: IRStmt[], level: number): void {
        for (const stmt of stmts) {
            this.printStmt(lines, stmt, level);
        }
    }

    private printComments(lines: string[], comments: IRComments | undefined, level: number): void {
        if (!comments?.leading || comments.leading.length === 0) return;
        const pad = this.ind(level);
        for (const c of comments.leading) {
            for (const line of splitCommentLines(c)) {
                if (line.length === 0) continue;
                if (line.startsWith('//')) {
                    lines.push(`${pad}${line}`);
                } else {
                    lines.push(`${pad}// ${line}`);
                }
            }
        }
    }

    private printStmt(lines: string[], stmt: IRStmt, level: number): void {
        this.printComments(lines, stmt.comments, level);
        const pad = this.ind(level);
        switch (stmt.kind) {
        case 'commentStmt':
            return;
        case 'varDecl': {
            const rn = rustIdent(stmt.name);
            this.ctx.locals.add(stmt.name);
            if (stmt.init?.kind === 'newExpr' && stmt.init.className === 'Precise') {
                this.ctx.preciseLocals.add(stmt.name);
                const arg = stmt.init.args[0] ? this.printExpr(stmt.init.args[0]) : 'Value::Str("0".into())';
                lines.push(`${pad}let mut ${rn} = crate::precise::Precise::new(${arg});`);
                return;
            }
            const initType = stmt.init ? unwrapNullable(stmt.init.type) : undefined;
            if (
                (initType?.kind === 'class' && initType.name === 'Client')
                || (stmt.init?.kind === 'methodCall' && stmt.init.receiver.kind === 'thisRef' && stmt.init.method === 'client')
            ) {
                this.ctx.clientLocals.add(stmt.name);
            }
            const initExpr = stmt.init ? this.printExpr(stmt.init) : 'Value::Null';
            lines.push(`${pad}let mut ${rn}: Value = ${initExpr};`);
            return;
        }
        case 'arrayDestructure': {
            const tmp = this.freshTmp('__destr');
            lines.push(`${pad}let ${tmp}: Value = ${this.printExpr(stmt.init)};`);
            for (let i = 0; i < stmt.targets.length; i++) {
                const t = stmt.targets[i];
                if (!t) continue;
                const rn = rustIdent(t.name);
                this.ctx.locals.add(t.name);
                lines.push(`${pad}let mut ${rn}: Value = ${valArrGetExpr(`${tmp}.clone()`, `Value::Int(${i})`)};`);
            }
            return;
        }
        case 'objectDestructure': {
            const tmp = this.freshTmp('__destr');
            lines.push(`${pad}let ${tmp}: Value = ${this.printExpr(stmt.init)};`);
            for (const t of stmt.targets) {
                const rn = rustIdent(t.name);
                this.ctx.locals.add(t.name);
                lines.push(`${pad}let mut ${rn}: Value = ${valDictGetExpr(`${tmp}.clone()`, `Value::Str(${escapeRustString(t.key)}.into())`)};`);
            }
            return;
        }
        case 'assign': {
            this.emitAssign(lines, stmt.target, stmt.value, level);
            return;
        }
        case 'compoundAssign': {
            this.emitCompoundAssign(lines, stmt.op, stmt.target, stmt.value, level);
            return;
        }
        case 'exprStmt': {
            this.emitExprStmt(lines, stmt.expr, level);
            return;
        }
        case 'returnStmt': {
            if (this.ctx.isDescribe) {
                const valExpr = stmt.value ? this.printExpr(stmt.value) : 'Value::Null';
                lines.push(`${pad}return match ${valExpr} { Value::Dict(d) => d, _ => std::sync::Arc::new(indexmap::IndexMap::new()) };`);
                return;
            }
            if (this.ctx.inTryBody) {
                if (stmt.value) {
                    lines.push(`${pad}return Some(${this.printExpr(stmt.value)});`);
                } else {
                    lines.push(`${pad}return Some(Value::Null);`);
                }
                return;
            }
            if (!this.ctx.isTypedUnified && this.ctx.method.returnType.kind === 'void') {
                if (stmt.value) {
                    lines.push(`${pad}let _ = ${this.printExpr(stmt.value)};`);
                }
                lines.push(`${pad}return;`);
                return;
            }
            if (stmt.value) {
                lines.push(`${pad}return ${this.printExpr(stmt.value)};`);
            } else {
                lines.push(`${pad}return Value::Null;`);
            }
            return;
        }
        case 'throwStmt': {
            const ex = stmt.expr;
            if (ex.kind === 'varRef' && this.ctx.catchVar && ex.name === this.ctx.catchVar) {
                lines.push(`${pad}panic!("{}", ${rustIdent(ex.name)}.message());`);
                return;
            }
            lines.push(`${pad}panic!("{}", ${this.printThrowExpr(ex)});`);
            return;
        }
        case 'ifStmt': {
            const cond = this.printBoolExpr(stmt.cond);
            lines.push(`${pad}if ${cond} {`);
            this.printStmts(lines, stmt.thenBody, level + 1);
            if (stmt.elseBody && stmt.elseBody.length > 0) {
                if (stmt.elseBody.length === 1 && stmt.elseBody[0].kind === 'ifStmt' && !stmt.elseBody[0].comments?.leading?.length) {
                    const elseLines: string[] = [];
                    this.printStmt(elseLines, stmt.elseBody[0], level);
                    if (elseLines.length > 0) {
                        elseLines[0] = `${pad}} else ${elseLines[0].trimStart()}`;
                        lines.push(...elseLines);
                    }
                } else {
                    lines.push(`${pad}} else {`);
                    this.printStmts(lines, stmt.elseBody, level + 1);
                    lines.push(`${pad}}`);
                }
            } else {
                lines.push(`${pad}}`);
            }
            return;
        }
        case 'forRange': {
            const v = rustIdent(stmt.varName);
            this.ctx.locals.add(stmt.varName);
            const start = valToI64Expr(this.printExpr(stmt.start));
            const end = valToI64Expr(this.printExpr(stmt.end));
            const step = valToI64Expr(this.printExpr(stmt.step));
            const tmpI = this.freshTmp('__i');
            const tmpEnd = this.freshTmp('__end');
            const tmpStep = this.freshTmp('__step');
            const cmpOp = stmt.direction === 'up'
                ? (stmt.inclusive ? '<=' : '<')
                : (stmt.inclusive ? '>=' : '>');
            const updOp = stmt.direction === 'up' ? '+=' : '-=';
            const firstFlag = this.freshTmp('__first');
            lines.push(`${pad}{`);
            lines.push(`${pad}    let mut ${tmpI}: i64 = ${start};`);
            lines.push(`${pad}    let ${tmpEnd}: i64 = ${end};`);
            lines.push(`${pad}    let ${tmpStep}: i64 = ${step};`);
            lines.push(`${pad}    let mut ${firstFlag}: bool = true;`);
            lines.push(`${pad}    while { if !${firstFlag} { ${tmpI} ${updOp} ${tmpStep}; } ${firstFlag} = false; ${tmpI} ${cmpOp} ${tmpEnd} } {`);
            lines.push(`${pad}        let mut ${v}: Value = Value::Int(${tmpI});`);
            this.printStmts(lines, stmt.body, level + 2);
            lines.push(`${pad}    }`);
            lines.push(`${pad}}`);
            return;
        }
        case 'forLoop': {
            const firstFlag = this.freshTmp('__first');
            lines.push(`${pad}{`);
            if (stmt.init) {
                this.printStmt(lines, stmt.init, level + 1);
            }
            lines.push(`${pad}    let mut ${firstFlag}: bool = true;`);
            const condStr = stmt.cond ? this.printBoolExpr(stmt.cond) : 'true';
            if (stmt.update) {
                const updLines: string[] = [];
                this.emitExprStmt(updLines, stmt.update, 0);
                const updInline = updLines.map((l) => l.trim()).join(' ');
                lines.push(`${pad}    while { if !${firstFlag} { ${updInline} } ${firstFlag} = false; ${condStr} } {`);
            } else {
                lines.push(`${pad}    while ${condStr} {`);
            }
            this.printStmts(lines, stmt.body, level + 2);
            lines.push(`${pad}    }`);
            lines.push(`${pad}}`);
            return;
        }
        case 'forOf': {
            const v = rustIdent(stmt.varName);
            this.ctx.locals.add(stmt.varName);
            const tmpIter = this.freshTmp('__iter');
            lines.push(`${pad}let ${tmpIter}: Vec<Value> = match ${this.printExpr(stmt.iterable)} { Value::Arr(a) => a.as_ref().clone(), _ => Vec::new() };`);
            lines.push(`${pad}for mut ${v} in ${tmpIter} {`);
            this.printStmts(lines, stmt.body, level + 1);
            lines.push(`${pad}}`);
            return;
        }
        case 'forIn': {
            const v = rustIdent(stmt.varName);
            this.ctx.locals.add(stmt.varName);
            const tmpKeys = this.freshTmp('__keys');
            lines.push(`${pad}let ${tmpKeys}: Vec<Value> = match ${this.printExpr(stmt.object)} { Value::Dict(d) => d.keys().map(|k| Value::Str(k.clone().into())).collect(), _ => Vec::new() };`);
            lines.push(`${pad}for mut ${v} in ${tmpKeys} {`);
            this.printStmts(lines, stmt.body, level + 1);
            lines.push(`${pad}}`);
            return;
        }
        case 'whileStmt': {
            lines.push(`${pad}while ${this.printBoolExpr(stmt.cond)} {`);
            this.printStmts(lines, stmt.body, level + 1);
            lines.push(`${pad}}`);
            return;
        }
        case 'switchStmt': {
            const discr = this.freshTmp('__sw');
            lines.push(`${pad}{`);
            lines.push(`${pad}    let ${discr}: Value = ${this.printExpr(stmt.discr)};`);
            let first = true;
            for (const c of stmt.cases) {
                if (c.test) {
                    const cond = valEqExpr(`${discr}.clone()`, this.printExpr(c.test));
                    lines.push(`${pad}    ${first ? 'if' : '} else if'} ${cond} {`);
                    first = false;
                } else {
                    lines.push(`${pad}    ${first ? '{' : '} else {'}`);
                    first = false;
                }
                this.printStmts(lines, c.body.filter((s) => s.kind !== 'breakStmt'), level + 2);
            }
            if (!first) {
                lines.push(`${pad}    }`);
            }
            lines.push(`${pad}}`);
            return;
        }
        case 'tryStmt': {
            const resTmp = this.freshTmp('__try');
            const prevTry = this.ctx.inTryBody;
            const prevCatch = this.ctx.catchVar;
            this.ctx.inTryBody = true;
            if (this.ctx.isAsync) {
                lines.push(`${pad}let ${resTmp} = futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(async {`);
                this.printStmts(lines, stmt.tryBody, level + 1);
                lines.push(`${pad}    None::<Value>`);
                lines.push(`${pad}})).await;`);
            } else {
                lines.push(`${pad}let ${resTmp} = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {`);
                this.printStmts(lines, stmt.tryBody, level + 1);
                lines.push(`${pad}    None::<Value>`);
                lines.push(`${pad}}));`);
            }
            this.ctx.inTryBody = prevTry;
            lines.push(`${pad}match ${resTmp} {`);
            lines.push(`${pad}    Ok(Some(__ret)) => return __ret,`);
            lines.push(`${pad}    Ok(None) => {}`);
            if (stmt.catchBody && stmt.catchBody.length > 0) {
                const errName = stmt.catchVar ?? '__err';
                const rn = rustIdent(errName);
                lines.push(`${pad}    Err(__payload) => {`);
                lines.push(`${pad}        let ${rn} = crate::error::CaughtError::from_panic(__payload);`);
                this.ctx.catchVar = errName;
                this.printStmts(lines, stmt.catchBody, level + 2);
                this.ctx.catchVar = prevCatch;
                lines.push(`${pad}    }`);
            } else {
                lines.push(`${pad}    Err(_) => {}`);
            }
            lines.push(`${pad}}`);
            if (stmt.finallyBody && stmt.finallyBody.length > 0) {
                this.printStmts(lines, stmt.finallyBody, level);
            }
            return;
        }
        case 'breakStmt':
            lines.push(`${pad}break;`);
            return;
        case 'continueStmt':
            lines.push(`${pad}continue;`);
            return;
        case 'blockStmt':
            lines.push(`${pad}{`);
            this.printStmts(lines, stmt.body, level + 1);
            lines.push(`${pad}}`);
            return;
        default:
            assertNever(stmt, 'RustPrinter.printStmt');
        }
    }

    // -----------------------------------------------------------------------
    // Assignment, compound assignment, expression statements, bool/throw exprs
    // -----------------------------------------------------------------------

    private collectAccessChain(expr: IRExpr): { root: IRExpr; keys: IRExpr[] } | null {
        const keys: IRExpr[] = [];
        let cur: IRExpr = expr;
        while (true) {
            if (cur.kind === 'dictGet') {
                keys.unshift(cur.key);
                cur = cur.target;
            } else if (cur.kind === 'arrGet') {
                keys.unshift(cur.index);
                cur = cur.target;
            } else if (cur.kind === 'propGet' && cur.target.kind !== 'thisRef') {
                keys.unshift({ kind: 'strLit', value: cur.prop, type: { kind: 'string' } });
                cur = cur.target;
            } else {
                break;
            }
        }
        if (keys.length === 0) return null;
        return { root: cur, keys };
    }

    private emitValueMutatePath(lines: string[], rootMutExpr: string, keys: IRExpr[], valExpr: string, level: number): void {
        const pad = this.ind(level);
        const vTmp = this.freshTmp('__val');
        lines.push(`${pad}{`);
        lines.push(`${pad}    let ${vTmp}: Value = ${valExpr};`);
        const keyTmps: string[] = [];
        for (const k of keys) {
            const kt = this.freshTmp('__k');
            lines.push(`${pad}    let ${kt}: Value = ${this.printExpr(k)};`);
            keyTmps.push(kt);
        }
        let cur = rootMutExpr;
        for (let i = 0; i < keyTmps.length - 1; i++) {
            const kt = keyTmps[i];
            const nextCur = this.freshTmp('__m');
            lines.push(`${pad}    let ${nextCur}: &mut Value = {`);
            lines.push(`${pad}        if !matches!(${cur}, Value::Dict(_)) { *${cur} = Value::Map(indexmap::IndexMap::new()); }`);
            lines.push(`${pad}        let __ks = match &${kt} { Value::Str(s) => s.to_string(), _ => ${kt}.to_string() };`);
            lines.push(`${pad}        match ${cur} { Value::Dict(__d) => std::sync::Arc::make_mut(__d).entry(__ks).or_insert(Value::Map(indexmap::IndexMap::new())), _ => unreachable!() }`);
            lines.push(`${pad}    };`);
            cur = nextCur;
        }
        const lastK = keyTmps[keyTmps.length - 1];
        lines.push(`${pad}    match ${cur} {`);
        lines.push(`${pad}        Value::Dict(__d) => {`);
        lines.push(`${pad}            let __ks = match &${lastK} { Value::Str(s) => s.to_string(), _ => ${lastK}.to_string() };`);
        lines.push(`${pad}            if matches!(__ks.as_str(), "timestamp" | "datetime" | "nonce" | "symbol" | "checksum" | "cache") && __d.contains_key("__book_id") {`);
        lines.push(`${pad}                let mut __b = crate::pro::order_book::Book::from_value(Value::Dict(std::sync::Arc::clone(__d)));`);
        lines.push(`${pad}                __b.set_book_meta(__ks.as_str(), ${vTmp});`);
        lines.push(`${pad}            } else {`);
        lines.push(`${pad}                std::sync::Arc::make_mut(__d).insert(__ks, ${vTmp});`);
        lines.push(`${pad}            }`);
        lines.push(`${pad}        }`);
        lines.push(`${pad}        Value::Arr(__a) => {`);
        lines.push(`${pad}            if let Some(__i) = ${lastK}.as_i64() {`);
        lines.push(`${pad}                let __v = std::sync::Arc::make_mut(__a);`);
        lines.push(`${pad}                if __i >= 0 && (__i as usize) < __v.len() { __v[__i as usize] = ${vTmp}; }`);
        lines.push(`${pad}            }`);
        lines.push(`${pad}        }`);
        lines.push(`${pad}        _ => {}`);
        lines.push(`${pad}    }`);
        lines.push(`${pad}}`);
    }

    private emitAssign(lines: string[], target: IRExpr, value: IRExpr, level: number): void {
        const pad = this.ind(level);
        if (target.kind === 'varRef') {
            lines.push(`${pad}${rustIdent(target.name)} = ${this.printExpr(value)};`);
            return;
        }
        if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.prop];
            const valStr = this.printExpr(value);
            if (field) {
                switch (field.kind) {
                case 'value':
                    lines.push(`${pad}self.${field.rustField} = ${valStr};`);
                    return;
                case 'opt_string':
                    lines.push(`${pad}self.${field.rustField} = (${valStr}).as_str().map(|s| s.to_string());`);
                    return;
                case 'dict':
                    lines.push(`${pad}if let Value::Dict(__d) = ${valStr} { self.${field.rustField} = __d; }`);
                    return;
                case 'opt_dict':
                    lines.push(`${pad}self.${field.rustField} = match ${valStr} { Value::Dict(__d) => Some(__d), _ => None };`);
                    return;
                case 'opt_cache':
                    lines.push(`${pad}self.${field.rustField} = Option::<crate::pro::cache::Cache>::from(${valStr});`);
                    return;
                case 'book_map':
                    lines.push(`${pad}if let Value::Dict(__d) = ${valStr} { self.${field.rustField}.retain(|__k, _| __d.contains_key(__k)); for (__k, __v) in __d.iter() { let __b: Option<crate::pro::order_book::Book> = Option::from(__v.clone()); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __k, __b); } }`);
                    return;
                case 'cache_map':
                    lines.push(`${pad}if let Value::Dict(__d) = ${valStr} { self.${field.rustField}.retain(|__k, _| __d.contains_key(__k)); for (__k, __v) in __d.iter() { let __c: Option<crate::pro::cache::Cache> = Option::from(__v.clone()); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, __k, __c); } }`);
                    return;
                case 'cache_shelf':
                    lines.push(`${pad}if let Value::Dict(__d) = ${valStr} { self.${field.rustField}.retain(|__k, _| __d.contains_key(__k)); for (__k, __v) in __d.iter() { if let Value::Dict(__inner) = __v { crate::pro::cache::CacheShelves::ensure(&mut self.${field.rustField}, __k); if let Some(__m) = self.${field.rustField}.get_mut(__k) { __m.retain(|__ik, _| __inner.contains_key(__ik)); } for (__ik, __iv) in __inner.iter() { let __c: Option<crate::pro::cache::Cache> = Option::from(__iv.clone()); crate::pro::cache::CacheShelves::put2(&mut self.${field.rustField}, __k, __ik, __c); } } } }`);
                    return;
                default:
                    return assertNever(field.kind, 'emitAssign.field');
                }
            }
            lines.push(`${pad}self.${rustIdent(target.prop)} = ${valStr};`);
            return;
        }
        if (target.kind === 'propGet' && target.target.kind === 'varRef' && this.ctx.preciseLocals.has(target.target.name)) {
            const rn = rustIdent(target.target.name);
            const valStr = this.printExpr(value);
            if (target.prop === 'decimals') {
                lines.push(`${pad}${rn}.decimals = (${valStr}).as_i64().unwrap_or(0);`);
                return;
            }
            if (target.prop === 'integer') {
                lines.push(`${pad}${rn}.integer = ${valToStrExpr(valStr)};`);
                return;
            }
        }
        const chain = this.collectAccessChain(target);
        if (chain) {
            const { root, keys } = chain;
            // Handle `this.<wsField>[k]... = val`
            if (root.kind === 'propGet' && root.target.kind === 'thisRef') {
                const field = EXCHANGE_FIELDS[root.prop];
                if (field) {
                    const valStr = this.printExpr(value);
                    if (field.kind === 'book_map' && keys.length === 1) {
                        lines.push(`${pad}{ let __k = ${this.printExpr(keys[0])}; let __v = crate::pro::order_book::Book::from_value(${valStr}); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, &__k, __v); }`);
                        return;
                    }
                    if (field.kind === 'cache_map' && keys.length === 1) {
                        lines.push(`${pad}{ let __k = ${this.printExpr(keys[0])}; let __v = Option::<crate::pro::cache::Cache>::from(${valStr}); crate::pro::cache::CacheStore::put(&mut self.${field.rustField}, &__k, __v); }`);
                        return;
                    }
                    if (field.kind === 'cache_shelf' && keys.length === 1) {
                        lines.push(`${pad}{ let __k = ${this.printExpr(keys[0])}; crate::pro::cache::CacheShelves::ensure(&mut self.${field.rustField}, &__k); }`);
                        return;
                    }
                    if (field.kind === 'cache_shelf' && keys.length === 2) {
                        lines.push(`${pad}{ let __k0 = ${this.printExpr(keys[0])}; let __k1 = ${this.printExpr(keys[1])}; let __v = Option::<crate::pro::cache::Cache>::from(${valStr}); crate::pro::cache::CacheShelves::put2(&mut self.${field.rustField}, &__k0, &__k1, __v); }`);
                        return;
                    }
                    if (field.kind === 'dict') {
                        const tmp = this.freshTmp('__fd');
                        lines.push(`${pad}{ let mut ${tmp} = Value::Dict(std::sync::Arc::clone(&self.${field.rustField}));`);
                        this.emitValueMutatePath(lines, `&mut ${tmp}`, keys, valStr, level + 1);
                        lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { self.${field.rustField} = __d; } }`);
                        return;
                    }
                    if (field.kind === 'opt_dict') {
                        const tmp = this.freshTmp('__fd');
                        lines.push(`${pad}{ let mut ${tmp} = self.${field.rustField}.clone().map(Value::Dict).unwrap_or_else(|| Value::Map(indexmap::IndexMap::new()));`);
                        this.emitValueMutatePath(lines, `&mut ${tmp}`, keys, valStr, level + 1);
                        lines.push(`${pad}    if let Value::Dict(__d) = ${tmp} { self.${field.rustField} = Some(__d); } }`);
                        return;
                    }
                    if (field.kind === 'value') {
                        this.emitValueMutatePath(lines, `&mut self.${field.rustField}`, keys, valStr, level);
                        return;
                    }
                }
            }
            // Handle `client.subscriptions = ...` (sync live ClientHandle registry)
            if (root.kind === 'varRef' && keys.length === 1 && keys[0].kind === 'strLit' && keys[0].value === 'subscriptions' && this.isClientExpr(root)) {
                const recv = rustIdent(root.name);
                if (value.kind === 'methodCall' && value.receiver.kind === 'thisRef' && value.method === 'omit' && value.args.length >= 2) {
                    const keyExpr = this.printExpr(value.args[1]);
                    lines.push(`${pad}{ let mut __c = crate::pro::ws_client::ClientHandle::from_value(&${recv}); let __k = ${keyExpr}; match &__k { Value::Arr(__ks) => { for __ki in __ks.iter() { __c.remove_subscription(__ki.as_str()); } }, _ => { __c.remove_subscription(__k.as_str()); } } }`);
                    return;
                }
                const valStr = this.printExpr(value);
                lines.push(`${pad}{ let mut __c = crate::pro::ws_client::ClientHandle::from_value(&${recv}); let __new = ${valStr}; if let Value::Dict(__nd) = &__new { let __old = __c.subscriptions.clone(); for __ok in __old.keys() { if !__nd.contains_key(__ok) { __c.remove_subscription(__ok.as_str()); } } for (__nk, __nv) in __nd.iter() { if __old.get(__nk) != Some(__nv) { __c.add_subscription(__nk.as_str(), __nv.clone()); } } } }`);
                return;
            }
            // Handle `client.subscriptions[key] = val`
            if (root.kind === 'varRef' && keys.length === 2 && keys[0].kind === 'strLit' && keys[0].value === 'subscriptions' && this.isClientExpr(root)) {
                lines.push(`${pad}{ let mut __c = crate::pro::ws_client::ClientHandle::from_value(&${rustIdent(root.name)}); __c.add_subscription(${this.printExpr(keys[1])}, ${this.printExpr(value)}); }`);
                return;
            }
            // Handle `orderbook['nonce'] = val` / `orderbook['timestamp'] = val` / `orderbook['datetime'] = val` / `orderbook['symbol'] = val`
            if (root.kind === 'varRef' && keys.length === 1 && keys[0].kind === 'strLit') {
                const rootType = unwrapNullable(root.type);
                if (rootType.kind === 'class' && (rootType.name === 'OrderBook' || rootType.name === 'WsOrderBook' || rootType.name === 'IndexedOrderBook' || rootType.name === 'CountedOrderBook')) {
                    lines.push(`${pad}{ let mut __b = crate::pro::order_book::Book::from_value(${rustIdent(root.name)}.clone()); __b.set_book_meta(${escapeRustString(keys[0].value)}, ${this.printExpr(value)}); }`);
                    return;
                }
            }
            if (root.kind === 'varRef') {
                this.emitValueMutatePath(lines, `&mut ${rustIdent(root.name)}`, keys, this.printExpr(value), level);
                return;
            }
            lines.push(`${pad}let _ = ${this.printExpr(value)};`);
            return;
        }
        lines.push(`${pad}let _ = ${this.printExpr(value)};`);
    }

    private emitCompoundAssign(
        lines: string[],
        op: 'numAdd' | 'strConcat' | 'sub' | 'mul' | 'div' | 'mod',
        target: IRExpr,
        value: IRExpr,
        level: number,
    ): void {
        const rhs: IRExpr = op === 'numAdd'
            ? { kind: 'numAdd', left: target, right: value, type: target.type }
            : op === 'strConcat'
                ? { kind: 'strConcat', left: target, right: value, type: { kind: 'string' } }
                : { kind: 'arith', op, left: target, right: value, type: target.type };
        this.emitAssign(lines, target, rhs, level);
    }

    private emitExprStmt(lines: string[], expr: IRExpr, level: number): void {
        const pad = this.ind(level);
        if (expr.kind === 'arrPush') {
            this.emitArrPush(lines, expr.target, expr.item, level);
            return;
        }
        if (expr.kind === 'dictDelete') {
            this.emitDictDelete(lines, expr.target, expr.key, level);
            return;
        }
        if (expr.kind === 'update') {
            const delta: IRExpr = { kind: 'intLit', value: 1, type: { kind: 'int' } };
            this.emitCompoundAssign(lines, expr.op === 'inc' ? 'numAdd' : 'sub', expr.operand, delta, level);
            return;
        }
        if (expr.kind === 'dictSet') {
            this.emitAssign(lines, { kind: 'dictGet', target: expr.target, key: expr.key, type: expr.value.type }, expr.value, level);
            return;
        }
        if (expr.kind === 'arrSet') {
            this.emitAssign(lines, { kind: 'arrGet', target: expr.target, index: expr.index, type: expr.value.type }, expr.value, level);
            return;
        }
        if (expr.kind === 'propSet') {
            this.emitAssign(lines, { kind: 'propGet', target: expr.target, prop: expr.prop, type: expr.value.type }, expr.value, level);
            return;
        }
        if (expr.kind === 'arrReverse') {
            if (expr.target.kind === 'varRef') {
                const rn = rustIdent(expr.target.name);
                lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).reverse(); }`);
                return;
            }
        }
        lines.push(`${pad}let _ = ${this.printExpr(expr)};`);
    }

    private emitArrPush(lines: string[], target: IRExpr, item: IRExpr, level: number): void {
        const pad = this.ind(level);
        const itemStr = this.printExpr(item);
        if (target.kind === 'varRef') {
            const rn = rustIdent(target.name);
            lines.push(`${pad}if let Value::Arr(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).push(${itemStr}); }`);
            return;
        }
        // Handle `orderbook['cache'].push(item)` or `dict[k].push(item)`
        const chain = this.collectAccessChain(target);
        if (chain && chain.root.kind === 'varRef') {
            const rn = rustIdent(chain.root.name);
            const lastKey = chain.keys[chain.keys.length - 1];
            if (chain.keys.length === 1 && lastKey.kind === 'strLit' && lastKey.value === 'cache') {
                lines.push(`${pad}crate::pro::order_book::Book::from_value(${rn}.clone()).cache_push(${itemStr});`);
                return;
            }
            const vTmp = this.freshTmp('__push_v');
            const kTmp = this.freshTmp('__push_k');
            lines.push(`${pad}{ let ${vTmp} = ${itemStr}; let ${kTmp} = ${this.printExpr(lastKey)}; if let Value::Dict(__d) = &mut ${rn} { let __ks = match &${kTmp} { Value::Str(s) => s.to_string(), _ => ${kTmp}.to_string() }; if let Some(Value::Arr(__a)) = std::sync::Arc::make_mut(__d).get_mut(&__ks) { std::sync::Arc::make_mut(__a).push(${vTmp}); } } }`);
            return;
        }
        lines.push(`${pad}let _ = ${itemStr};`);
    }

    private emitDictDelete(lines: string[], target: IRExpr, key: IRExpr, level: number): void {
        const pad = this.ind(level);
        const keyStr = this.printExpr(key);
        if (target.kind === 'varRef') {
            const rn = rustIdent(target.name);
            lines.push(`${pad}{ let __k = ${keyStr}; if let Value::Dict(__d) = &mut ${rn} { let __ks = match &__k { Value::Str(s) => s.to_string(), _ => __k.to_string() }; std::sync::Arc::make_mut(__d).shift_remove(&__ks); } }`);
            return;
        }
        if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.prop];
            if (field?.kind === 'dict') {
                lines.push(`${pad}{ let __k = ${keyStr}; let __ks = match &__k { Value::Str(s) => s.to_string(), _ => __k.to_string() }; std::sync::Arc::make_mut(&mut self.${field.rustField}).shift_remove(&__ks); }`);
                return;
            }
            if (field?.kind === 'book_map' || field?.kind === 'cache_map') {
                lines.push(`${pad}{ let __k = ${keyStr}; crate::pro::cache::CacheStore::forget(&mut self.${field.rustField}, &__k); }`);
                return;
            }
            if (field?.kind === 'cache_shelf') {
                lines.push(`${pad}{ let __k = ${keyStr}; crate::pro::cache::CacheShelves::forget(&mut self.${field.rustField}, &__k); }`);
                return;
            }
        }
        // Handle `delete this.ohlcvs[symbol][tf]`
        if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.target.prop];
            if (field?.kind === 'cache_shelf') {
                lines.push(`${pad}{ let __k0 = ${this.printExpr(target.key)}; let __k1 = ${keyStr}; crate::pro::cache::CacheShelves::forget2(&mut self.${field.rustField}, &__k0, &__k1); }`);
                return;
            }
        }
        // Handle `delete client.subscriptions[key]` or `delete client.futures[key]`
        if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
            const recv = this.printExpr(target.target);
            const rmFn = target.prop === 'subscriptions' ? 'remove_subscription' : 'remove_future';
            lines.push(`${pad}{ let __k = ${keyStr}; let mut __c = crate::pro::ws_client::ClientHandle::from_value(&${recv}); __c.${rmFn}(__k.as_str()); }`);
            return;
        }
        lines.push(`${pad}let _ = ${keyStr};`);
    }

    private printBoolExpr(expr: IRExpr): string {
        if (expr.kind === 'paren') return this.printBoolExpr(expr.expr);
        if (expr.kind === 'boolLit') return expr.value ? 'true' : 'false';
        if (expr.kind === 'truthy') return valTruthyExpr(this.printExpr(expr.expr));
        if (expr.kind === 'logical') {
            if (expr.op === 'not') {
                return `!(${this.printBoolExpr(expr.left)})`;
            }
            const op = expr.op === 'and' ? '&&' : '||';
            return `((${this.printBoolExpr(expr.left)}) ${op} (${this.printBoolExpr(expr.right!)}))`;
        }
        if (expr.kind === 'compare') {
            return this.printCompareBool(expr.op, expr.left, expr.right);
        }
        if (expr.kind === 'typeCheck') {
            return this.printTypeCheckBool(expr.check, expr.target, expr.className, expr.negated);
        }
        if (expr.kind === 'dictHasKey') {
            return this.printDictHasKeyBool(expr.target, expr.key);
        }
        if (expr.kind === 'strIncludes') {
            return `(${valToStrExpr(this.printExpr(expr.target))}).contains(${valToStrExpr(this.printExpr(expr.search))}.as_str())`;
        }
        if (expr.kind === 'strStartsWith') {
            return `(${valToStrExpr(this.printExpr(expr.target))}).starts_with(${valToStrExpr(this.printExpr(expr.prefix))}.as_str())`;
        }
        if (expr.kind === 'strEndsWith') {
            return `(${valToStrExpr(this.printExpr(expr.target))}).ends_with(${valToStrExpr(this.printExpr(expr.suffix))}.as_str())`;
        }
        if (expr.kind === 'arrIncludes') {
            return `({ let __t = ${this.printExpr(expr.target)}; let __item = ${this.printExpr(expr.item)}; match &__t { Value::Arr(a) => a.iter().any(|x| *x == __item), _ => false } })`;
        }
        return valTruthyExpr(this.printExpr(expr));
    }

    private printThrowExpr(expr: IRExpr): string {
        if (expr.kind === 'newExpr' && ERROR_CONSTRUCTORS[expr.className]) {
            const fnName = ERROR_CONSTRUCTORS[expr.className];
            const msgArg = expr.args[0] ? this.printExpr(expr.args[0]) : 'Value::Str("".into())';
            return `crate::exchange_errors::${fnName}(${msgArg})`;
        }
        return this.printExpr(expr);
    }

    // -----------------------------------------------------------------------
    // Expressions (exhaustive switch over IRExpr)
    // -----------------------------------------------------------------------

    private printCompareBool(op: string, left: IRExpr, right: IRExpr): string {
        const l = this.printExpr(left);
        const r = this.printExpr(right);
        switch (op) {
        case 'eq':
            return `(${valEqExpr(l, r)})`;
        case 'neq':
            return `(!${valEqExpr(l, r)})`;
        case 'lt':
        case 'lte':
        case 'gt':
        case 'gte': {
            const rustOp = op === 'lt' ? '<' : op === 'lte' ? '<=' : op === 'gt' ? '>' : '>=';
            return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Str(a), Value::Str(b)) => a ${rustOp} b, _ => __l.as_f64().unwrap_or(f64::NAN) ${rustOp} __r.as_f64().unwrap_or(f64::NAN) } })`;
        }
        default:
            return `(${valEqExpr(l, r)})`;
        }
    }

    private printTypeCheckBool(check: string, target: IRExpr, className?: string, negated?: boolean): string {
        let expr: string;
        if (check === 'instanceOf' && target.kind === 'varRef' && this.ctx.catchVar && target.name === this.ctx.catchVar) {
            expr = `${rustIdent(target.name)}.is_instance_of(${escapeRustString(className ?? 'Error')})`;
        } else {
            const t = this.printExpr(target);
            switch (check) {
            case 'isArray': expr = `matches!(&(${t}), Value::Arr(_))`; break;
            case 'isString': expr = `matches!(&(${t}), Value::Str(_))`; break;
            case 'isNumber': expr = `matches!(&(${t}), Value::Int(_) | Value::Float(_))`; break;
            case 'isBool': expr = `matches!(&(${t}), Value::Bool(_))`; break;
            case 'isDict': expr = `matches!(&(${t}), Value::Dict(_))`; break;
            case 'isNull': expr = `matches!(&(${t}), Value::Null)`; break;
            case 'instanceOf': expr = `(${valToStrExpr(t)}).contains(${escapeRustString(`[${className ?? 'Error'}]`)})`; break;
            default: expr = 'false'; break;
            }
        }
        return negated ? `!(${expr})` : expr;
    }

    private printDictHasKeyBool(target: IRExpr, key: IRExpr): string {
        const k = this.printExpr(key);
        // Handle `k in this.orderbooks`, `k in this.trades`, `k in this.ohlcvs`, `k in this.ohlcvs[sym]`
        if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.prop];
            if (field?.kind === 'book_map') {
                return `self.${field.rustField}.has(&${k})`;
            }
            if (field?.kind === 'cache_map') {
                return `self.${field.rustField}.has(&${k})`;
            }
            if (field?.kind === 'cache_shelf') {
                return `self.${field.rustField}.has(&${k})`;
            }
        }
        if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.target.prop];
            if (field?.kind === 'cache_shelf') {
                return `self.${field.rustField}.shelf_text(&${this.printExpr(target.key)}).has(&${k})`;
            }
        }
        // Handle `k in client.subscriptions` / `k in client.futures`
        if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
            const recv = this.printExpr(target.target);
            const hasFn = target.prop === 'subscriptions' ? 'has_subscription' : 'has_future';
            return `{ let __k = ${k}; crate::pro::ws_client::ClientHandle::from_value(&${recv}).${hasFn}(__k.as_str()) }`;
        }
        const t = this.printExpr(target);
        return `({ let __t = ${t}; let __k = ${k}; match (&__t, &__k) { (Value::Dict(d), Value::Str(s)) => d.contains_key(s.as_ref()), (Value::Dict(d), Value::Int(i)) => d.contains_key(&i.to_string()), (Value::Arr(a), Value::Int(i)) => *i >= 0 && (*i as usize) < a.len(), _ => false } })`;
    }

    private printExpr(expr: IRExpr): string {
        switch (expr.kind) {
        case 'strLit':
            return `Value::Str(${escapeRustString(expr.value)}.into())`;
        case 'intLit':
            return `Value::Int(${Math.trunc(expr.value)}i64)`;
        case 'floatLit': {
            const s = Number.isInteger(expr.value) ? `${expr.value}.0` : `${expr.value}`;
            return `Value::Float(${s}f64)`;
        }
        case 'boolLit':
            return `Value::Bool(${expr.value ? 'true' : 'false'})`;
        case 'nullLit':
            return 'Value::Null';
        case 'arrayLit': {
            if (expr.elements.length === 0) {
                return 'Value::Array(Vec::new())';
            }
            const hasSpread = expr.elements.some((el) => el.spread);
            if (!hasSpread) {
                const elems = expr.elements.map((el) => this.printExpr(el.expr)).join(', ');
                return `Value::Array(vec![${elems}])`;
            }
            const parts: string[] = ['let mut __arr: Vec<Value> = Vec::new();'];
            for (const el of expr.elements) {
                const eStr = this.printExpr(el.expr);
                if (el.spread) {
                    parts.push(`if let Value::Arr(__sp) = ${eStr} { __arr.extend(__sp.iter().cloned()); }`);
                } else {
                    parts.push(`__arr.push(${eStr});`);
                }
            }
            return `({ ${parts.join(' ')} Value::Array(__arr) })`;
        }
        case 'dictLit': {
            if (expr.entries.length === 0) {
                return 'Value::Map(indexmap::IndexMap::new())';
            }
            const parts: string[] = ['let mut __m = indexmap::IndexMap::new();'];
            for (const entry of expr.entries) {
                if (entry.spread) {
                    parts.push(`if let Value::Dict(__sp) = ${this.printExpr(entry.value)} { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
                } else if (entry.key.kind === 'strLit') {
                    parts.push(`__m.insert(${escapeRustString(entry.key.value)}.to_string(), ${this.printExpr(entry.value)});`);
                } else {
                    parts.push(`{ let __k = ${valToStrExpr(this.printExpr(entry.key))}; __m.insert(__k, ${this.printExpr(entry.value)}); }`);
                }
            }
            return `({ ${parts.join(' ')} Value::Map(__m) })`;
        }
        case 'varRef': {
            if (expr.cryptoAlgo) {
                return `Value::Str(${escapeRustString(expr.cryptoAlgo)}.into())`;
            }
            if (expr.isErrorClass || ERROR_CONSTRUCTORS[expr.name]) {
                return `Value::Str(${escapeRustString(expr.name)}.into())`;
            }
            if (this.ctx.catchVar && expr.name === this.ctx.catchVar) {
                return `Value::from(${rustIdent(expr.name)}.message())`;
            }
            // Precision / padding mode constants imported from ts/src/base/functions/number.ts
            if (expr.name === 'DECIMAL_PLACES') return 'Value::Int(crate::runtime::DECIMAL_PLACES)';
            if (expr.name === 'SIGNIFICANT_DIGITS') return 'Value::Int(crate::runtime::SIGNIFICANT_DIGITS)';
            if (expr.name === 'TICK_SIZE') return 'Value::Int(crate::runtime::TICK_SIZE)';
            if (expr.name === 'ROUND') return 'Value::Int(crate::runtime::ROUND)';
            if (expr.name === 'TRUNCATE') return 'Value::Int(crate::runtime::TRUNCATE)';
            if (expr.name === 'NO_PADDING') return 'Value::Int(crate::runtime::NO_PADDING)';
            if (expr.name === 'PAD_WITH_ZERO') return 'Value::Int(crate::runtime::PAD_WITH_ZERO)';
            if (expr.name === 'secp256k1' || expr.name === 'sha256' || expr.name === 'sha512' || expr.name === 'sha384' || expr.name === 'sha1' || expr.name === 'md5' || expr.name === 'keccak') {
                return `Value::Str(${escapeRustString(expr.name)}.into())`;
            }
            if (expr.name === 'undefined' || expr.name === 'null') return 'Value::Null';
            if (expr.name === 'Infinity') return 'Value::Float(f64::INFINITY)';
            if (expr.name === 'NaN') return 'Value::Float(f64::NAN)';
            return `${rustIdent(expr.name)}.clone()`;
        }
        case 'thisRef':
            return 'Value::Null';
        case 'propGet':
            return this.printPropGet(expr);
        case 'propSet':
            return this.printExpr(expr.value);
        case 'strConcat':
            return `Value::from(format!("{}{}", ${valToStrExpr(this.printExpr(expr.left))}, ${valToStrExpr(this.printExpr(expr.right))}))`;
        case 'numAdd': {
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right);
            return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) => Value::Int(a.wrapping_add(*b)), _ => Value::Float(__l.as_f64().unwrap_or(0.0) + __r.as_f64().unwrap_or(0.0)) } })`;
        }
        case 'strLen':
            return `Value::Int((${valToStrExpr(this.printExpr(expr.target))}).chars().count() as i64)`;
        case 'arrLen':
            return `Value::Int((${this.printExpr(expr.target)}).len() as i64)`;
        case 'dictLen':
            return `({ let __t = ${this.printExpr(expr.target)}; match &__t { Value::Dict(d) => Value::Int(d.len() as i64), Value::Arr(a) => Value::Int(a.len() as i64), _ => Value::Int(0) } })`;
        case 'bytesLen':
            return `({ let __t = ${this.printExpr(expr.target)}; match &__t { Value::Arr(a) => Value::Int(a.len() as i64), Value::Str(s) => Value::Int(s.len() as i64), _ => Value::Int(0) } })`;
        case 'strSlice':
            return valStrSliceExpr(this.printExpr(expr.target), this.printExpr(expr.start), expr.end ? this.printExpr(expr.end) : undefined);
        case 'arrSlice':
            return valArrSliceExpr(this.printExpr(expr.target), this.printExpr(expr.start), expr.end ? this.printExpr(expr.end) : undefined);
        case 'bytesSlice':
            return valBytesSliceExpr(this.printExpr(expr.target), this.printExpr(expr.start), expr.end ? this.printExpr(expr.end) : undefined);
        case 'dictGet':
            return this.printDictGet(expr.target, expr.key);
        case 'arrGet':
            return valArrGetExpr(this.printExpr(expr.target), this.printExpr(expr.index));
        case 'strGet':
            return valArrGetExpr(this.printExpr(expr.target), this.printExpr(expr.index));
        case 'dictSet':
            return this.printExpr(expr.value);
        case 'arrSet':
            return this.printExpr(expr.value);
        case 'strIncludes':
            return `Value::Bool((${valToStrExpr(this.printExpr(expr.target))}).contains(${valToStrExpr(this.printExpr(expr.search))}.as_str()))`;
        case 'arrIncludes':
            return `Value::Bool(${this.printBoolExpr(expr)})`;
        case 'dictHasKey':
            return `Value::Bool(${this.printDictHasKeyBool(expr.target, expr.key)})`;
        case 'strIndexOf': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const s = valToStrExpr(this.printExpr(expr.search));
            return `({ let __t = ${t}; let __s = ${s}; match __t.find(__s.as_str()) { Some(__b) => Value::Int(__t[..__b].chars().count() as i64), None => Value::Int(-1) } })`;
        }
        case 'arrIndexOf': {
            const t = this.printExpr(expr.target);
            const item = this.printExpr(expr.item);
            return `({ let __t = ${t}; let __item = ${item}; match &__t { Value::Arr(a) => match a.iter().position(|x| *x == __item) { Some(__i) => Value::Int(__i as i64), None => Value::Int(-1) }, _ => Value::Int(-1) } })`;
        }
        case 'strSplit': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const s = valToStrExpr(this.printExpr(expr.sep));
            return `({ let __t = ${t}; let __s = ${s}; let __parts: Vec<Value> = if __s.is_empty() { __t.chars().map(|c| Value::from(c.to_string())).collect() } else { __t.split(__s.as_str()).map(|p| Value::from(p.to_string())).collect() }; Value::Array(__parts) })`;
        }
        case 'arrJoin': {
            const t = this.printExpr(expr.target);
            const s = valToStrExpr(this.printExpr(expr.sep));
            return `({ let __t = ${t}; let __sep = ${s}; match &__t { Value::Arr(a) => Value::from(a.iter().map(|v| match v { Value::Str(x) => x.to_string(), Value::Null => String::new(), _ => v.to_string() }).collect::<Vec<_>>().join(__sep.as_str())), _ => Value::Str("".into()) } })`;
        }
        case 'strReplace': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const s = valToStrExpr(this.printExpr(expr.search));
            const r = valToStrExpr(this.printExpr(expr.replacement));
            return `Value::from((${t}).replacen(${s}.as_str(), ${r}.as_str(), 1))`;
        }
        case 'strReplaceAll': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const s = valToStrExpr(this.printExpr(expr.search));
            const r = valToStrExpr(this.printExpr(expr.replacement));
            return `Value::from((${t}).replace(${s}.as_str(), ${r}.as_str()))`;
        }
        case 'strTrim':
            return `Value::from((${valToStrExpr(this.printExpr(expr.target))}).trim().to_string())`;
        case 'strToLower':
            return `Value::from((${valToStrExpr(this.printExpr(expr.target))}).to_lowercase())`;
        case 'strToUpper':
            return `Value::from((${valToStrExpr(this.printExpr(expr.target))}).to_uppercase())`;
        case 'strStartsWith':
            return `Value::Bool((${valToStrExpr(this.printExpr(expr.target))}).starts_with(${valToStrExpr(this.printExpr(expr.prefix))}.as_str()))`;
        case 'strEndsWith':
            return `Value::Bool((${valToStrExpr(this.printExpr(expr.target))}).ends_with(${valToStrExpr(this.printExpr(expr.suffix))}.as_str()))`;
        case 'strPadStart': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const n = valToI64Expr(this.printExpr(expr.length));
            const p = valToStrExpr(this.printExpr(expr.padChar));
            return `({ let __s = ${t}; let __n = (${n}).max(0) as usize; let __p = ${p}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { Value::from(__s) } else { let __need = __n - __len; let mut __out: String = __p.chars().cycle().take(__need).collect(); __out.push_str(&__s); Value::from(__out) } })`;
        }
        case 'strPadEnd': {
            const t = valToStrExpr(this.printExpr(expr.target));
            const n = valToI64Expr(this.printExpr(expr.length));
            const p = valToStrExpr(this.printExpr(expr.padChar));
            return `({ let __s = ${t}; let __n = (${n}).max(0) as usize; let __p = ${p}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { Value::from(__s) } else { let __need = __n - __len; let mut __out = __s; for __c in __p.chars().cycle().take(__need) { __out.push(__c); } Value::from(__out) } })`;
        }
        case 'toString': {
            if (expr.target.kind === 'varRef' && this.ctx.preciseLocals.has(expr.target.name)) {
                return `Value::from(${rustIdent(expr.target.name)}.to_string())`;
            }
            if (expr.radix) {
                const t = this.printExpr(expr.target);
                const rad = valToI64Expr(this.printExpr(expr.radix));
                return `({ let __n = (${t}).as_i64().unwrap_or(0); let __r = ${rad}; if __r == 16 { Value::from(format!("{:x}", __n)) } else { Value::from(__n.to_string()) } })`;
            }
            return `Value::from(${valToStrExpr(this.printExpr(expr.target))})`;
        }
        case 'arrPush':
            return 'Value::Null';
        case 'arrPop': {
            if (expr.target.kind === 'varRef') {
                const rn = rustIdent(expr.target.name);
                return `match &mut ${rn} { Value::Arr(__a) => std::sync::Arc::make_mut(__a).pop().unwrap_or(Value::Null), _ => Value::Null }`;
            }
            return 'Value::Null';
        }
        case 'arrShift': {
            if (expr.target.kind === 'varRef') {
                const rn = rustIdent(expr.target.name);
                return `match &mut ${rn} { Value::Arr(__a) => { let __v = std::sync::Arc::make_mut(__a); if __v.is_empty() { Value::Null } else { __v.remove(0) } }, _ => Value::Null }`;
            }
            return 'Value::Null';
        }
        case 'arrReverse': {
            if (expr.target.kind === 'varRef') {
                const rn = rustIdent(expr.target.name);
                return `{ if let Value::Arr(__a) = &mut ${rn} { std::sync::Arc::make_mut(__a).reverse(); } ${rn}.clone() }`;
            }
            return `({ let __t = ${this.printExpr(expr.target)}; match &__t { Value::Arr(a) => { let mut __v = a.as_ref().clone(); __v.reverse(); Value::Array(__v) }, _ => __t } })`;
        }
        case 'arrConcat': {
            const t = this.printExpr(expr.target);
            const o = this.printExpr(expr.other);
            return `({ let mut __v: Vec<Value> = match ${t} { Value::Arr(a) => a.as_ref().clone(), _ => Vec::new() }; match ${o} { Value::Arr(b) => __v.extend(b.iter().cloned()), Value::Null => {}, __x => __v.push(__x) }; Value::Array(__v) })`;
        }
        case 'dictKeys': {
            // Handle `Object.keys(client.subscriptions)` / `Object.keys(client.futures)`
            if (expr.target.kind === 'propGet' && (expr.target.prop === 'subscriptions' || expr.target.prop === 'futures')) {
                const recv = this.printExpr(expr.target.target);
                const fnName = expr.target.prop === 'subscriptions' ? 'subscription_keys' : 'future_keys';
                return `Value::Array(crate::pro::ws_client::ClientHandle::from_value(&${recv}).${fnName}())`;
            }
            return `({ let __t = ${this.printExpr(expr.target)}; match &__t { Value::Dict(d) => Value::Array(d.keys().map(|k| Value::from(k.clone())).collect()), Value::Arr(a) => Value::Array((0..a.len()).map(|i| Value::from(i.to_string())).collect()), _ => Value::Array(Vec::new()) } })`;
        }
        case 'dictValues': {
            if (expr.target.kind === 'propGet' && expr.target.prop === 'subscriptions') {
                const recv = this.printExpr(expr.target.target);
                return `Value::Array(crate::pro::ws_client::ClientHandle::from_value(&${recv}).subscription_values())`;
            }
            return `({ let __t = ${this.printExpr(expr.target)}; match &__t { Value::Dict(d) => Value::Array(d.values().cloned().collect()), Value::Arr(a) => Value::Arr(std::sync::Arc::clone(a)), _ => Value::Array(Vec::new()) } })`;
        }
        case 'dictDelete':
            return 'Value::Bool(true)';
        case 'jsonParse':
            return `crate::serde_json::from_str::<crate::serde_json::Value>(${valToStrExpr(this.printExpr(expr.arg))}.as_str()).map(Value::from).unwrap_or(Value::Null)`;
        case 'jsonStringify':
            return `Value::from(crate::runtime::json_stringify(&${this.printExpr(expr.arg)}))`;
        case 'promiseAll':
            return this.printPromiseAll(expr.arg);
        case 'mathUnary':
            return this.printMathUnary(expr.op, expr.arg);
        case 'mathBinary':
            return this.printMathBinary(expr.op, expr.left, expr.right);
        case 'parseInt': {
            const s = valToStrExpr(this.printExpr(expr.arg));
            if (expr.radix) {
                const rad = valToI64Expr(this.printExpr(expr.radix));
                return `({ let __s = ${s}; let __r = (${rad}) as u32; i64::from_str_radix(__s.trim().trim_start_matches("0x").trim_start_matches("0X"), __r).map(Value::Int).unwrap_or(Value::Null) })`;
            }
            return `({ let __s = ${s}; __s.trim().parse::<i64>().map(Value::Int).or_else(|_| __s.trim().parse::<f64>().map(|f| Value::Int(f as i64))).unwrap_or(Value::Null) })`;
        }
        case 'parseFloat': {
            const s = valToStrExpr(this.printExpr(expr.arg));
            return `({ let __s = ${s}; __s.trim().parse::<f64>().map(Value::Float).unwrap_or(Value::Null) })`;
        }
        case 'dateNow':
            return 'Value::Int(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0))';
        case 'numberIsInteger':
            return `Value::Bool(match &(${this.printExpr(expr.arg)}) { Value::Int(_) => true, Value::Float(f) => f.is_finite() && f.fract() == 0.0, _ => false })`;
        case 'typeCheck':
            return `Value::Bool(${this.printTypeCheckBool(expr.check, expr.target, expr.className, expr.negated)})`;
        case 'compare':
            return `Value::Bool(${this.printCompareBool(expr.op, expr.left, expr.right)})`;
        case 'arith':
            return this.printArithExpr(expr.op, expr.left, expr.right);
        case 'update': {
            if (expr.operand.kind === 'varRef') {
                const rn = rustIdent(expr.operand.name);
                const delta = expr.op === 'inc' ? '1' : '-1';
                if (expr.prefix) {
                    return `({ ${rn} = match &${rn} { Value::Int(i) => Value::Int(i + (${delta})), _ => Value::Float(${rn}.as_f64().unwrap_or(0.0) + (${delta} as f64)) }; ${rn}.clone() })`;
                }
                return `({ let __old = ${rn}.clone(); ${rn} = match &${rn} { Value::Int(i) => Value::Int(i + (${delta})), _ => Value::Float(${rn}.as_f64().unwrap_or(0.0) + (${delta} as f64)) }; __old })`;
            }
            return this.printExpr(expr.operand);
        }
        case 'logical': {
            if (expr.op === 'not') {
                return `Value::Bool(!(${this.printBoolExpr(expr.left)}))`;
            }
            if (expr.op === 'and') {
                const l = this.printExpr(expr.left);
                const r = this.printExpr(expr.right!);
                return `({ let __l = ${l}; if ${valTruthyExpr('__l')} { ${r} } else { __l } })`;
            }
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right!);
            return `({ let __l = ${l}; if ${valTruthyExpr('__l')} { __l } else { ${r} } })`;
        }
        case 'truthy':
            return `Value::Bool(${valTruthyExpr(this.printExpr(expr.expr))})`;
        case 'nullishCoalesce': {
            const l = this.printExpr(expr.left);
            const r = this.printExpr(expr.right);
            return `({ let __l = ${l}; if matches!(&__l, Value::Null) { ${r} } else { __l } })`;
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
            return this.printAwaitExpr(expr.expr);
        case 'ternary':
            return `(if ${this.printBoolExpr(expr.cond)} { ${this.printExpr(expr.thenExpr)} } else { ${this.printExpr(expr.elseExpr)} })`;
        case 'cast':
            return this.printExpr(expr.expr);
        case 'paren':
            return `(${this.printExpr(expr.expr)})`;
        case 'lambda':
            return 'Value::Null';
        default:
            return assertNever(expr, 'RustPrinter.printExpr');
        }
    }

    // -----------------------------------------------------------------------
    // Property / dict access, arithmetic, math, Promise.all
    // -----------------------------------------------------------------------

    private isClientExpr(expr: IRExpr): boolean {
        const t = unwrapNullable(expr.type);
        if (t.kind === 'class' && t.name === 'Client') return true;
        if (expr.kind === 'varRef' && this.ctx.clientLocals.has(expr.name)) return true;
        return false;
    }

    private printPropGet(expr: Extract<IRExpr, { kind: 'propGet' }>): string {
        if (expr.target.kind === 'thisRef') {
            if (expr.isMethodRef || this.ownMethods.has(expr.prop)) {
                return `Value::Str(${escapeRustString(rustMethodIdent(expr.prop))}.into())`;
            }
            const field = EXCHANGE_FIELDS[expr.prop];
            if (field) {
                switch (field.kind) {
                case 'value': return `self.${field.rustField}.clone()`;
                case 'opt_string': return `self.${field.rustField}.as_deref().map(Value::from).unwrap_or(Value::Null)`;
                case 'dict': return `Value::Dict(std::sync::Arc::clone(&self.${field.rustField}))`;
                case 'opt_dict': return `self.${field.rustField}.clone().map(Value::Dict).unwrap_or(Value::Null)`;
                case 'book_map': return `Value::from(&self.${field.rustField})`;
                case 'cache_map': return `Value::from(&self.${field.rustField})`;
                case 'cache_shelf': return `Value::from(&self.${field.rustField})`;
                case 'opt_cache': return `Value::from(&self.${field.rustField})`;
                default: return assertNever(field.kind, 'printPropGet.field');
                }
            }
            return `self.${rustIdent(expr.prop)}.clone()`;
        }
        if (expr.target.kind === 'varRef' && this.ctx.preciseLocals.has(expr.target.name)) {
            const rn = rustIdent(expr.target.name);
            if (expr.prop === 'decimals') return `Value::Int(${rn}.decimals)`;
            if (expr.prop === 'integer') return `Value::from(${rn}.integer.clone())`;
        }
        // Handle `client.url`, `client.subscriptions`, `client.futures`, `client.rejections`
        const recvType = unwrapNullable(expr.target.type);
        if (this.isClientExpr(expr.target)) {
            const recv = this.printExpr(expr.target);
            if (expr.prop === 'url') {
                return `crate::pro::ws_client::ClientHandle::from_value(&${recv}).url().map(Value::from).unwrap_or(Value::Null)`;
            }
            if (expr.prop === 'subscriptions') {
                return `Value::Dict(crate::pro::ws_client::ClientHandle::from_value(&${recv}).subscriptions)`;
            }
            if (expr.prop === 'futures') {
                return `crate::pro::ws_client::ClientHandle::from_value(&${recv}).futures`;
            }
        }
        // Handle `cache.hashmap` or `orderbook['asks']` / generic field read on Value
        const recv = this.printExpr(expr.target);
        if (expr.prop === 'hashmap' && recvType.kind === 'class' && recvType.name.startsWith('ArrayCache')) {
            return `Option::<crate::pro::cache::Cache>::from(${recv}).map(|__c| Value::Dict(__c.hashmap())).unwrap_or(Value::Null)`;
        }
        if (expr.prop === 'decimals' || expr.prop === 'integer' || expr.prop === 'base') {
            return valDictGetExpr(recv, `Value::Str(${escapeRustString(expr.prop)}.into())`);
        }
        return valDictGetExpr(recv, `Value::Str(${escapeRustString(expr.prop)}.into())`);
    }

    private printDictGet(target: IRExpr, key: IRExpr): string {
        const kStr = this.printExpr(key);
        // Handle `this.orderbooks[symbol]`, `this.trades[symbol]`, `this.ohlcvs[symbol][tf]`
        if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.prop];
            if (field?.kind === 'book_map') {
                return `Value::from(&self.${field.rustField}.lookup(&${kStr}))`;
            }
            if (field?.kind === 'cache_map') {
                return `Value::from(&self.${field.rustField}.lookup(&${kStr}))`;
            }
            if (field?.kind === 'cache_shelf') {
                return `Value::from(self.${field.rustField}.shelf_text(&${kStr}))`;
            }
        }
        if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
            const field = EXCHANGE_FIELDS[target.target.prop];
            if (field?.kind === 'cache_shelf') {
                return `Value::from(&self.${field.rustField}.shelf_text(&${this.printExpr(target.key)}).lookup(&${kStr}))`;
            }
        }
        // Handle `client.subscriptions[k]`, `client.futures[k]`
        if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
            const recv = this.printExpr(target.target);
            if (target.prop === 'subscriptions') {
                return `{ let __k = ${kStr}; crate::pro::ws_client::ClientHandle::from_value(&${recv}).get_subscription(__k.as_str()) }`;
            }
            return `{ let __k = ${kStr}; Value::from(crate::pro::ws_client::ClientHandle::from_value(&${recv}).get_future(__k.as_str())) }`;
        }
        // Handle `orderbook['asks']`, `orderbook['bids']`, `orderbook['cache']`, `orderbook['nonce']`, etc.
        const targetType = unwrapNullable(target.type);
        if (targetType.kind === 'class' && (targetType.name === 'OrderBook' || targetType.name === 'WsOrderBook' || targetType.name === 'IndexedOrderBook' || targetType.name === 'CountedOrderBook')) {
            if (key.kind === 'strLit') {
                const tStr = this.printExpr(target);
                if (key.value === 'cache') {
                    return `Value::Arr(crate::pro::order_book::Book::from_value(${tStr}).cache_items())`;
                }
                return `crate::pro::order_book::Book::from_value(${tStr}).book_field(${escapeRustString(key.value)})`;
            }
        }
        return valDictGetExpr(this.printExpr(target), kStr);
    }

    private printPromiseAll(arg: IRExpr): string {
        if (arg.kind === 'arrayLit') {
            const parts: string[] = ['let mut __res: Vec<Value> = Vec::new();'];
            for (const el of arg.elements) {
                parts.push(`__res.push(${this.printAwaitExpr(el.expr)});`);
            }
            return `({ ${parts.join(' ')} Value::Array(__res) })`;
        }
        return this.printExpr(arg);
    }

    private printMathUnary(op: string, arg: IRExpr): string {
        const a = valToF64Expr(this.printExpr(arg));
        switch (op) {
        case 'floor': return `Value::Int((${a}).floor() as i64)`;
        case 'ceil': return `Value::Int((${a}).ceil() as i64)`;
        case 'round': return `Value::Int((${a}).round() as i64)`;
        case 'trunc': return `Value::Int((${a}).trunc() as i64)`;
        case 'abs': return `({ let __v = ${this.printExpr(arg)}; match &__v { Value::Int(i) => Value::Int(i.abs()), _ => Value::Float(__v.as_f64().unwrap_or(0.0).abs()) } })`;
        case 'log': return `Value::Float((${a}).ln())`;
        case 'sqrt': return `Value::Float((${a}).sqrt())`;
        default: return `Value::Float(${a})`;
        }
    }

    private printMathBinary(op: string, left: IRExpr, right: IRExpr): string {
        const l = this.printExpr(left);
        const r = this.printExpr(right);
        switch (op) {
        case 'min': return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) => Value::Int((*a).min(*b)), _ => Value::Float(__l.as_f64().unwrap_or(0.0).min(__r.as_f64().unwrap_or(0.0))) } })`;
        case 'max': return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) => Value::Int((*a).max(*b)), _ => Value::Float(__l.as_f64().unwrap_or(0.0).max(__r.as_f64().unwrap_or(0.0))) } })`;
        case 'pow': return `Value::Float((${valToF64Expr(l)}).powf(${valToF64Expr(r)}))`;
        default: return 'Value::Null';
        }
    }

    private printArithExpr(op: string, left: IRExpr, right?: IRExpr): string {
        const l = this.printExpr(left);
        if (op === 'neg') {
            return `({ let __v = ${l}; match &__v { Value::Int(i) => Value::Int(-i), _ => Value::Float(-__v.as_f64().unwrap_or(0.0)) } })`;
        }
        if (op === 'pos') {
            return `({ let __v = ${l}; match &__v { Value::Int(_) | Value::Float(_) => __v, _ => Value::Float(__v.as_f64().unwrap_or(0.0)) } })`;
        }
        if (op === 'bitNot') {
            return `Value::Int(!((${l}).as_i64().unwrap_or(0)))`;
        }
        const r = right ? this.printExpr(right) : 'Value::Int(0)';
        switch (op) {
        case 'sub':
            return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) => Value::Int(a.wrapping_sub(*b)), _ => Value::Float(__l.as_f64().unwrap_or(0.0) - __r.as_f64().unwrap_or(0.0)) } })`;
        case 'mul':
            return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) => Value::Int(a.wrapping_mul(*b)), _ => Value::Float(__l.as_f64().unwrap_or(0.0) * __r.as_f64().unwrap_or(0.0)) } })`;
        case 'div':
            return `({ let (__l, __r) = (${l}, ${r}); let __d = __r.as_f64().unwrap_or(0.0); if __d == 0.0 { Value::Float(f64::NAN) } else { let __q = __l.as_f64().unwrap_or(0.0) / __d; if matches!((&__l, &__r), (Value::Int(_), Value::Int(_))) && __q.fract() == 0.0 && __q.is_finite() { Value::Int(__q as i64) } else { Value::Float(__q) } } })`;
        case 'mod':
            return `({ let (__l, __r) = (${l}, ${r}); match (&__l, &__r) { (Value::Int(a), Value::Int(b)) if *b != 0 => Value::Int(a % b), _ => Value::Float(__l.as_f64().unwrap_or(0.0) % __r.as_f64().unwrap_or(1.0)) } })`;
        case 'pow':
            return `Value::Float((${valToF64Expr(l)}).powf(${valToF64Expr(r)}))`;
        case 'bitAnd':
            return `Value::Int((${valToI64Expr(l)}) & (${valToI64Expr(r)}))`;
        case 'bitOr':
            return `Value::Int((${valToI64Expr(l)}) | (${valToI64Expr(r)}))`;
        case 'bitXor':
            return `Value::Int((${valToI64Expr(l)}) ^ (${valToI64Expr(r)}))`;
        case 'shl':
            return `Value::Int((${valToI64Expr(l)}).wrapping_shl((${valToI64Expr(r)}) as u32))`;
        case 'shr':
            return `Value::Int((${valToI64Expr(l)}).wrapping_shr((${valToI64Expr(r)}) as u32))`;
        case 'ushr':
            return `Value::Int((((${valToI64Expr(l)}) as u64).wrapping_shr((${valToI64Expr(r)}) as u32)) as i64)`;
        default:
            return 'Value::Null';
        }
    }

    // -----------------------------------------------------------------------
    // Calls (methodCall, superCall, staticCall, funcCall, dynamicCall, new, await)
    // -----------------------------------------------------------------------

    private printMethodCall(expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited = false): string {
        const awaitSuffix = awaited ? '.await' : '';
        if (expr.receiver.kind === 'thisRef') {
            return this.printThisMethodCall(expr, awaited);
        }
        // Non-this method calls: ArrayCache*, OrderBook / WsOrderBook, OrderBookSide, Client, Precise
        const recvType = unwrapNullable(expr.receiver.type);
        const recv = this.printExpr(expr.receiver);
        const m = expr.method;
        const args = expr.args.map((a) => this.printExpr(a));

        // Client methods: resolve, reject, future, reusableFuture, send, reset
        if (this.isClientExpr(expr.receiver)) {
            if (m === 'resolve') {
                const val = args[0] ?? 'Value::Null';
                const hash = args[1] ?? 'Value::Null';
                return `{ let __h = ${hash}; crate::pro::ws_client::ClientHandle::from_value(&${recv}).resolve(${val}, __h.as_str()); Value::Null }`;
            }
            if (m === 'reject') {
                const err = args[0] ?? 'Value::Null';
                const hash = args[1];
                if (hash !== undefined) {
                    return `{ let __h = ${hash}; crate::pro::ws_client::ClientHandle::from_value(&${recv}).reject(${err}, __h.as_str()); Value::Null }`;
                }
                return `{ crate::pro::ws_client::ClientHandle::from_value(&${recv}).reject(${err}, None::<&str>); Value::Null }`;
            }
            if (m === 'future') {
                return `Value::from(crate::pro::ws_client::ClientHandle::from_value(&${recv}).future(${args[0] ?? 'Value::Null'}))`;
            }
            if (m === 'reusableFuture') {
                return `Value::from(crate::pro::ws_client::ClientHandle::from_value(&${recv}).reusable_future(${args[0] ?? 'Value::Null'}))`;
            }
            if (m === 'send') {
                return `crate::pro::ws_client::ClientHandle::from_value(&${recv}).send(&[${args.join(', ')}])`;
            }
            if (m === 'reset') {
                return `crate::pro::ws_client::ClientHandle::from_value(&${recv}).reset(${args[0] ?? 'Value::Null'})`;
            }
        }

        // OrderBookSide: store(price, amount), storeArray(delta)
        if ((recvType.kind === 'class' && recvType.name === 'OrderBookSide') || m === 'store' || m === 'storeArray') {
            if (m === 'store') {
                const p = args[0] ?? 'Value::Null';
                const a = args[1] ?? 'Value::Null';
                if (expr.receiver.kind === 'varRef' && rustMethodIdent(this.ctx.method.name) === 'handle_delta' && expr.receiver.name === this.ctx.method.params[0]?.name) {
                    return `{ ${rustIdent(expr.receiver.name)}.store(${p}, ${a}); Value::Null }`;
                }
                return `{ let mut __s = crate::pro::order_book::Side::of(${recv}); __s.store(${p}, ${a}); Value::Null }`;
            }
            if (m === 'storeArray') {
                const d = args[0] ?? 'Value::Null';
                if (expr.receiver.kind === 'varRef' && rustMethodIdent(this.ctx.method.name) === 'handle_delta' && expr.receiver.name === this.ctx.method.params[0]?.name) {
                    return `{ ${rustIdent(expr.receiver.name)}.store_array(${d}); Value::Null }`;
                }
                return `{ let mut __s = crate::pro::order_book::Side::of(${recv}); __s.store_array(${d}); Value::Null }`;
            }
        }

        // OrderBook / WsOrderBook: limit(), reset(snapshot)
        if (recvType.kind === 'class' && (recvType.name === 'OrderBook' || recvType.name === 'WsOrderBook' || recvType.name === 'IndexedOrderBook' || recvType.name === 'CountedOrderBook')) {
            if (m === 'limit') {
                return `Value::from(crate::pro::order_book::Book::from_value(${recv}).limit())`;
            }
            if (m === 'reset') {
                return `{ let mut __b = crate::pro::order_book::Book::from_value(${recv}); __b.reset(${args[0] ?? 'Value::Null'}); Value::Null }`;
            }
        }

        // ArrayCache*: append(item), getLimit(symbol, limit), clear()
        if ((recvType.kind === 'class' && recvType.name.startsWith('ArrayCache')) || m === 'append' || m === 'getLimit' || m === 'clear') {
            if (m === 'append') {
                const item = args[0] ?? 'Value::Null';
                return `{ if let Some(mut __c) = Option::<crate::pro::cache::Cache>::from(${recv}) { __c.append(${item}); } Value::Null }`;
            }
            if (m === 'getLimit') {
                const sym = args[0] ?? 'Value::Null';
                const lim = args[1] ?? 'Value::Null';
                return `Option::<crate::pro::cache::Cache>::from(${recv}).and_then(|mut __c| { let __s = ${sym}; let __l = ${lim}; __c.get_limit(__s.as_str(), __l.as_i64()) }).map(Value::Int).unwrap_or(Value::Null)`;
            }
            if (m === 'clear') {
                return `{ if let Some(mut __c) = Option::<crate::pro::cache::Cache>::from(${recv}) { __c.clear(); } Value::Null }`;
            }
        }

        // Precise instance method: reduce() / toString()
        if (expr.receiver.kind === 'varRef' && this.ctx.preciseLocals.has(expr.receiver.name)) {
            const rn = rustIdent(expr.receiver.name);
            if (m === 'reduce') {
                return `{ ${rn}.reduce(); Value::Null }`;
            }
            if (m === 'toString') {
                return `Value::from(${rn}.to_string())`;
            }
        }

        // Fallback: Flight resolve/reject or generic method
        if (m === 'resolve') {
            const val = args[0] ?? 'Value::Null';
            return `{ crate::pro::ws_client::Flight::from_value(&${recv}).resolve(${val}, None::<&str>); Value::Null }`;
        }
        if (m === 'reject') {
            const err = args[0] ?? 'Value::Null';
            return `{ crate::pro::ws_client::Flight::from_value(&${recv}).reject(${err}, None::<&str>); Value::Null }`;
        }
        return `({ let _ = (${recv}${args.length ? ', ' + args.join(', ') : ''}); Value::Null })${awaitSuffix}`;
    }

    private printThisMethodCall(expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited: boolean): string {
        const m = expr.method;
        const snake = rustMethodIdent(m);
        const rawArgs = expr.args.map((a) => this.printExpr(a));
        const awaitSuffix = awaited ? '.await' : '';

        // 1. Implicit REST API endpoint call (e.g. `this.indexerGetMarkets(request)`)
        if (expr.isImplicitApi) {
            if (rawArgs.length === 0) {
                return `self.call_method(Value::Str(${escapeRustString(snake)}.into()), &[]).await`;
            }
            const argBindings = rawArgs.map((a, i) => `let __a${i} = ${a};`).join(' ');
            const argRefs = rawArgs.map((_, i) => `&__a${i}`).join(', ');
            return `{ ${argBindings} self.call_method(Value::Str(${escapeRustString(snake)}.into()), &[${argRefs}]).await }`;
        }

        // 2. Own method defined on this class
        const own = this.ownMethods.get(m);
        if (own) {
            if (this.isTypedUnifiedMethod(own)) {
                const specs = own.params.map((p, idx) => buildTypedParamSpec(p, idx === own.params.length - 1));
                const argBindings: string[] = [];
                const callArgs: string[] = [];
                for (let i = 0; i < specs.length; i++) {
                    const aExpr = rawArgs[i] ?? 'Value::Null';
                    const tmp = `__ua${i}`;
                    argBindings.push(`let ${tmp} = ${aExpr};`);
                    callArgs.push(this.convertValueLocalToTypedParam(tmp, specs[i].rustType));
                }
                const call = `self.${snake}(${callArgs.join(', ')})${own.isAsync ? '.await' : ''}`;
                return `{ ${argBindings.join(' ')} crate::types::IntoRaw::into_raw(${call}) }`;
            }
            if (snake === 'handle_delta') {
                const a0 = rawArgs[0] ?? 'Value::Null';
                const a1 = rawArgs[1] ?? 'Value::Null';
                return `{ self.handle_delta(&mut crate::pro::order_book::Side::of(${a0}), ${a1}); Value::Null }`;
            }
            const padded: string[] = [];
            for (let i = 0; i < own.params.length; i++) {
                padded.push(rawArgs[i] ?? 'Value::Null');
            }
            const call = `self.${snake}(${padded.join(', ')})${own.isAsync ? '.await' : ''}`;
            return own.returnType.kind === 'void' ? `{ ${call}; Value::Null }` : call;
        }

        // 3. Pro subclass calling a method defined on its REST parent exchange (e.g. `phemex.fromEp(...)`, `dydx.parseOHLCV(...)`)
        const declClass = expr.calleeSig?.declaringClass;
        if (this.isWs && this.parentExchangeId && declClass && declClass !== 'Exchange' && declClass !== 'BaseExchange') {
            const expectedParams = expr.calleeSig?.params?.length ?? rawArgs.length;
            const isParentUnified = TYPED_UNIFIED_METHODS.has(m);
            if (isParentUnified) {
                const argBindings = rawArgs.map((a, i) => `let __pa${i} = ${a};`).join(' ');
                const argList = rawArgs.map((_, i) => `__pa${i}`).join(', ');
                return `{ ${argBindings} self.parent.call_dynamic(${escapeRustString(snake)}, &[${argList}]).await }`;
            }
            const padded: string[] = [];
            for (let i = 0; i < expectedParams; i++) {
                padded.push(rawArgs[i] ?? 'Value::Null');
            }
            const isAsync = Boolean(expr.calleeSig?.isAsync) || awaited;
            const call = `self.parent.${snake}(${padded.join(', ')})${isAsync ? '.await' : ''}`;
            const isVoid = expr.calleeSig?.returnType?.kind === 'void';
            return isVoid ? `{ ${call}; Value::Null }` : call;
        }

        // 4. Known ExchangeBase / ExchangeRuntime / ExchangeStubs method
        const spec = BASE_CALL_SPECS[m];
        if (spec) {
            const rustFn = spec.rustName ?? snake;
            // Special-case loadMarkets(reload, params) and market(symbol)
            if (m === 'loadMarkets') {
                const reloadExpr = rawArgs[0] ? `(${rawArgs[0]}).as_bool().unwrap_or(false)` : 'false';
                const paramsExpr = rawArgs[1] ? `crate::Params::from(${rawArgs[1]})` : 'crate::Params::none()';
                return `crate::types::IntoRaw::into_raw(self.load_markets(${reloadExpr}, ${paramsExpr}).await)`;
            }
            const argBindings: string[] = [];
            const callParts: string[] = [];
            for (let i = 0; i < spec.fixedArgs.length; i++) {
                const conv = spec.fixedArgs[i];
                const aExpr = rawArgs[i] ?? 'Value::Null';
                if (conv === 'ref_val' || conv === 'str' || conv === 'opt_str' || conv === 'ref_slice' || conv === 'opt_dict') {
                    argBindings.push(`let __ba${i} = ${aExpr};`);
                    callParts.push(convertValToBaseArg(`__ba${i}`, conv));
                } else if (conv === 'opt_market') {
                    argBindings.push(`let __bm${i}: Option<crate::types::Market> = crate::types::FromRaw::from_raw(${aExpr});`);
                    callParts.push(`__bm${i}.as_ref()`);
                } else if (conv === 'opt_currency') {
                    argBindings.push(`let __bc${i}: Option<crate::types::Currency> = crate::types::FromRaw::from_raw(${aExpr});`);
                    callParts.push(`__bc${i}.as_ref()`);
                } else {
                    callParts.push(convertValToBaseArg(aExpr, conv));
                }
            }
            if (spec.restKind === 'slice_val') {
                const rest = rawArgs.slice(spec.fixedArgs.length);
                callParts.push(`&[${rest.join(', ')}]`);
            } else if (spec.restKind === 'slice_ref_val') {
                const rest = rawArgs.slice(spec.fixedArgs.length);
                const rRefs: string[] = [];
                for (let j = 0; j < rest.length; j++) {
                    argBindings.push(`let __br${j} = ${rest[j]};`);
                    rRefs.push(`&__br${j}`);
                }
                callParts.push(`&[${rRefs.join(', ')}]`);
            }
            const isAsync = Boolean(spec.isAsync) || awaited;
            const call = `self.${rustFn}(${callParts.join(', ')})${isAsync ? '.await' : ''}`;
            const converted = convertBaseRetToVal(call, spec.ret);
            return argBindings.length > 0 ? `{ ${argBindings.join(' ')} ${converted} }` : converted;
        }

        // 5. Fallback for any other ExchangeBase method via call_dynamic (async) or direct call
        if (awaited || expr.calleeSig?.isAsync) {
            const argBindings = rawArgs.map((a, i) => `let __da${i} = ${a};`).join(' ');
            const argList = rawArgs.map((_, i) => `__da${i}`).join(', ');
            return `{ ${argBindings} self.call_dynamic(${escapeRustString(snake)}, &[${argList}]).await }`;
        }
        const call = `self.${snake}(${rawArgs.join(', ')})`;
        return expr.calleeSig?.returnType?.kind === 'void' ? `{ ${call}; Value::Null }` : call;
    }

    private convertValueLocalToTypedParam(tmp: string, rustType: string): string {
        switch (rustType) {
        case 'impl Into<crate::Params> + Send': return `crate::Params::from(${tmp})`;
        case 'Option<Vec<String>>': return `${tmp}.to_opt_str_vec()`;
        case 'Vec<String>': return `${tmp}.to_opt_str_vec().unwrap_or_default()`;
        case 'Option<i64>': return `${tmp}.as_i64()`;
        case 'i64': return `${tmp}.as_i64().unwrap_or(0)`;
        case 'Option<f64>': return `${tmp}.as_f64()`;
        case 'f64': return `${tmp}.as_f64().unwrap_or(0.0)`;
        case 'Option<bool>': return `${tmp}.as_bool()`;
        case 'bool': return `${tmp}.as_bool().unwrap_or(false)`;
        case 'Option<&str>': return `${tmp}.as_str()`;
        case '&str': return `${tmp}.as_str().unwrap_or("")`;
        default: return tmp;
        }
    }

    private printSuperCall(expr: Extract<IRExpr, { kind: 'superCall' }>): string {
        const m = expr.method;
        const snake = rustMethodIdent(m);
        const args = expr.args.map((a) => this.printExpr(a));
        if (m === 'describe') {
            if (this.isWs && this.parentExchangeId) {
                return 'Value::Dict(self.parent.describe())';
            }
            return 'Value::Dict(self.super_describe())';
        }
        if (m === 'setSandboxMode') {
            const enabled = args[0] ? `(${args[0]}).as_bool().unwrap_or(false)` : 'false';
            return `{ self.super_set_sandbox_mode(${enabled}); Value::Null }`;
        }
        if (this.isWs && this.parentExchangeId) {
            return `self.parent.${snake}(${args.join(', ')})`;
        }
        return `self.super_${snake}(${args.join(', ')})`;
    }

    private printStaticCall(expr: Extract<IRExpr, { kind: 'staticCall' }>): string {
        const args = expr.args.map((a) => this.printExpr(a));
        if (expr.className === 'Precise') {
            const bindings = args.map((a, i) => `let __p${i} = ${a};`).join(' ');
            const refs = args.map((_, i) => `&__p${i}`).join(', ');
            return `{ ${bindings} crate::precise::Precise::${expr.method}(${refs}) }`;
        }
        return 'Value::Null';
    }

    private printFuncCall(expr: Extract<IRExpr, { kind: 'funcCall' }>): string {
        const args = expr.args.map((a) => this.printExpr(a));
        const fnName = expr.name;
        if (fnName === 'ecdsa') {
            const a0 = args[0] ?? 'Value::Null';
            const a1 = args[1] ?? 'Value::Null';
            const a2 = args[2] ?? 'Value::Null';
            const a3 = args[3] ?? 'Value::Null';
            return `{ let __e0 = ${a0}; let __e1 = ${a1}; let __e2 = ${a2}; let __e3 = ${a3}; Value::from(self.ecdsa(__e0.as_str().unwrap_or(""), __e1.as_str().unwrap_or(""), __e2.as_str().unwrap_or(""), __e3.as_str())) }`;
        }
        if (fnName === 'hash') {
            const a0 = args[0] ?? 'Value::Null';
            const a1 = args[1] ?? 'Value::Null';
            const rest = args.slice(2);
            return `{ let __h1 = ${a1}; Value::from(self.hash(${a0}, __h1.as_str().unwrap_or(""), &[${rest.join(', ')}])) }`;
        }
        if (fnName === 'hmac') {
            const a0 = args[0] ?? 'Value::Null';
            const a1 = args[1] ?? 'Value::Null';
            const a2 = args[2] ?? 'Value::Null';
            const rest = args.slice(3);
            return `{ let __h2 = ${a2}; Value::from(self.hmac(${a0}, ${a1}, __h2.as_str().unwrap_or(""), &[${rest.join(', ')}])) }`;
        }
        if (fnName === 'parseInt') {
            const s = valToStrExpr(args[0] ?? 'Value::Null');
            return `({ let __s = ${s}; __s.trim().parse::<i64>().map(Value::Int).unwrap_or(Value::Null) })`;
        }
        if (fnName === 'parseFloat') {
            const s = valToStrExpr(args[0] ?? 'Value::Null');
            return `({ let __s = ${s}; __s.trim().parse::<f64>().map(Value::Float).unwrap_or(Value::Null) })`;
        }
        return `self.${rustMethodIdent(fnName)}(${args.join(', ')})`;
    }

    private printDynamicCall(expr: Extract<IRExpr, { kind: 'dynamicCall' }>, awaited = false): string {
        const args = expr.args.map((a) => this.printExpr(a));
        // `this[method](...args)` or `method.call(this, ...args)` in WS message dispatch
        if (this.isWs && !awaited) {
            const calleeStr = this.printExpr(expr.callee);
            const bindings = args.map((a, i) => `let __da${i} = ${a};`).join(' ');
            const refs = args.map((_, i) => `&__da${i}`).join(', ');
            return `{ let __m = ${calleeStr}; ${bindings} self.dispatch_ws_handler(&__m, &[${refs}]); Value::Null }`;
        }
        const calleeStr = this.printExpr(expr.callee);
        return `{ let __m = ${calleeStr}; self.call_dynamic_checked(__m.as_str().unwrap_or(""), &[${args.join(', ')}]).await }`;
    }

    private printNewExpr(expr: Extract<IRExpr, { kind: 'newExpr' }>): string {
        const cls = expr.className;
        const args = expr.args.map((a) => this.printExpr(a));
        if (ERROR_CONSTRUCTORS[cls]) {
            const msg = args[0] ?? 'Value::Str("".into())';
            return `Value::from(crate::exchange_errors::${ERROR_CONSTRUCTORS[cls]}(${msg}))`;
        }
        if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheBySymbolBySide' || cls === 'ArrayCacheByOutcomeById') {
            const cap = args[0] ?? 'Value::Null';
            return `Value::from(crate::pro::cache::${cls}::new(${cap}))`;
        }
        if (cls === 'Precise') {
            const v = args[0] ?? 'Value::Str("0".into())';
            return `Value::from(crate::precise::Precise::new(${v}))`;
        }
        if (cls === 'OrderBook' || cls === 'IndexedOrderBook' || cls === 'CountedOrderBook') {
            const snap = args[0] ?? 'Value::Null';
            const depth = args[1] ?? 'Value::Null';
            return `crate::pro::order_book::${cls}::new(${snap}, ${depth})`;
        }
        return 'Value::Null';
    }

    private printAwaitExpr(inner: IRExpr): string {
        if (inner.kind === 'methodCall') {
            return this.printMethodCall(inner, true);
        }
        if (inner.kind === 'dynamicCall') {
            return this.printDynamicCall(inner, true);
        }
        if (inner.kind === 'promiseAll') {
            return this.printPromiseAll(inner.arg);
        }
        return this.printExpr(inner);
    }
}
