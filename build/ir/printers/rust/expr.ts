// Exhaustive-switch TypedExpr expression printer for the Rust Typed IR printer.
// Zero `match ... { Value::` blocks and zero inline closures.

import {
    assertNever,
    unwrapNullable,
    type IRExpr,
    type IRMethod,
} from '../../types.js';
import { someIRNode } from '../../walk.js';
import {
    BASE_CALL_SPECS,
    BASE_MUT_SELF_METHODS,
    SUPER_CALL_SPECS,
    CURRENCY_FIELDS,
    DERIVED_EXCHANGE_SLOTS,
    ERROR_CONSTRUCTORS,
    EXCHANGE_FIELDS,
    MARKET_FIELDS,
    TYPED_UNIFIED_METHODS,
    buildTypedParamSpec,
    deriveNonUnifiedSig,
    type BaseArgKind,
    type BaseCallSpec,
} from './contracts.js';
import { exchangeField, freshTmp, lookupVarTy, type RustMethodContext } from './context.js';
import {
    coerce,
    escapeRustString,
    formatArgExpr,
    isCopyTy,
    isOptionalTy,
    rustIdent,
    rustMethodIdent,
    toCacheKeyRef,
    toEncodeOperandArg,
    toErrorMsgArg,
    toExtendHeadArg,
    toIntoValueArg,
    toKeyReadArg,
    toOmitSourceArg,
    toOptStrArg,
    toPreciseArgRef,
    toRowsArg,
    toScalarArg,
    toStrArg,
    typed,
    unwrapOptionalTy,
    type RustTy,
    type TypedExpr,
} from './types.js';

// ---------------------------------------------------------------------------
// Helpers for zero-closure boolean, equality, and comparison emission
// ---------------------------------------------------------------------------

export function truthyExpr(e: TypedExpr): string {
    const { code: c, ty } = e;
    switch (ty) {
    case 'bool': return c;
    case 'OptBool': return `((${c}) == Some(true))`;
    case 'String': return `!(${c}).is_empty()`;
    case 'StrRef': return `!(${c}).is_empty()`;
    case 'OptString': return `(${c}).as_deref().unwrap_or("") != ""`;
    case 'OptStrRef': return `(${c}).unwrap_or("") != ""`;
    case 'i64': return `((${c}) != 0)`;
    case 'OptI64': return `matches!(${c}, Some(__n) if __n != 0)`;
    case 'f64': return `({ let __f = ${c}; __f != 0.0 && !__f.is_nan() })`;
    case 'OptF64': return `matches!(${c}, Some(__f) if __f != 0.0 && !__f.is_nan())`;
    case 'OptDict': case 'OptList': case 'OptVecString': case 'OptBytes':
    case 'OptMarket': case 'OptMarketRef': case 'OptCurrency': case 'OptCurrencyRef':
    case 'OptCache': case 'OptBook':
        return `(${c}).is_some()`;
    case 'Dict': case 'IndexMap': case 'List': case 'VecValue': case 'VecString':
    case 'Bytes': case 'Market': case 'MarketRef': case 'Currency': case 'CurrencyRef':
    case 'ClientHandle': case 'ClientHandleRef': case 'Cache': case 'Book':
    case 'Side': case 'SideRef': case 'Precise': case 'RestInstance': case 'Flight':
    case 'CaughtError': case 'ExchangeError':
    case 'TupleValDict': case 'TupleOptStrDict': case 'TupleStrDict':
    case 'TupleOptBoolDict': case 'TupleOptI64Dict': case 'TupleDictDict':
        return `{ let _ = ${c}; true }`;
    case 'Void':
        return `{ ${c}; false }`;
    case 'Value':
        return `{ let __v = &(${c}); !matches!(__v, Value::Null | Value::Bool(false) | Value::Int(0)) && __v.as_str() != Some("") && !matches!(__v, Value::Float(__f) if *__f == 0.0 || __f.is_nan()) }`;
    default:
        return assertNever(ty, 'truthyExpr');
    }
}

export function isNullLit(e: IRExpr): boolean {
    if (e.kind === 'paren') return isNullLit(e.expr);
    if (e.kind === 'nullLit') return true;
    if (e.kind === 'varRef' && (e.name === 'undefined' || e.name === 'null')) return true;
    return false;
}

export function isNullCheckExpr(e: TypedExpr, negated: boolean): string {
    const { code: c, ty } = e;
    const bang = negated ? '!' : '';
    if (isOptionalTy(ty)) {
        return negated ? `(${c}).is_some()` : `(${c}).is_none()`;
    }
    if (ty === 'Value') {
        return `${bang}matches!(&(${c}), Value::Null)`;
    }
    // Non-optional concrete Rust types are never null.
    return `{ let _ = ${c}; ${negated ? 'true' : 'false'} }`;
}

function typedEqExpr(l: TypedExpr, r: TypedExpr, negated: boolean): string {
    const op = negated ? '!=' : '==';
    // Same concrete types
    if (l.ty === r.ty) {
        switch (l.ty) {
        case 'String': case 'StrRef': case 'OptString': case 'OptStrRef':
        case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool': case 'OptBool':
            return `((${l.code}) ${op} (${r.code}))`;
        default:
            break;
        }
    }
    // String / &str / Option<String> combinations
    if ((l.ty === 'String' || l.ty === 'StrRef') && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${toStrArg(l)}) ${op} (${toStrArg(r)}))`;
    }
    if ((l.ty === 'OptString' || l.ty === 'OptStrRef') && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${toOptStrArg(l)}) ${op} Some(${toStrArg(r)}))`;
    }
    if ((l.ty === 'String' || l.ty === 'StrRef') && (r.ty === 'OptString' || r.ty === 'OptStrRef')) {
        return `(Some(${toStrArg(l)}) ${op} (${toOptStrArg(r)}))`;
    }
    if ((l.ty === 'OptString' || l.ty === 'OptStrRef') && (r.ty === 'OptString' || r.ty === 'OptStrRef')) {
        return `((${toOptStrArg(l)}) ${op} (${toOptStrArg(r)}))`;
    }
    // Value compared with String / &str
    if (l.ty === 'Value' && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${l.code}).as_str() ${op} Some(${toStrArg(r)}))`;
    }
    if ((l.ty === 'String' || l.ty === 'StrRef') && r.ty === 'Value') {
        return `(Some(${toStrArg(l)}) ${op} (${r.code}).as_str())`;
    }
    if (l.ty === 'Value' && (r.ty === 'OptString' || r.ty === 'OptStrRef')) {
        return `((${l.code}).as_str() ${op} (${toOptStrArg(r)}))`;
    }
    if ((l.ty === 'OptString' || l.ty === 'OptStrRef') && r.ty === 'Value') {
        return `((${toOptStrArg(l)}) ${op} (${r.code}).as_str())`;
    }
    // Value compared with bool
    if (l.ty === 'Value' && r.ty === 'bool') {
        return `((${l.code}).as_bool() ${op} Some(${r.code}))`;
    }
    if (l.ty === 'bool' && r.ty === 'Value') {
        return `(Some(${l.code}) ${op} (${r.code}).as_bool())`;
    }
    // OptBool compared with bool
    if (l.ty === 'OptBool' && r.ty === 'bool') {
        return `((${l.code}) ${op} Some(${r.code}))`;
    }
    if (l.ty === 'bool' && r.ty === 'OptBool') {
        return `(Some(${l.code}) ${op} (${r.code}))`;
    }
    // Numeric combinations: i64 / OptI64 / f64 / OptF64
    if (l.ty === 'OptI64' && r.ty === 'i64') return `((${l.code}) ${op} Some(${r.code}))`;
    if (l.ty === 'i64' && r.ty === 'OptI64') return `(Some(${l.code}) ${op} (${r.code}))`;
    if (l.ty === 'OptF64' && r.ty === 'f64') return `((${l.code}) ${op} Some(${r.code}))`;
    if (l.ty === 'f64' && r.ty === 'OptF64') return `(Some(${l.code}) ${op} (${r.code}))`;
    if ((l.ty === 'i64' || l.ty === 'f64') && (r.ty === 'i64' || r.ty === 'f64')) {
        return `(((${l.code}) as f64) ${op} ((${r.code}) as f64))`;
    }
    if ((l.ty === 'OptI64' || l.ty === 'OptF64') && (r.ty === 'i64' || r.ty === 'f64')) {
        return `(if let Some(__a) = ${l.code} { (__a as f64) ${op} ((${r.code}) as f64) } else { ${negated ? 'true' : 'false'} })`;
    }
    if ((l.ty === 'i64' || l.ty === 'f64') && (r.ty === 'OptI64' || r.ty === 'OptF64')) {
        return `(if let Some(__b) = ${r.code} { ((${l.code}) as f64) ${op} (__b as f64) } else { ${negated ? 'true' : 'false'} })`;
    }
    if (l.ty === 'Value' && (r.ty === 'i64' || r.ty === 'f64')) {
        return `((${l.code}).as_f64() ${op} Some((${r.code}) as f64))`;
    }
    if ((l.ty === 'i64' || l.ty === 'f64') && r.ty === 'Value') {
        return `(Some((${l.code}) as f64) ${op} (${r.code}).as_f64())`;
    }
    // Fallback: Value comparison (uses PartialEq on Value, with int/float cross-equality)
    const lv = coerce(l, 'Value');
    const rv = coerce(r, 'Value');
    const eq = `{ let (__l, __r) = (${lv}, ${rv}); if let (Some(__a), Some(__b)) = (__l.as_f64(), __r.as_f64()) { __a == __b } else { __l == __r } }`;
    return negated ? `!(${eq})` : eq;
}

function typedOrderExpr(op: 'lt' | 'lte' | 'gt' | 'gte', l: TypedExpr, r: TypedExpr): string {
    const rustOp = op === 'lt' ? '<' : op === 'lte' ? '<=' : op === 'gt' ? '>' : '>=';
    if (l.ty === 'i64' && r.ty === 'i64') return `((${l.code}) ${rustOp} (${r.code}))`;
    if (l.ty === 'f64' && r.ty === 'f64') return `((${l.code}) ${rustOp} (${r.code}))`;
    if ((l.ty === 'i64' || l.ty === 'f64') && (r.ty === 'i64' || r.ty === 'f64')) {
        return `(((${l.code}) as f64) ${rustOp} ((${r.code}) as f64))`;
    }
    if ((l.ty === 'OptI64' || l.ty === 'i64') && (r.ty === 'OptI64' || r.ty === 'i64')) {
        const la = l.ty === 'OptI64' ? l.code : `Some(${l.code})`;
        const ra = r.ty === 'OptI64' ? r.code : `Some(${r.code})`;
        return `matches!((${la}, ${ra}), (Some(__a), Some(__b)) if __a ${rustOp} __b)`;
    }
    if ((l.ty === 'OptF64' || l.ty === 'f64' || l.ty === 'OptI64' || l.ty === 'i64') && (r.ty === 'OptF64' || r.ty === 'f64' || r.ty === 'OptI64' || r.ty === 'i64')) {
        const la = coerce(l, 'OptF64');
        const ra = coerce(r, 'OptF64');
        return `matches!((${la}, ${ra}), (Some(__a), Some(__b)) if __a ${rustOp} __b)`;
    }
    if ((l.ty === 'String' || l.ty === 'StrRef') && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${toStrArg(l)}) ${rustOp} (${toStrArg(r)}))`;
    }
    if ((l.ty === 'OptString' || l.ty === 'OptStrRef' || l.ty === 'String' || l.ty === 'StrRef') && (r.ty === 'OptString' || r.ty === 'OptStrRef' || r.ty === 'String' || r.ty === 'StrRef')) {
        return `matches!((${toOptStrArg(l)}, ${toOptStrArg(r)}), (Some(__a), Some(__b)) if __a ${rustOp} __b)`;
    }
    const lv = coerce(l, 'Value');
    const rv = coerce(r, 'Value');
    return `{ let (__l, __r) = (${lv}, ${rv}); if let (Some(__a), Some(__b)) = (__l.as_str(), __r.as_str()) { __a ${rustOp} __b } else { __l.as_f64().unwrap_or(f64::NAN) ${rustOp} __r.as_f64().unwrap_or(f64::NAN) } }`;
}

// ---------------------------------------------------------------------------
// Boolean expression printer
// ---------------------------------------------------------------------------

export function printBoolExpr(ctx: RustMethodContext, expr: IRExpr): string {
    if (expr.kind === 'paren') return printBoolExpr(ctx, expr.expr);
    if (expr.kind === 'boolLit') return expr.value ? 'true' : 'false';
    if (expr.kind === 'truthy') return truthyExpr(printExpr(ctx, expr.expr));
    if (expr.kind === 'logical') {
        if (expr.op === 'not') {
            return `!(${printBoolExpr(ctx, expr.left)})`;
        }
        const op = expr.op === 'and' ? '&&' : '||';
        return `((${printBoolExpr(ctx, expr.left)}) ${op} (${printBoolExpr(ctx, expr.right!)}))`;
    }
    if (expr.kind === 'compare') {
        return printCompareBool(ctx, expr.op, expr.left, expr.right);
    }
    if (expr.kind === 'typeCheck') {
        return printTypeCheckBool(ctx, expr.check, expr.target, expr.className, expr.negated);
    }
    if (expr.kind === 'dictHasKey') {
        return printDictHasKeyBool(ctx, expr.target, expr.key);
    }
    if (expr.kind === 'strIncludes') {
        const t = printExpr(ctx, expr.target);
        const s = printExpr(ctx, expr.search);
        return `(${toStrArg(t)}).contains(${toStrArg(s)})`;
    }
    if (expr.kind === 'strStartsWith') {
        const t = printExpr(ctx, expr.target);
        const p = printExpr(ctx, expr.prefix);
        return `(${toStrArg(t)}).starts_with(${toStrArg(p)})`;
    }
    if (expr.kind === 'strEndsWith') {
        const t = printExpr(ctx, expr.target);
        const s = printExpr(ctx, expr.suffix);
        return `(${toStrArg(t)}).ends_with(${toStrArg(s)})`;
    }
    if (expr.kind === 'arrIncludes') {
        return printArrIncludesBool(ctx, expr.target, expr.item);
    }
    return truthyExpr(printExpr(ctx, expr));
}

function printCompareBool(ctx: RustMethodContext, op: string, left: IRExpr, right: IRExpr): string {
    if (op === 'eq' || op === 'neq') {
        const neg = op === 'neq';
        if (isNullLit(right)) {
            return isNullCheckExpr(printExpr(ctx, left), neg);
        }
        if (isNullLit(left)) {
            return isNullCheckExpr(printExpr(ctx, right), neg);
        }
        return typedEqExpr(printExpr(ctx, left), printExpr(ctx, right), neg);
    }
    if (op === 'lt' || op === 'lte' || op === 'gt' || op === 'gte') {
        return typedOrderExpr(op, printExpr(ctx, left), printExpr(ctx, right));
    }
    return typedEqExpr(printExpr(ctx, left), printExpr(ctx, right), false);
}

