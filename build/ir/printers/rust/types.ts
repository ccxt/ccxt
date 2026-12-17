// Algebraic Rust type system and zero-closure coercion engine for the Typed IR printer.

import {
    assertNever,
    isNullableType,
    unwrapNullable,
    type IRType,
} from '../../types.js';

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
// Closed Algebraic RustTy & TypedExpr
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
    | 'IndexMap'
    | 'List'
    | 'OptList'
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
    | 'Value';

export interface TypedExpr {
    code: string;
    ty: RustTy;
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

export function isOptionalTy(ty: RustTy): boolean {
    switch (ty) {
    case 'OptString':
    case 'OptStrRef':
    case 'OptI64':
    case 'OptF64':
    case 'OptBool':
    case 'OptDict':
    case 'OptList':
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
    case 'List': case 'VecValue': return 'OptList';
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
    case 'OptList': return 'List';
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
    case 'IndexMap': return 'indexmap::IndexMap<String, Value>';
    case 'List': return 'crate::value::List';
    case 'OptList': return 'Option<crate::value::List>';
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

export function coerce(expr: TypedExpr, target: RustTy): string {
    const { code: c, ty } = expr;
    if (ty === target) return c;

    if (target === 'Void') {
        return `{ let _ = ${c}; }`;
    }

    // ---- Coerce anything -> Value ----
    if (target === 'Value') {
        switch (ty) {
        case 'Value': return c;
        case 'Void': return `{ ${c}; Value::Null }`;
        case 'String': case 'StrRef': case 'OptString': case 'OptStrRef':
        case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool':
        case 'Dict': case 'Bytes': case 'OptBytes':
        case 'OptMarketRef': case 'OptCurrencyRef':
        case 'Cache': case 'OptCache':
        case 'Book': case 'OptBook':
        case 'Side': case 'ExchangeError':
        case 'OptVecString': case 'TupleDictDict':
            return `Value::from(${c})`;
        case 'MarketRef': case 'CurrencyRef':
            return `(${c}).raw.clone()`;
        case 'CaughtError':
            return `Value::from((${c}).message())`;
        case 'OptBool':
            return `(if let Some(__b) = ${c} { Value::Bool(__b) } else { Value::Null })`;
        case 'OptDict':
            return `(if let Some(__d) = ${c} { Value::Dict(__d) } else { Value::Null })`;
        case 'IndexMap':
            return `Value::Map(${c})`;
        case 'List':
            return `Value::Arr(${c})`;
        case 'OptList':
            return `(if let Some(__a) = ${c} { Value::Arr(__a) } else { Value::Null })`;
        case 'VecValue':
            return `Value::Array(${c})`;
        case 'VecString':
            return `Value::Array((${c}).into_iter().map(Value::from).collect())`;
        case 'Market': case 'Currency':
            return `(${c}).raw`;
        case 'OptMarket':
            return `(if let Some(__m) = ${c} { __m.raw } else { Value::Null })`;
        case 'OptCurrency':
            return `(if let Some(__c) = ${c} { __c.raw } else { Value::Null })`;
        case 'ClientHandle': case 'ClientHandleRef':
            return `(${c}).as_value()`;
        case 'SideRef':
            return `Value::from((${c}).clone())`;
        case 'RestInstance':
            throw new Error('Cannot box a concrete REST instance');
        case 'Precise':
            return `Value::from((${c}).to_string())`;
        case 'Flight':
            return `Value::from(&(${c}))`;
        case 'TupleValDict':
            return `{ let (__a, __b) = ${c}; Value::Array(vec![__a, Value::Dict(__b)]) }`;
        case 'TupleStrDict': case 'TupleOptStrDict': case 'TupleOptI64Dict':
            return `{ let (__a, __b) = ${c}; Value::Array(vec![Value::from(__a), Value::Dict(__b)]) }`;
        case 'TupleOptBoolDict':
            return `{ let (__a, __b) = ${c}; Value::Array(vec![if let Some(__v) = __a { Value::Bool(__v) } else { Value::Null }, Value::Dict(__b)]) }`;
        default:
            return assertNever(ty, 'coerce->Value');
        }
    }

    // ---- Coerce -> String ----
    if (target === 'String') {
        switch (ty) {
        case 'StrRef': return `(${c}).to_string()`;
        case 'OptString': return `(${c}).unwrap_or_default()`;
        case 'OptStrRef': return `(${c}).unwrap_or("").to_string()`;
        case 'i64': case 'f64': case 'bool': case 'Precise': case 'CaughtError': case 'ExchangeError':
            return `(${c}).to_string()`;
        case 'OptI64': return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
        case 'OptF64': return `(if let Some(__n) = ${c} { __n.to_string() } else { String::new() })`;
        case 'OptBool': return `(if let Some(__b) = ${c} { __b.to_string() } else { String::new() })`;
        case 'Value':
            return `{ let __v = ${c}; if let Value::Bool(__b) = &__v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value')}; __v.as_text().as_deref().unwrap_or("").to_string() }`;
        }
    }

    // ---- Coerce -> OptString ----
    if (target === 'OptString') {
        switch (ty) {
        case 'String': return `Some(${c})`;
        case 'StrRef': return `Some((${c}).to_string())`;
        case 'OptStrRef': return `(${c}).map(str::to_owned)`;
        case 'i64': case 'f64': case 'bool': case 'Precise': case 'CaughtError': case 'ExchangeError':
            return `Some((${c}).to_string())`;
        case 'OptI64': return `(if let Some(__n) = ${c} { Some(__n.to_string()) } else { None })`;
        case 'OptF64': return `(if let Some(__n) = ${c} { Some(__n.to_string()) } else { None })`;
        case 'OptBool': return `(if let Some(__b) = ${c} { Some(__b.to_string()) } else { None })`;
        case 'Value':
            return `(${c}).as_text().map(std::borrow::Cow::into_owned)`;
        default:
            return `(${coerce(expr, 'Value')}).as_text().map(std::borrow::Cow::into_owned)`;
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
        case 'OptString': return `(if let Some(__s) = ${c} { __s.trim().parse::<i64>().unwrap_or(0) } else { 0 })`;
        case 'Value':
            return `{ let __v = ${c}; if let Some(__i) = __v.as_i64() { __i } else { __v.as_f64().unwrap_or(0.0) as i64 } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value')}; if let Some(__i) = __v.as_i64() { __i } else { __v.as_f64().unwrap_or(0.0) as i64 } }`;
        }
    }
    if (target === 'OptI64') {
        switch (ty) {
        case 'i64': return `Some(${c})`;
        case 'f64': return `Some((${c}) as i64)`;
        case 'OptF64': return `(if let Some(__f) = ${c} { Some(__f as i64) } else { None })`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<i64>().ok()`;
        case 'OptString': return `(if let Some(__s) = ${c} { __s.trim().parse::<i64>().ok() } else { None })`;
        case 'Value':
            return `{ let __v = ${c}; if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } }`;
        default:
            return `{ let __v = ${coerce(expr, 'Value')}; if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } }`;
        }
    }

    // ---- Coerce -> f64 / OptF64 ----
    if (target === 'f64') {
        switch (ty) {
        case 'OptF64': return `(${c}).unwrap_or(0.0)`;
        case 'i64': return `((${c}) as f64)`;
        case 'OptI64': return `((${c}).unwrap_or(0) as f64)`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<f64>().unwrap_or(0.0)`;
        case 'OptString': return `(if let Some(__s) = ${c} { __s.trim().parse::<f64>().unwrap_or(0.0) } else { 0.0 })`;
        case 'Value': return `(${c}).as_f64().unwrap_or(0.0)`;
        default: return `(${coerce(expr, 'Value')}).as_f64().unwrap_or(0.0)`;
        }
    }
    if (target === 'OptF64') {
        switch (ty) {
        case 'f64': return `Some(${c})`;
        case 'i64': return `Some((${c}) as f64)`;
        case 'OptI64': return `(if let Some(__i) = ${c} { Some(__i as f64) } else { None })`;
        case 'String': case 'StrRef': return `(${c}).trim().parse::<f64>().ok()`;
        case 'OptString': return `(if let Some(__s) = ${c} { __s.trim().parse::<f64>().ok() } else { None })`;
        case 'Value': return `(${c}).as_f64()`;
        default: return `(${coerce(expr, 'Value')}).as_f64()`;
        }
    }

    // ---- Coerce -> bool / OptBool ----
    if (target === 'bool') {
        switch (ty) {
        case 'OptBool': return `(${c}).unwrap_or(false)`;
        case 'Value': return `(${c}).as_bool().unwrap_or(false)`;
        default: return `(${coerce(expr, 'Value')}).as_bool().unwrap_or(false)`;
        }
    }
    if (target === 'OptBool') {
        switch (ty) {
        case 'bool': return `Some(${c})`;
        case 'Value': return `(${c}).as_bool()`;
        default: return `(${coerce(expr, 'Value')}).as_bool()`;
        }
    }

    // Narrow a dynamic payload only at a typed container boundary. The
    // existing EndpointBody implementations move the Arc without copying it.
    // ---- Coerce -> Dict / OptDict / IndexMap ----
    if (target === 'Dict') {
        switch (ty) {
        case 'OptDict': return `(${c}).unwrap_or_default()`;
        case 'IndexMap': return `std::sync::Arc::new(${c})`;
        default: return `${coerce(expr, 'OptDict')}.unwrap_or_default()`;
        }
    }
    if (target === 'OptDict') {
        switch (ty) {
        case 'Dict': return `Some(${c})`;
        case 'IndexMap': return `Some(std::sync::Arc::new(${c}))`;
        default: return `<crate::value::Dict as crate::value::EndpointBody>::from_body(${coerce(expr, 'Value')})`;
        }
    }
    if (target === 'IndexMap') {
        switch (ty) {
        case 'Dict': return `(*(${c})).clone()`;
        case 'OptDict': return `(if let Some(__d) = ${c} { (*__d).clone() } else { indexmap::IndexMap::new() })`;
        default: return `(if let Value::Dict(__d) = ${coerce(expr, 'Value')} { (*__d).clone() } else { indexmap::IndexMap::new() })`;
        }
    }

    // ---- Coerce -> List / OptList / VecValue / VecString / OptVecString ----
    if (target === 'List') {
        switch (ty) {
        case 'OptList': return `(${c}).unwrap_or_default()`;
        case 'VecValue': return `std::sync::Arc::new(${c})`;
        case 'VecString': return `std::sync::Arc::new((${c}).into_iter().map(Value::from).collect::<Vec<Value>>())`;
        case 'OptVecString': return `std::sync::Arc::new((${c}).unwrap_or_default().into_iter().map(Value::from).collect::<Vec<Value>>())`;
        case 'Bytes': return `(${c}).0`;
        case 'OptBytes': return `(if let Some(__b) = ${c} { __b.0 } else { crate::value::List::default() })`;
        default: return `${coerce(expr, 'OptList')}.unwrap_or_default()`;
        }
    }
    if (target === 'OptList') {
        switch (ty) {
        case 'List': return `Some(${c})`;
        case 'VecValue': return `Some(std::sync::Arc::new(${c}))`;
        case 'VecString': return `Some(std::sync::Arc::new((${c}).into_iter().map(Value::from).collect::<Vec<Value>>()))`;
        case 'OptVecString': return `(if let Some(__v) = ${c} { Some(std::sync::Arc::new(__v.into_iter().map(Value::from).collect::<Vec<Value>>())) } else { None })`;
        case 'Bytes': return `Some((${c}).0)`;
        case 'OptBytes': return `(if let Some(__b) = ${c} { Some(__b.0) } else { None })`;
        default: return `<crate::value::List as crate::value::EndpointBody>::from_body(${coerce(expr, 'Value')})`;
        }
    }
    if (target === 'VecValue') {
        switch (ty) {
        case 'List': return `(*(${c})).clone()`;
        case 'OptList': return `(if let Some(__a) = ${c} { (*__a).clone() } else { Vec::new() })`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value')} { (*__a).clone() } else { Vec::new() })`;
        }
    }
    if (target === 'VecString') {
        switch (ty) {
        case 'OptVecString': return `(${c}).unwrap_or_default()`;
        case 'List': return `{ let mut __out: Vec<String> = Vec::new(); for __el in (${c}).iter() { __out.push(__el.to_string()); } __out }`;
        case 'OptList': return `{ let mut __out: Vec<String> = Vec::new(); if let Some(__a) = ${c} { for __el in __a.iter() { __out.push(__el.to_string()); } } __out }`;
        default: return `(${coerce(expr, 'Value')}).to_opt_str_vec().unwrap_or_default()`;
        }
    }
    if (target === 'OptVecString') {
        switch (ty) {
        case 'VecString': return `Some(${c})`;
        case 'List': return `{ let mut __out: Vec<String> = Vec::new(); for __el in (${c}).iter() { __out.push(__el.to_string()); } Some(__out) }`;
        case 'OptList': return `(if let Some(__a) = ${c} { let mut __out: Vec<String> = Vec::new(); for __el in __a.iter() { __out.push(__el.to_string()); } Some(__out) } else { None })`;
        default: return `(${coerce(expr, 'Value')}).to_opt_str_vec()`;
        }
    }

    // ---- Coerce -> Bytes / OptBytes ----
    if (target === 'Bytes') {
        switch (ty) {
        case 'OptBytes': return `(${c}).unwrap_or_default()`;
        case 'List': return `crate::value::Bytes(${c})`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value')} { crate::value::Bytes(__a) } else { crate::value::Bytes::default() })`;
        }
    }
    if (target === 'OptBytes') {
        switch (ty) {
        case 'Bytes': return `Some(${c})`;
        case 'List': return `Some(crate::value::Bytes(${c}))`;
        default: return `(if let Value::Arr(__a) = ${coerce(expr, 'Value')} { Some(crate::value::Bytes(__a)) } else { None })`;
        }
    }

    // ---- Coerce -> Market / OptMarket / Currency / OptCurrency ----
    if (target === 'Market') {
        switch (ty) {
        case 'OptMarket': return `(${c}).unwrap_or_default()`;
        case 'MarketRef': return `(${c}).clone()`;
        case 'OptMarketRef': return `(${c}).cloned().unwrap_or_default()`;
        default: return `crate::types::Market::from_value(${coerce(expr, 'Value')})`;
        }
    }
    if (target === 'OptMarket') {
        switch (ty) {
        case 'Market': return `Some(${c})`;
        case 'MarketRef': return `Some((${c}).clone())`;
        case 'OptMarketRef': return `(${c}).cloned()`;
        default: return `{ let __v = ${coerce(expr, 'Value')}; if matches!(&__v, Value::Null) { None } else { Some(crate::types::Market::from_value(__v)) } }`;
        }
    }
    if (target === 'Currency') {
        switch (ty) {
        case 'OptCurrency': return `(${c}).unwrap_or_default()`;
        case 'CurrencyRef': return `(${c}).clone()`;
        case 'OptCurrencyRef': return `(${c}).cloned().unwrap_or_default()`;
        default: return `crate::types::Currency::from_value(${coerce(expr, 'Value')})`;
        }
    }
    if (target === 'OptCurrency') {
        switch (ty) {
        case 'Currency': return `Some(${c})`;
        case 'CurrencyRef': return `Some((${c}).clone())`;
        case 'OptCurrencyRef': return `(${c}).cloned()`;
        default: return `{ let __v = ${coerce(expr, 'Value')}; if matches!(&__v, Value::Null) { None } else { Some(crate::types::Currency::from_value(__v)) } }`;
        }
    }

    // ---- Coerce -> WS Handles (ClientHandle, Cache, Book, Side, Flight) ----
    if (target === 'ClientHandle') {
        if (ty === 'ClientHandleRef') return `(${c}).clone()`;
        return `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(expr, 'Value')}))`;
    }
    if (target === 'OptCache') {
        if (ty === 'Cache') return `Some(${c})`;
        return `Option::<crate::pro::cache::Cache>::from(${coerce(expr, 'Value')})`;
    }
    if (target === 'Cache') {
        if (ty === 'OptCache') return `(if let Some(__c) = ${c} { __c } else { crate::pro::cache::ArrayCache::new(Value::Null) })`;
        return `(if let Some(__c) = Option::<crate::pro::cache::Cache>::from(${coerce(expr, 'Value')}) { __c } else { crate::pro::cache::ArrayCache::new(Value::Null) })`;
    }
    if (target === 'OptBook') {
        if (ty === 'Book') return `Some(${c})`;
        return `Option::<crate::pro::order_book::Book>::from(${coerce(expr, 'Value')})`;
    }
    if (target === 'Book') {
        if (ty === 'OptBook') return `(if let Some(__b) = ${c} { __b } else { crate::pro::order_book::Book::from_value(Value::Null) })`;
        return `crate::pro::order_book::Book::from_value(${coerce(expr, 'Value')})`;
    }
    if (target === 'Side') {
        if (ty === 'SideRef') return `(${c}).clone()`;
        return `crate::pro::order_book::Side::of(${coerce(expr, 'Value')})`;
    }
    if (target === 'Flight') {
        return `crate::pro::ws_client::Flight::from_value(&(${coerce(expr, 'Value')}))`;
    }
    if (target === 'ExchangeError') {
        if (ty === 'CaughtError') return `(${c}).to_exchange_error()`;
        return `crate::error::ExchangeError::new("ExchangeError", ${coerce(expr, 'String')})`;
    }

    // ---- Tuple coercions (for methods returning tuple pairs) ----
    if (target === 'TupleOptStrDict') {
        if (ty === 'TupleStrDict') return `{ let (__a, __b) = ${c}; (Some(__a), __b) }`;
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${c}; (__a.as_text().map(std::borrow::Cow::into_owned), __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_text().map(std::borrow::Cow::into_owned); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleStrDict') {
        if (ty === 'TupleOptStrDict') return `{ let (__a, __b) = ${c}; (__a.unwrap_or_default(), __b) }`;
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${c}; (__a.as_text().as_deref().unwrap_or("").to_string(), __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_text().as_deref().unwrap_or("").to_string(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleValDict') {
        if (ty === 'TupleStrDict' || ty === 'TupleOptStrDict' || ty === 'TupleOptI64Dict') return `{ let (__a, __b) = ${c}; (Value::from(__a), __b) }`;
        if (ty === 'TupleOptBoolDict') return `{ let (__a, __b) = ${c}; (if let Some(__x) = __a { Value::Bool(__x) } else { Value::Null }, __b) }`;
        if (ty === 'TupleDictDict') return `{ let (__a, __b) = ${c}; (Value::Dict(__a), __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleOptBoolDict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${c}; (__a.as_bool(), __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_bool(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleOptI64Dict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${c}; (__a.as_i64(), __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = crate::value::KeyRead::read(&__v, &Value::Int(0)).as_i64(); let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }
    if (target === 'TupleDictDict') {
        if (ty === 'TupleValDict') return `{ let (__a, __b) = ${c}; (if let Value::Dict(__d) = __a { __d } else { crate::value::Dict::default() }, __b) }`;
        return `{ let __v = ${coerce(expr, 'Value')}; let __a = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(0)) { __d } else { crate::value::Dict::default() }; let __b = if let Value::Dict(__d) = crate::value::KeyRead::read(&__v, &Value::Int(1)) { __d } else { crate::value::Dict::default() }; (__a, __b) }`;
    }

    return c;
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
        return `{ let __v = ${c}; if let Value::Bool(__b) = &__v { __b.to_string() } else { __v.as_text().as_deref().unwrap_or("").to_string() } }`;
    default:
        return `{ let __v = ${coerce(expr, 'Value')}; __v.as_text().as_deref().unwrap_or("").to_string() }`;
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl KeyRead`. */
export function toKeyReadArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'Dict': case 'OptDict': case 'IndexMap':
    case 'List': case 'OptList': case 'VecValue':
    case 'Market': case 'OptMarket':
    case 'Currency': case 'OptCurrency':
    case 'Value':
        return `&(${c})`;
    case 'MarketRef': case 'OptMarketRef':
    case 'CurrencyRef': case 'OptCurrencyRef':
        return c;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl ScalarArg`. */
export function toScalarArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'String': case 'OptString':
    case 'i64': case 'OptI64':
    case 'f64': case 'OptF64':
    case 'Value':
        return `&(${c})`;
    case 'StrRef': case 'OptStrRef':
        return c;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl Rows`. */
export function toRowsArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'List': case 'OptList': case 'Dict':
    case 'Cache': case 'OptCache': case 'Value':
        return `&(${c})`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl ExtendHead`. */
export function toExtendHeadArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'Dict': case 'OptDict': case 'IndexMap': case 'Value':
        return `&(${c})`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl OmitSource`. */
export function toOmitSourceArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'Dict': case 'OptDict': case 'Value':
        return `&(${c})`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an expression accepted by `impl CacheKey` (by reference). */
export function toCacheKeyRef(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'String': case 'OptString': case 'StrRef': case 'OptStrRef': case 'Value':
        return `&(${c})`;
    default:
        return `&(${coerce(expr, 'Value')})`;
    }
}

/** Convert a `TypedExpr` into an `Option<&str>` expression (safe as a call argument). */
export function toOptStrArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'OptStrRef': return c;
    case 'StrRef': return `Some(${c})`;
    case 'String': return `Some((${c}).as_str())`;
    case 'OptString': return `(${c}).as_deref()`;
    case 'Value': return `(${c}).as_str()`;
    default: return `(${coerce(expr, 'Value')}).as_str()`;
    }
}

/** Convert a `TypedExpr` into a `&str` expression (safe as a call argument). */
export function toStrArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'StrRef': return c;
    case 'OptStrRef': return `(${c}).unwrap_or("")`;
    case 'String': return `(${c}).as_str()`;
    case 'OptString': return `(${c}).as_deref().unwrap_or("")`;
    case 'Value': return `(${c}).as_str().unwrap_or("")`;
    default: return `(${coerce(expr, 'Value')}).as_str().unwrap_or("")`;
    }
}

