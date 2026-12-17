// Algebraic Rust type system and zero-closure coercion engine for the Typed IR printer.

import {
    assertNever,
    isNullableType,
    unwrapNullable,
    type IRExpr,
    type IRType,
} from '../../types.js';
import type { RustMethodContext } from './context.js';

// ---------------------------------------------------------------------------
// Identifiers, snake_case naming, string escaping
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
// Closed Algebraic RustTy & Place/Borrow-First TypedExpr
// ---------------------------------------------------------------------------

export type RustTy =
    | 'String'
    | 'OptString'
    | 'StrRef'
    | 'OptStrRef'
    | 'i64'
    | 'OptI64'
    | 'f64'
    | 'OptF64'
    | 'bool'
    | 'OptBool'
    | 'Dict'
    | 'OptDict'
    | 'DictRef'
    | 'OptDictRef'
    | 'IndexMap'
    | 'List'
    | 'OptList'
    | 'ListRef'
    | 'OptListRef'
    | 'VecValue'
    | 'VecString'
    | 'OptVecString'
    | 'Bytes'
    | 'OptBytes'
    | 'Market'
    | 'OptMarket'
    | 'MarketRef'
    | 'OptMarketRef'
    | 'Currency'
    | 'OptCurrency'
    | 'CurrencyRef'
    | 'OptCurrencyRef'
    | 'ClientHandle'
    | 'ClientHandleRef'
    | 'Cache'
    | 'OptCache'
    | 'Book'
    | 'OptBook'
    | 'Side'
    | 'SideRef'
    | 'Precise'
    | 'RestInstance'
    | 'Flight'
    | 'CaughtError'
    | 'ExchangeError'
    | 'TupleValDict'
    | 'TupleOptStrDict'
    | 'TupleStrDict'
    | 'TupleOptBoolDict'
    | 'TupleOptI64Dict'
    | 'TupleDictDict'
    | 'Void'
    | 'Value'
    | 'ValRef';

export interface TypedExpr {
    code: string;
    ty: RustTy;
    /** True when `code` names an uncloned place (local, param, or struct field). */
    place?: boolean;
    /** True when `place` is a `varRef` proven dead after this AST node (safe to move). */
    canMove?: boolean;
    /** True when `code` borrows from `self` (must materialize before `&mut self` calls). */
    borrowsSelf?: boolean;
    /** IR variable name when `code` is a direct local/param place. */
    varName?: string;
    /** Optional dispatch is valid only when the consumer asks for this exact endpoint shape. */
    endpoint?: { shape: 'Dict' | 'List'; code: string };
    /** Originating IRExpr AST node. */
    node?: IRExpr;
}

export function typed(code: string, ty: RustTy): TypedExpr {
    return { code, ty };
}

export function isCopyTy(ty: RustTy): boolean {
    switch (ty) {
    case 'i64':
    case 'OptI64':
    case 'f64':
    case 'OptF64':
    case 'bool':
    case 'OptBool':
    case 'StrRef':
    case 'OptStrRef':
    case 'DictRef':
    case 'OptDictRef':
    case 'ListRef':
    case 'OptListRef':
    case 'ValRef':
    case 'MarketRef':
    case 'OptMarketRef':
    case 'CurrencyRef':
    case 'OptCurrencyRef':
    case 'ClientHandleRef':
    case 'Void':
        return true;
    default:
        return false;
    }
}

export function isRefTy(ty: RustTy): boolean {
    switch (ty) {
    case 'StrRef':
    case 'OptStrRef':
    case 'DictRef':
    case 'OptDictRef':
    case 'ListRef':
    case 'OptListRef':
    case 'ValRef':
    case 'MarketRef':
    case 'OptMarketRef':
    case 'CurrencyRef':
    case 'OptCurrencyRef':
    case 'ClientHandleRef':
    case 'SideRef':
        return true;
    default:
        return false;
    }
}

/** Read-only / borrow consumption of a `TypedExpr`: NEVER emits `.clone()`. */
export function borrow(e: TypedExpr): string {
    return e.code;
}

/** True when `e` can be consumed by value without cloning (rvalue, Copy, or last-use move). */
export function canMoveExpr(e: TypedExpr, ctx?: RustMethodContext): boolean {
    if (!e.place || isCopyTy(e.ty) || e.ty === 'SideRef' || e.ty === 'RestInstance') {
        return true;
    }
    if (e.canMove) {
        return true;
    }
    if (ctx && e.node && ctx.lastUseNodes?.has(e.node)) {
        return true;
    }
    return false;
}

/** Owned consumption of `e`: moves rvalues and last-use locals; clones only live non-Copy places. */
export function owned(ctx: RustMethodContext | undefined, e: TypedExpr): string {
    if (canMoveExpr(e, ctx)) {
        return e.code;
    }
    if (e.ty === 'Dict' || e.ty === 'List') {
        return `std::sync::Arc::clone(&(${e.code}))`;
    }
    return `(${e.code}).clone()`;
}

export function isOptionalTy(ty: RustTy): boolean {
    switch (ty) {
    case 'OptString':
    case 'OptStrRef':
    case 'OptI64':
    case 'OptF64':
    case 'OptBool':
    case 'OptDict':
    case 'OptDictRef':
    case 'OptList':
    case 'OptListRef':
    case 'OptVecString':
    case 'OptBytes':
    case 'OptMarket':
    case 'OptMarketRef':
    case 'OptCurrency':
    case 'OptCurrencyRef':
    case 'OptCache':
    case 'OptBook':
        return true;
    default:
        return false;
    }
}

export function makeOptionalTy(ty: RustTy): RustTy {
    switch (ty) {
    case 'String': return 'OptString';
    case 'StrRef': return 'OptStrRef';
    case 'i64': return 'OptI64';
    case 'f64': return 'OptF64';
    case 'bool': return 'OptBool';
    case 'Dict': case 'IndexMap': return 'OptDict';
    case 'DictRef': return 'OptDictRef';
    case 'List': case 'VecValue': return 'OptList';
    case 'ListRef': return 'OptListRef';
    case 'VecString': return 'OptVecString';
    case 'Bytes': return 'OptBytes';
    case 'Market': return 'OptMarket';
    case 'MarketRef': return 'OptMarketRef';
    case 'Currency': return 'OptCurrency';
    case 'CurrencyRef': return 'OptCurrencyRef';
    case 'Cache': return 'OptCache';
    case 'Book': return 'OptBook';
    default: return ty;
    }
}

export function unwrapOptionalTy(ty: RustTy): RustTy {
    switch (ty) {
    case 'OptString': return 'String';
    case 'OptStrRef': return 'StrRef';
    case 'OptI64': return 'i64';
    case 'OptF64': return 'f64';
    case 'OptBool': return 'bool';
    case 'OptDict': return 'Dict';
    case 'OptDictRef': return 'DictRef';
    case 'OptList': return 'List';
    case 'OptListRef': return 'ListRef';
    case 'OptVecString': return 'VecString';
    case 'OptBytes': return 'Bytes';
    case 'OptMarket': return 'Market';
    case 'OptMarketRef': return 'MarketRef';
    case 'OptCurrency': return 'Currency';
    case 'OptCurrencyRef': return 'CurrencyRef';
    case 'OptCache': return 'Cache';
    case 'OptBook': return 'Book';
    default: return ty;
    }
}

/** Convert any borrowed `*Ref` carrier type (except `SideRef` mut param) into its owned local `RustTy`. */
export function toOwnedTy(ty: RustTy): RustTy {
    switch (ty) {
    case 'StrRef': return 'String';
    case 'OptStrRef': return 'OptString';
    case 'DictRef': return 'Dict';
    case 'OptDictRef': return 'OptDict';
    case 'ListRef': return 'List';
    case 'OptListRef': return 'OptList';
    case 'ValRef': return 'Value';
    case 'MarketRef': return 'Market';
    case 'OptMarketRef': return 'OptMarket';
    case 'CurrencyRef': return 'Currency';
    case 'OptCurrencyRef': return 'OptCurrency';
    case 'ClientHandleRef': return 'ClientHandle';
    default: return ty;
    }
}