function printTypeCheckBool(ctx: RustMethodContext, check: string, target: IRExpr, className?: string, negated?: boolean): string {
    let cond: string;
    if (check === 'instanceOf' && target.kind === 'varRef' && ctx.catchVar && target.name === ctx.catchVar) {
        cond = `${rustIdent(target.name)}.is_instance_of(${escapeRustString(className ?? 'Error')})`;
    } else {
        const t = printExpr(ctx, target);
        switch (check) {
        case 'isNull':
            return isNullCheckExpr(t, Boolean(negated));
        case 'isArray':
            if (t.ty === 'List' || t.ty === 'VecValue' || t.ty === 'VecString') cond = 'true';
            else if (t.ty === 'OptList' || t.ty === 'OptVecString') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Arr(_))`;
            else cond = `{ let _ = ${t.code}; false }`;
            break;
        case 'isString':
            if (t.ty === 'String' || t.ty === 'StrRef') cond = 'true';
            else if (t.ty === 'OptString' || t.ty === 'OptStrRef') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Str(_))`;
            else cond = `{ let _ = ${t.code}; false }`;
            break;
        case 'isNumber':
            if (t.ty === 'i64' || t.ty === 'f64') cond = 'true';
            else if (t.ty === 'OptI64' || t.ty === 'OptF64') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Int(_) | Value::Float(_))`;
            else cond = `{ let _ = ${t.code}; false }`;
            break;
        case 'isBool':
            if (t.ty === 'bool') cond = 'true';
            else if (t.ty === 'OptBool') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Bool(_))`;
            else cond = `{ let _ = ${t.code}; false }`;
            break;
        case 'isDict':
            if (t.ty === 'Dict' || t.ty === 'IndexMap' || t.ty === 'Market' || t.ty === 'Currency') cond = 'true';
            else if (t.ty === 'OptDict' || t.ty === 'OptMarket' || t.ty === 'OptCurrency') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Dict(_))`;
            else cond = `{ let _ = ${t.code}; false }`;
            break;
        case 'instanceOf':
            cond = `(${toStrArg(t)}).contains(${escapeRustString(`[${className ?? 'Error'}]`)})`;
            break;
        default:
            cond = 'false';
            break;
        }
    }
    return negated ? `!(${cond})` : cond;
}

function printArrIncludesBool(ctx: RustMethodContext, target: IRExpr, item: IRExpr): string {
    const t = printExpr(ctx, target);
    const it = printExpr(ctx, item);
    const itVal = coerce(it, 'Value');
    if (t.ty === 'List' || t.ty === 'VecValue') {
        return `{ let __t = ${t.code}; let __it = ${itVal}; let mut __found = false; for __el in __t.iter() { if *__el == __it { __found = true; break; } } __found }`;
    }
    if (t.ty === 'OptList') {
        return `{ let __t = ${t.code}; let __it = ${itVal}; let mut __found = false; if let Some(__a) = &__t { for __el in __a.iter() { if *__el == __it { __found = true; break; } } } __found }`;
    }
    return `{ let __t = ${coerce(t, 'Value')}; let __it = ${itVal}; let mut __found = false; if let Value::Arr(__a) = &__t { for __el in __a.iter() { if *__el == __it { __found = true; break; } } } __found }`;
}

function printDictHasKeyBool(ctx: RustMethodContext, target: IRExpr, key: IRExpr): string {
    const k = printExpr(ctx, key);
    // `k in this.orderbooks` / `this.trades` / `this.ohlcvs` / `this.markets` / `this.tickers` ...
    if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
        const field = exchangeField(ctx, target.prop);
        if (field) {
            if (field.kind === 'book_map' || field.kind === 'cache_map' || field.kind === 'cache_shelf') {
                return `self.${field.rustField}.has(${toCacheKeyRef(k)})`;
            }
            if (field.kind === 'dict') {
                const dict = ctx.localOptions && target.prop === 'options' ? '__options' : `self.${field.rustField}`;
                return `${dict}.contains_key(${toStrArg(k)})`;
            }
            if (field.kind === 'opt_dict') {
                return `matches!(self.${field.rustField}.as_ref(), Some(__d) if __d.contains_key(${toStrArg(k)}))`;
            }
        }
    }
    // `k in this.ohlcvs[sym]`
    if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[target.target.prop];
        if (field?.kind === 'cache_shelf') {
            const sym = printExpr(ctx, target.key);
            return `self.${field.rustField}.shelf_text(${toCacheKeyRef(sym)}).has(${toCacheKeyRef(k)})`;
        }
    }
    // `k in client.subscriptions` / `k in client.futures`
    if (target.kind === 'propGet' && (target.prop === 'subscriptions' || target.prop === 'futures')) {
        const recv = printExpr(ctx, target.target);
        const hasFn = target.prop === 'subscriptions' ? 'has_subscription' : 'has_future';
        if (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef') {
            return `(${recv.code}).${hasFn}(${toOptStrArg(k)})`;
        }
        return `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')})).${hasFn}(${toOptStrArg(k)})`;
    }
    const t = printExpr(ctx, target);
    const ks = coerce(k, 'String');
    if (t.ty === 'Dict' || t.ty === 'IndexMap') {
        return `(${t.code}).contains_key(${toStrArg(k)})`;
    }
    if (t.ty === 'OptDict') {
        return `matches!((${t.code}).as_ref(), Some(__d) if __d.contains_key(${toStrArg(k)}))`;
    }
    if (t.ty === 'Market' || t.ty === 'MarketRef' || t.ty === 'Currency' || t.ty === 'CurrencyRef') {
        return `matches!((${t.code}).raw.as_map(), Some(__d) if __d.contains_key(${toStrArg(k)}))`;
    }
    if (t.ty === 'OptMarket' || t.ty === 'OptMarketRef' || t.ty === 'OptCurrency' || t.ty === 'OptCurrencyRef') {
        return `(if let Some(__m) = (${t.code}).as_ref() { matches!(__m.raw.as_map(), Some(__d) if __d.contains_key(${toStrArg(k)})) } else { false })`;
    }
    if (t.ty === 'List' || t.ty === 'VecValue') {
        return `{ let __i = ${coerce(k, 'i64')}; __i >= 0 && (__i as usize) < (${t.code}).len() }`;
    }
    return `{ let __t = ${coerce(t, 'Value')}; let __k = ${ks}; if let Value::Dict(__d) = &__t { __d.contains_key(__k.as_str()) } else if let Value::Arr(__a) = &__t { if let Ok(__i) = __k.parse::<usize>() { __i < __a.len() } else { false } } else { false } }`;
}

// ---------------------------------------------------------------------------
// Main Exhaustive-Switch Expression Printer
// ---------------------------------------------------------------------------