/** Convert a `TypedExpr` into an `impl Into<Value>` expression. */
export function toIntoValueArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'Value': case 'String': case 'StrRef': case 'OptString': case 'OptStrRef':
    case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool':
    case 'Dict': case 'IndexMap': case 'VecValue': case 'Bytes': case 'OptBytes':
    case 'Cache': case 'OptCache': case 'Book': case 'OptBook':
    case 'Side': case 'ExchangeError':
    case 'OptMarketRef': case 'OptCurrencyRef':
        return c;
    case 'MarketRef': case 'CurrencyRef':
        return `(${c}).raw.clone()`;
    case 'CaughtError':
        return `Value::from((${c}).message())`;
    case 'OptDict': case 'OptList': case 'List':
        return `&(${c})`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an `impl EncodeOperand` expression. */
export function toEncodeOperandArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'Value': case 'Dict': case 'OptDict': case 'List': case 'OptList':
        return `&(${c})`;
    default:
        return coerce(expr, 'Value');
    }
}

/** Convert a `TypedExpr` into an `impl PreciseArg` reference (`&...`). */
export function toPreciseArgRef(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'String': case 'OptString': case 'Value':
        return `&(${c})`;
    case 'StrRef':
        return c;
    case 'OptStrRef':
        return `&(${c}).map(str::to_owned)`;
    default:
        return `&(${coerce(expr, 'Value')})`;
    }
}

/** Convert a `TypedExpr` into an `impl ToErrorMessage` expression. */
export function toErrorMsgArg(expr: TypedExpr): string {
    const { code: c, ty } = expr;
    switch (ty) {
    case 'String': case 'StrRef': case 'Value':
        return c;
    default:
        return coerce(expr, 'String');
    }
}