export function rustTyToSyntax(ty: RustTy): string {
    switch (ty) {
    case 'String': return 'String';
    case 'OptString': return 'Option<String>';
    case 'StrRef': return '&str';
    case 'OptStrRef': return 'Option<&str>';
    case 'i64': return 'i64';
    case 'OptI64': return 'Option<i64>';
    case 'f64': return 'f64';
    case 'OptF64': return 'Option<f64>';
    case 'bool': return 'bool';
    case 'OptBool': return 'Option<bool>';
    case 'Dict': return 'crate::value::Dict';
    case 'OptDict': return 'Option<crate::value::Dict>';
    case 'DictRef': return '&crate::value::Dict';
    case 'OptDictRef': return 'Option<&crate::value::Dict>';
    case 'IndexMap': return 'indexmap::IndexMap<String, Value>';
    case 'List': return 'crate::value::List';
    case 'OptList': return 'Option<crate::value::List>';
    case 'ListRef': return '&crate::value::List';
    case 'OptListRef': return 'Option<&crate::value::List>';
    case 'VecValue': return 'Vec<Value>';
    case 'VecString': return 'Vec<String>';
    case 'OptVecString': return 'Option<Vec<String>>';
    case 'Bytes': return 'crate::value::Bytes';
    case 'OptBytes': return 'Option<crate::value::Bytes>';
    case 'Market': return 'crate::types::Market';
    case 'OptMarket': return 'Option<crate::types::Market>';
    case 'MarketRef': return '&crate::types::Market';
    case 'OptMarketRef': return 'Option<&crate::types::Market>';
    case 'Currency': return 'crate::types::Currency';
    case 'OptCurrency': return 'Option<crate::types::Currency>';
    case 'CurrencyRef': return '&crate::types::Currency';
    case 'OptCurrencyRef': return 'Option<&crate::types::Currency>';
    case 'ClientHandle': return 'crate::pro::ws_client::ClientHandle';
    case 'ClientHandleRef': return '&crate::pro::ws_client::ClientHandle';
    case 'Cache': return 'crate::pro::cache::Cache';
    case 'OptCache': return 'Option<crate::pro::cache::Cache>';
    case 'Book': return 'crate::pro::order_book::Book';
    case 'OptBook': return 'Option<crate::pro::order_book::Book>';
    case 'Side': return 'crate::pro::order_book::Side';
    case 'SideRef': return '&mut crate::pro::order_book::Side';
    case 'Precise': return 'crate::precise::Precise';
    case 'RestInstance': return '_'; // local type is fixed by the imported constructor
    case 'Flight': return 'crate::pro::ws_client::Flight';
    case 'CaughtError': return 'crate::error::CaughtError';
    case 'ExchangeError': return 'crate::error::ExchangeError';
    case 'TupleValDict': return '(Value, crate::value::Dict)';
    case 'TupleOptStrDict': return '(Option<String>, crate::value::Dict)';
    case 'TupleStrDict': return '(String, crate::value::Dict)';
    case 'TupleOptBoolDict': return '(Option<bool>, crate::value::Dict)';
    case 'TupleOptI64Dict': return '(Option<i64>, crate::value::Dict)';
    case 'TupleDictDict': return '(crate::value::Dict, crate::value::Dict)';
    case 'Void': return '()';
    case 'Value': return 'Value';
    case 'ValRef': return '&Value';
    default:
        return assertNever(ty, 'rustTyToSyntax');
    }
}

const ERROR_CLASS_NAMES = new Set<string>([
    'ExchangeError', 'AuthenticationError', 'PermissionDenied', 'AccountNotEnabled',
    'AccountSuspended', 'ArgumentsRequired', 'BadRequest', 'BadSymbol', 'OperationRejected',
    'NoChange', 'MarginModeAlreadySet', 'MarketClosed', 'ManualInteractionNeeded',
    'RestrictedLocation', 'InsufficientFunds', 'InvalidAddress', 'AddressPending',
    'InvalidOrder', 'OrderNotFound', 'OrderNotCached', 'OrderImmediatelyFillable',
    'OrderNotFillable', 'DuplicateOrderId', 'ContractUnavailable', 'NotSupported',
    'InvalidProxySettings', 'ExchangeClosedByUser', 'OperationFailed', 'NetworkError',
    'DDoSProtection', 'RateLimitExceeded', 'ExchangeNotAvailable', 'OnMaintenance',
    'InvalidNonce', 'ChecksumError', 'RequestTimeout', 'BadResponse', 'NullResponse',
    'CancelPending', 'UnsubscribeError', 'CreateError', 'BaseError', 'Exception',
]);

/**
 * Convert an IRType into an owned local/signature `RustTy`.
 * Never emits `Value` for known primitives, dicts, lists, markets, currencies, caches, or books.
 */
export function irTypeToRustTy(t: IRType, rawTypeName?: string): RustTy {
    if (t.kind === 'promise') {
        return irTypeToRustTy(t.inner, rawTypeName?.replace(/^Promise<(.+)>$/, '$1').trim());
    }
    const raw = (rawTypeName ?? '').trim();
    if (raw === 'Market') return 'OptMarket';
    if (raw === 'Currency') return 'OptCurrency';
    if (raw === 'Client') return 'ClientHandle';
    if (raw === 'OrderBookSide') return 'Side';
    // A REST snapshot is plain data, not a live WS book handle.
    if (raw === 'OrderBook' || raw === 'PredictionOrderBook') return 'Dict';
    if (raw === 'WsOrderBook') return 'OptBook';
    if (raw === 'Int') return 'OptI64';
    if (raw === 'int') return isNullableType(t) ? 'OptI64' : 'i64';
    if (/^\[\s*(?:int|Int)\s*,\s*(?:Dict|object)\s*\]$/.test(raw)) return 'TupleOptI64Dict';
    if (raw === 'Num') return 'OptF64';
    if (raw === 'Str') return 'OptString';
    if (raw === 'Bool') return 'OptBool';
    if (raw === 'NullableDict') return 'OptDict';
    if (raw === 'NullableList') return 'OptList';
    if (raw === 'Strings') return 'OptList';
    if (raw === 'Dict' || raw === 'object') return 'Dict';
    if (raw === 'List') return 'List';

    const nullable = isNullableType(t);
    const u = unwrapNullable(t);
    switch (u.kind) {
    case 'string': return nullable ? 'OptString' : 'String';
    case 'int': return nullable ? 'OptI64' : 'i64';
    case 'float': return nullable ? 'OptF64' : 'f64';
    case 'bool': return nullable ? 'OptBool' : 'bool';
    case 'bytes': return nullable ? 'OptBytes' : 'Bytes';
    case 'void': case 'never': return 'Void';
    case 'null': return 'Value';
    case 'dict': return nullable ? 'OptDict' : 'Dict';
    case 'array': return nullable ? 'OptList' : 'List';
    case 'tuple': {
        if (u.elems.length === 2) {
            const e1 = unwrapNullable(u.elems[1]);
            if (e1.kind === 'dict' && !isNullableType(u.elems[1])) {
                const e0 = u.elems[0];
                if (e0.kind === 'string') return 'TupleStrDict';
                if (e0.kind === 'nullable' && e0.inner.kind === 'string') return 'TupleOptStrDict';
                if (e0.kind === 'bool' || (e0.kind === 'nullable' && e0.inner.kind === 'bool')) return 'TupleOptBoolDict';
                if (e0.kind === 'int' || (e0.kind === 'nullable' && e0.inner.kind === 'int')) return 'TupleOptI64Dict';
                if (e0.kind === 'dict') return 'TupleDictDict';
                return 'TupleValDict';
            }
        }
        return nullable ? 'OptList' : 'List';
    }
    case 'struct': {
        if (u.name === 'MarketInterface' || u.name === 'Market') return nullable ? 'OptMarket' : 'Market';
        if (u.name === 'CurrencyInterface' || u.name === 'Currency') return nullable ? 'OptCurrency' : 'Currency';
        if (u.name === 'FutureInterface') return 'Flight';
        if (u.name === 'default') return 'ClientHandle';
        return nullable ? 'OptDict' : 'Dict';
    }
    case 'class': {
        if (u.name === 'Client') return 'ClientHandle';
        if (u.name === 'Precise') return 'Precise';
        if (u.name === 'OrderBookSide') return 'Side';
        if (u.name.startsWith('ArrayCache')) return 'OptCache';
        if (u.name === 'OrderBook' || u.name === 'WsOrderBook' || u.name === 'IndexedOrderBook' || u.name === 'CountedOrderBook') {
            return 'OptBook';
        }
        if (ERROR_CLASS_NAMES.has(u.name)) return 'ExchangeError';
        return nullable ? 'OptDict' : 'Dict';
    }
    case 'union': {
        const nonNull = u.members.filter((m) => m.kind !== 'null');
        if (nonNull.length === 1) {
            const base = irTypeToRustTy(nonNull[0]);
            return nullable ? makeOptionalTy(base) : base;
        }
        return 'Value';
    }
    case 'any':
        return 'Value';
    case 'nullable':
    case 'promise':
        return 'Value';
    default:
        return assertNever(u, 'irTypeToRustTy');
    }
}