export function printExpr(ctx: RustMethodContext, expr: IRExpr): TypedExpr {
    switch (expr.kind) {
    case 'strLit':
        return typed(escapeRustString(expr.value), 'StrRef');
    case 'intLit':
        return typed(`${Math.trunc(expr.value)}i64`, 'i64');
    case 'floatLit': {
        const s = Number.isInteger(expr.value) ? `${expr.value}.0` : `${expr.value}`;
        return typed(`${s}f64`, 'f64');
    }
    case 'boolLit':
        return typed(expr.value ? 'true' : 'false', 'bool');
    case 'nullLit':
        return typed('Value::Null', 'Value');
    case 'arrayLit': {
        if (expr.elements.length === 0) {
            return typed('crate::value::List::default()', 'List');
        }
        const hasSpread = expr.elements.some((el) => el.spread);
        if (!hasSpread) {
            const elems = expr.elements.map((el) => coerce(printExpr(ctx, el.expr), 'Value')).join(', ');
            return typed(`std::sync::Arc::new(vec![${elems}])`, 'List');
        }
        const parts: string[] = ['let mut __arr: Vec<Value> = Vec::new();'];
        for (const el of expr.elements) {
            const e = printExpr(ctx, el.expr);
            if (el.spread) {
                if (e.ty === 'List' || e.ty === 'VecValue') {
                    parts.push(`__arr.extend((${e.code}).iter().cloned());`);
                } else {
                    parts.push(`if let Value::Arr(__sp) = ${coerce(e, 'Value')} { __arr.extend(__sp.iter().cloned()); }`);
                }
            } else {
                parts.push(`__arr.push(${coerce(e, 'Value')});`);
            }
        }
        return typed(`{ ${parts.join(' ')} std::sync::Arc::new(__arr) }`, 'List');
    }
    case 'dictLit':
        return printDictLit(ctx, expr);
    case 'varRef': {
        if (expr.cryptoAlgo) {
            return typed(escapeRustString(expr.cryptoAlgo), 'StrRef');
        }
        if (expr.isErrorClass || ERROR_CONSTRUCTORS[expr.name]) {
            return typed(escapeRustString(expr.name), 'StrRef');
        }
        if (ctx.catchVar && expr.name === ctx.catchVar) {
            return typed(`${rustIdent(expr.name)}.message().to_string()`, 'String');
        }
        if (expr.name === 'DECIMAL_PLACES') return typed('crate::runtime::DECIMAL_PLACES', 'i64');
        if (expr.name === 'SIGNIFICANT_DIGITS') return typed('crate::runtime::SIGNIFICANT_DIGITS', 'i64');
        if (expr.name === 'TICK_SIZE') return typed('crate::runtime::TICK_SIZE', 'i64');
        if (expr.name === 'ROUND') return typed('crate::runtime::ROUND', 'i64');
        if (expr.name === 'TRUNCATE') return typed('crate::runtime::TRUNCATE', 'i64');
        if (expr.name === 'NO_PADDING') return typed('crate::runtime::NO_PADDING', 'i64');
        if (expr.name === 'PAD_WITH_ZERO') return typed('crate::runtime::PAD_WITH_ZERO', 'i64');
        if (expr.name === 'secp256k1' || expr.name === 'sha256' || expr.name === 'sha512' || expr.name === 'sha384' || expr.name === 'sha1' || expr.name === 'md5' || expr.name === 'keccak') {
            return typed(escapeRustString(expr.name), 'StrRef');
        }
        if (expr.name === 'undefined' || expr.name === 'null') return typed('Value::Null', 'Value');
        if (expr.name === 'Infinity') return typed('f64::INFINITY', 'f64');
        if (expr.name === 'NaN') return typed('f64::NAN', 'f64');
        const rn = ctx.base && expr.name === 'str' && ctx.params.has('str') ? 'str_val' : rustIdent(expr.name);
        const ty = lookupVarTy(ctx, expr.name);
        if (ty === 'SideRef' || ty === 'RestInstance') {
            return typed(rn, ty);
        }
        if (isCopyTy(ty)) {
            return typed(rn, ty);
        }
        return typed(`${rn}.clone()`, ty);
    }
    case 'thisRef':
        return typed('Value::Null', 'Value');
    case 'propGet':
        return printPropGet(ctx, expr);
    case 'propSet':
        return printExpr(ctx, expr.value);
    case 'strConcat': {
        const parts: IRExpr[] = [];
        const flatten = (e: IRExpr): void => {
            if (e.kind === 'strConcat') {
                flatten(e.left);
                flatten(e.right);
            } else {
                parts.push(e);
            }
        };
        flatten(expr);
        const fmt = parts.map(() => '{}').join('');
        const args = parts.map((p) => formatArgExpr(printExpr(ctx, p))).join(', ');
        return typed(`format!("${fmt}", ${args})`, 'String');
    }
    case 'numAdd': {
        const l = printExpr(ctx, expr.left);
        const r = printExpr(ctx, expr.right);
        if (l.ty === 'i64' && r.ty === 'i64') {
            return typed(`((${l.code}) + (${r.code}))`, 'i64');
        }
        if ((l.ty === 'i64' || l.ty === 'f64') && (r.ty === 'i64' || r.ty === 'f64')) {
            return typed(`(((${l.code}) as f64) + ((${r.code}) as f64))`, 'f64');
        }
        if (l.ty === 'OptI64' && r.ty === 'i64') {
            return typed(`((${l.code}).unwrap_or(0) + (${r.code}))`, 'i64');
        }
        if (l.ty === 'i64' && r.ty === 'OptI64') {
            return typed(`((${l.code}) + (${r.code}).unwrap_or(0))`, 'i64');
        }
        if (l.ty === 'OptI64' && r.ty === 'OptI64') {
            return typed(`((${l.code}).unwrap_or(0) + (${r.code}).unwrap_or(0))`, 'i64');
        }
        return typed(`((${coerce(l, 'f64')}) + (${coerce(r, 'f64')}))`, 'f64');
    }
    case 'strLen': {
        const t = printExpr(ctx, expr.target);
        return typed(`((${toStrArg(t)}).chars().count() as i64)`, 'i64');
    }
    case 'arrLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'List' || t.ty === 'VecValue' || t.ty === 'VecString') {
            return typed(`((${t.code}).len() as i64)`, 'i64');
        }
        if (t.ty === 'OptList' || t.ty === 'OptVecString') {
            return typed(`(if let Some(__a) = (${t.code}).as_ref() { __a.len() as i64 } else { 0i64 })`, 'i64');
        }
        if (t.ty === 'Cache' || t.ty === 'OptCache') {
            return typed(`(${t.code}).size()`, 'i64');
        }
        if (t.ty === 'Bytes') {
            return typed(`((${t.code}).0.len() as i64)`, 'i64');
        }
        return typed(`((${coerce(t, 'Value')}).len() as i64)`, 'i64');
    }
    case 'dictLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'IndexMap') {
            return typed(`((${t.code}).len() as i64)`, 'i64');
        }
        if (t.ty === 'OptDict') {
            return typed(`(if let Some(__d) = (${t.code}).as_ref() { __d.len() as i64 } else { 0i64 })`, 'i64');
        }
        if (t.ty === 'List' || t.ty === 'VecValue') {
            return typed(`((${t.code}).len() as i64)`, 'i64');
        }
        return typed(`((${coerce(t, 'Value')}).len() as i64)`, 'i64');
    }
    case 'bytesLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Bytes') return typed(`((${t.code}).0.len() as i64)`, 'i64');
        if (t.ty === 'OptBytes') return typed(`(if let Some(__b) = (${t.code}).as_ref() { __b.0.len() as i64 } else { 0i64 })`, 'i64');
        if (t.ty === 'List' || t.ty === 'VecValue') return typed(`((${t.code}).len() as i64)`, 'i64');
        return typed(`((${coerce(t, 'Value')}).len() as i64)`, 'i64');
    }
    case 'strSlice': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const s = coerce(printExpr(ctx, expr.start), 'i64');
        const e = expr.end ? `Some(${coerce(printExpr(ctx, expr.end), 'i64')})` : 'None::<i64>';
        return typed(`{ let __s = ${t}; let __chars: Vec<char> = __s.chars().collect(); let __len = __chars.len() as i64; let __st = ${s}; let __a = (if __st < 0 { (__len + __st).max(0) } else { __st.min(__len) }) as usize; let __b = if let Some(__en) = ${e} { (if __en < 0 { (__len + __en).max(0) } else { __en.min(__len) }) as usize } else { __chars.len() }; if __a < __b { __chars[__a..__b].iter().collect::<String>() } else { String::new() } }`, 'String');
    }
    case 'arrSlice':
    case 'bytesSlice': {
        const t = printExpr(ctx, expr.target);
        const listCode = coerce(t, 'List');
        const s = coerce(printExpr(ctx, expr.start), 'i64');
        const e = expr.end ? `Some(${coerce(printExpr(ctx, expr.end), 'i64')})` : 'None::<i64>';
        const res = `{ let __a = ${listCode}; let __len = __a.len() as i64; let __st = ${s}; let __i = (if __st < 0 { (__len + __st).max(0) } else { __st.min(__len) }) as usize; let __j = if let Some(__en) = ${e} { (if __en < 0 { (__len + __en).max(0) } else { __en.min(__len) }) as usize } else { __a.len() }; std::sync::Arc::new(if __i < __j { __a[__i..__j].to_vec() } else { Vec::new() }) }`;
        return expr.kind === 'bytesSlice' ? typed(`crate::value::Bytes(${res})`, 'Bytes') : typed(res, 'List');
    }
    case 'dictGet':
        return printDictGet(ctx, expr.target, expr.key);
    case 'arrGet':
        return printArrGet(ctx, expr.target, expr.index);
    case 'strGet': {
        const t = printExpr(ctx, expr.target);
        const idx = coerce(printExpr(ctx, expr.index), 'i64');
        return typed(`{ let __s = ${coerce(t, 'String')}; let __i = ${idx}; if __i >= 0 { if let Some(__c) = __s.chars().nth(__i as usize) { Some(__c.to_string()) } else { None } } else { None } }`, 'OptString');
    }
    case 'dictSet':
    case 'arrSet':
        return printExpr(ctx, expr.value);
    case 'strIncludes': {
        const t = printExpr(ctx, expr.target);
        const s = printExpr(ctx, expr.search);
        return typed(`(${toStrArg(t)}).contains(${toStrArg(s)})`, 'bool');
    }
    case 'arrIncludes':
        return typed(printArrIncludesBool(ctx, expr.target, expr.item), 'bool');
    case 'dictHasKey':
        return typed(printDictHasKeyBool(ctx, expr.target, expr.key), 'bool');
    case 'strIndexOf': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const s = coerce(printExpr(ctx, expr.search), 'String');
        return typed(`{ let __t = ${t}; let __s = ${s}; if let Some(__b) = __t.find(__s.as_str()) { __t[..__b].chars().count() as i64 } else { -1i64 } }`, 'i64');
    }
    case 'arrIndexOf': {
        const t = printExpr(ctx, expr.target);
        const it = coerce(printExpr(ctx, expr.item), 'Value');
        const listCode = coerce(t, 'List');
        return typed(`{ let __a = ${listCode}; let __it = ${it}; let mut __idx: i64 = -1; for (__i, __el) in __a.iter().enumerate() { if *__el == __it { __idx = __i as i64; break; } } __idx }`, 'i64');
    }
    case 'strSplit': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const s = coerce(printExpr(ctx, expr.sep), 'String');
        return typed(`{ let __t = ${t}; let __s = ${s}; let mut __parts: Vec<Value> = Vec::new(); if __s.is_empty() { for __c in __t.chars() { __parts.push(Value::from(__c.to_string())); } } else { for __p in __t.split(__s.as_str()) { __parts.push(Value::from(__p.to_string())); } } std::sync::Arc::new(__parts) }`, 'List');
    }
    case 'arrJoin': {
        const t = printExpr(ctx, expr.target);
        const sep = coerce(printExpr(ctx, expr.sep), 'String');
        if (t.ty === 'VecString') {
            return typed(`(${t.code}).join(${sep}.as_str())`, 'String');
        }
        const listCode = coerce(t, 'List');
        return typed(`{ let __a = ${listCode}; let __sep = ${sep}; let mut __parts: Vec<String> = Vec::with_capacity(__a.len()); for __v in __a.iter() { if matches!(__v, Value::Null) { __parts.push(String::new()); } else if let Some(__s) = __v.as_str() { __parts.push(__s.to_string()); } else { __parts.push(__v.to_string()); } } __parts.join(__sep.as_str()) }`, 'String');
    }
    case 'strReplace': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const s = printExpr(ctx, expr.search);
        const r = printExpr(ctx, expr.replacement);
        return typed(`(${t}).replacen(${toStrArg(s)}, ${toStrArg(r)}, 1)`, 'String');
    }
    case 'strReplaceAll': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const s = printExpr(ctx, expr.search);
        const r = printExpr(ctx, expr.replacement);
        return typed(`(${t}).replace(${toStrArg(s)}, ${toStrArg(r)})`, 'String');
    }
    case 'strTrim':
        return typed(`(${toStrArg(printExpr(ctx, expr.target))}).trim().to_string()`, 'String');
    case 'strToLower':
        return typed(`(${toStrArg(printExpr(ctx, expr.target))}).to_lowercase()`, 'String');
    case 'strToUpper':
        return typed(`(${toStrArg(printExpr(ctx, expr.target))}).to_uppercase()`, 'String');
    case 'strStartsWith': {
        const t = printExpr(ctx, expr.target);
        const p = printExpr(ctx, expr.prefix);
        return typed(`(${toStrArg(t)}).starts_with(${toStrArg(p)})`, 'bool');
    }
    case 'strEndsWith': {
        const t = printExpr(ctx, expr.target);
        const s = printExpr(ctx, expr.suffix);
        return typed(`(${toStrArg(t)}).ends_with(${toStrArg(s)})`, 'bool');
    }
    case 'strPadStart': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const n = coerce(printExpr(ctx, expr.length), 'i64');
        const p = coerce(printExpr(ctx, expr.padChar), 'String');
        return typed(`{ let __s = ${t}; let __n = (${n}).max(0) as usize; let __p = ${p}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { __s } else { let __need = __n - __len; let mut __out: String = __p.chars().cycle().take(__need).collect(); __out.push_str(&__s); __out } }`, 'String');
    }
    case 'strPadEnd': {
        const t = coerce(printExpr(ctx, expr.target), 'String');
        const n = coerce(printExpr(ctx, expr.length), 'i64');
        const p = coerce(printExpr(ctx, expr.padChar), 'String');
        return typed(`{ let __s = ${t}; let __n = (${n}).max(0) as usize; let __p = ${p}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { __s } else { let __need = __n - __len; let mut __out = __s; for __ch in __p.chars().cycle().take(__need) { __out.push(__ch); } __out } }`, 'String');
    }
    case 'toString': {
        const t = printExpr(ctx, expr.target);
        if (expr.radix) {
            const n = coerce(t, 'i64');
            const rad = coerce(printExpr(ctx, expr.radix), 'i64');
            return typed(`{ let __n = ${n}; let __r = ${rad}; if __r == 16 { format!("{:x}", __n) } else if __r == 2 { format!("{:b}", __n) } else if __r == 8 { format!("{:o}", __n) } else { __n.to_string() } }`, 'String');
        }
        return typed(coerce(t, 'String'), 'String');
    }
    case 'arrPush':
    case 'arrPop':
    case 'arrShift':
    case 'arrReverse':
        return typed('Value::Null', 'Value');
    case 'arrConcat': {
        const a = coerce(printExpr(ctx, expr.target), 'List');
        const b = coerce(printExpr(ctx, expr.other), 'List');
        return typed(`{ let mut __out = (*(${a})).clone(); __out.extend((${b}).iter().cloned()); std::sync::Arc::new(__out) }`, 'List');
    }
    case 'dictKeys': {
        if (expr.target.kind === 'propGet' && (expr.target.prop === 'subscriptions' || expr.target.prop === 'futures')) {
            const recv = printExpr(ctx, expr.target.target);
            const fnName = expr.target.prop === 'subscriptions' ? 'subscription_keys' : 'future_keys';
            const handle = (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef')
                ? `(${recv.code})`
                : `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')}))`;
            return typed(`std::sync::Arc::new(${handle}.${fnName}())`, 'List');
        }
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'IndexMap') {
            return typed(`{ let __d = ${t.code}; let mut __ks: Vec<Value> = Vec::with_capacity(__d.len()); for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } std::sync::Arc::new(__ks) }`, 'List');
        }
        if (t.ty === 'OptDict') {
            return typed(`{ let mut __ks: Vec<Value> = Vec::new(); if let Some(__d) = (${t.code}).as_ref() { for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } } std::sync::Arc::new(__ks) }`, 'List');
        }
        return typed(`{ let __t = ${coerce(t, 'Value')}; let mut __ks: Vec<Value> = Vec::new(); if let Value::Dict(__d) = &__t { for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } } else if let Value::Arr(__a) = &__t { for __i in 0..__a.len() { __ks.push(Value::from(__i.to_string())); } } std::sync::Arc::new(__ks) }`, 'List');
    }
    case 'dictValues': {
        if (expr.target.kind === 'propGet' && expr.target.prop === 'subscriptions') {
            const recv = printExpr(ctx, expr.target.target);
            const handle = (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef')
                ? `(${recv.code})`
                : `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')}))`;
            return typed(`std::sync::Arc::new(${handle}.subscription_values())`, 'List');
        }
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'IndexMap') {
            return typed(`{ let __d = ${t.code}; let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } std::sync::Arc::new(__vs) }`, 'List');
        }
        if (t.ty === 'OptDict') {
            return typed(`{ let mut __vs: Vec<Value> = Vec::new(); if let Some(__d) = (${t.code}).as_ref() { for __v in __d.values() { __vs.push(__v.clone()); } } std::sync::Arc::new(__vs) }`, 'List');
        }
        return typed(`{ let __t = ${coerce(t, 'Value')}; if let Value::Dict(__d) = &__t { let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } std::sync::Arc::new(__vs) } else if let Value::Arr(__a) = __t { __a } else { crate::value::List::default() } }`, 'List');
    }
    case 'dictDelete':
        return typed('true', 'bool');
    case 'jsonParse': {
        const s = printExpr(ctx, expr.arg);
        return typed(`crate::serde_json::from_str::<crate::serde_json::Value>(${toStrArg(s)}).map(Value::from).unwrap_or(Value::Null)`, 'Value');
    }
    case 'jsonStringify': {
        const a = coerce(printExpr(ctx, expr.arg), 'Value');
        return typed(`crate::runtime::json_stringify(&(${a}))`, 'Value');
    }
    case 'promiseAll':
        return printPromiseAll(ctx, expr.arg);
    case 'mathUnary':
        return printMathUnary(ctx, expr.op, expr.arg);
    case 'mathBinary':
        return printMathBinary(ctx, expr.op, expr.left, expr.right);
    case 'parseInt': {
        const s = coerce(printExpr(ctx, expr.arg), 'String');
        if (expr.radix) {
            const rad = coerce(printExpr(ctx, expr.radix), 'i64');
            return typed(`{ let __s = ${s}; let __r = (${rad}) as u32; i64::from_str_radix(__s.trim().trim_start_matches("0x").trim_start_matches("0X"), __r).ok() }`, 'OptI64');
        }
        return typed(`{ let __s = ${s}; let __t = __s.trim(); if let Ok(__i) = __t.parse::<i64>() { Some(__i) } else if let Ok(__f) = __t.parse::<f64>() { Some(__f as i64) } else { None } }`, 'OptI64');
    }
    case 'parseFloat': {
        const s = coerce(printExpr(ctx, expr.arg), 'String');
        return typed(`(${s}).trim().parse::<f64>().ok()`, 'OptF64');
    }
    case 'dateNow':
        return typed(`if let Ok(__d) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) { __d.as_millis() as i64 } else { 0i64 }`, 'i64');
    case 'numberIsInteger': {
        const a = printExpr(ctx, expr.arg);
        if (a.ty === 'i64') return typed('true', 'bool');
        if (a.ty === 'OptI64') return typed(`(${a.code}).is_some()`, 'bool');
        if (a.ty === 'f64') return typed(`{ let __f = ${a.code}; __f.is_finite() && __f.fract() == 0.0 }`, 'bool');
        if (a.ty === 'OptF64') return typed(`matches!(${a.code}, Some(__f) if __f.is_finite() && __f.fract() == 0.0)`, 'bool');
        return typed(`matches!(&(${coerce(a, 'Value')}), Value::Int(_)) || matches!(&(${coerce(a, 'Value')}), Value::Float(__f) if __f.is_finite() && __f.fract() == 0.0)`, 'bool');
    }
    case 'typeCheck':
        return typed(printTypeCheckBool(ctx, expr.check, expr.target, expr.className, expr.negated), 'bool');
    case 'compare':
        return typed(printCompareBool(ctx, expr.op, expr.left, expr.right), 'bool');
    case 'arith':
        return printArithExpr(ctx, expr.op, expr.left, expr.right);
    case 'update': {
        if (expr.operand.kind === 'varRef') {
            const rn = rustIdent(expr.operand.name);
            const ty = lookupVarTy(ctx, expr.operand.name);
            const delta = expr.op === 'inc' ? '1' : '-1';
            if (ty === 'i64') {
                return expr.prefix
                    ? typed(`{ ${rn} += ${delta}i64; ${rn} }`, 'i64')
                    : typed(`{ let __old = ${rn}; ${rn} += ${delta}i64; __old }`, 'i64');
            }
            if (ty === 'f64') {
                return expr.prefix
                    ? typed(`{ ${rn} += ${delta}.0f64; ${rn} }`, 'f64')
                    : typed(`{ let __old = ${rn}; ${rn} += ${delta}.0f64; __old }`, 'f64');
            }
            return expr.prefix
                ? typed(`{ ${rn} = if let Value::Int(__i) = &${rn} { Value::Int(__i + (${delta})) } else { Value::Float(${rn}.as_f64().unwrap_or(0.0) + (${delta} as f64)) }; ${rn}.clone() }`, 'Value')
                : typed(`{ let __old = ${rn}.clone(); ${rn} = if let Value::Int(__i) = &${rn} { Value::Int(__i + (${delta})) } else { Value::Float(${rn}.as_f64().unwrap_or(0.0) + (${delta} as f64)) }; __old }`, 'Value');
        }
        return printExpr(ctx, expr.operand);
    }
    case 'logical': {
        if (expr.op === 'not') {
            return typed(`!(${printBoolExpr(ctx, expr.left)})`, 'bool');
        }
        const l = printExpr(ctx, expr.left);
        const r = printExpr(ctx, expr.right!);
        if (l.ty === 'bool' && r.ty === 'bool') {
            const op = expr.op === 'and' ? '&&' : '||';
            return typed(`((${l.code}) ${op} (${r.code}))`, 'bool');
        }
        const targetTy: RustTy = l.ty === r.ty ? l.ty : (unwrapOptionalTy(l.ty) === r.ty ? r.ty : 'Value');
        if (expr.op === 'or' && isOptionalTy(l.ty) && unwrapOptionalTy(l.ty) === r.ty) {
            const innerTy = r.ty;
            return typed(`{ let __l = ${l.code}; if ${truthyExpr(typed('__l', l.ty))} { ${coerce(typed('__l', l.ty), innerTy)} } else { ${r.code} } }`, innerTy);
        }
        const lc = coerce(l, targetTy);
        const rc = coerce(r, targetTy);
        if (expr.op === 'and') {
            return typed(`{ let __l = ${lc}; if ${truthyExpr(typed('__l', targetTy))} { ${rc} } else { __l } }`, targetTy);
        }
        return typed(`{ let __l = ${lc}; if ${truthyExpr(typed('__l', targetTy))} { __l } else { ${rc} } }`, targetTy);
    }
    case 'truthy':
        return typed(truthyExpr(printExpr(ctx, expr.expr)), 'bool');
    case 'nullishCoalesce': {
        const l = printExpr(ctx, expr.left);
        const r = printExpr(ctx, expr.right);
        if (isOptionalTy(l.ty) && unwrapOptionalTy(l.ty) === r.ty) {
            return typed(`(if let Some(__l) = ${l.code} { __l } else { ${r.code} })`, r.ty);
        }
        if (l.ty === r.ty && isOptionalTy(l.ty)) {
            return typed(`(if let Some(__l) = ${l.code} { Some(__l) } else { ${r.code} })`, l.ty);
        }
        return typed(`{ let __l = ${coerce(l, 'Value')}; if matches!(&__l, Value::Null) { ${coerce(r, 'Value')} } else { __l } }`, 'Value');
    }
    case 'methodCall':
        return printMethodCall(ctx, expr, false);
    case 'superCall':
        return printSuperCall(ctx, expr);
    case 'staticCall':
        return printStaticCall(ctx, expr);
    case 'funcCall':
        return printFuncCall(ctx, expr);
    case 'dynamicCall':
        return printDynamicCall(ctx, expr, false);
    case 'newExpr':
        return printNewExpr(ctx, expr);
    case 'awaitExpr':
        return printAwaitExpr(ctx, expr.expr);
    case 'ternary': {
        const cond = printBoolExpr(ctx, expr.cond);
        if (isNullLit(expr.elseExpr)) {
            const t = printExpr(ctx, expr.thenExpr);
            if (isOptionalTy(t.ty)) {
                return typed(`(if ${cond} { ${t.code} } else { None })`, t.ty);
            }
            if (t.ty !== 'Value' && t.ty !== 'Void') {
                const optTy = t.ty === 'StrRef' ? 'OptString' : (t.ty === 'MarketRef' ? 'OptMarket' : (t.ty === 'CurrencyRef' ? 'OptCurrency' : null));
                if (optTy) {
                    return typed(`(if ${cond} { ${coerce(t, optTy)} } else { None })`, optTy);
                }
                const mOpt = makeOpt(t.ty);
                if (mOpt !== t.ty) {
                    return typed(`(if ${cond} { Some(${t.code}) } else { None })`, mOpt);
                }
            }
        }
        if (isNullLit(expr.thenExpr)) {
            const e = printExpr(ctx, expr.elseExpr);
            if (isOptionalTy(e.ty)) {
                return typed(`(if ${cond} { None } else { ${e.code} })`, e.ty);
            }
            const mOpt = makeOpt(e.ty);
            if (mOpt !== e.ty) {
                return typed(`(if ${cond} { None } else { ${coerce(e, mOpt)} })`, mOpt);
            }
        }
        const t = printExpr(ctx, expr.thenExpr);
        const e = printExpr(ctx, expr.elseExpr);
        const unifiedTy = unifyBranchTypes(t.ty, e.ty);
        return typed(`(if ${cond} { ${coerce(t, unifiedTy)} } else { ${coerce(e, unifiedTy)} })`, unifiedTy);
    }
    case 'cast':
        return printExpr(ctx, expr.expr);
    case 'paren': {
        const inner = printExpr(ctx, expr.expr);
        return typed(`(${inner.code})`, inner.ty);
    }
    case 'lambda':
        return typed('Value::Null', 'Value');
    default:
        return assertNever(expr, 'printExpr');
    }
}