// ---------------------------------------------------------------------------
// Zero-closure, zero-`match Value::` Coercion Engine
// ---------------------------------------------------------------------------

export function coerce(expr: TypedExpr, target: RustTy, ctx?: RustMethodContext): string {
    const { code: c, ty, endpoint } = expr;
    if (endpoint) {
        if (target === `Opt${endpoint.shape}`) return endpoint.code;
        if (target === endpoint.shape) return `(${endpoint.code}).unwrap_or_default()`;
    }
    if (ty === target) {
        return isRefTy(target) ? c : owned(ctx, expr);
    }

    const moving = canMoveExpr(expr, ctx);

    if (target === 'Void') {
        return expr.place ? `{ let _ = &(${c}); }` : `{ let _ = ${c}; }`;
    }

    // ---- Reference coercions ----
    if (target === 'StrRef') return toStrArg(expr);
    if (target === 'OptStrRef') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        return toOptStrArg(expr);
    }
    if (target === 'ValRef') {
        if (ty === 'Value' && c === 'Value::Null') return '&crate::value::NULL';
        if (ty === 'Value') return `&(${c})`;
        if (ty === 'Market' || ty === 'MarketRef' || ty === 'Currency' || ty === 'CurrencyRef') return `&(${c}).raw`;
        if (ty === 'OptMarket') return `(if let Some(__m) = (${c}).as_ref() { &__m.raw } else { &crate::value::NULL })`;
        if (ty === 'OptMarketRef') return `(if let Some(__m) = ${c} { &__m.raw } else { &crate::value::NULL })`;
        if (ty === 'OptCurrency') return `(if let Some(__c) = (${c}).as_ref() { &__c.raw } else { &crate::value::NULL })`;
        if (ty === 'OptCurrencyRef') return `(if let Some(__c) = ${c} { &__c.raw } else { &crate::value::NULL })`;
        return `&(${coerce(expr, 'Value', ctx)})`;
    }
    if (target === 'DictRef') {
        if (ty === 'Dict') return `&(${c})`;
        if (ty === 'OptDict') return `(${c}).as_ref().unwrap_or_else(|| crate::value::empty_dict())`;
        if (ty === 'OptDictRef') return `(${c}).unwrap_or_else(|| crate::value::empty_dict())`;
        if (ty === 'Value') return `(if let Value::Dict(__d) = &(${c}) { __d } else { crate::value::empty_dict() })`;
        if (ty === 'ValRef') return `(if let Value::Dict(__d) = ${c} { __d } else { crate::value::empty_dict() })`;
        return `&(${coerce(expr, 'Dict', ctx)})`;
    }
    if (target === 'OptDictRef') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        if (ty === 'Dict') return `Some(&(${c}))`;
        if (ty === 'DictRef') return `Some(${c})`;
        if (ty === 'OptDict') return `(${c}).as_ref()`;
        if (ty === 'Value' || ty === 'ValRef') return `(${c}).as_dict()`;
        return `(${coerce(expr, 'OptDict', ctx)}).as_ref()`;
    }
    if (target === 'ListRef') {
        if (ty === 'List') return `&(${c})`;
        if (ty === 'OptList') return `(${c}).as_ref().unwrap_or_else(|| crate::value::empty_list())`;
        if (ty === 'OptListRef') return `(${c}).unwrap_or_else(|| crate::value::empty_list())`;
        if (ty === 'Value') return `(if let Value::Arr(__a) = &(${c}) { __a } else { crate::value::empty_list() })`;
        if (ty === 'ValRef') return `(if let Value::Arr(__a) = ${c} { __a } else { crate::value::empty_list() })`;
        return `&(${coerce(expr, 'List', ctx)})`;
    }
    if (target === 'OptListRef') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        if (ty === 'List') return `Some(&(${c}))`;
        if (ty === 'ListRef') return `Some(${c})`;
        if (ty === 'OptList') return `(${c}).as_ref()`;
        if (ty === 'Value' || ty === 'ValRef') return `(${c}).as_list()`;
        return `(${coerce(expr, 'OptList', ctx)}).as_ref()`;
    }
    if (target === 'MarketRef') {
        if (ty === 'Market') return `&(${c})`;
        return `&(${coerce(expr, 'Market', ctx)})`;
    }
    if (target === 'OptMarketRef') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        if (ty === 'MarketRef') return `Some(${c})`;
        if (ty === 'Market') return `Some(&(${c}))`;
        if (ty === 'OptMarket') return `(${c}).as_ref()`;
        return `(${coerce(expr, 'OptMarket', ctx)}).as_ref()`;
    }
    if (target === 'CurrencyRef') {
        if (ty === 'Currency') return `&(${c})`;
        return `&(${coerce(expr, 'Currency', ctx)})`;
    }
    if (target === 'OptCurrencyRef') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        if (ty === 'CurrencyRef') return `Some(${c})`;
        if (ty === 'Currency') return `Some(&(${c}))`;
        if (ty === 'OptCurrency') return `(${c}).as_ref()`;
        return `(${coerce(expr, 'OptCurrency', ctx)}).as_ref()`;
    }
    if (target === 'ClientHandleRef') {
        if (ty === 'ClientHandle') return `&(${c})`;
        return `&(${coerce(expr, 'ClientHandle', ctx)})`;
    }

    // ---- Coerce anything -> Value ----
    if (target === 'Value') {
        switch (ty) {
        case 'Value': return moving ? c : `(${c}).clone()`;
        case 'ValRef': return `(${c}).clone()`;
        case 'Void': return `{ ${c}; Value::Null }`;
        case 'StrRef': case 'OptStrRef':
        case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool':
        case 'OptMarketRef': case 'OptCurrencyRef':
        case 'DictRef': case 'OptDictRef': case 'ListRef':
            return `Value::from(${c})`;
        case 'OptListRef':
            return `(if let Some(__a) = ${c} { Value::from(__a) } else { Value::Null })`;
        case 'String':
            return moving ? `Value::from(${c})` : `Value::from((${c}).as_str())`;
        case 'OptString':
            return moving ? `Value::from(${c})` : `Value::from((${c}).as_deref())`;
        case 'Dict':
            return moving ? `Value::Dict(${c})` : `Value::from(&(${c}))`;
        case 'OptDict':
            return moving
                ? `(if let Some(__d) = ${c} { Value::Dict(__d) } else { Value::Null })`
                : `(if let Some(__d) = (${c}).as_ref() { Value::from(__d) } else { Value::Null })`;
        case 'IndexMap':
            return moving ? `Value::Map(${c})` : `Value::Map((${c}).clone())`;
        case 'List':
            return moving ? `Value::Arr(${c})` : `Value::from(&(${c}))`;
        case 'OptList':
            return moving
                ? `(if let Some(__a) = ${c} { Value::Arr(__a) } else { Value::Null })`
                : `Value::from(&(${c}))`;
        case 'VecValue':
            return moving ? `Value::Array(${c})` : `Value::Array((${c}).clone())`;
        case 'VecString':
            return moving
                ? `Value::Array((${c}).into_iter().map(Value::from).collect())`
                : `{ let __src = &(${c}); let mut __out: Vec<Value> = Vec::with_capacity(__src.len()); for __s in __src.iter() { __out.push(Value::from(__s.as_str())); } Value::Array(__out) }`;
        case 'OptVecString':
            return moving
                ? `Value::from(${c})`
                : `(if let Some(__v) = (${c}).as_ref() { let mut __out: Vec<Value> = Vec::with_capacity(__v.len()); for __s in __v.iter() { __out.push(Value::from(__s.as_str())); } Value::Array(__out) } else { Value::Null })`;
        case 'Bytes':
            return moving ? `Value::from(${c})` : `Value::from(&(${c}))`;
        case 'OptBytes':
            return moving
                ? `Value::from(${c})`
                : `(if let Some(__b) = (${c}).as_ref() { Value::from(__b) } else { Value::Null })`;
        case 'Market': case 'Currency':
            return moving ? `(${c}).raw` : `(${c}).raw.clone()`;
        case 'OptMarket':
            return moving
                ? `(if let Some(__m) = ${c} { __m.raw } else { Value::Null })`
                : `(if let Some(__m) = (${c}).as_ref() { __m.raw.clone() } else { Value::Null })`;
        case 'OptCurrency':
            return moving
                ? `(if let Some(__c) = ${c} { __c.raw } else { Value::Null })`
                : `(if let Some(__c) = (${c}).as_ref() { __c.raw.clone() } else { Value::Null })`;
        case 'MarketRef': case 'CurrencyRef':
            return `(${c}).raw.clone()`;
        case 'Cache': case 'Book':
            return moving ? `Value::from(${c})` : `Value::from(&(${c}))`;
        case 'OptCache': case 'OptBook':
            return moving
                ? `Value::from(${c})`
                : `(if let Some(__x) = (${c}).as_ref() { Value::from(__x) } else { Value::Null })`;
        case 'Side': case 'ExchangeError': case 'TupleDictDict':
            return `Value::from(${owned(ctx, expr)})`;
        case 'CaughtError':
            return `Value::from((${c}).message())`;
        case 'OptBool':
            return `(if let Some(__b) = ${c} { Value::Bool(__b) } else { Value::Null })`;
        case 'ClientHandle': case 'ClientHandleRef':
            return `(${c}).as_value()`;
        case 'SideRef':
            return `Value::from((${c}).clone())`;
        case 'RestInstance':
            throw new Error('Cannot box a concrete REST instance');
        case 'Precise':
            return `Value::from((${c}).to_string())`;
        case 'Flight':
            return moving ? `Value::from(${c})` : `Value::from(&(${c}))`;
        case 'TupleValDict':
            return `{ let (__a, __b) = ${owned(ctx, expr)}; Value::Array(vec![__a, Value::Dict(__b)]) }`;
        case 'TupleStrDict': case 'TupleOptStrDict': case 'TupleOptI64Dict':
            return `{ let (__a, __b) = ${owned(ctx, expr)}; Value::Array(vec![Value::from(__a), Value::Dict(__b)]) }`;
        case 'TupleOptBoolDict':
            return `{ let (__a, __b) = ${owned(ctx, expr)}; Value::Array(vec![if let Some(__v) = __a { Value::Bool(__v) } else { Value::Null }, Value::Dict(__b)]) }`;
        default:
            return assertNever(ty, 'coerce->Value');
        }
    }

    // ---- Coerce -> String ----
    if (target === 'String') {
        switch (ty) {
        case 'StrRef': return `(${c}).to_string()`;
        case 'OptString': return moving ? `(${c}).unwrap_or_default()` : `(${c}).as_deref().unwrap_or("").to_string()`;
        case 'OptStrRef': return `(${c}).unwrap_or("").to_string()`;
        case 'i64': case 'f64': case 'bool': case 'Precise': case 'CaughtError': case 'ExchangeError':
            return `(${c}).to_string()`;
        case 'OptI64': return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
        case 'OptF64': return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
        case 'OptBool': return `(if let Some(__b) = ${c} { __b.to_string() } else { String::new() })`;
        case 'Value':
            return `{ let __v = &(${c}); if let Value::Bool(__b) = __v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
        case 'ValRef':
            return `{ let __v: &Value = ${c}; if let Value::Bool(__b) = __v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value', ctx)}; __v.as_text().as_deref().unwrap_or("").to_string() }`;
        }
    }

    // ---- Coerce -> OptString ----
    if (target === 'OptString') {
        switch (ty) {
        case 'String': return `Some(${owned(ctx, expr)})`;
        case 'StrRef': return `Some((${c}).to_string())`;
        case 'OptStrRef': return `(if let Some(__s) = ${c} { Some(__s.to_string()) } else { None })`;
        case 'i64': case 'f64': case 'bool': case 'Precise': case 'CaughtError': case 'ExchangeError':
            return `Some((${c}).to_string())`;
        case 'OptI64': return `(if let Some(__n) = ${c} { Some(__n.to_string()) } else { None })`;
        case 'OptF64': return `(if let Some(__n) = ${c} { Some(__n.to_string()) } else { None })`;
        case 'OptBool': return `(if let Some(__b) = ${c} { Some(__b.to_string()) } else { None })`;
        case 'Value': case 'ValRef':
            return `(${c}).as_text().map(std::borrow::Cow::into_owned)`;
        default:
            return `(${coerce(expr, 'Value', ctx)}).as_text().map(std::borrow::Cow::into_owned)`;
        }
    }

    // ---- Coerce -> i64 / OptI64 ----
    if (target === 'i64') {
        switch (ty) {
        case 'OptI64': return `(${c}).unwrap_or(0)`;
        case 'f64': return `((${c}) as i64)`;
        case 'OptF64': return `((${c}).unwrap_or(0.0) as i64)`;
        case 'bool': return `(if ${c} { 1i64 } else { 0i64 })`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<i64>().unwrap_or(0)`;
        case 'OptString': return `(if let Some(__s) = (${c}).as_deref() { __s.trim().parse::<i64>().unwrap_or(0) } else { 0 })`;
        case 'OptStrRef': return `(if let Some(__s) = ${c} { __s.trim().parse::<i64>().unwrap_or(0) } else { 0 })`;
        case 'Value':
            return `{ let __v = &(${c}); if let Some(__i) = __v.as_i64() { __i } else { __v.as_f64().unwrap_or(0.0) as i64 } }`;
        case 'ValRef':
            return `{ let __v: &Value = ${c}; if let Some(__i) = __v.as_i64() { __i } else { __v.as_f64().unwrap_or(0.0) as i64 } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value', ctx)}; if let Some(__i) = __v.as_i64() { __i } else { __v.as_f64().unwrap_or(0.0) as i64 } }`;
        }
    }
    if (target === 'OptI64') {
        switch (ty) {
        case 'i64': return `Some(${c})`;
        case 'f64': return `Some((${c}) as i64)`;
        case 'OptF64': return `(if let Some(__f) = ${c} { Some(__f as i64) } else { None })`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<i64>().ok()`;
        case 'OptString': return `(if let Some(__s) = (${c}).as_deref() { __s.trim().parse::<i64>().ok() } else { None })`;
        case 'OptStrRef': return `(if let Some(__s) = ${c} { __s.trim().parse::<i64>().ok() } else { None })`;
        case 'Value':
            return `{ let __v = &(${c}); if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } }`;
        case 'ValRef':
            return `{ let __v: &Value = ${c}; if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value', ctx)}; if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } }`;
        }
    }

    // ---- Coerce -> f64 / OptF64 ----
    if (target === 'f64') {
        switch (ty) {
        case 'OptF64': return `(${c}).unwrap_or(0.0)`;
        case 'i64': return `((${c}) as f64)`;
        case 'OptI64': return `((${c}).unwrap_or(0) as f64)`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<f64>().unwrap_or(0.0)`;
        case 'OptString': return `(if let Some(__s) = (${c}).as_deref() { __s.trim().parse::<f64>().unwrap_or(0.0) } else { 0.0 })`;
        case 'OptStrRef': return `(if let Some(__s) = ${c} { __s.trim().parse::<f64>().unwrap_or(0.0) } else { 0.0 })`;
        case 'Value': case 'ValRef': return `(${c}).as_f64().unwrap_or(0.0)`;
        default: return `(${coerce(expr, 'Value', ctx)}).as_f64().unwrap_or(0.0)`;
        }
    }
    if (target === 'OptF64') {
        switch (ty) {
        case 'f64': return `Some(${c})`;
        case 'i64': return `Some((${c}) as f64)`;
        case 'OptI64': return `(if let Some(__i) = ${c} { Some(__i as f64) } else { None })`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<f64>().ok()`;
        case 'OptString': return `(if let Some(__s) = (${c}).as_deref() { __s.trim().parse::<f64>().ok() } else { None })`;
        case 'OptStrRef': return `(if let Some(__s) = ${c} { __s.trim().parse::<f64>().ok() } else { None })`;
        case 'Value': case 'ValRef': return `(${c}).as_f64()`;
        default: return `(${coerce(expr, 'Value', ctx)}).as_f64()`;
        }
    }

    // ---- Coerce -> bool / OptBool ----
    if (target === 'bool') {
        switch (ty) {
        case 'OptBool': return `(${c}).unwrap_or(false)`;
        case 'Value': case 'ValRef': return `(${c}).as_bool().unwrap_or(false)`;
        default: return `(${coerce(expr, 'Value', ctx)}).as_bool().unwrap_or(false)`;
        }
    }
    if (target === 'OptBool') {
        switch (ty) {
        case 'bool': return `Some(${c})`;
        case 'Value': case 'ValRef': return `(${c}).as_bool()`;
        default: return `(${coerce(expr, 'Value', ctx)}).as_bool()`;
        }
    }

    // Narrow a dynamic payload only at a typed container boundary. The
    // existing EndpointBody implementations move the Arc without copying it.
    // ---- Coerce -> Dict / OptDict / IndexMap ----
    if (target === 'Dict') {
        switch (ty) {
        case 'DictRef': return `std::sync::Arc::clone(${c})`;
        case 'OptDict':
            return moving
                ? `(${c}).unwrap_or_default()`
                : `(if let Some(__d) = (${c}).as_ref() { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() })`;
        case 'OptDictRef':
            return `(if let Some(__d) = ${c} { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() })`;
        case 'IndexMap': return `std::sync::Arc::new(${owned(ctx, expr)})`;
        case 'Value':
            return moving
                ? `<crate::value::Dict as crate::value::EndpointBody>::from_body(${c}).unwrap_or_default()`
                : `(if let Value::Dict(__d) = &(${c}) { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() })`;
        case 'ValRef':
            return `(if let Value::Dict(__d) = ${c} { std::sync::Arc::clone(__d) } else { crate::value::Dict::default() })`;
        default: return `${coerce(expr, 'OptDict', ctx)}.unwrap_or_default()`;
        }
    }
    if (target === 'OptDict') {
        switch (ty) {
        case 'Dict': return `Some(${owned(ctx, expr)})`;
        case 'DictRef': return `Some(std::sync::Arc::clone(${c}))`;
        case 'OptDictRef': return `(if let Some(__d) = ${c} { Some(std::sync::Arc::clone(__d)) } else { None })`;
        case 'IndexMap': return `Some(std::sync::Arc::new(${owned(ctx, expr)}))`;
        case 'Value':
            return moving
                ? `<crate::value::Dict as crate::value::EndpointBody>::from_body(${c})`
                : `(if let Value::Dict(__d) = &(${c}) { Some(std::sync::Arc::clone(__d)) } else { None })`;
        case 'ValRef':
            return `(if let Value::Dict(__d) = ${c} { Some(std::sync::Arc::clone(__d)) } else { None })`;
        default: return `<crate::value::Dict as crate::value::EndpointBody>::from_body(${coerce(expr, 'Value', ctx)})`;
        }
    }
    if (target === 'IndexMap') {
        switch (ty) {
        case 'Dict':
            return moving
                ? `std::sync::Arc::try_unwrap(${c}).unwrap_or_else(|__d| (*__d).clone())`
                : `(*(${c})).clone()`;
        case 'DictRef': return `(**(${c})).clone()`;
        case 'OptDict':
            return moving
                ? `(if let Some(__d) = ${c} { std::sync::Arc::try_unwrap(__d).unwrap_or_else(|__x| (*__x).clone()) } else { indexmap::IndexMap::new() })`
                : `(if let Some(__d) = (${c}).as_ref() { (**__d).clone() } else { indexmap::IndexMap::new() })`;
        case 'OptDictRef':
            return `(if let Some(__d) = ${c} { (**__d).clone() } else { indexmap::IndexMap::new() })`;
        case 'Value':
            return moving
                ? `(if let Value::Dict(__d) = ${c} { std::sync::Arc::try_unwrap(__d).unwrap_or_else(|__x| (*__x).clone()) } else { indexmap::IndexMap::new() })`
                : `(if let Value::Dict(__d) = &(${c}) { (**__d).clone() } else { indexmap::IndexMap::new() })`;
        case 'ValRef':
            return `(if let Value::Dict(__d) = ${c} { (**__d).clone() } else { indexmap::IndexMap::new() })`;
        default: return `(if let Value::Dict(__d) = ${coerce(expr, 'Value', ctx)} { (*__d).clone() } else { indexmap::IndexMap::new() })`;
        }
    }

    // ---- Coerce -> List / OptList / VecValue / VecString / OptVecString ----
    if (target === 'List') {
        switch (ty) {
        case 'ListRef': return `std::sync::Arc::clone(${c})`;
        case 'OptList':
            return moving
                ? `(${c}).unwrap_or_default()`
                : `(if let Some(__a) = (${c}).as_ref() { std::sync::Arc::clone(__a) } else { crate::value::List::default() })`;
        case 'OptListRef':
            return `(if let Some(__a) = ${c} { std::sync::Arc::clone(__a) } else { crate::value::List::default() })`;
        case 'VecValue': return `std::sync::Arc::new(${owned(ctx, expr)})`;
        case 'VecString':
            return moving
                ? `std::sync::Arc::new((${c}).into_iter().map(Value::from).collect::<Vec<Value>>())`
                : `{ let __src = &(${c}); let mut __out: Vec<Value> = Vec::with_capacity(__src.len()); for __s in __src.iter() { __out.push(Value::from(__s.as_str())); } std::sync::Arc::new(__out) }`;
        case 'OptVecString':
            return moving
                ? `std::sync::Arc::new((${c}).unwrap_or_default().into_iter().map(Value::from).collect::<Vec<Value>>())`
                : `{ let mut __out: Vec<Value> = Vec::new(); if let Some(__v) = (${c}).as_ref() { __out.reserve(__v.len()); for __s in __v.iter() { __out.push(Value::from(__s.as_str())); } } std::sync::Arc::new(__out) }`;
        case 'Bytes': return moving ? `(${c}).0` : `std::sync::Arc::clone(&(${c}).0)`;
        case 'OptBytes':
            return moving
                ? `(if let Some(__b) = ${c} { __b.0 } else { crate::value::List::default() })`
                : `(if let Some(__b) = (${c}).as_ref() { std::sync::Arc::clone(&__b.0) } else { crate::value::List::default() })`;
        case 'Value':
            return moving
                ? `<crate::value::List as crate::value::EndpointBody>::from_body(${c}).unwrap_or_default()`
                : `(if let Value::Arr(__a) = &(${c}) { std::sync::Arc::clone(__a) } else { crate::value::List::default() })`;
        case 'ValRef':
            return `(if let Value::Arr(__a) = ${c} { std::sync::Arc::clone(__a) } else { crate::value::List::default() })`;
        default: return `${coerce(expr, 'OptList', ctx)}.unwrap_or_default()`;
        }
    }
    if (target === 'OptList') {
        switch (ty) {
        case 'List': return `Some(${owned(ctx, expr)})`;
        case 'ListRef': return `Some(std::sync::Arc::clone(${c}))`;
        case 'OptListRef': return `(if let Some(__a) = ${c} { Some(std::sync::Arc::clone(__a)) } else { None })`;
        case 'VecValue': return `Some(std::sync::Arc::new(${owned(ctx, expr)}))`;
        case 'VecString':
            return moving
                ? `Some(std::sync::Arc::new((${c}).into_iter().map(Value::from).collect::<Vec<Value>>()))`
                : `{ let __src = &(${c}); let mut __out: Vec<Value> = Vec::with_capacity(__src.len()); for __s in __src.iter() { __out.push(Value::from(__s.as_str())); } Some(std::sync::Arc::new(__out)) }`;
        case 'OptVecString':
            return moving
                ? `(if let Some(__v) = ${c} { Some(std::sync::Arc::new(__v.into_iter().map(Value::from).collect::<Vec<Value>>())) } else { None })`
                : `(if let Some(__v) = (${c}).as_ref() { let mut __out: Vec<Value> = Vec::with_capacity(__v.len()); for __s in __v.iter() { __out.push(Value::from(__s.as_str())); } Some(std::sync::Arc::new(__out)) } else { None })`;
        case 'Bytes': return moving ? `Some((${c}).0)` : `Some(std::sync::Arc::clone(&(${c}).0))`;
        case 'OptBytes':
            return moving
                ? `(if let Some(__b) = ${c} { Some(__b.0) } else { None })`
                : `(if let Some(__b) = (${c}).as_ref() { Some(std::sync::Arc::clone(&__b.0)) } else { None })`;
        case 'Value':
            return moving
                ? `<crate::value::List as crate::value::EndpointBody>::from_body(${c})`
                : `(if let Value::Arr(__a) = &(${c}) { Some(std::sync::Arc::clone(__a)) } else { None })`;
        case 'ValRef':
            return `(if let Value::Arr(__a) = ${c} { Some(std::sync::Arc::clone(__a)) } else { None })`;
        default: return `<crate::value::List as crate::value::EndpointBody>::from_body(${coerce(expr, 'Value', ctx)})`;
        }
    }
    if (target === 'VecValue') {
        switch (ty) {
        case 'List':
            return moving
                ? `std::sync::Arc::try_unwrap(${c}).unwrap_or_else(|__a| (*__a).clone())`
                : `(*(${c})).clone()`;
        case 'ListRef': return `(**(${c})).clone()`;
        case 'OptList':
            return moving
                ? `(if let Some(__a) = ${c} { std::sync::Arc::try_unwrap(__a).unwrap_or_else(|__x| (*__x).clone()) } else { Vec::new() })`
                : `(if let Some(__a) = (${c}).as_ref() { (**__a).clone() } else { Vec::new() })`;
        case 'OptListRef':
            return `(if let Some(__a) = ${c} { (**__a).clone() } else { Vec::new() })`;
        case 'Value':
            return moving
                ? `(if let Value::Arr(__a) = ${c} { std::sync::Arc::try_unwrap(__a).unwrap_or_else(|__x| (*__x).clone()) } else { Vec::new() })`
                : `(if let Value::Arr(__a) = &(${c}) { (**__a).clone() } else { Vec::new() })`;
        case 'ValRef':
            return `(if let Value::Arr(__a) = ${c} { (**__a).clone() } else { Vec::new() })`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value', ctx)} { (*__a).clone() } else { Vec::new() })`;
        }
    }
    if (target === 'VecString') {
        switch (ty) {
        case 'OptVecString': return moving ? `(${c}).unwrap_or_default()` : `(${c}).clone().unwrap_or_default()`;
        case 'List': case 'ListRef': case 'VecValue':
            return `{ let __src = &(${c}); let mut __out: Vec<String> = Vec::with_capacity(__src.len()); for __el in __src.iter() { __out.push(__el.to_string()); } __out }`;
        case 'OptList':
            return `{ let mut __out: Vec<String> = Vec::new(); if let Some(__a) = (${c}).as_ref() { __out.reserve(__a.len()); for __el in __a.iter() { __out.push(__el.to_string()); } } __out }`;
        case 'OptListRef':
            return `{ let mut __out: Vec<String> = Vec::new(); if let Some(__a) = ${c} { __out.reserve(__a.len()); for __el in __a.iter() { __out.push(__el.to_string()); } } __out }`;
        case 'Value': case 'ValRef':
            return `(${c}).to_opt_str_vec().unwrap_or_default()`;
        default:
            return `(${coerce(expr, 'Value', ctx)}).to_opt_str_vec().unwrap_or_default()`;
        }
    }
    if (target === 'OptVecString') {
        switch (ty) {
        case 'VecString': return `Some(${owned(ctx, expr)})`;
        case 'List': case 'ListRef': case 'VecValue':
            return `{ let __src = &(${c}); let mut __out: Vec<String> = Vec::with_capacity(__src.len()); for __el in __src.iter() { __out.push(__el.to_string()); } Some(__out) }`;
        case 'OptList':
            return `(if let Some(__a) = (${c}).as_ref() { let mut __out: Vec<String> = Vec::with_capacity(__a.len()); for __el in __a.iter() { __out.push(__el.to_string()); } Some(__out) } else { None })`;
        case 'OptListRef':
            return `(if let Some(__a) = ${c} { let mut __out: Vec<String> = Vec::with_capacity(__a.len()); for __el in __a.iter() { __out.push(__el.to_string()); } Some(__out) } else { None })`;
        case 'Value': case 'ValRef':
            return `(${c}).to_opt_str_vec()`;
        default:
            return `(${coerce(expr, 'Value', ctx)}).to_opt_str_vec()`;
        }
    }

    // ---- Coerce -> Bytes / OptBytes ----
    if (target === 'Bytes') {
        switch (ty) {
        case 'OptBytes':
            return moving
                ? `(${c}).unwrap_or_default()`
                : `(if let Some(__b) = (${c}).as_ref() { crate::value::Bytes(std::sync::Arc::clone(&__b.0)) } else { crate::value::Bytes::default() })`;
        case 'List': return `crate::value::Bytes(${owned(ctx, expr)})`;
        case 'ListRef': return `crate::value::Bytes(std::sync::Arc::clone(${c}))`;
        case 'VecValue': return `crate::value::Bytes(std::sync::Arc::new(${owned(ctx, expr)}))`;
        case 'Value':
            return moving
                ? `(if let Value::Arr(__a) = ${c} { crate::value::Bytes(__a) } else { crate::value::Bytes::default() })`
                : `(if let Value::Arr(__a) = &(${c}) { crate::value::Bytes(std::sync::Arc::clone(__a)) } else { crate::value::Bytes::default() })`;
        case 'ValRef':
            return `(if let Value::Arr(__a) = ${c} { crate::value::Bytes(std::sync::Arc::clone(__a)) } else { crate::value::Bytes::default() })`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value', ctx)} { crate::value::Bytes(__a) } else { crate::value::Bytes::default() })`;
        }
    }
    if (target === 'OptBytes') {
        switch (ty) {
        case 'Bytes': return `Some(${owned(ctx, expr)})`;
        case 'List': return `Some(crate::value::Bytes(${owned(ctx, expr)}))`;
        case 'ListRef': return `Some(crate::value::Bytes(std::sync::Arc::clone(${c})))`;
        case 'VecValue': return `Some(crate::value::Bytes(std::sync::Arc::new(${owned(ctx, expr)})))`;
        case 'Value':
            return moving
                ? `(if let Value::Arr(__a) = ${c} { Some(crate::value::Bytes(__a)) } else { None })`
                : `(if let Value::Arr(__a) = &(${c}) { Some(crate::value::Bytes(std::sync::Arc::clone(__a))) } else { None })`;
        case 'ValRef':
            return `(if let Value::Arr(__a) = ${c} { Some(crate::value::Bytes(std::sync::Arc::clone(__a))) } else { None })`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value', ctx)} { Some(crate::value::Bytes(__a)) } else { None })`;
        }
    }

    // ---- Coerce -> Market / OptMarket / Currency / OptCurrency ----
    if (target === 'Market') {
        switch (ty) {
        case 'OptMarket': return moving ? `(${c}).unwrap_or_default()` : `(${c}).clone().unwrap_or_default()`;
        case 'MarketRef': return `(${c}).clone()`;
        case 'OptMarketRef': return `(if let Some(__m) = ${c} { __m.clone() } else { crate::types::Market::default() })`;
        default: return `crate::types::Market::from_value(${coerce(expr, 'Value', ctx)})`;
        }
    }
    if (target === 'OptMarket') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        switch (ty) {
        case 'Market': return `Some(${owned(ctx, expr)})`;
        case 'MarketRef': return `Some((${c}).clone())`;
        case 'OptMarketRef': return `(if let Some(__m) = ${c} { Some(__m.clone()) } else { None })`;
        default: return `{ let __v = ${coerce(expr, 'Value', ctx)}; if matches!(&__v, Value::Null) { None } else { Some(crate::types::Market::from_value(__v)) } }`;
        }
    }
    if (target === 'Currency') {
        switch (ty) {
        case 'OptCurrency': return moving ? `(${c}).unwrap_or_default()` : `(${c}).clone().unwrap_or_default()`;
        case 'CurrencyRef': return `(${c}).clone()`;
        case 'OptCurrencyRef': return `(if let Some(__c) = ${c} { __c.clone() } else { crate::types::Currency::default() })`;
        default: return `crate::types::Currency::from_value(${coerce(expr, 'Value', ctx)})`;
        }
    }
    if (target === 'OptCurrency') {
        if (ty === 'Value' && c === 'Value::Null') return 'None';
        switch (ty) {
        case 'Currency': return `Some(${owned(ctx, expr)})`;
        case 'CurrencyRef': return `Some((${c}).clone())`;
        case 'OptCurrencyRef': return `(if let Some(__c) = ${c} { Some(__c.clone()) } else { None })`;
        default: return `{ let __v = ${coerce(expr, 'Value', ctx)}; if matches!(&__v, Value::Null) { None } else { Some(crate::types::Currency::from_value(__v)) } }`;
        }
    }

    // ---- Coerce -> WS Handles (ClientHandle, Cache, Book, Side, Flight) ----
    if (target === 'ClientHandle') {
        if (ty === 'ClientHandleRef') return `(${c}).clone()`;
        if (ty === 'ValRef') return `crate::pro::ws_client::ClientHandle::from_value(${c})`;
        if (ty === 'Value') return `crate::pro::ws_client::ClientHandle::from_value(&(${c}))`;
        return `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(expr, 'Value', ctx)}))`;
    }
    if (target === 'OptCache') {
        if (ty === 'Cache') return `Some(${owned(ctx, expr)})`;
        return `Option::<crate::pro::cache::Cache>::from(${coerce(expr, 'Value', ctx)})`;
    }
    if (target === 'Cache') {
        if (ty === 'OptCache') return `(if let Some(__c) = ${owned(ctx, expr)} { __c } else { crate::pro::cache::ArrayCache::new(Value::Null) })`;
        return `(if let Some(__c) = Option::<crate::pro::cache::Cache>::from(${coerce(expr, 'Value', ctx)}) { __c } else { crate::pro::cache::ArrayCache::new(Value::Null) })`;
    }
    if (target === 'OptBook') {
        if (ty === 'Book') return `Some(${owned(ctx, expr)})`;
        return `Option::<crate::pro::order_book::Book>::from(${coerce(expr, 'Value', ctx)})`;
    }
    if (target === 'Book') {
        if (ty === 'OptBook') return `(if let Some(__b) = ${owned(ctx, expr)} { __b } else { crate::pro::order_book::Book::from_value(Value::Null) })`;
        return `crate::pro::order_book::Book::from_value(${coerce(expr, 'Value', ctx)})`;
    }
    if (target === 'Side') {
        if (ty === 'SideRef') return `(${c}).clone()`;
        return `crate::pro::order_book::Side::of(${coerce(expr, 'Value', ctx)})`;
    }
    if (target === 'Flight') {
        if (ty === 'ValRef') return `crate::pro::ws_client::Flight::from_value(${c})`;
        if (ty === 'Value') return `crate::pro::ws_client::Flight::from_value(&(${c}))`;
        return `crate::pro::ws_client::Flight::from_value(&(${coerce(expr, 'Value', ctx)}))`;
    }
    if (target === 'ExchangeError') {
        if (ty === 'CaughtError') return `(${c}).to_exchange_error()`;
        return `crate::error::ExchangeError::new("ExchangeError", ${coerce(expr, 'String', ctx)})`;
    }

    // ---- Tuple coercions (for methods returning tuple pairs) ----
    if (target === 'TupleOptStrDict') {
        if (ty === 'TupleStrDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (Some(__a), __b) }`;
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (__a.as_text().map(std::borrow::Cow::into_owned), __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_text().map(std::borrow::Cow::into_owned); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleStrDict') {
        if (ty === 'TupleOptStrDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (__a.unwrap_or_default(), __b) }`;
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (__a.as_text().as_deref().unwrap_or("").to_string(), __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_text().as_deref().unwrap_or("").to_string(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleValDict') {
        if (ty === 'TupleStrDict' || ty === 'TupleOptStrDict' || ty === 'TupleOptI64Dict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (Value::from(__a), __b) }`;
        if (ty === 'TupleOptBoolDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (if let Some(__x) = __a { Value::Bool(__x) } else { Value::Null }, __b) }`;
        if (ty === 'TupleDictDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (Value::Dict(__a), __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleOptBoolDict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (__a.as_bool(), __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_bool(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleOptI64Dict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (__a.as_i64(), __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_i64(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleDictDict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${owned(ctx, expr)}; (if let Value::Dict(__d) = __a { __d } else { crate::value::Dict::default() }, __b) }`;
        const kr = toKeyReadArg(expr);
        return `{ let __v = ${kr}; let __a = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(0)) { __d } else { crate::value::Dict::default() }; let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }

    return owned(ctx, expr);
}

/** Format a `TypedExpr` as a borrowed `&str` or displayable fragment inside `format!("{}{}", ...)`. */
export function formatArgExpr(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'String': case 'StrRef': case 'i64': case 'f64': case 'bool':
    case 'Precise': case 'CaughtError': case 'ExchangeError':
        return c;
    case 'OptString':
        return `(${c}).as_deref().unwrap_or("")`;
    case 'OptStrRef':
        return `(${c}).unwrap_or("")`;
    case 'OptI64':
        return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
    case 'OptF64':
        return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
    case 'OptBool':
        return `(if let Some(__b) = ${c} { __b.to_string() } else { String::new() })`;
    case 'Value':
        return `{ let __v = &(${c}); if let Value::Bool(__b) = __v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
    case 'ValRef':
        return `{ let __v: &Value = ${c}; if let Value::Bool(__b) = __v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
    default:
        return `{ let __v = ${coerce(expr, 'Value')}; __v.as_text().as_deref().unwrap_or("").to_string() }`;
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl KeyRead`. NEVER calls `owned()`. */
export function toKeyReadArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return '&crate::value::NULL';
    switch (ty) {
    case 'Dict': case 'OptDict': case 'IndexMap':
    case 'List': case 'OptList': case 'VecValue':
    case 'Market': case 'OptMarket':
    case 'Currency': case 'OptCurrency':
    case 'Value':
        return `&(${c})`;
    case 'MarketRef': case 'OptMarketRef':
    case 'CurrencyRef': case 'OptCurrencyRef':
    case 'DictRef': case 'OptDictRef':
    case 'ListRef': case 'ValRef':
        return c;
    case 'OptListRef':
        return `(if let Some(__a) = ${c} { __a.as_slice() } else { &[][..] })`;
    case 'Bytes':
        return `&(${c}).0`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl ScalarArg`. NEVER calls `owned()`. */
export function toScalarArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return '&crate::value::NULL';
    switch (ty) {
    case 'String': case 'OptString':
    case 'i64': case 'OptI64':
    case 'f64': case 'OptF64':
    case 'Value':
        return `&(${c})`;
    case 'StrRef': case 'OptStrRef': case 'ValRef':
        return c;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl Rows`. NEVER calls `owned()` on borrowable containers. */
export function toRowsArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'List': case 'Value':
        return moving ? c : `&(${c})`;
    case 'OptList': case 'Dict':
    case 'Cache': case 'OptCache':
        return `&(${c})`;
    case 'ListRef': case 'DictRef': case 'ValRef': case 'OptDictRef': case 'OptListRef':
        return c;
    default:
        return coerce(expr, 'Value', ctx);
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl ExtendHead`. */
export function toExtendHeadArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'Dict': case 'OptDict': case 'Value':
        return moving ? c : `&(${c})`;
    case 'IndexMap':
        return moving ? `Value::Map(${c})` : `&(${c})`;
    case 'DictRef': case 'ValRef': case 'OptDictRef':
        return c;
    default:
        return coerce(expr, 'Value', ctx);
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl OmitSource`. */
export function toOmitSourceArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'Dict': case 'OptDict': case 'Value':
        return moving ? c : `&(${c})`;
    case 'IndexMap':
        return moving ? `Value::Map(${c})` : coerce(expr, 'Value', ctx);
    case 'DictRef': case 'ValRef': case 'OptDictRef':
        return c;
    default:
        return coerce(expr, 'Value', ctx);
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl CacheKey` (by reference). */
export function toCacheKeyRef(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return '&crate::value::NULL';
    switch (ty) {
    case 'String': case 'OptString': case 'StrRef': case 'OptStrRef': case 'Value':
        return `&(${c})`;
    case 'ValRef':
        return c;
    default:
        return `&(${coerce(expr, 'Value')})`;
    }
}

/** Convert a `TypedExpr` into an `Option<&str>` expression (safe as a call argument). */
export function toOptStrArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return 'None::<&str>';
    switch (ty) {
    case 'OptStrRef': return c;
    case 'StrRef': return `Some(${c})`;
    case 'String': return `Some((${c}).as_str())`;
    case 'OptString': return `(${c}).as_deref()`;
    case 'Value': case 'ValRef': return `(${c}).as_str()`;
    default: return `(${coerce(expr, 'Value')}).as_str()`;
    }
}

/** Convert a `TypedExpr` into a `&str` expression (safe as a call argument). */
export function toStrArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return '""';
    switch (ty) {
    case 'StrRef': return c;
    case 'OptStrRef': return `(${c}).unwrap_or("")`;
    case 'String': return `(${c}).as_str()`;
    case 'OptString': return `(${c}).as_deref().unwrap_or("")`;
    case 'Value': case 'ValRef': return `(${c}).as_str().unwrap_or("")`;
    default: return `(${coerce(expr, 'Value')}).as_str().unwrap_or("")`;
    }
}

/** Convert a `TypedExpr` into an `impl Into<Value>` expression. */
export function toIntoValueArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'StrRef': case 'OptStrRef':
    case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool':
    case 'OptMarketRef': case 'OptCurrencyRef':
    case 'DictRef': case 'OptDictRef': case 'ListRef':
        return c;
    case 'OptListRef':
        return `(if let Some(__a) = ${c} { Value::from(__a) } else { Value::Null })`;
    case 'Value':
        return moving ? c : `(${c}).clone()`;
    case 'ValRef':
        return `(${c}).clone()`;
    case 'String':
        return moving ? c : `(${c}).as_str()`;
    case 'OptString':
        return moving ? c : `&(${c})`;
    case 'Dict':
        return moving ? c : `&(${c})`;
    case 'OptDict':
        return moving ? `(if let Some(__d) = ${c} { Value::Dict(__d) } else { Value::Null })` : `&(${c})`;
    case 'List':
        return moving ? `Value::Arr(${c})` : `&(${c})`;
    case 'OptList':
        return moving ? `(if let Some(__a) = ${c} { Value::Arr(__a) } else { Value::Null })` : `&(${c})`;
    case 'IndexMap': case 'VecValue':
        return moving ? c : coerce(expr, 'Value', ctx);
    case 'Bytes': case 'Cache': case 'Book': case 'Flight':
        return moving ? c : `&(${c})`;
    case 'OptBytes':
        return moving ? c : `(if let Some(__b) = (${c}).as_ref() { Value::from(__b) } else { Value::Null })`;
    case 'OptCache': case 'OptBook':
        return moving ? `Value::from(${c})` : `(if let Some(__x) = (${c}).as_ref() { Value::from(__x) } else { Value::Null })`;
    case 'Side': case 'ExchangeError':
        return owned(ctx, expr);
    case 'Market': case 'Currency':
        return moving ? `(${c}).raw` : `(${c}).raw.clone()`;
    case 'MarketRef': case 'CurrencyRef':
        return `(${c}).raw.clone()`;
    case 'CaughtError':
        return `Value::from((${c}).message())`;
    default:
        return coerce(expr, 'Value', ctx);
    }
}

/** Convert a `TypedExpr` into an `impl EncodeOperand` expression. */
export function toEncodeOperandArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'Value':
        return `&(${c})`;
    case 'Dict': case 'OptDict': case 'List': case 'OptList':
    case 'OptString': case 'Bytes': case 'Cache': case 'Book': case 'Flight':
        return moving ? toIntoValueArg(expr, ctx) : `&(${c})`;
    case 'ValRef': case 'DictRef': case 'OptDictRef': case 'ListRef':
    case 'StrRef': case 'OptStrRef':
        return c;
    case 'String':
        return moving ? c : `(${c}).as_str()`;
    default:
        return toIntoValueArg(expr, ctx);
    }
}

/** Convert a `TypedExpr` into an `impl PreciseArg` reference (`&...`). */
export function toPreciseArgRef(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    if (ty === 'Value' && c === 'Value::Null') return '&crate::value::NULL';
    switch (ty) {
    case 'String': case 'OptString': case 'Value':
        return `&(${c})`;
    case 'StrRef': case 'ValRef':
        return c;
    case 'OptStrRef':
        return `&(if let Some(__s) = ${c} { Some(__s.to_string()) } else { None })`;
    default:
        return `&(${coerce(expr, 'Value', ctx)})`;
    }
}

/** Convert a `TypedExpr` into an `impl ToErrorMessage` expression. */
export function toErrorMsgArg(expr: TypedExpr, ctx?: RustMethodContext): string {
    const { code: c, ty } = expr;
    const moving = canMoveExpr(expr, ctx);
    switch (ty) {
    case 'StrRef': case 'ValRef':
        return c;
    case 'String': case 'Value':
        return moving ? c : `&(${c})`;
    case 'OptString':
        return `(${c}).as_deref().unwrap_or("")`;
    case 'OptStrRef':
        return `(${c}).unwrap_or("")`;
    default:
        return coerce(expr, 'String', ctx);
    }
}