function makeOpt(ty: RustTy): RustTy {
    switch (ty) {
    case 'String': case 'StrRef': return 'OptString';
    case 'i64': return 'OptI64';
    case 'f64': return 'OptF64';
    case 'bool': return 'OptBool';
    case 'Dict': case 'IndexMap': return 'OptDict';
    case 'List': case 'VecValue': return 'OptList';
    case 'Bytes': return 'OptBytes';
    case 'Market': case 'MarketRef': return 'OptMarket';
    case 'Currency': case 'CurrencyRef': return 'OptCurrency';
    case 'Cache': return 'OptCache';
    case 'Book': return 'OptBook';
    default: return ty;
    }
}

function unifyBranchTypes(a: RustTy, b: RustTy): RustTy {
    if (a === b) return a;
    if ((a === 'String' || a === 'StrRef') && (b === 'String' || b === 'StrRef')) return 'String';
    if ((a === 'OptString' || a === 'OptStrRef' || a === 'String' || a === 'StrRef') && (b === 'OptString' || b === 'OptStrRef' || b === 'String' || b === 'StrRef')) return 'OptString';
    if ((a === 'i64' || a === 'f64') && (b === 'i64' || b === 'f64')) return 'f64';
    if ((a === 'i64' || a === 'OptI64') && (b === 'i64' || b === 'OptI64')) return 'OptI64';
    if ((a === 'f64' || a === 'OptF64' || a === 'i64' || a === 'OptI64') && (b === 'f64' || b === 'OptF64' || b === 'i64' || b === 'OptI64')) return 'OptF64';
    if ((a === 'bool' || a === 'OptBool') && (b === 'bool' || b === 'OptBool')) return 'OptBool';
    if ((a === 'Dict' || a === 'OptDict') && (b === 'Dict' || b === 'OptDict')) return 'OptDict';
    if ((a === 'List' || a === 'OptList') && (b === 'List' || b === 'OptList')) return 'OptList';
    if ((a === 'Market' || a === 'OptMarket' || a === 'MarketRef' || a === 'OptMarketRef') && (b === 'Market' || b === 'OptMarket' || b === 'MarketRef' || b === 'OptMarketRef')) return 'OptMarket';
    if ((a === 'Currency' || a === 'OptCurrency' || a === 'CurrencyRef' || a === 'OptCurrencyRef') && (b === 'Currency' || b === 'OptCurrency' || b === 'CurrencyRef' || b === 'OptCurrencyRef')) return 'OptCurrency';
    if ((a === 'Cache' || a === 'OptCache') && (b === 'Cache' || b === 'OptCache')) return 'OptCache';
    if ((a === 'Book' || a === 'OptBook') && (b === 'Book' || b === 'OptBook')) return 'OptBook';
    return 'Value';
}

// ---------------------------------------------------------------------------
// Property, Dict, and Array Indexing
// ---------------------------------------------------------------------------

function printPropGet(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'propGet' }>): TypedExpr {
    if (expr.target.kind === 'thisRef') {
        if (expr.isMethodRef || ctx.ownMethods.has(expr.prop)) {
            return typed(escapeRustString(rustMethodIdent(expr.prop)), 'StrRef');
        }
        const field = exchangeField(ctx, expr.prop);
        if (field) {
            switch (field.kind) {
            case 'value': return typed(`self.${field.rustField}.clone()`, 'Value');
            case 'opt_string': return typed(`self.${field.rustField}.clone()`, 'OptString');
            case 'dict': return typed(ctx.localOptions && expr.prop === 'options' ? '__options.clone()' : `std::sync::Arc::clone(&self.${field.rustField})`, 'Dict');
            case 'opt_dict': return typed(`self.${field.rustField}.clone()`, 'OptDict');
            case 'list': return typed(`std::sync::Arc::clone(&self.${field.rustField})`, 'List');
            case 'book_map': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'cache_map': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'cache_shelf': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'opt_cache': return typed(`self.${field.rustField}.clone()`, 'OptCache');
            default: return assertNever(field.kind, 'printPropGet.field');
            }
        }
        return typed(`self.${rustIdent(expr.prop)}.clone()`, 'Value');
    }

    const target = printExpr(ctx, expr.target);
    if (ctx.base && target.ty === 'RestInstance') {
        const field = EXCHANGE_FIELDS[expr.prop];
        const ty = field?.kind === 'opt_dict' ? 'OptDict' : field?.kind === 'dict' ? 'Dict' : field?.kind === 'list' ? 'List' : 'Value';
        return typed(`${target.code}.${field?.rustField ?? rustIdent(expr.prop)}.clone()`, ty);
    }
    if ((target.ty === 'Book' || target.ty === 'OptBook') && expr.prop === 'cache') {
        // The property is a handle to the live buffer. Take a snapshot before
        // TS clears the book's cache and replays the buffered messages.
        return typed(`(${target.code}).cache_items()`, 'List');
    }
    if (target.ty === 'Precise') {
        if (expr.prop === 'decimals') return typed(`(${target.code}).decimals`, 'i64');
        if (expr.prop === 'integer') return typed(`(${target.code}).integer.clone()`, 'String');
    }
    if (target.ty === 'ClientHandle' || target.ty === 'ClientHandleRef') {
        if (expr.prop === 'url') return typed(`(${target.code}).url()`, 'OptString');
        if (expr.prop === 'subscriptions') return typed(`(${target.code}).subscriptions.clone()`, 'Dict');
        if (expr.prop === 'futures') return typed(`(${target.code}).futures.clone()`, 'Value');
    }
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        if (expr.prop === 'hashmap') return typed(`(${target.code}).hashmap()`, 'Dict');
    }
    if (target.ty === 'Market' || target.ty === 'MarketRef') {
        const mf = MARKET_FIELDS[expr.prop];
        if (mf) {
            return isCopyTy(mf.ty)
                ? typed(`(${target.code}).${mf.rustField}`, mf.ty)
                : typed(`(${target.code}).${mf.rustField}.clone()`, mf.ty);
        }
    }
    if (target.ty === 'Currency' || target.ty === 'CurrencyRef') {
        const cf = CURRENCY_FIELDS[expr.prop];
        if (cf) {
            return isCopyTy(cf.ty)
                ? typed(`(${target.code}).${cf.rustField}`, cf.ty)
                : typed(`(${target.code}).${cf.rustField}.clone()`, cf.ty);
        }
    }
    return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(expr.prop)})`, 'Value');
}

function printDictGet(ctx: RustMethodContext, targetExpr: IRExpr, keyExpr: IRExpr): TypedExpr {
    if (ctx.base && targetExpr.kind === 'thisRef') {
        return typed(`self.prop(&(${coerce(printExpr(ctx, keyExpr), 'Value')}))`, 'Value');
    }
    // `this.orderbooks[symbol]`, `this.trades[symbol]`, `this.ohlcvs[symbol]`, `this.markets[symbol]`
    if (targetExpr.kind === 'propGet' && targetExpr.target.kind === 'thisRef') {
        const field = exchangeField(ctx, targetExpr.prop);
        if (field) {
            const k = printExpr(ctx, keyExpr);
            if (field.kind === 'book_map') {
                return typed(`self.${field.rustField}.lookup(${toCacheKeyRef(k)})`, 'OptBook');
            }
            if (field.kind === 'cache_map') {
                return typed(`self.${field.rustField}.lookup(${toCacheKeyRef(k)})`, 'OptCache');
            }
            if (field.kind === 'cache_shelf') {
                return typed(`Value::from(self.${field.rustField}.shelf_text(${toCacheKeyRef(k)}))`, 'Value');
            }
            if (field.kind === 'dict') {
                const dict = ctx.localOptions && targetExpr.prop === 'options' ? '__options' : `self.${field.rustField}`;
                return typed(`${dict}.get(${toStrArg(k)}).cloned().unwrap_or(Value::Null)`, 'Value');
            }
            if (field.kind === 'opt_dict') {
                return typed(`(if let Some(__d) = self.${field.rustField}.as_ref() { __d.get(${toStrArg(k)}).cloned().unwrap_or(Value::Null) } else { Value::Null })`, 'Value');
            }
        }
    }
    // `this.ohlcvs[symbol][tf]`
    if (targetExpr.kind === 'dictGet' && targetExpr.target.kind === 'propGet' && targetExpr.target.target.kind === 'thisRef') {
        const field = EXCHANGE_FIELDS[targetExpr.target.prop];
        if (field?.kind === 'cache_shelf') {
            const sym = printExpr(ctx, targetExpr.key);
            const tf = printExpr(ctx, keyExpr);
            return typed(`self.${field.rustField}.shelf_text(${toCacheKeyRef(sym)}).lookup(${toCacheKeyRef(tf)})`, 'OptCache');
        }
    }
    // `client.subscriptions[k]`, `client.futures[k]`
    if (targetExpr.kind === 'propGet' && (targetExpr.prop === 'subscriptions' || targetExpr.prop === 'futures')) {
        const recv = printExpr(ctx, targetExpr.target);
        const k = printExpr(ctx, keyExpr);
        const handle = (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef')
            ? `(${recv.code})`
            : `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')}))`;
        if (targetExpr.prop === 'subscriptions') {
            return typed(`${handle}.get_subscription(${toOptStrArg(k)})`, 'Value');
        }
        return typed(`${handle}.get_future(${toOptStrArg(k)})`, 'Flight');
    }

    const target = printExpr(ctx, targetExpr);
    // OrderBook indexing: `orderbook['asks']`, `orderbook['bids']`, `orderbook['cache']`, `orderbook['nonce']`
    if ((target.ty === 'Book' || target.ty === 'OptBook') && keyExpr.kind === 'strLit') {
        if (keyExpr.value === 'cache') {
            return typed(`(${target.code}).cache_items()`, 'List');
        }
        if (keyExpr.value === 'asks' || keyExpr.value === 'bids') {
            return typed(`crate::pro::order_book::Side::of((${target.code}).book_field(${escapeRustString(keyExpr.value)}))`, 'Side');
        }
        return typed(`(${target.code}).book_field(${escapeRustString(keyExpr.value)})`, 'Value');
    }
    // Market struct field direct access: `market['symbol']`, `market['id']`, `market['swap']`, etc.
    if ((target.ty === 'Market' || target.ty === 'MarketRef') && keyExpr.kind === 'strLit') {
        const mf = MARKET_FIELDS[keyExpr.value];
        if (mf) {
            return isCopyTy(mf.ty)
                ? typed(`(${target.code}).${mf.rustField}`, mf.ty)
                : typed(`(${target.code}).${mf.rustField}.clone()`, mf.ty);
        }
        return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    if ((target.ty === 'OptMarket' || target.ty === 'OptMarketRef') && keyExpr.kind === 'strLit') {
        const mf = MARKET_FIELDS[keyExpr.value];
        if (mf) {
            const optTy = makeOpt(mf.ty);
            if (isOptionalTy(mf.ty)) {
                const acc = isCopyTy(mf.ty) ? `__m.${mf.rustField}` : `__m.${mf.rustField}.clone()`;
                return typed(`(if let Some(__m) = (${target.code}).as_ref() { ${acc} } else { None })`, optTy);
            }
            const acc = isCopyTy(mf.ty) ? `__m.${mf.rustField}` : `__m.${mf.rustField}.clone()`;
            return typed(`(if let Some(__m) = (${target.code}).as_ref() { Some(${acc}) } else { None })`, optTy);
        }
        return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    // Currency struct field direct access
    if ((target.ty === 'Currency' || target.ty === 'CurrencyRef') && keyExpr.kind === 'strLit') {
        const cf = CURRENCY_FIELDS[keyExpr.value];
        if (cf) {
            return isCopyTy(cf.ty)
                ? typed(`(${target.code}).${cf.rustField}`, cf.ty)
                : typed(`(${target.code}).${cf.rustField}.clone()`, cf.ty);
        }
        return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    if ((target.ty === 'OptCurrency' || target.ty === 'OptCurrencyRef') && keyExpr.kind === 'strLit') {
        const cf = CURRENCY_FIELDS[keyExpr.value];
        if (cf) {
            const acc = isCopyTy(cf.ty) ? `__c.${cf.rustField}` : `__c.${cf.rustField}.clone()`;
            return typed(`(if let Some(__c) = (${target.code}).as_ref() { ${acc} } else { None })`, makeOpt(cf.ty));
        }
        return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    // Cache indexing
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        if (keyExpr.kind === 'strLit') {
            return typed(`(${target.code}).dict_at(${escapeRustString(keyExpr.value)})`, 'OptDict');
        }
        return typed(`(${target.code}).row(${coerce(printExpr(ctx, keyExpr), 'i64')})`, 'Value');
    }
    // Dict / OptDict indexing
    if (keyExpr.kind === 'strLit') {
        if (target.ty === 'Dict' || target.ty === 'IndexMap') {
            return typed(`(${target.code}).get(${escapeRustString(keyExpr.value)}).cloned().unwrap_or(Value::Null)`, 'Value');
        }
        return typed(`crate::value::KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    const k = printExpr(ctx, keyExpr);
    if (target.ty === 'Dict' || target.ty === 'IndexMap') {
        return typed(`(${target.code}).get(${toStrArg(k)}).cloned().unwrap_or(Value::Null)`, 'Value');
    }
    return typed(`crate::value::KeyRead::read(&(${toKeyReadArg(target)}), &(${coerce(k, 'Value')}))`, 'Value');
}

function printArrGet(ctx: RustMethodContext, targetExpr: IRExpr, indexExpr: IRExpr): TypedExpr {
    const target = printExpr(ctx, targetExpr);
    const idx = printExpr(ctx, indexExpr);
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        return typed(`(${target.code}).row(${coerce(idx, 'i64')})`, 'Value');
    }
    if (target.ty === 'List' || target.ty === 'VecValue') {
        const i = coerce(idx, 'i64');
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } }`, 'Value');
    }
    if (target.ty === 'OptList') {
        const i = coerce(idx, 'i64');
        return typed(`{ let __i = ${i}; if __i >= 0 { if let Some(__a) = (${target.code}).as_ref() { __a.get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } } else { Value::Null } }`, 'Value');
    }
    if (target.ty === 'VecString') {
        const i = coerce(idx, 'i64');
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).cloned() } else { None } }`, 'OptString');
    }
    if (target.ty === 'Bytes') {
        const i = coerce(idx, 'i64');
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).0.get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } }`, 'Value');
    }
    return typed(`crate::value::KeyRead::read(&(${toKeyReadArg(target)}), &(${coerce(idx, 'Value')}))`, 'Value');
}

// ---------------------------------------------------------------------------
// Arithmetic, Math, Promise.all
// ---------------------------------------------------------------------------

function printArithExpr(ctx: RustMethodContext, op: string, leftExpr: IRExpr, rightExpr?: IRExpr): TypedExpr {
    const l = printExpr(ctx, leftExpr);
    if (op === 'neg') {
        if (l.ty === 'i64') return typed(`-(${l.code})`, 'i64');
        if (l.ty === 'f64') return typed(`-(${l.code})`, 'f64');
        // Negative slice offsets must stay integers; array_slice ignores floats.
        if (l.ty === 'OptI64') return typed(`(${l.code}).map(|n| -n)`, 'OptI64');
        if (ctx.base && l.ty === 'Value') return typed(`match ${l.code} { Value::Int(n) => Value::Int(-n), Value::Float(n) => Value::Float(-n), _ => Value::Null }`, 'Value');
        return typed(`-(${coerce(l, 'f64')})`, 'f64');
    }
    if (op === 'pos') {
        if (l.ty === 'i64' || l.ty === 'f64') return l;
        if (l.ty === 'OptI64') return typed(coerce(l, 'i64'), 'i64');
        return typed(coerce(l, 'f64'), 'f64');
    }
    if (op === 'bitNot') {
        return typed(`!(${coerce(l, 'i64')})`, 'i64');
    }
    const r = printExpr(ctx, rightExpr!);
    if (op === 'bitAnd' || op === 'bitOr' || op === 'bitXor' || op === 'shl' || op === 'shr' || op === 'ushr') {
        const li = coerce(l, 'i64');
        const ri = coerce(r, 'i64');
        if (op === 'bitAnd') return typed(`((${li}) & (${ri}))`, 'i64');
        if (op === 'bitOr') return typed(`((${li}) | (${ri}))`, 'i64');
        if (op === 'bitXor') return typed(`((${li}) ^ (${ri}))`, 'i64');
        if (op === 'shl') return typed(`((${li}) << ((${ri}) & 63))`, 'i64');
        if (op === 'shr') return typed(`((${li}) >> ((${ri}) & 63))`, 'i64');
        return typed(`((((${li}) as u64) >> (((${ri}) as u64) & 63)) as i64)`, 'i64');
    }
    if (op === 'pow') {
        return typed(`(${coerce(l, 'f64')}).powf(${coerce(r, 'f64')})`, 'f64');
    }
    if (op === 'div') {
        return typed(`((${coerce(l, 'f64')}) / (${coerce(r, 'f64')}))`, 'f64');
    }
    if (op === 'sub' || op === 'mul' || op === 'mod') {
        const sym = op === 'sub' ? '-' : op === 'mul' ? '*' : '%';
        if (l.ty === 'i64' && r.ty === 'i64') {
            return typed(`((${l.code}) ${sym} (${r.code}))`, 'i64');
        }
        if ((l.ty === 'i64' || l.ty === 'OptI64') && (r.ty === 'i64' || r.ty === 'OptI64')) {
            return typed(`((${coerce(l, 'i64')}) ${sym} (${coerce(r, 'i64')}))`, 'i64');
        }
        return typed(`((${coerce(l, 'f64')}) ${sym} (${coerce(r, 'f64')}))`, 'f64');
    }
    return typed('Value::Null', 'Value');
}

function printMathUnary(ctx: RustMethodContext, op: string, argExpr: IRExpr): TypedExpr {
    const a = printExpr(ctx, argExpr);
    switch (op) {
    case 'floor': return typed(`((${coerce(a, 'f64')}).floor() as i64)`, 'i64');
    case 'ceil': return typed(`((${coerce(a, 'f64')}).ceil() as i64)`, 'i64');
    case 'round': return typed(`((${coerce(a, 'f64')}).round() as i64)`, 'i64');
    case 'trunc': return typed(`((${coerce(a, 'f64')}).trunc() as i64)`, 'i64');
    case 'abs':
        if (unwrapOptionalTy(a.ty) === 'i64') return typed(`(${coerce(a, 'i64')}).abs()`, 'i64');
        return typed(`(${coerce(a, 'f64')}).abs()`, 'f64');
    case 'log': return typed(`(${coerce(a, 'f64')}).ln()`, 'f64');
    case 'sqrt': return typed(`(${coerce(a, 'f64')}).sqrt()`, 'f64');
    default: return typed(coerce(a, 'f64'), 'f64');
    }
}

function printMathBinary(ctx: RustMethodContext, op: string, leftExpr: IRExpr, rightExpr: IRExpr): TypedExpr {
    const l = printExpr(ctx, leftExpr);
    const r = printExpr(ctx, rightExpr);
    if (op === 'min' || op === 'max') {
        const ty = unwrapOptionalTy(l.ty) === 'i64' && unwrapOptionalTy(r.ty) === 'i64' ? 'i64' : 'f64';
        return typed(`(${coerce(l, ty)}).${op}(${coerce(r, ty)})`, ty);
    }
    if (op === 'pow') {
        return typed(`(${coerce(l, 'f64')}).powf(${coerce(r, 'f64')})`, 'f64');
    }
    return typed('Value::Null', 'Value');
}

function printPromiseAll(ctx: RustMethodContext, arg: IRExpr): TypedExpr {
    if (arg.kind === 'arrayLit') {
        const parts: string[] = ['let mut __res: Vec<Value> = Vec::new();'];
        for (const el of arg.elements) {
            const awaited = printAwaitExpr(ctx, el.expr);
            parts.push(`__res.push(${coerce(awaited, 'Value')});`);
        }
        return typed(`{ ${parts.join(' ')} std::sync::Arc::new(__res) }`, 'List');
    }
    return printExpr(ctx, arg);
}

// ---------------------------------------------------------------------------
// Method Calls, Safe Helpers, Super / Static / Dynamic / New / Await
// ---------------------------------------------------------------------------

function printMethodCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited: boolean): TypedExpr {
    if (expr.receiver.kind === 'thisRef') {
        return printThisMethodCall(ctx, expr, awaited);
    }
    const recv = printExpr(ctx, expr.receiver);
    const args = expr.args.map((a) => printExpr(ctx, a));
    const m = expr.method;

    if (recv.ty === 'RestInstance' && m === 'describe') {
        return typed(`${recv.code}.describe()`, 'Dict');
    }
    // ClientHandle methods
    const recvIR = unwrapNullable(expr.receiver.type);
    if (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef' || (recvIR.kind === 'class' && recvIR.name === 'Client')) {
        const handle = (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef')
            ? `(${recv.code})`
            : `crate::pro::ws_client::ClientHandle::from_value(&(${coerce(recv, 'Value')}))`;
        if (m === 'resolve') {
            const val = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            const hash = args[1] ? toOptStrArg(args[1]) : 'None::<&str>';
            return typed(`{ ${handle}.resolve(${val}, ${hash}); }`, 'Void');
        }
        if (m === 'reject') {
            const err = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            const hash = args[1] ? toOptStrArg(args[1]) : 'None::<&str>';
            return typed(`{ ${handle}.reject(${err}, ${hash}); }`, 'Void');
        }
        if (m === 'future') {
            const h = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`${handle}.future(${h})`, 'Flight');
        }
        if (m === 'reusableFuture') {
            const h = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`${handle}.reusable_future(${h})`, 'Flight');
        }
        if (m === 'send') {
            const vals = args.map((a) => coerce(a, 'Value')).join(', ');
            return typed(`${handle}.send(&[${vals}])`, 'Value');
        }
        if (m === 'reset') {
            const err = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`${handle}.reset(${err})`, 'Value');
        }
    }

    // OrderBookSide methods: store(price, size), storeArray(delta)
    if (recv.ty === 'Side' || recv.ty === 'SideRef' || (recvIR.kind === 'class' && recvIR.name === 'OrderBookSide') || m === 'store' || m === 'storeArray') {
        if (m === 'store') {
            const p = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            const a = args[1] ? toIntoValueArg(args[1]) : 'Value::Null';
            if (recv.ty === 'SideRef') {
                return typed(`{ ${recv.code}.store(${p}, ${a}); }`, 'Void');
            }
            return typed(`{ let mut __s = ${coerce(recv, 'Side')}; __s.store(${p}, ${a}); }`, 'Void');
        }
        if (m === 'storeArray') {
            const d = args[0] ? coerce(args[0], 'Value') : 'Value::Null';
            if (recv.ty === 'SideRef') {
                return typed(`{ ${recv.code}.store_array(${d}); }`, 'Void');
            }
            return typed(`{ let mut __s = ${coerce(recv, 'Side')}; __s.store_array(${d}); }`, 'Void');
        }
    }

    // Book / OptBook methods: limit(), reset(snapshot)
    if (recv.ty === 'Book' || recv.ty === 'OptBook' || (m === 'limit' && recv.ty === 'Value' && (ctx.isWs || ctx.isPrediction)) || (recvIR.kind === 'class' && (recvIR.name === 'OrderBook' || recvIR.name === 'WsOrderBook' || recvIR.name === 'IndexedOrderBook' || recvIR.name === 'CountedOrderBook'))) {
        if (m === 'limit') {
            if (recv.ty === 'Book') {
                return typed(`{ let mut __b = ${recv.code}; __b.limit() }`, 'Book');
            }
            if (recv.ty === 'OptBook') {
                return typed(`{ let mut __b = ${recv.code}; crate::pro::order_book::BookSlot::limit(&mut __b) }`, 'Value');
            }
            return typed(`{ let mut __b = crate::pro::order_book::Book::from_value(${coerce(recv, 'Value')}); __b.limit() }`, 'Book');
        }
        if (m === 'reset') {
            const snap = args[0] ? coerce(args[0], 'Value') : 'Value::Null';
            if (recv.ty === 'Book' || recv.ty === 'OptBook') {
                return typed(`{ let mut __b = ${recv.code}; __b.reset(${snap}); }`, 'Void');
            }
            return typed(`{ let mut __b = crate::pro::order_book::Book::from_value(${coerce(recv, 'Value')}); __b.reset(${snap}); }`, 'Void');
        }
    }

    // Cache / OptCache methods: append(item), getLimit(symbol, limit), clear() — ZERO closures!
    if (recv.ty === 'Cache' || recv.ty === 'OptCache' || (recvIR.kind === 'class' && recvIR.name.startsWith('ArrayCache')) || m === 'append' || m === 'getLimit' || m === 'clear') {
        const recvCache = (recv.ty === 'Cache' || recv.ty === 'OptCache') ? recv.code : coerce(recv, 'OptCache');
        if (m === 'append') {
            const item = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`{ let mut __c = ${recvCache}; __c.append(${item}); }`, 'Void');
        }
        if (m === 'getLimit') {
            const sym = args[0] ? toOptStrArg(args[0]) : 'None::<&str>';
            const lim = args[1] ? coerce(args[1], 'OptI64') : 'None::<i64>';
            return typed(`{ let mut __c = ${recvCache}; __c.get_limit(${sym}, ${lim}) }`, 'OptI64');
        }
        if (m === 'clear') {
            return typed(`{ let mut __c = ${recvCache}; __c.clear(); }`, 'Void');
        }
    }

    // Precise instance methods
    if (recv.ty === 'Precise' && expr.receiver.kind === 'varRef') {
        const rn = rustIdent(expr.receiver.name);
        if (m === 'reduce') return typed(`{ ${rn}.reduce(); }`, 'Void');
        if (m === 'toString') return typed(`${rn}.to_string()`, 'String');
    }

    // Flight resolve/reject
    if (recv.ty === 'Flight' || m === 'resolve' || m === 'reject') {
        const fl = recv.ty === 'Flight' ? recv.code : `crate::pro::ws_client::Flight::from_value(&(${coerce(recv, 'Value')}))`;
        if (m === 'resolve') {
            const val = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`{ ${fl}.resolve(${val}, None::<&str>); }`, 'Void');
        }
        if (m === 'reject') {
            const err = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
            return typed(`{ ${fl}.reject(${err}, None::<&str>); }`, 'Void');
        }
    }

    return typed(`{ let _ = (${recv.code}${args.length ? ', ' + args.map((a) => a.code).join(', ') : ''}); Value::Null }`, 'Value');
}

// ---------------------------------------------------------------------------
// Typed `this.safe*` / `this.extend` / `this.deepExtend` / `this.omit` calls
// ---------------------------------------------------------------------------

// The runtime accepts static fallback keys without allocating a Value list.
function lookupKeys(ctx: RustMethodContext, keys: IRExpr): string {
    if (keys.kind === 'arrayLit' && keys.elements.every(e => !e.spread && e.expr.kind === 'strLit')) {
        return '[' + keys.elements.map(e => printExpr(ctx, e.expr).code).join(', ') + ']';
    }
    return coerce(printExpr(ctx, keys), 'Value');
}

function tryPrintTypedSafeOrMergeCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>): TypedExpr | null {
    const m = expr.method;
    const rawIrArgs = expr.args;

    // ---- extend / deepExtend / omit ----
    if (m === 'extend' || m === 'deepExtend') {
        if (rawIrArgs.length === 0) return typed('crate::value::Dict::default()', 'Dict');
        if (ctx.base && m === 'extend' && (ctx.method.name === 'parseTradesHelper' || ctx.method.name === 'parseOrders')
            && rawIrArgs.length === 2 && rawIrArgs[0].kind === 'varRef' && rawIrArgs[0].name === 'parsed'
            && rawIrArgs[1].kind === 'varRef' && rawIrArgs[1].name === 'params') {
            return typed('self.extend_parsed(parsed, &params)', 'Dict');
        }
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        const head = m === 'extend' ? toExtendHeadArg(args[0]) : toIntoValueArg(args[0]);
        const fnName = m === 'extend' ? 'extend_t' : 'deep_extend_t';
        if (args.length === 1) {
            return typed(`self.${fnName}(${head}, &[] as &[Value])`, 'Dict');
        }
        if (args.length === 2) {
            const b = args[1];
            if (b.ty === 'Dict' || b.ty === 'OptDict' || b.ty === 'Value' || b.ty === 'IndexMap') {
                return typed(`self.${fnName}(${head}, &[&(${b.code})])`, 'Dict');
            }
            return typed(`self.${fnName}(${head}, &[${coerce(b, 'Value')}])`, 'Dict');
        }
        const rest = args.slice(1).map((x) => coerce(x, 'Value')).join(', ');
        return typed(`self.${fnName}(${head}, &[${rest}])`, 'Dict');
    }
    if (m === 'omit') {
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        if (args.length < 2) return typed(args[0] ? coerce(args[0], 'Dict') : 'crate::value::Dict::default()', 'Dict');
        const src = toOmitSourceArg(args[0]);
        const rest = args.slice(2).map((x) => coerce(x, 'Value')).join(', ');
        // Transport-layer parameters may contain a bare batch. The regular
        // omit preserves non-dictionary bodies, whereas omit_t narrows them.
        if (args[0].ty === 'Value' && ['sign', 'request', 'fetch2'].includes(ctx.method.name)) {
            return typed(`self.omit(${src}, ${coerce(args[1], 'Value')}, &[${rest}])`, 'Value');
        }
        if (rawIrArgs[1].kind === 'strLit') {
            return typed(`self.omit_t(${src}, &[${escapeRustString(rawIrArgs[1].value)}], &[${rest}])`, 'Dict');
        }
        if (rawIrArgs[1].kind === 'arrayLit' && rawIrArgs[1].elements.every((el) => !el.spread && el.expr.kind === 'strLit')) {
            const ks = rawIrArgs[1].elements.map((el) => escapeRustString((el.expr as Extract<IRExpr, { kind: 'strLit' }>).value)).join(', ');
            return typed(`self.omit_t(${src}, &[${ks}], &[${rest}])`, 'Dict');
        }
        return typed(`self.omit_t(${src}, ${coerce(args[1], 'Value')}, &[${rest}])`, 'Dict');
    }

    // ---- safeString / safeString2 / safeStringN / Lower / Upper ----
    if (m === 'safeString') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const keyLit = rawIrArgs[1]?.kind === 'strLit' ? rawIrArgs[1].value : null;
        const callBase = (defSlice: string) => keyLit !== null
            ? `self.safe_string_k_opt(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${defSlice})`
            : `self.safe_string_opt(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, ${defSlice})`;
        if (!def) {
            return typed(callBase('&[]'), 'OptString');
        }
        // A temporary &[&dyn ScalarArg] is !Send if the enclosing expression
        // awaits. An empty string fallback is already String::default().
        if (defIr?.kind === 'strLit' && defIr.value === '') {
            return typed(`${callBase('&[]')}.unwrap_or_default()`, 'String');
        }
        if (def.ty === 'StrRef' || def.ty === 'String') {
            return typed(`{ let __d = ${def.code}; ${callBase('&[&__d]')}.unwrap_or_default() }`, 'String');
        }
        return typed(`{ let __d = ${coerce(def, 'OptString')}; ${callBase('&[&__d]')} }`, 'OptString');
    }
    if (m === 'safeString2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
        const defIr = rawIrArgs[3];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        if (!def) {
            return typed(`self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[])`, 'OptString');
        }
        if (def.ty === 'StrRef' || def.ty === 'String') {
            return typed(`{ let __d = ${def.code}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]).unwrap_or_default() }`, 'String');
        }
        return typed(`{ let __d = ${coerce(def, 'OptString')}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]) }`, 'OptString');
    }
    if (m === 'safeStringN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const keys = lookupKeys(ctx, rawIrArgs[1]);
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        if (!def) return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptString');
        if (def.ty === 'StrRef' || def.ty === 'String') {
            return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[${coerce(def, 'Value')}]).unwrap_or_default()`, 'String');
        }
        return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[${coerce(def, 'Value')}])`, 'OptString');
    }
    if (m === 'safeStringLower' || m === 'safeStringUpper') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLower' ? 'safe_string_lower' : 'safe_string_upper';
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value')}]` : '&[]';
        const call = rawIrArgs[1]?.kind === 'strLit'
            ? `self.${stem}_k_opt(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, ${defSlice})`
            : `self.${stem}_opt(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }
    if (m === 'safeStringLower2' || m === 'safeStringUpper2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLower2' ? 'safe_string_lower2_opt' : 'safe_string_upper2_opt';
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
        const defIr = rawIrArgs[3];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value')}]` : '&[]';
        const call = `self.${stem}(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }
    if (m === 'safeStringLowerN' || m === 'safeStringUpperN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLowerN' ? 'safe_string_lower_n_opt' : 'safe_string_upper_n_opt';
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value')}]` : '&[]';
        const call = `self.${stem}(${toKeyReadArg(obj)}, ${keys}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }

    // ---- safeBool / safeBool2 / safeBoolN ----
    if (m === 'safeBool' || m === 'safeBool2' || m === 'safeBoolN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        let call: string;
        let defIr: IRExpr | undefined;
        if (m === 'safeBool') {
            defIr = rawIrArgs[2];
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.safe_bool_k_opt(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, &[])`
                : `self.safe_bool_opt(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, &[])`;
        } else if (m === 'safeBool2') {
            defIr = rawIrArgs[3];
            const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
            call = `self.safe_bool2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[])`;
        } else {
            defIr = rawIrArgs[2];
            const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
            call = `self.safe_bool_n_opt(${toKeyReadArg(obj)}, ${keys}, &[])`;
        }
        if (!defIr || isNullLit(defIr)) {
            return typed(call, 'OptBool');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'bool') {
            return typed(`${call}.unwrap_or(${def.code})`, 'bool');
        }
        return typed(`${call}.or(${coerce(def, 'OptBool')})`, 'OptBool');
    }

    // ---- safeDict / safeDict2 / safeDictN ----
    if (m === 'safeDict') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = rawIrArgs[2];
        const isEmptyDictDef = defIr?.kind === 'dictLit' && defIr.entries.length === 0;
        const keyLit = rawIrArgs[1]?.kind === 'strLit' ? rawIrArgs[1].value : null;
        if (keyLit !== null) {
            if (!defIr || isNullLit(defIr)) return typed(`self.safe_dict_k_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'OptDict');
            if (isEmptyDictDef) return typed(`self.safe_dict_k_t(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'Dict');
            const def = printExpr(ctx, defIr);
            if (def.ty === 'Dict' || def.ty === 'IndexMap') return typed(`self.safe_dict_k_or(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value')})`, 'Dict');
            return typed(`self.safe_dict_k_or_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value')})`, 'OptDict');
        }
        const k = toScalarArg(printExpr(ctx, rawIrArgs[1]));
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_dict_or_o(${toKeyReadArg(obj)}, ${k}, Value::Null)`, 'OptDict');
        if (isEmptyDictDef) return typed(`self.safe_dict_or(${toKeyReadArg(obj)}, ${k}, Value::Null)`, 'Dict');
        const def = printExpr(ctx, defIr);
        if (def.ty === 'Dict' || def.ty === 'IndexMap') return typed(`self.safe_dict_or(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value')})`, 'Dict');
        return typed(`self.safe_dict_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value')})`, 'OptDict');
    }
    if (m === 'safeDict2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
        const defIr = rawIrArgs[3];
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'OptDict');
        if (defIr.kind === 'dictLit' && defIr.entries.length === 0) return typed(`self.safe_dict2_t(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'Dict');
        const def = printExpr(ctx, defIr);
        if (def.ty === 'Dict' || def.ty === 'IndexMap') {
            return typed(`(if let Some(__d) = self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2}) { __d } else { ${coerce(def, 'Dict')} })`, 'Dict');
        }
        return typed(`(if let Some(__d) = self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2}) { Some(__d) } else { ${coerce(def, 'OptDict')} })`, 'OptDict');
    }
    if (m === 'safeDictN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const defIr = rawIrArgs[2];
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptDict');
        if (defIr.kind === 'dictLit' && defIr.entries.length === 0) return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[]).unwrap_or_default()`, 'Dict');
        return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[${coerce(printExpr(ctx, defIr), 'Value')}])`, 'OptDict');
    }

    // ---- safeList / safeList2 / safeListN ----
    if (m === 'safeList') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = rawIrArgs[2];
        const isEmptyArrDef = defIr?.kind === 'arrayLit' && defIr.elements.length === 0;
        const keyLit = rawIrArgs[1]?.kind === 'strLit' ? rawIrArgs[1].value : null;
        if (keyLit !== null) {
            if (!defIr || isNullLit(defIr)) return typed(`self.safe_list_k_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'OptList');
            if (isEmptyArrDef) return typed(`self.safe_list_k_t(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'List');
            const def = printExpr(ctx, defIr);
            if (def.ty === 'List' || def.ty === 'VecValue') return typed(`self.safe_list_k_or(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value')})`, 'List');
            return typed(`self.safe_list_k_or_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value')})`, 'OptList');
        }
        const k = toScalarArg(printExpr(ctx, rawIrArgs[1]));
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_list_o(${toKeyReadArg(obj)}, ${k})`, 'OptList');
        if (isEmptyArrDef) return typed(`self.safe_list_t(${toKeyReadArg(obj)}, ${k})`, 'List');
        const def = printExpr(ctx, defIr);
        if (def.ty === 'List' || def.ty === 'VecValue') return typed(`self.safe_list_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value')}).unwrap_or_default()`, 'List');
        return typed(`self.safe_list_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value')})`, 'OptList');
    }
    if (m === 'safeList2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
        const defIr = rawIrArgs[3];
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_list2_o(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'OptList');
        if (defIr.kind === 'arrayLit' && defIr.elements.length === 0) return typed(`self.safe_list2_t(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'List');
        return typed(`self.safe_list2_or(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${coerce(printExpr(ctx, defIr), 'Value')})`, 'List');
    }
    if (m === 'safeListN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const defIr = rawIrArgs[2];
        if (!defIr || isNullLit(defIr)) return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptList');
        if (defIr.kind === 'arrayLit' && defIr.elements.length === 0) return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[]).unwrap_or_default()`, 'List');
        return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[${coerce(printExpr(ctx, defIr), 'Value')}])`, 'OptList');
    }

    // ---- safeInteger* / safeTimestamp* ----
    if (m === 'safeInteger' || m === 'safeInteger2' || m === 'safeIntegerN' || m === 'safeIntegerProduct' || m === 'safeIntegerProduct2' || m === 'safeIntegerProductN' || m === 'safeTimestamp' || m === 'safeTimestamp2' || m === 'safeTimestampN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        let call: string;
        let defIdx: number;
        if (m === 'safeInteger') {
            defIdx = 2;
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.safe_integer_k(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, &[])`
                : `self.safe_integer(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, &[])`;
        } else if (m === 'safeInteger2') {
            defIdx = 3;
            call = `self.safe_integer2(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}, &[])`;
        } else if (m === 'safeIntegerN') {
            defIdx = 2;
            call = `self.safe_integer_n(${toKeyReadArg(obj)}, ${lookupKeys(ctx, rawIrArgs[1])}, &[])`;
        } else if (m === 'safeIntegerProduct') {
            defIdx = 3;
            const factor = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.safe_integer_product_k(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, ${factor}, &[])`
                : `self.safe_integer_product(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${factor}, &[])`;
        } else if (m === 'safeIntegerProduct2') {
            defIdx = 4;
            const factor = coerce(printExpr(ctx, rawIrArgs[3]), 'Value');
            call = `self.safe_integer_product2(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}, ${factor}, &[])`;
        } else if (m === 'safeIntegerProductN') {
            defIdx = 3;
            const factor = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
            call = `self.safe_integer_product_n(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${factor}, &[])`;
        } else if (m === 'safeTimestamp') {
            defIdx = 2;
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.safe_timestamp_k(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, &[])`
                : `self.safe_timestamp(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, &[])`;
        } else if (m === 'safeTimestamp2') {
            defIdx = 3;
            call = `self.safe_timestamp2(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}, &[])`;
        } else {
            defIdx = 2;
            call = `self.safe_timestamp_n(${toKeyReadArg(obj)}, ${lookupKeys(ctx, rawIrArgs[1])}, &[])`;
        }
        const defIr = rawIrArgs[defIdx];
        if (!defIr || isNullLit(defIr)) {
            return typed(`${call}.as_i64()`, 'OptI64');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'i64') {
            return typed(`${call}.as_i64().unwrap_or(${def.code})`, 'i64');
        }
        return typed(`${call}.as_i64().or(${coerce(def, 'OptI64')})`, 'OptI64');
    }

    // ---- safeNumber* / safeFloat* ----
    if (m === 'safeNumber' || m === 'safeNumber2' || m === 'safeNumberN' || m === 'safeFloat' || m === 'safeFloat2' || m === 'safeFloatN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        let call: string;
        let defIdx: number;
        if (m === 'safeNumber' || m === 'safeFloat') {
            defIdx = 2;
            const kfn = m === 'safeNumber' ? 'safe_number_k' : 'safe_float_k';
            const dfn = m === 'safeNumber' ? 'safe_number' : 'safe_float';
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.${kfn}(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, &[])`
                : `self.${dfn}(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, &[])`;
        } else if (m === 'safeNumber2' || m === 'safeFloat2') {
            defIdx = 3;
            const fn = m === 'safeNumber2' ? 'safe_number2' : 'safe_float2';
            call = `self.${fn}(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, ${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}, &[])`;
        } else {
            defIdx = 2;
            const fn = m === 'safeNumberN' ? 'safe_number_n' : 'safe_float_n';
            call = `self.${fn}(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value')}, &[])`;
        }
        const defIr = rawIrArgs[defIdx];
        if (!defIr || isNullLit(defIr)) {
            return typed(`${call}.as_f64()`, 'OptF64');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'f64' || def.ty === 'i64') {
            return typed(`${call}.as_f64().unwrap_or(${coerce(def, 'f64')})`, 'f64');
        }
        return typed(`${call}.as_f64().or(${coerce(def, 'OptF64')})`, 'OptF64');
    }

    // ---- parseNumber / safeNumberOmitZero / safeIntegerOmitZero / safeSymbol ----
    if (m === 'parseNumber') {
        const val = printExpr(ctx, rawIrArgs[0]);
        const defIr = rawIrArgs[1];
        if (!defIr || isNullLit(defIr)) {
            return typed(`self.parse_number(${toScalarArg(val)}, &[]).as_f64()`, 'OptF64');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'f64' || def.ty === 'i64') {
            return typed(`self.parse_number(${toScalarArg(val)}, &[]).as_f64().unwrap_or(${coerce(def, 'f64')})`, 'f64');
        }
        return typed(`self.parse_number(${toScalarArg(val)}, &[]).as_f64().or(${coerce(def, 'OptF64')})`, 'OptF64');
    }
    if (m === 'safeNumberOmitZero') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const key = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const defIr = rawIrArgs[2];
        if (!defIr || isNullLit(defIr)) {
            return typed(`self.safe_number_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_f64()`, 'OptF64');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'f64' || def.ty === 'i64') {
            return typed(`self.safe_number_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_f64().unwrap_or(${coerce(def, 'f64')})`, 'f64');
        }
        return typed(`self.safe_number_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_f64().or(${coerce(def, 'OptF64')})`, 'OptF64');
    }
    if (m === 'safeIntegerOmitZero') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const key = coerce(printExpr(ctx, rawIrArgs[1]), 'Value');
        const defIr = rawIrArgs[2];
        if (!defIr || isNullLit(defIr)) {
            return typed(`self.safe_integer_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_i64()`, 'OptI64');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'i64') {
            return typed(`self.safe_integer_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_i64().unwrap_or(${def.code})`, 'i64');
        }
        return typed(`self.safe_integer_omit_zero(${toKeyReadArg(obj)}, ${key}, &[]).as_i64().or(${coerce(def, 'OptI64')})`, 'OptI64');
    }
    if (m === 'safeSymbol') {
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(args[0], 'opt_str', 0, bindings);
        const a1 = convertTypedArgToBaseArg(args[1], 'opt_market', 1, bindings);
        const rest = args.slice(2).map((x) => coerce(x, 'Value')).join(', ');
        const call = `self.safe_symbol(${a0}, ${a1}, &[${rest}]).as_text().map(std::borrow::Cow::into_owned)`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'OptString');
    }

    // ---- safeValue / safeValue2 / safeValueN ----
    if (m === 'safeValue' || m === 'safeValue2' || m === 'safeValueN') {
        // Native lookup on WS BookMap / CacheMap / CacheShelf
        if (m === 'safeValue' && rawIrArgs.length === 2) {
            const target = rawIrArgs[0];
            const k = printExpr(ctx, rawIrArgs[1]);
            if (target.kind === 'propGet' && target.target.kind === 'thisRef') {
                const field = exchangeField(ctx, target.prop);
                if (field?.kind === 'book_map') return typed(`self.${field.rustField}.lookup(${toCacheKeyRef(k)})`, 'OptBook');
                if (field?.kind === 'cache_map') return typed(`self.${field.rustField}.lookup(${toCacheKeyRef(k)})`, 'OptCache');
            }
            if (target.kind === 'dictGet' && target.target.kind === 'propGet' && target.target.target.kind === 'thisRef') {
                const field = EXCHANGE_FIELDS[target.target.prop];
                if (field?.kind === 'cache_shelf') {
                    const sym = printExpr(ctx, target.key);
                    return typed(`self.${field.rustField}.shelf_text(${toCacheKeyRef(sym)}).lookup(${toCacheKeyRef(k)})`, 'OptCache');
                }
            }
        }
        const obj = printExpr(ctx, rawIrArgs[0]);
        if (m === 'safeValue') {
            const def = rawIrArgs[2] ? `&[${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}]` : '&[]';
            if (rawIrArgs[1]?.kind === 'strLit') {
                return typed(`self.safe_value_k(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, ${def})`, 'Value');
            }
            return typed(`self.safe_value(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, ${def})`, 'Value');
        }
        if (m === 'safeValue2') {
            const k1 = toScalarArg(printExpr(ctx, rawIrArgs[1]));
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value');
            const def = rawIrArgs[3] ? `&[${coerce(printExpr(ctx, rawIrArgs[3]), 'Value')}]` : '&[]';
            return typed(`self.safe_value2(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${def})`, 'Value');
        }
        const keys = lookupKeys(ctx, rawIrArgs[1]);
        const def = rawIrArgs[2] ? `&[${coerce(printExpr(ctx, rawIrArgs[2]), 'Value')}]` : '&[]';
        return typed(`self.safe_value_n(${toKeyReadArg(obj)}, ${keys}, ${def})`, 'Value');
    }

    return null;
}

// ---------------------------------------------------------------------------
// `this.method(...)` dispatch
// ---------------------------------------------------------------------------

function convertTypedArgToUnifiedParam(arg: TypedExpr, rustSigType: string): { binding?: string; expr: string } {
    switch (rustSigType) {
    case 'impl Into<crate::Params> + Send':
        return { expr: `crate::Params::from(${coerce(arg, 'Value')})` };
    case 'Option<Vec<String>>':
        return { expr: coerce(arg, 'OptVecString') };
    case 'Vec<String>':
        return { expr: coerce(arg, 'VecString') };
    case 'Option<i64>':
        return { expr: coerce(arg, 'OptI64') };
    case 'i64':
        return { expr: coerce(arg, 'i64') };
    case 'Option<f64>':
        return { expr: coerce(arg, 'OptF64') };
    case 'f64':
        return { expr: coerce(arg, 'f64') };
    case 'Option<bool>':
        return { expr: coerce(arg, 'OptBool') };
    case 'bool':
        return { expr: coerce(arg, 'bool') };
    case 'Option<&str>': {
        if (arg.ty === 'StrRef' || arg.ty === 'OptStrRef') {
            return { expr: toOptStrArg(arg) };
        }
        return { binding: coerce(arg, 'OptString'), expr: '__BIND__.as_deref()' };
    }
    case '&str': {
        if (arg.ty === 'StrRef') {
            return { expr: arg.code };
        }
        return { binding: coerce(arg, 'String'), expr: '__BIND__.as_str()' };
    }
    default:
        return { expr: coerce(arg, 'Value') };
    }
}

function defaultForParamTy(ty: RustTy): string {
    switch (ty) {
    case 'OptString': case 'OptStrRef': case 'OptI64': case 'OptF64': case 'OptBool':
    case 'OptDict': case 'OptList': case 'OptVecString': case 'OptBytes':
    case 'OptMarket': case 'OptMarketRef': case 'OptCurrency': case 'OptCurrencyRef':
    case 'OptCache': case 'OptBook':
        return 'None';
    case 'Dict': return 'crate::value::Dict::default()';
    case 'List': return 'crate::value::List::default()';
    case 'String': return 'String::new()';
    case 'StrRef': return '""';
    case 'i64': return '0i64';
    case 'f64': return '0.0f64';
    case 'bool': return 'false';
    default: return 'Value::Null';
    }
}

function convertTypedArgToBaseArg(arg: TypedExpr | undefined, kind: BaseArgKind, idx: number, bindings: string[]): string {
    const a = arg ?? typed('Value::Null', 'Value');
    switch (kind) {
    case 'val': return coerce(a, 'Value');
    case 'into_val': return toIntoValueArg(a);
    case 'key_read': return toKeyReadArg(a);
    case 'scalar': return toScalarArg(a);
    case 'rows': return toRowsArg(a);
    case 'extend_head': return toExtendHeadArg(a);
    case 'omit_source': return toOmitSourceArg(a);
    case 'encode_op': return toEncodeOperandArg(a);
    case 'bytes': return coerce(a, 'Bytes');
    case 'err_msg': return toErrorMsgArg(a);
    case 'ws_hash_list':
        if (a.ty === 'List') return `&(${a.code})`;
        return coerce(a, 'Value');
    case 'in_array_needle':
        if (a.ty === 'String' || a.ty === 'OptString' || a.ty === 'i64' || a.ty === 'OptI64' || a.ty === 'f64' || a.ty === 'bool' || a.ty === 'Value') {
            return `&(${a.code})`;
        }
        if (a.ty === 'StrRef') return a.code;
        return coerce(a, 'Value');
    case 'container_arg':
        if (a.ty === 'List' || a.ty === 'OptList' || a.ty === 'Dict' || a.ty === 'OptDict' || a.ty === 'VecValue' || a.ty === 'VecString' || a.ty === 'OptVecString' || a.ty === 'IndexMap' || a.ty === 'Value') {
            return `&(${a.code})`;
        }
        return coerce(a, 'Value');
    case 'ref_val': {
        const t = `__ba${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'Value')};`);
        return `&${t}`;
    }
    case 'str': {
        if (a.ty === 'StrRef') return a.code;
        const t = `__ba${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'String')};`);
        return `${t}.as_str()`;
    }
    case 'opt_str': {
        if (!arg) return 'None::<&str>';
        if (a.ty === 'StrRef') return `Some(${a.code})`;
        if (a.ty === 'OptStrRef') return a.code;
        const t = `__ba${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptString')};`);
        return `${t}.as_deref()`;
    }
    case 'opt_market': {
        if (!arg) return 'None::<&crate::types::Market>';
        if (a.ty === 'MarketRef') return `Some(${a.code})`;
        if (a.ty === 'OptMarketRef') return a.code;
        if (a.ty === 'Market') {
            const t = `__bm${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        const t = `__bm${idx}`;
        bindings.push(`let ${t}: Option<crate::types::Market> = ${coerce(a, 'OptMarket')};`);
        return `${t}.as_ref()`;
    }
    case 'opt_currency': {
        if (!arg) return 'None::<&crate::types::Currency>';
        if (a.ty === 'CurrencyRef') return `Some(${a.code})`;
        if (a.ty === 'OptCurrencyRef') return a.code;
        if (a.ty === 'Currency') {
            const t = `__bc${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        const t = `__bc${idx}`;
        bindings.push(`let ${t}: Option<crate::types::Currency> = ${coerce(a, 'OptCurrency')};`);
        return `${t}.as_ref()`;
    }
    case 'bool': return arg ? coerce(arg, 'bool') : 'false';
    case 'i64': return coerce(a, 'i64');
    case 'opt_i64': return arg ? coerce(a, 'OptI64') : 'None::<i64>';
    case 'f64': return coerce(a, 'f64');
    case 'opt_f64': return arg ? coerce(a, 'OptF64') : 'None::<f64>';
    case 'dict': return coerce(a, 'Dict');
    case 'opt_dict': {
        if (!arg) return 'None::<&crate::value::Dict>';
        if (a.ty === 'Dict') {
            const t = `__bd${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        const t = `__bd${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptDict')};`);
        return `${t}.as_ref()`;
    }
    case 'ref_map': case 'opt_ref_map': {
        const t = `__bd${idx}`;
        if (kind === 'opt_ref_map') {
            bindings.push(`let ${t} = ${coerce(a, 'OptDict')};`);
            return `${t}.as_deref()`;
        }
        bindings.push(`let ${t} = ${coerce(a, 'Dict')};`);
        return `${t}.as_ref()`;
    }
    case 'list': return coerce(a, 'List');
    case 'opt_vec_val': {
        if (!arg) return 'None::<&Vec<Value>>';
        const t = `__bv${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptList')};`);
        return `if let Some(__l) = ${t}.as_ref() { Some(__l.as_ref()) } else { None }`;
    }
    case 'ref_slice': {
        const t = `__bs${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'List')};`);
        return `${t}.as_slice()`;
    }
    case 'side': return coerce(a, 'Side');
    case 'mut_side': {
        if (a.ty === 'SideRef') return a.code;
        const t = `__bsd${idx}`;
        bindings.push(`let mut ${t} = ${coerce(a, 'Side')};`);
        return `&mut ${t}`;
    }
    default:
        return assertNever(kind, 'convertTypedArgToBaseArg');
    }
}

function needsMutableReceiver(ctx: RustMethodContext, node: IRExpr): boolean {
    return someIRNode(node, (e) => {
        if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef') {
            if (e.isImplicitApi || ctx.mutatingMethods.has(e.method) || BASE_MUT_SELF_METHODS.has(e.method)) return true;
            if (ctx.parentExchangeId && e.calleeSig?.declaringClass === ctx.parentExchangeId) return true;
        }
        return false;
    });
}

function ownCall(ctx: RustMethodContext, method: IRMethod, args: string[]): string {
    const name = rustMethodIdent(method.name);
    const call = ctx.base ? ctx.base.qualify(name, args) : `self.${name}(${args.join(', ')})`;
    if (!method.isAsync) return call;
    return ctx.recursiveCalls.has(method.name) ? `Box::pin(${call}).await` : `${call}.await`;
}

const SAFE_TRADE_EXTRA_KEYS = ['fee', 'fees', 'amount', 'price', 'cost'] as const;

function unwrapDictLit(expr: IRExpr): Extract<IRExpr, { kind: 'dictLit' }> | undefined {
    let cur = expr;
    while (cur.kind === 'paren' || cur.kind === 'cast') cur = cur.expr;
    return cur.kind === 'dictLit' ? cur : undefined;
}

function printDictLit(
    ctx: RustMethodContext,
    expr: Extract<IRExpr, { kind: 'dictLit' }>,
    extraKeys?: readonly string[],
): TypedExpr {
    if (expr.entries.length === 0) {
        return typed('crate::value::Dict::default()', 'Dict');
    }
    const keys = new Set<string>();
    for (const entry of expr.entries) {
        if (!entry.spread && entry.key.kind === 'strLit') {
            keys.add(entry.key.value);
        }
    }
    if (extraKeys && keys.size > 0) {
        for (const field of extraKeys) keys.add(field);
    }
    // Three entries already fit in the first allocation of a small map.
    const init = keys.size > 3
        ? `let mut __m = indexmap::IndexMap::with_capacity(${keys.size});`
        : 'let mut __m = indexmap::IndexMap::new();';
    const parts: string[] = [init];
    for (const entry of expr.entries) {
        if (entry.spread) {
            const v = printExpr(ctx, entry.value);
            if (v.ty === 'Dict' || v.ty === 'IndexMap') {
                parts.push(`for (__k, __v) in (${v.code}).iter() { __m.insert(__k.clone(), __v.clone()); }`);
            } else {
                parts.push(`if let Value::Dict(__sp) = ${coerce(v, 'Value')} { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
            }
        } else if (entry.key.kind === 'strLit') {
            const v = coerce(printExpr(ctx, entry.value), 'Value');
            parts.push(`__m.insert(${escapeRustString(entry.key.value)}.to_string(), ${v});`);
        } else {
            const k = coerce(printExpr(ctx, entry.key), 'String');
            const v = coerce(printExpr(ctx, entry.value), 'Value');
            parts.push(`__m.insert(${k}, ${v});`);
        }
    }
    return typed(`{ ${parts.join(' ')} std::sync::Arc::new(__m) }`, 'Dict');
}

function printThisMethodCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited: boolean): TypedExpr {
    const m = expr.method;
    const snake = rustMethodIdent(m);
    const printCallArg = (a: IRExpr, idx: number): TypedExpr => {
        if (m === 'safeTrade' && idx === 0) {
            const dict = unwrapDictLit(a);
            if (dict) return printDictLit(ctx, dict, SAFE_TRADE_EXTRA_KEYS);
        }
        return printExpr(ctx, a);
    };

    // Rust borrows the receiver before the arguments. Finish any nested
    // mutation first, keeping the arguments in their original source order.
    if (!expr.isImplicitApi && expr.args.some(a => needsMutableReceiver(ctx, a))) {
        const bindings: string[] = [];
        const args = expr.args.map((a, idx): IRExpr => {
            if (a.kind === 'strLit' || a.kind === 'boolLit' || a.kind === 'intLit' || isNullLit(a)) return a;
            const value = printCallArg(a, idx);
            const name = freshTmp(ctx, '__arg');
            bindings.push(`let ${name} = ${value.code};`);
            ctx.vars.set(name, value.ty);
            return { kind: 'varRef', name, type: a.type };
        });
        const call = printThisMethodCall(ctx, { ...expr, args }, awaited);
        return typed(`{ ${bindings.join(' ')} ${call.code} }`, call.ty);
    }

    // 0. Native typed safe_* / extend / deepExtend / omit
    const safeRes = tryPrintTypedSafeOrMergeCall(ctx, expr);
    if (safeRes) return safeRes;

    const args = expr.args.map((a, idx) => printCallArg(a, idx));

    if (ctx.base) {
        if (m === 'handleBookDelta') return typed(`self.handle_book_delta(&mut ${coerce(args[0], 'OptBook')}, ${coerce(args[1], 'Value')})`, 'Void');
        if (m === 'handleDelta' && expr.args[0].kind === 'varRef' && args[0].ty === 'Side') {
            return typed(`self.handle_delta(&mut ${rustIdent(expr.args[0].name)}, ${coerce(args[1], 'Value')})`, 'Void');
        }
        if (snake === 'proxy' || snake.endsWith('_proxy_callback') || snake === 'proxy_url_callback') {
            return typed(`self.${snake}_fn(${args.map(a => coerce(a, 'Value')).join(', ')})`, 'Value');
        }
    }
    if (m === 'isDictionary') {
        return typed(`(${coerce(args[0], 'Value')}).as_map().is_some()`, 'bool');
    }
    if (m === 'sum' && args.length && args.every(a => ['i64', 'OptI64', 'f64', 'OptF64'].includes(a.ty))) {
        const integral = args.every(a => unwrapOptionalTy(a.ty) === 'i64');
        const scalar = integral ? 'i64' : 'f64';
        if (!args.some(a => isOptionalTy(a.ty))) {
            return typed(`(${args.map(a => `(${coerce(a, scalar)})`).join(' + ')})`, scalar);
        }
        const optional = integral ? 'OptI64' : 'OptF64';
        const names = args.map((_, i) => `__n${i}`);
        const operands = args.map(a => coerce(a, optional)).join(', ');
        return typed(`(if let (${names.map(n => `Some(${n})`).join(', ')},) = (${operands},) { Some(${names.join(' + ')}) } else { None })`, optional);
    }
    // filterByArray is indexed by default. A literal flag selects the runtime's
    // corresponding native container overload; a dynamic flag stays polymorphic.
    if (m === 'filterByArray' && (expr.args.length < 4 || expr.args[3].kind === 'boolLit')) {
        const indexed = expr.args.length < 4 || (expr.args[3].kind === 'boolLit' && expr.args[3].value);
        const values = args[2] ? toIntoValueArg(args[2]) : 'Value::Null';
        return typed(`self.filter_by_array_${indexed ? 'dict' : 'list'}(${toRowsArg(args[0])}, ${coerce(args[1], 'Value')}, ${values})`, indexed ? 'Dict' : 'List');
    }
    // 1. Implicit REST API endpoint call. A REST subclass inherits its
    // endpoint wrappers from the concrete REST parent, not ExchangeBase.
    if (expr.isImplicitApi) {
        const argBindings = args.map((a, i) => `let __a${i} = ${coerce(a, 'Value')};`).join(' ');
        const argRefs = args.map((_, i) => `&__a${i}`).join(', ');
        if (!ctx.isWs && ctx.parentExchangeId && expr.calleeSig?.declaringClass === ctx.parentExchangeId) {
            return typed(`{ ${argBindings} crate::types::IntoRaw::into_raw(self.parent.${snake}(&[${argRefs}]).await) }`, 'Value');
        }
        return typed(`{ ${argBindings} self.call_method(Value::Str(${escapeRustString(snake)}.into()), &[${argRefs}]).await }`, 'Value');
    }

    // 2. Own method defined on this class
    const own = ctx.ownMethods.get(m);
    if (own) {
        if (TYPED_UNIFIED_METHODS.has(own.name)) {
            const specs = own.params.map((p, idx) => buildTypedParamSpec(p, idx === own.params.length - 1));
            const bindings: string[] = [];
            const callArgs: string[] = [];
            for (let i = 0; i < specs.length; i++) {
                const a = args[i] ?? typed('Value::Null', 'Value');
                const fromValue = specs[i].fromValue;
                const conv = fromValue ? { expr: fromValue(coerce(a, 'Value')) } : convertTypedArgToUnifiedParam(a, specs[i].rustSigType);
                if (conv.binding) {
                    const tmp = `__ua${i}`;
                    bindings.push(`let ${tmp} = ${conv.binding};`);
                    callArgs.push(conv.expr.replace('__BIND__', tmp));
                } else {
                    callArgs.push(conv.expr);
                }
            }
            const call = ownCall(ctx, own, callArgs);
            const wrapped = `crate::types::IntoRaw::into_raw(${call})`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${wrapped} }` : wrapped, 'Value');
        }
        const sig = ctx.ownMethodSigs.get(m)!;
        if (snake === 'handle_delta') {
            const a0 = args[0] ?? typed('Value::Null', 'Value');
            const a1 = args[1] ? coerce(args[1], 'Value') : 'Value::Null';
            if (a0.ty === 'SideRef') {
                return typed(`{ self.handle_delta(${a0.code}, ${a1}); }`, 'Void');
            }
            return typed(`{ let mut __s = ${coerce(a0, 'Side')}; self.handle_delta(&mut __s, ${a1}); }`, 'Void');
        }
        const callArgs: string[] = [];
        for (let i = 0; i < sig.paramTys.length; i++) {
            const pty = sig.paramTys[i];
            const pDef = own.params[i]?.defaultValue;
            if (i < args.length && !(isNullLit(expr.args[i]) && pDef && !isNullLit(pDef))) {
                callArgs.push(coerce(args[i], pty));
            } else if (pDef && !isNullLit(pDef)) {
                callArgs.push(coerce(printExpr(ctx, pDef), pty));
            } else {
                callArgs.push(defaultForParamTy(pty));
            }
        }
        const call = ownCall(ctx, own, callArgs);
        return typed(call, sig.retTy);
    }

    // 3. Inherited REST or Pro method. Base runtime calls must still go
    // through this receiver so its virtual slots can override the default.
    const declClass = expr.calleeSig?.declaringClass;
    // On Pro -> Pro -> REST the parent does not own the REST parser.
    // The base trait forwards its native signature through derived_parent.
    const virtualParent = ctx.parentIsWs && DERIVED_EXCHANGE_SLOTS[snake] && BASE_CALL_SPECS[m];
    if (!virtualParent && ctx.parentExchangeId && declClass && declClass !== 'Exchange' && declClass !== 'BaseExchange') {
        if (m === 'market') {
            return typed(`self.parent.market(${toStrArg(args[0])}).expect("market")`, 'Market');
        }
        if (TYPED_UNIFIED_METHODS.has(m)) {
            const bindings = args.map((a, i) => `let __pa${i} = ${coerce(a, 'Value')};`).join(' ');
            const argList = args.map((_, i) => `__pa${i}`).join(', ');
            return typed(`{ ${bindings} self.parent.call_dynamic(${escapeRustString(snake)}, &[${argList}]).await }`, 'Value');
        }
        const cs = expr.calleeSig!;
        const parentSig = deriveNonUnifiedSig(
            cs.params.map((p) => ({ name: p.name, type: p.type, rawTypeName: p.rawTypeName, isOptional: p.isOptional })),
            cs.returnType,
            cs.rawReturnTypeName,
            m,
            false,
        );
        const callArgs: string[] = [];
        for (let i = 0; i < parentSig.paramTys.length; i++) {
            const pty = parentSig.paramTys[i];
            if (i < args.length) {
                callArgs.push(coerce(args[i], pty));
            } else {
                callArgs.push(defaultForParamTy(pty));
            }
        }
        const isAsync = Boolean(cs.isAsync) || awaited;
        return typed(`self.parent.${snake}(${callArgs.join(', ')})${isAsync ? '.await' : ''}`, parentSig.retTy);
    }

    // 4. Special-case loadMarkets(reload, params)
    if (m === 'loadMarkets') {
        const reloadExpr = args[0] ? coerce(args[0], 'bool') : 'false';
        const paramsExpr = args[1] ? `crate::Params::from(${coerce(args[1], 'Value')})` : 'crate::Params::none()';
        return typed(`crate::types::IntoRaw::into_raw(self.load_markets(${reloadExpr}, ${paramsExpr}).await)`, 'Value');
    }

    // 5. Known ExchangeBase / ExchangeRuntime / ExchangeStubs method
    const spec: BaseCallSpec | undefined = m === 'hash' && expr.args[2]?.kind === 'strLit' && expr.args[2].value === 'binary'
        ? { rustName: 'hash_binary', fixedArgs: ['into_val', 'str'], retTy: 'Bytes' } : ctx.base?.calls.get(m) ?? BASE_CALL_SPECS[m];
    if (spec) {
        const tryHelper = ctx.inTrySync && spec.tryHelper;
        const rustFn = (tryHelper ? 'try_' : '') + (spec.rustName ?? snake);
        const bindings: string[] = [];
        const callParts: string[] = [];
        for (let i = 0; i < spec.fixedArgs.length; i++) {
            callParts.push(convertTypedArgToBaseArg(args[i], spec.fixedArgs[i], i, bindings));
        }
        if (spec.restKind === 'slice_val') {
            const rest = args.slice(spec.fixedArgs.length).map((x) => coerce(x, 'Value'));
            if (m === 'delay') {
                bindings.push(`let __scheduled = [${rest.join(', ')}];`);
                callParts.push('&__scheduled');
            } else {
                callParts.push(`&[${rest.join(', ')}]`);
            }
        } else if (spec.restKind === 'slice_ref_val') {
            const rest = args.slice(spec.fixedArgs.length);
            const rRefs: string[] = [];
            for (let j = 0; j < rest.length; j++) {
                bindings.push(`let __br${j} = ${coerce(rest[j], 'Value')};`);
                rRefs.push(`&__br${j}`);
            }
            callParts.push(`&[${rRefs.join(', ')}]`);
        }
        const isAsync = Boolean(spec.isAsync) || awaited;
        let call = ctx.base ? ctx.base.qualify(rustFn, callParts) : `self.${rustFn}(${callParts.join(', ')})`;
        // delay only queues a timer and never suspends.
        if (m === 'delay' && !ctx.isAsync) call = `futures::FutureExt::now_or_never(${call}).expect("queue timer")`;
        else if (isAsync) call += '.await';
        if (tryHelper) {
            const fail = `break '${ctx.tryLabel!} Err(__e)`;
            call = spec.retTy === 'Void'
                ? `if let Err(__e) = ${call} { ${fail}; }`
                : `match ${call} { Ok(__v) => __v, Err(__e) => ${fail} }`;
        } else if (spec.unwrapResult) {
            call = `match ${call} { Ok(__v) => __v, Err(__e) => panic!("{}", __e) }`;
        }
        if (spec.wrapResult) call = spec.wrapResult(call);
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, spec.retTy);
    }

    // 6. Fallback for any other ExchangeBase method
    if (awaited || expr.calleeSig?.isAsync) {
        const bindings = args.map((a, i) => `let __da${i} = ${coerce(a, 'Value')};`).join(' ');
        const argList = args.map((_, i) => `__da${i}`).join(', ');
        return typed(`{ ${bindings} self.call_dynamic(${escapeRustString(snake)}, &[${argList}]).await }`, 'Value');
    }
    const rawArgs = args.map((a) => coerce(a, 'Value'));
    const call = `self.${snake}(${rawArgs.join(', ')})`;
    return expr.calleeSig?.returnType?.kind === 'void' ? typed(`{ ${call}; }`, 'Void') : typed(call, 'Value');
}

function printSuperCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'superCall' }>): TypedExpr {
    const m = expr.method;
    const snake = rustMethodIdent(m);
    const args = expr.args.map((a) => printExpr(ctx, a));
    if (ctx.parentExchangeId) {
        if (m === 'describe' || m === 'describeData') return typed(`self.parent.${snake}()`, 'Dict');
        if (m === 'onError' || m === 'onClose') {
            return typed(`self.parent.${snake}(&[${args.map(a => coerce(a, 'Value')).join(', ')}])`, 'Value');
        }
        if (m === 'loadMarkets') {
            const reload = args[0] ? coerce(args[0], 'bool') : 'false';
            const params = args[1] ? coerce(args[1], 'Value') : 'Value::Null';
            return typed(`crate::types::IntoRaw::into_raw(self.parent.load_markets(${reload}, ${params}).await)`, 'Value');
        }
        const cs = expr.calleeSig;
        if (!cs) throw new Error(`Missing parent signature for ${m}`);
        const sig = deriveNonUnifiedSig(cs.params, cs.returnType, cs.rawReturnTypeName, m, ctx.parentIsWs);
        const parts = sig.paramTys.map((ty, i) => args[i] ? coerce(args[i], ty) : defaultForParamTy(ty));
        return typed(`self.parent.${snake}(${parts.join(', ')})${cs.isAsync ? '.await' : ''}`, sig.retTy);
    }
    if (m === 'describe' && ctx.isPrediction && !ctx.base) return typed('PredictionBase::describe(self)', 'Dict');
    const spec = SUPER_CALL_SPECS[m];
    if (!spec) throw new Error(`Missing base super shim for ${m}`);
    const bindings: string[] = [];
    const parts = spec.fixedArgs.map((kind, i) => convertTypedArgToBaseArg(args[i], kind, i, bindings));
    const call = `self.super_${snake}(${parts.join(', ')})${spec.isAsync ? '.await' : ''}`;
    return typed(bindings.length ? `{ ${bindings.join(' ')} ${call} }` : call, spec.retTy);
}

function printStaticCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'staticCall' }>): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    if (expr.className === 'Precise') {
        const bindings: string[] = [];
        const refs: string[] = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a.ty === 'StrRef') {
                refs.push(a.code);
            } else if (a.ty === 'String' || a.ty === 'OptString' || a.ty === 'Value') {
                bindings.push(`let __p${i} = ${a.code};`);
                refs.push(`&__p${i}`);
            } else {
                bindings.push(`let __p${i} = ${coerce(a, 'Value')};`);
                refs.push(`&__p${i}`);
            }
        }
        const method = expr.method === 'stringDiv' && args.length === 3 ? 'stringDivPrec' : expr.method;
        const call = `crate::precise::Precise::${method}(${refs.join(', ')})`;
        const full = bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call;
        if (expr.method === 'stringEq' || expr.method === 'stringEquals' || expr.method === 'stringGt' || expr.method === 'stringGe' || expr.method === 'stringLt' || expr.method === 'stringLe') {
            return typed(`(${full}).as_bool().unwrap_or(false)`, 'bool');
        }
        return typed(`(${full}).as_text().map(std::borrow::Cow::into_owned)`, 'OptString');
    }
    return typed('Value::Null', 'Value');
}

function printFuncCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'funcCall' }>): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    const fnName = expr.name;
    if (fnName === 'ecdsa') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(args[0], 'str', 0, bindings);
        const a1 = convertTypedArgToBaseArg(args[1], 'str', 1, bindings);
        const a2 = convertTypedArgToBaseArg(args[2], 'str', 2, bindings);
        const a3 = convertTypedArgToBaseArg(args[3], 'opt_str', 3, bindings);
        return typed(`{ ${bindings.join(' ')} self.ecdsa(${a0}, ${a1}, ${a2}, ${a3}) }`, 'Dict');
    }
    if (fnName === 'hash') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(args[0], 'into_val', 0, bindings);
        const a1 = convertTypedArgToBaseArg(args[1], 'str', 1, bindings);
        if (expr.args[2]?.kind === 'strLit' && expr.args[2].value === 'binary') {
            return typed(`{ ${bindings.join(' ')} self.hash_binary(${a0}, ${a1}) }`, 'Bytes');
        }
        const rest = args.slice(2).map((x) => coerce(x, 'Value')).join(', ');
        return typed(`{ ${bindings.join(' ')} self.hash(${a0}, ${a1}, &[${rest}]) }`, 'String');
    }
    if (fnName === 'hmac') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(args[0], 'into_val', 0, bindings);
        const a1 = convertTypedArgToBaseArg(args[1], 'into_val', 1, bindings);
        const a2 = convertTypedArgToBaseArg(args[2], 'str', 2, bindings);
        const rest = args.slice(3).map((x) => coerce(x, 'Value')).join(', ');
        return typed(`{ ${bindings.join(' ')} self.hmac(${a0}, ${a1}, ${a2}, &[${rest}]) }`, 'String');
    }
    if (fnName === 'parseInt') {
        const s = args[0] ? coerce(args[0], 'String') : 'String::new()';
        return typed(`(${s}).trim().parse::<i64>().ok()`, 'OptI64');
    }
    if (fnName === 'parseFloat') {
        const s = args[0] ? coerce(args[0], 'String') : 'String::new()';
        return typed(`(${s}).trim().parse::<f64>().ok()`, 'OptF64');
    }
    const rawArgs = args.map((a) => coerce(a, 'Value')).join(', ');
    return typed(`self.${rustMethodIdent(fnName)}(${rawArgs})`, 'Value');
}

function printDynamicCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'dynamicCall' }>, awaited: boolean): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    // `this[method](...)` dispatches by method name, unlike a property read.
    const callee = printExpr(ctx, ctx.base && expr.callee.kind === 'dictGet' && expr.callee.target.kind === 'thisRef'
        ? expr.callee.key : expr.callee);
    if ((ctx.isWs || ctx.isPrediction) && !awaited) {
        const bindings = args.map((a, i) => `let __da${i} = ${coerce(a, 'Value')};`).join(' ');
        const refs = args.map((_, i) => `&__da${i}`).join(', ');
        return typed(`{ let __m = ${coerce(callee, 'Value')}; ${bindings} self.dispatch_ws_handler(&__m, &[${refs}]); }`, 'Void');
    }
    const vals = args.map((a) => coerce(a, 'Value')).join(', ');
    if (ctx.base) return typed(`self.call_dynamic_checked(${coerce(callee, 'Value')}, vec![${vals}]).await`, 'Value');
    return typed(`{ let __m = ${coerce(callee, 'String')}; self.call_dynamic_checked(__m.as_str(), &[${vals}]).await }`, 'Value');
}

function printNewExpr(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'newExpr' }>): TypedExpr {
    const cls = expr.className;
    const args = expr.args.map((a) => printExpr(ctx, a));
    const rest = ctx.restExchangeImports.get(cls);
    if (rest) {
        const config = args.length ? `Some(${coerce(args[0], 'Value')})` : 'None';
        return typed(`${rest}::new(${config})`, 'RestInstance');
    }
    if (ERROR_CONSTRUCTORS[cls]) {
        const msg = args[0] ? toErrorMsgArg(args[0]) : '""';
        return typed(`crate::exchange_errors::${ERROR_CONSTRUCTORS[cls]}(${msg})`, 'ExchangeError');
    }
    if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheBySymbolBySide' || cls === 'ArrayCacheByOutcomeById') {
        const cap = args[0] ? toIntoValueArg(args[0]) : 'Value::Null';
        return typed(`crate::pro::cache::${cls}::new(${cap})`, 'Cache');
    }
    if (cls === 'Precise') {
        const v = args[0] ? coerce(args[0], 'Value') : 'Value::Str("0".into())';
        return typed(`crate::precise::Precise::new(${v})`, 'Precise');
    }
    if (cls === 'OrderBook' || cls === 'IndexedOrderBook' || cls === 'CountedOrderBook') {
        const snap = args[0] ? coerce(args[0], 'Value') : 'Value::Null';
        const depth = args[1] ? coerce(args[1], 'Value') : 'Value::Null';
        return typed(`crate::pro::order_book::Book::from_value(crate::pro::order_book::${cls}::new(${snap}, ${depth}))`, 'Book');
    }
    return typed('Value::Null', 'Value');
}

function printAwaitExpr(ctx: RustMethodContext, inner: IRExpr): TypedExpr {
    if (inner.kind === 'methodCall') {
        return printMethodCall(ctx, inner, true);
    }
    if (inner.kind === 'superCall') return printSuperCall(ctx, inner);
    if (inner.kind === 'dynamicCall') {
        return printDynamicCall(ctx, inner, true);
    }
    if (inner.kind === 'promiseAll') {
        return printPromiseAll(ctx, inner.arg);
    }
    const e = printExpr(ctx, inner);
    // A cached payload of an already awaited spawn is not a WS flight.
    if (e.ty !== 'Value' && e.ty !== 'Flight') return e;
    if (e.ty === 'Flight') {
        return typed(`crate::pro::ws_client::ws_await_flight(${e.code}).await`, 'Value');
    }
    return typed(`crate::pro::ws_client::ws_await_flight(&(${coerce(e, 'Value')})).await`, 'Value');
}

export function printThrowExpr(ctx: RustMethodContext, expr: IRExpr): string {
    if (expr.kind === 'varRef' && ctx.catchVar && expr.name === ctx.catchVar) {
        return `${rustIdent(expr.name)}.message()`;
    }
    if (expr.kind === 'newExpr' && ERROR_CONSTRUCTORS[expr.className]) {
        const fnName = ERROR_CONSTRUCTORS[expr.className];
        const msgArg = expr.args[0] ? toErrorMsgArg(printExpr(ctx, expr.args[0])) : '""';
        return `crate::exchange_errors::${fnName}(${msgArg})`;
    }
    return coerce(printExpr(ctx, expr), 'String');
}
