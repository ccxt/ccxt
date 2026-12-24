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
    type DerivedTraitParamKind,
} from './contracts.js';
import { exchangeField, freshTmp, lookupVarTy, type RustMethodContext } from './context.js';
import {
    borrow,
    canMoveExpr,
    coerce,
    escapeRustString,
    formatArgExpr,
    isCopyTy,
    isOptionalTy,
    isRefTy,
    owned,
    rustIdent,
    rustMethodIdent,
    rustTyToSyntax,
    toCacheKeyRef,
    toEncodeOperandArg,
    toErrorMsgArg,
    toExtendHeadArg,
    toIntoValueArg,
    toKeyReadArg,
    toOmitSourceArg,
    toOptStrArg,
    toOwnedTy,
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

function isValTy(ty: RustTy): boolean {
    return ty === 'Value' || ty === 'ValRef';
}

function isStrLikeTy(ty: RustTy): boolean {
    return ty === 'String' || ty === 'StrRef' || ty === 'OptString' || ty === 'OptStrRef';
}

function clientHandleExpr(ctx: RustMethodContext, recv: TypedExpr): string {
    if (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef') {
        return `(${borrow(recv)})`;
    }
    if (recv.ty === 'ValRef') {
        return `ClientHandle::from_value(${recv.code})`;
    }
    if (recv.ty === 'Value') {
        return `ClientHandle::from_value(&(${recv.code}))`;
    }
    return `ClientHandle::from_value(&(${coerce(recv, 'Value', ctx)}))`;
}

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
    case 'OptDict': case 'OptDictRef': case 'OptList': case 'OptListRef':
    case 'OptVecString': case 'OptBytes':
    case 'OptMarket': case 'OptMarketRef': case 'OptCurrency': case 'OptCurrencyRef':
    case 'OptCache': case 'OptBook':
        return `(${c}).is_some()`;
    case 'Dict': case 'DictRef': case 'IndexMap': case 'List': case 'ListRef':
    case 'VecValue': case 'VecString':
    case 'Bytes': case 'Market': case 'MarketRef': case 'Currency': case 'CurrencyRef':
    case 'ClientHandle': case 'ClientHandleRef': case 'Cache': case 'Book':
    case 'Side': case 'SideRef': case 'Precise': case 'RestInstance': case 'Flight':
    case 'CaughtError': case 'ExchangeError':
    case 'TupleValDict': case 'TupleOptStrDict': case 'TupleStrDict':
    case 'TupleOptBoolDict': case 'TupleOptI64Dict': case 'TupleDictDict':
        return e.place ? 'true' : `{ let _ = ${c}; true }`;
    case 'Void':
        return `{ ${c}; false }`;
    case 'Value':
        return `{ let __v = &(${c}); !matches!(__v, Value::Null | Value::Bool(false) | Value::Int(0)) && __v.as_str() != Some("") && !matches!(__v, Value::Float(__f) if *__f == 0.0 || __f.is_nan()) }`;
    case 'ValRef':
        return `{ let __v: &Value = ${c}; !matches!(__v, Value::Null | Value::Bool(false) | Value::Int(0)) && __v.as_str() != Some("") && !matches!(__v, Value::Float(__f) if *__f == 0.0 || __f.is_nan()) }`;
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
    if (ty === 'ValRef') {
        return `${bang}matches!(${c}, Value::Null)`;
    }
    // Non-optional concrete Rust types are never null.
    return e.place ? (negated ? 'true' : 'false') : `{ let _ = ${c}; ${negated ? 'true' : 'false'} }`;
}

export function typedEqExpr(l: TypedExpr, r: TypedExpr, negated: boolean, ctx?: RustMethodContext): string {
    const op = negated ? '!=' : '==';
    // Same concrete types
    if (l.ty === r.ty) {
        switch (l.ty) {
        case 'String': case 'StrRef': case 'OptString': case 'OptStrRef':
        case 'i64': case 'OptI64': case 'f64': case 'OptF64': case 'bool': case 'OptBool':
        case 'Dict': case 'DictRef': case 'OptDict': case 'OptDictRef': case 'IndexMap':
        case 'List': case 'ListRef': case 'OptList': case 'OptListRef': case 'VecValue':
        case 'VecString': case 'OptVecString': case 'Bytes': case 'OptBytes': case 'Precise':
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
    // Value / &Value compared with String / &str
    if (isValTy(l.ty) && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${l.code}).as_str() ${op} Some(${toStrArg(r)}))`;
    }
    if ((l.ty === 'String' || l.ty === 'StrRef') && isValTy(r.ty)) {
        return `(Some(${toStrArg(l)}) ${op} (${r.code}).as_str())`;
    }
    if (isValTy(l.ty) && (r.ty === 'OptString' || r.ty === 'OptStrRef')) {
        return `((${l.code}).as_str() ${op} (${toOptStrArg(r)}))`;
    }
    if ((l.ty === 'OptString' || l.ty === 'OptStrRef') && isValTy(r.ty)) {
        return `((${toOptStrArg(l)}) ${op} (${r.code}).as_str())`;
    }
    // Value / &Value compared with bool
    if (isValTy(l.ty) && r.ty === 'bool') {
        return `((${l.code}).as_bool() ${op} Some(${r.code}))`;
    }
    if (l.ty === 'bool' && isValTy(r.ty)) {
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
    if (isValTy(l.ty) && (r.ty === 'i64' || r.ty === 'f64')) {
        return `((${l.code}).as_f64() ${op} Some((${r.code}) as f64))`;
    }
    if ((l.ty === 'i64' || l.ty === 'f64') && isValTy(r.ty)) {
        return `(Some((${l.code}) as f64) ${op} (${r.code}).as_f64())`;
    }
    // Fallback: borrowed Value comparison (uses PartialEq on Value, with int/float cross-equality)
    const lBind = l.ty === 'ValRef' ? `let __l: &Value = ${l.code};`
        : l.ty === 'Value' ? `let __l = &(${l.code});`
        : `let __lo = ${coerce(l, 'Value', ctx)}; let __l = &__lo;`;
    const rBind = r.ty === 'ValRef' ? `let __r: &Value = ${r.code};`
        : r.ty === 'Value' ? `let __r = &(${r.code});`
        : `let __ro = ${coerce(r, 'Value', ctx)}; let __r = &__ro;`;
    const eq = `{ ${lBind} ${rBind} if let (Some(__a), Some(__b)) = (__l.as_f64(), __r.as_f64()) { __a == __b } else { __l == __r } }`;
    return negated ? `!(${eq})` : eq;
}

function typedOrderExpr(op: 'lt' | 'lte' | 'gt' | 'gte', l: TypedExpr, r: TypedExpr, ctx?: RustMethodContext): string {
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
        const la = coerce(l, 'OptF64', ctx);
        const ra = coerce(r, 'OptF64', ctx);
        return `matches!((${la}, ${ra}), (Some(__a), Some(__b)) if __a ${rustOp} __b)`;
    }
    if ((l.ty === 'String' || l.ty === 'StrRef') && (r.ty === 'String' || r.ty === 'StrRef')) {
        return `((${toStrArg(l)}) ${rustOp} (${toStrArg(r)}))`;
    }
    if (isStrLikeTy(l.ty) && isStrLikeTy(r.ty)) {
        return `matches!((${toOptStrArg(l)}, ${toOptStrArg(r)}), (Some(__a), Some(__b)) if __a ${rustOp} __b)`;
    }
    if ((l.ty === 'i64' || l.ty === 'f64') && isValTy(r.ty)) {
        return `(((${l.code}) as f64) ${rustOp} (${r.code}).as_f64().unwrap_or(f64::NAN))`;
    }
    if (isValTy(l.ty) && (r.ty === 'i64' || r.ty === 'f64')) {
        return `((${l.code}).as_f64().unwrap_or(f64::NAN) ${rustOp} ((${r.code}) as f64))`;
    }
    const lBind = l.ty === 'ValRef' ? `let __l: &Value = ${l.code};`
        : l.ty === 'Value' ? `let __l = &(${l.code});`
        : `let __lo = ${coerce(l, 'Value', ctx)}; let __l = &__lo;`;
    const rBind = r.ty === 'ValRef' ? `let __r: &Value = ${r.code};`
        : r.ty === 'Value' ? `let __r = &(${r.code});`
        : `let __ro = ${coerce(r, 'Value', ctx)}; let __r = &__ro;`;
    return `{ ${lBind} ${rBind} if let (Some(__a), Some(__b)) = (__l.as_str(), __r.as_str()) { __a ${rustOp} __b } else { __l.as_f64().unwrap_or(f64::NAN) ${rustOp} __r.as_f64().unwrap_or(f64::NAN) } }`;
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
        return typedEqExpr(printExpr(ctx, left), printExpr(ctx, right), neg, ctx);
    }
    if (op === 'lt' || op === 'lte' || op === 'gt' || op === 'gte') {
        return typedOrderExpr(op, printExpr(ctx, left), printExpr(ctx, right), ctx);
    }
    return typedEqExpr(printExpr(ctx, left), printExpr(ctx, right), false, ctx);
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
            if (t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue' || t.ty === 'VecString') cond = t.place ? 'true' : `{ let _ = ${t.code}; true }`;
            else if (t.ty === 'OptList' || t.ty === 'OptListRef' || t.ty === 'OptVecString') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Arr(_))`;
            else if (t.ty === 'ValRef') cond = `matches!(${t.code}, Value::Arr(_))`;
            else cond = t.place ? 'false' : `{ let _ = ${t.code}; false }`;
            break;
        case 'isString':
            if (t.ty === 'String' || t.ty === 'StrRef') cond = t.place ? 'true' : `{ let _ = ${t.code}; true }`;
            else if (t.ty === 'OptString' || t.ty === 'OptStrRef') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Str(_))`;
            else if (t.ty === 'ValRef') cond = `matches!(${t.code}, Value::Str(_))`;
            else cond = t.place ? 'false' : `{ let _ = ${t.code}; false }`;
            break;
        case 'isNumber':
            if (t.ty === 'i64' || t.ty === 'f64') cond = t.place ? 'true' : `{ let _ = ${t.code}; true }`;
            else if (t.ty === 'OptI64' || t.ty === 'OptF64') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Int(_) | Value::Float(_))`;
            else if (t.ty === 'ValRef') cond = `matches!(${t.code}, Value::Int(_) | Value::Float(_))`;
            else cond = t.place ? 'false' : `{ let _ = ${t.code}; false }`;
            break;
        case 'isBool':
            if (t.ty === 'bool') cond = t.place ? 'true' : `{ let _ = ${t.code}; true }`;
            else if (t.ty === 'OptBool') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Bool(_))`;
            else if (t.ty === 'ValRef') cond = `matches!(${t.code}, Value::Bool(_))`;
            else cond = t.place ? 'false' : `{ let _ = ${t.code}; false }`;
            break;
        case 'isDict':
            if (t.ty === 'Dict' || t.ty === 'DictRef' || t.ty === 'IndexMap' || t.ty === 'Market' || t.ty === 'MarketRef' || t.ty === 'Currency' || t.ty === 'CurrencyRef') cond = t.place ? 'true' : `{ let _ = ${t.code}; true }`;
            else if (t.ty === 'OptDict' || t.ty === 'OptDictRef' || t.ty === 'OptMarket' || t.ty === 'OptMarketRef' || t.ty === 'OptCurrency' || t.ty === 'OptCurrencyRef') cond = `(${t.code}).is_some()`;
            else if (t.ty === 'Value') cond = `matches!(&(${t.code}), Value::Dict(_))`;
            else if (t.ty === 'ValRef') cond = `matches!(${t.code}, Value::Dict(_))`;
            else cond = t.place ? 'false' : `{ let _ = ${t.code}; false }`;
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
    if (t.ty === 'VecString' && (it.ty === 'String' || it.ty === 'StrRef' || it.ty === 'OptString' || it.ty === 'OptStrRef')) {
        return `{ let __t = &(${t.code}); let __it = ${toOptStrArg(it)}; let mut __found = false; if let Some(__needle) = __it { for __el in __t.iter() { if __el.as_str() == __needle { __found = true; break; } } } __found }`;
    }
    const itVal = coerce(it, 'Value', ctx);
    if (t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue') {
        const refExpr = t.ty === 'ListRef' ? t.code : `&(${t.code})`;
        return `{ let __t = ${refExpr}; let __it = ${itVal}; let mut __found = false; for __el in __t.iter() { if *__el == __it { __found = true; break; } } __found }`;
    }
    if (t.ty === 'OptList' || t.ty === 'OptListRef') {
        const optExpr = t.ty === 'OptListRef' ? t.code : `(${t.code}).as_ref()`;
        return `{ let __t = ${optExpr}; let __it = ${itVal}; let mut __found = false; if let Some(__a) = __t { for __el in __a.iter() { if *__el == __it { __found = true; break; } } } __found }`;
    }
    if (t.ty === 'Value' || t.ty === 'ValRef') {
        const refExpr = t.ty === 'ValRef' ? t.code : `&(${t.code})`;
        return `{ let __t: &Value = ${refExpr}; let __it = ${itVal}; let mut __found = false; if let Value::Arr(__a) = __t { for __el in __a.iter() { if *__el == __it { __found = true; break; } } } __found }`;
    }
    return `{ let __t = ${coerce(t, 'Value', ctx)}; let __it = ${itVal}; let mut __found = false; if let Value::Arr(__a) = &__t { for __el in __a.iter() { if *__el == __it { __found = true; break; } } } __found }`;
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
                if (ctx.localOptions && target.prop === 'options') {
                    return `self.shared_options_contains_key(${toStrArg(k)})`;
                }
                return `self.${field.rustField}.contains_key(${toStrArg(k)})`;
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
        return `${clientHandleExpr(ctx, recv)}.${hasFn}(${toOptStrArg(k)})`;
    }
    const t = printExpr(ctx, target);
    if (ctx.base && ctx.method.name === 'safeMarketStructure' && t.ty === 'Value' && t.place && k.ty === 'StrRef') {
        return `(${t.code}).as_map().is_some_and(|m| m.contains_key(${k.code}))`;
    }
    if (t.ty === 'Dict' || t.ty === 'DictRef' || t.ty === 'IndexMap') {
        return `(${t.code}).contains_key(${toStrArg(k)})`;
    }
    if (t.ty === 'OptDict' || t.ty === 'OptDictRef') {
        const optExpr = t.ty === 'OptDictRef' ? t.code : `(${t.code}).as_ref()`;
        return `matches!(${optExpr}, Some(__d) if __d.contains_key(${toStrArg(k)}))`;
    }
    if (t.ty === 'Market' || t.ty === 'MarketRef' || t.ty === 'Currency' || t.ty === 'CurrencyRef') {
        return `matches!((${t.code}).raw.as_map(), Some(__d) if __d.contains_key(${toStrArg(k)}))`;
    }
    if (t.ty === 'OptMarket' || t.ty === 'OptMarketRef' || t.ty === 'OptCurrency' || t.ty === 'OptCurrencyRef') {
        const optExpr = isRefTy(t.ty) ? t.code : `(${t.code}).as_ref()`;
        return `(if let Some(__m) = ${optExpr} { matches!(__m.raw.as_map(), Some(__d) if __d.contains_key(${toStrArg(k)})) } else { false })`;
    }
    if (t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue' || t.ty === 'VecString') {
        return `{ let __i = ${coerce(k, 'i64', ctx)}; __i >= 0 && (__i as usize) < (${t.code}).len() }`;
    }
    if (t.ty === 'OptList' || t.ty === 'OptListRef' || t.ty === 'OptVecString') {
        const optExpr = t.ty === 'OptListRef' ? t.code : `(${t.code}).as_ref()`;
        return `(if let Some(__a) = ${optExpr} { let __i = ${coerce(k, 'i64', ctx)}; __i >= 0 && (__i as usize) < __a.len() } else { false })`;
    }
    if (t.ty === 'Value' || t.ty === 'ValRef') {
        const refExpr = t.ty === 'ValRef' ? t.code : `&(${t.code})`;
        const ks = coerce(k, 'String', ctx);
        return `{ let __t: &Value = ${refExpr}; let __k = ${ks}; if let Value::Dict(__d) = __t { __d.contains_key(__k.as_str()) } else if let Value::Arr(__a) = __t { if let Ok(__i) = __k.parse::<usize>() { __i < __a.len() } else { false } } else { false } }`;
    }
    const ks = coerce(k, 'String', ctx);
    return `{ let __t = ${coerce(t, 'Value', ctx)}; let __k = ${ks}; if let Value::Dict(__d) = &__t { __d.contains_key(__k.as_str()) } else if let Value::Arr(__a) = &__t { if let Ok(__i) = __k.parse::<usize>() { __i < __a.len() } else { false } } else { false } }`;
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
            return typed('List::default()', 'List');
        }
        const raw = printRawVecLit(ctx, expr);
        return typed(`Arc::new(${raw.code})`, 'List');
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
            return {
                code: `${rustIdent(expr.name)}.message()`,
                ty: 'StrRef',
                place: true,
                varName: expr.name,
                node: expr,
            };
        }
        if (expr.name === 'DECIMAL_PLACES') return typed('DECIMAL_PLACES', 'i64');
        if (expr.name === 'SIGNIFICANT_DIGITS') return typed('SIGNIFICANT_DIGITS', 'i64');
        if (expr.name === 'TICK_SIZE') return typed('TICK_SIZE', 'i64');
        if (expr.name === 'ROUND') return typed('ROUND', 'i64');
        if (expr.name === 'TRUNCATE') return typed('TRUNCATE', 'i64');
        if (expr.name === 'NO_PADDING') return typed('NO_PADDING', 'i64');
        if (expr.name === 'PAD_WITH_ZERO') return typed('PAD_WITH_ZERO', 'i64');
        if (expr.name === 'secp256k1' || expr.name === 'sha256' || expr.name === 'sha512' || expr.name === 'sha384' || expr.name === 'sha1' || expr.name === 'md5' || expr.name === 'keccak') {
            return typed(escapeRustString(expr.name), 'StrRef');
        }
        if (expr.name === 'undefined' || expr.name === 'null') return typed('Value::Null', 'Value');
        if (expr.name === 'Infinity') return typed('f64::INFINITY', 'f64');
        if (expr.name === 'NaN') return typed('f64::NAN', 'f64');
        const rn = ctx.base && expr.name === 'str' && ctx.params.has('str') ? 'str_val' : rustIdent(expr.name);
        const ty = lookupVarTy(ctx, expr.name);
        const borrowsSelf = ctx.varBorrowsSelf?.has(expr.name) ?? false;
        return {
            code: rn,
            ty,
            place: true,
            ...(borrowsSelf ? { borrowsSelf: true } : {}),
            varName: expr.name,
            node: expr,
        };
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
        return typed(`((${coerce(l, 'f64', ctx)}) + (${coerce(r, 'f64', ctx)}))`, 'f64');
    }
    case 'strLen': {
        const t = printExpr(ctx, expr.target);
        return typed(`((${toStrArg(t)}).chars().count() as i64)`, 'i64');
    }
    case 'arrLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue' || t.ty === 'VecString' || t.ty === 'Value' || t.ty === 'ValRef' || t.ty === 'Side' || t.ty === 'SideRef') {
            return typed(`((${t.code}).len() as i64)`, 'i64');
        }
        if (t.ty === 'OptList' || t.ty === 'OptVecString') {
            return typed(`(if let Some(__a) = (${t.code}).as_ref() { __a.len() as i64 } else { 0i64 })`, 'i64');
        }
        if (t.ty === 'OptListRef') {
            return typed(`(if let Some(__a) = ${t.code} { __a.len() as i64 } else { 0i64 })`, 'i64');
        }
        if (t.ty === 'Cache' || t.ty === 'OptCache') {
            return typed(`(${t.code}).size()`, 'i64');
        }
        if (t.ty === 'Bytes') {
            return typed(`((${t.code}).0.len() as i64)`, 'i64');
        }
        if (t.ty === 'OptBytes') {
            return typed(`(if let Some(__b) = (${t.code}).as_ref() { __b.0.len() as i64 } else { 0i64 })`, 'i64');
        }
        return typed(`((${coerce(t, 'Value', ctx)}).len() as i64)`, 'i64');
    }
    case 'dictLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'DictRef' || t.ty === 'IndexMap' || t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue' || t.ty === 'Value' || t.ty === 'ValRef') {
            return typed(`((${t.code}).len() as i64)`, 'i64');
        }
        if (t.ty === 'OptDict') {
            return typed(`(if let Some(__d) = (${t.code}).as_ref() { __d.len() as i64 } else { 0i64 })`, 'i64');
        }
        if (t.ty === 'OptDictRef') {
            return typed(`(if let Some(__d) = ${t.code} { __d.len() as i64 } else { 0i64 })`, 'i64');
        }
        return typed(`((${coerce(t, 'Value', ctx)}).len() as i64)`, 'i64');
    }
    case 'bytesLen': {
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Bytes') return typed(`((${t.code}).0.len() as i64)`, 'i64');
        if (t.ty === 'OptBytes') return typed(`(if let Some(__b) = (${t.code}).as_ref() { __b.0.len() as i64 } else { 0i64 })`, 'i64');
        if (t.ty === 'List' || t.ty === 'ListRef' || t.ty === 'VecValue' || t.ty === 'Value' || t.ty === 'ValRef') return typed(`((${t.code}).len() as i64)`, 'i64');
        return typed(`((${coerce(t, 'Value', ctx)}).len() as i64)`, 'i64');
    }
    case 'strSlice': {
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__ts');
        const s = coerce(printExpr(ctx, expr.start), 'i64', ctx);
        const e = expr.end ? `Some(${coerce(printExpr(ctx, expr.end), 'i64', ctx)})` : 'None::<i64>';
        return typed(`{ ${tb.bind}let __chars: Vec<char> = (${tb.ref}).chars().collect(); let __len = __chars.len() as i64; let __st = ${s}; let __a = (if __st < 0 { (__len + __st).max(0) } else { __st.min(__len) }) as usize; let __b = if let Some(__en) = ${e} { (if __en < 0 { (__len + __en).max(0) } else { __en.min(__len) }) as usize } else { __chars.len() }; if __a < __b { __chars[__a..__b].iter().collect::<String>() } else { String::new() } }`, 'String');
    }
    case 'arrSlice':
    case 'bytesSlice': {
        const sb = bindAsSlice(ctx, printExpr(ctx, expr.target), '__ao');
        const s = coerce(printExpr(ctx, expr.start), 'i64', ctx);
        const e = expr.end ? `Some(${coerce(printExpr(ctx, expr.end), 'i64', ctx)})` : 'None::<i64>';
        const res = `{ ${sb.bind}let __a: &[Value] = ${sb.ref}; let __len = __a.len() as i64; let __st = ${s}; let __i = (if __st < 0 { (__len + __st).max(0) } else { __st.min(__len) }) as usize; let __j = if let Some(__en) = ${e} { (if __en < 0 { (__len + __en).max(0) } else { __en.min(__len) }) as usize } else { __a.len() }; Arc::new(if __i < __j { __a[__i..__j].to_vec() } else { Vec::new() }) }`;
        return expr.kind === 'bytesSlice' ? typed(`Bytes(${res})`, 'Bytes') : typed(res, 'List');
    }
    case 'dictGet':
        return printDictGet(ctx, expr.target, expr.key);
    case 'arrGet':
        return printArrGet(ctx, expr.target, expr.index);
    case 'strGet': {
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__so');
        const idx = coerce(printExpr(ctx, expr.index), 'i64', ctx);
        return typed(`{ ${tb.bind}let __s: &str = ${tb.ref}; let __i = ${idx}; if __i >= 0 { if let Some(__c) = __s.chars().nth(__i as usize) { Some(__c.to_string()) } else { None } } else { None } }`, 'OptString');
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
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__to');
        const sb = bindAsStr(ctx, printExpr(ctx, expr.search), '__so');
        return typed(`{ ${tb.bind}${sb.bind}let __t: &str = ${tb.ref}; let __s: &str = ${sb.ref}; if let Some(__b) = __t.find(__s) { __t[..__b].chars().count() as i64 } else { -1i64 } }`, 'i64');
    }
    case 'arrIndexOf': {
        const sb = bindAsSlice(ctx, printExpr(ctx, expr.target), '__ao');
        const it = coerce(printExpr(ctx, expr.item), 'Value', ctx);
        return typed(`{ ${sb.bind}let __a: &[Value] = ${sb.ref}; let __it = ${it}; let mut __idx: i64 = -1; for (__i, __el) in __a.iter().enumerate() { if *__el == __it { __idx = __i as i64; break; } } __idx }`, 'i64');
    }
    case 'strSplit': {
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__to');
        const sb = bindAsStr(ctx, printExpr(ctx, expr.sep), '__so');
        return typed(`{ ${tb.bind}${sb.bind}let __t: &str = ${tb.ref}; let __s: &str = ${sb.ref}; let mut __parts: Vec<Value> = Vec::new(); if __s.is_empty() { for __c in __t.chars() { __parts.push(Value::from(__c.to_string())); } } else { for __p in __t.split(__s) { __parts.push(Value::from(__p)); } } Arc::new(__parts) }`, 'List');
    }
    case 'arrJoin': {
        const t = printExpr(ctx, expr.target);
        const sepB = bindAsStr(ctx, printExpr(ctx, expr.sep), '__sepo');
        if (t.ty === 'VecString') {
            return typed(sepB.bind ? `{ ${sepB.bind}(${t.code}).join(${sepB.ref}) }` : `(${t.code}).join(${sepB.ref})`, 'String');
        }
        const sb = bindAsSlice(ctx, t, '__ao');
        return typed(`{ ${sb.bind}${sepB.bind}let __a: &[Value] = ${sb.ref}; let __sep: &str = ${sepB.ref}; let mut __parts: Vec<String> = Vec::with_capacity(__a.len()); for __v in __a.iter() { if matches!(__v, Value::Null) { __parts.push(String::new()); } else if let Some(__s) = __v.as_str() { __parts.push(__s.to_string()); } else { __parts.push(__v.to_string()); } } __parts.join(__sep) }`, 'String');
    }
    case 'strReplace': {
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__to');
        const s = printExpr(ctx, expr.search);
        const r = printExpr(ctx, expr.replacement);
        return typed(tb.bind ? `{ ${tb.bind}(${tb.ref}).replacen(${toStrArg(s)}, ${toStrArg(r)}, 1) }` : `(${tb.ref}).replacen(${toStrArg(s)}, ${toStrArg(r)}, 1)`, 'String');
    }
    case 'strReplaceAll': {
        const tb = bindAsStr(ctx, printExpr(ctx, expr.target), '__to');
        const s = printExpr(ctx, expr.search);
        const r = printExpr(ctx, expr.replacement);
        return typed(tb.bind ? `{ ${tb.bind}(${tb.ref}).replace(${toStrArg(s)}, ${toStrArg(r)}) }` : `(${tb.ref}).replace(${toStrArg(s)}, ${toStrArg(r)})`, 'String');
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
        const t = coerce(printExpr(ctx, expr.target), 'String', ctx);
        const n = coerce(printExpr(ctx, expr.length), 'i64', ctx);
        const pb = bindAsStr(ctx, printExpr(ctx, expr.padChar), '__po');
        return typed(`{ let __s = ${t}; let __n = (${n}).max(0) as usize; ${pb.bind}let __p: &str = ${pb.ref}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { __s } else { let __need = __n - __len; let mut __out: String = __p.chars().cycle().take(__need).collect(); __out.push_str(&__s); __out } }`, 'String');
    }
    case 'strPadEnd': {
        const t = coerce(printExpr(ctx, expr.target), 'String', ctx);
        const n = coerce(printExpr(ctx, expr.length), 'i64', ctx);
        const pb = bindAsStr(ctx, printExpr(ctx, expr.padChar), '__po');
        return typed(`{ let __s = ${t}; let __n = (${n}).max(0) as usize; ${pb.bind}let __p: &str = ${pb.ref}; let __len = __s.chars().count(); if __len >= __n || __p.is_empty() { __s } else { let __need = __n - __len; let mut __out = __s; for __ch in __p.chars().cycle().take(__need) { __out.push(__ch); } __out } }`, 'String');
    }
    case 'toString': {
        const t = printExpr(ctx, expr.target);
        if (expr.radix) {
            const n = coerce(t, 'i64', ctx);
            const rad = coerce(printExpr(ctx, expr.radix), 'i64', ctx);
            return typed(`{ let __n = ${n}; let __r = ${rad}; if __r == 16 { format!("{:x}", __n) } else if __r == 2 { format!("{:b}", __n) } else if __r == 8 { format!("{:o}", __n) } else { __n.to_string() } }`, 'String');
        }
        return typed(coerce(t, 'String', ctx), 'String');
    }
    case 'arrPush':
    case 'arrPop':
    case 'arrShift':
    case 'arrReverse':
        return typed('Value::Null', 'Value');
    case 'arrConcat': {
        const aExpr = printExpr(ctx, expr.target);
        const bExpr = printExpr(ctx, expr.other);
        if (aExpr.ty === 'VecValue' && canMoveExpr(aExpr, ctx)) {
            if (bExpr.ty === 'VecValue' && canMoveExpr(bExpr, ctx)) {
                return typed(`{ let mut __out = ${aExpr.code}; __out.extend(${bExpr.code}); Arc::new(__out) }`, 'List');
            }
            const sb = bindAsSlice(ctx, bExpr, '__bo');
            return typed(`{ let mut __out = ${aExpr.code}; ${sb.bind}__out.extend((${sb.ref}).iter().cloned()); Arc::new(__out) }`, 'List');
        }
        const sa = bindAsSlice(ctx, aExpr, '__ao');
        if (bExpr.ty === 'VecValue' && canMoveExpr(bExpr, ctx)) {
            return typed(`{ ${sa.bind}let mut __out = (${sa.ref}).to_vec(); __out.extend(${bExpr.code}); Arc::new(__out) }`, 'List');
        }
        const sb = bindAsSlice(ctx, bExpr, '__bo');
        return typed(`{ ${sa.bind}${sb.bind}let __sa: &[Value] = ${sa.ref}; let __sb: &[Value] = ${sb.ref}; let mut __out: Vec<Value> = Vec::with_capacity(__sa.len() + __sb.len()); __out.extend(__sa.iter().cloned()); __out.extend(__sb.iter().cloned()); Arc::new(__out) }`, 'List');
    }
    case 'dictKeys': {
        if (expr.target.kind === 'propGet' && (expr.target.prop === 'subscriptions' || expr.target.prop === 'futures')) {
            const recv = printExpr(ctx, expr.target.target);
            const fnName = expr.target.prop === 'subscriptions' ? 'subscription_keys' : 'future_keys';
            return typed(`Arc::new(${clientHandleExpr(ctx, recv)}.${fnName}())`, 'List');
        }
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'DictRef' || t.ty === 'IndexMap') {
            const refExpr = t.ty === 'DictRef' ? t.code : `&(${t.code})`;
            return typed(`{ let __d = ${refExpr}; let mut __ks: Vec<Value> = Vec::with_capacity(__d.len()); for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } Arc::new(__ks) }`, 'List');
        }
        if (t.ty === 'OptDict' || t.ty === 'OptDictRef') {
            const optExpr = t.ty === 'OptDictRef' ? t.code : `(${t.code}).as_ref()`;
            return typed(`{ let mut __ks: Vec<Value> = Vec::new(); if let Some(__d) = ${optExpr} { __ks.reserve(__d.len()); for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } } Arc::new(__ks) }`, 'List');
        }
        if (t.ty === 'Value' || t.ty === 'ValRef') {
            const refExpr = t.ty === 'ValRef' ? t.code : `&(${t.code})`;
            return typed(`{ let __t: &Value = ${refExpr}; let mut __ks: Vec<Value> = Vec::new(); if let Value::Dict(__d) = __t { __ks.reserve(__d.len()); for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } } else if let Value::Arr(__a) = __t { __ks.reserve(__a.len()); for __i in 0..__a.len() { __ks.push(Value::from(__i.to_string())); } } Arc::new(__ks) }`, 'List');
        }
        return typed(`{ let __t = ${coerce(t, 'Value', ctx)}; let mut __ks: Vec<Value> = Vec::new(); if let Value::Dict(__d) = &__t { __ks.reserve(__d.len()); for __k in __d.keys() { __ks.push(Value::from(__k.as_str())); } } else if let Value::Arr(__a) = &__t { __ks.reserve(__a.len()); for __i in 0..__a.len() { __ks.push(Value::from(__i.to_string())); } } Arc::new(__ks) }`, 'List');
    }
    case 'dictValues': {
        if (expr.target.kind === 'propGet' && expr.target.prop === 'subscriptions') {
            const recv = printExpr(ctx, expr.target.target);
            return typed(`Arc::new(${clientHandleExpr(ctx, recv)}.subscription_values())`, 'List');
        }
        const t = printExpr(ctx, expr.target);
        if (t.ty === 'Dict' || t.ty === 'DictRef' || t.ty === 'IndexMap') {
            const refExpr = t.ty === 'DictRef' ? t.code : `&(${t.code})`;
            return typed(`{ let __d = ${refExpr}; let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } Arc::new(__vs) }`, 'List');
        }
        if (t.ty === 'OptDict' || t.ty === 'OptDictRef') {
            const optExpr = t.ty === 'OptDictRef' ? t.code : `(${t.code}).as_ref()`;
            return typed(`{ let mut __vs: Vec<Value> = Vec::new(); if let Some(__d) = ${optExpr} { __vs.reserve(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } } Arc::new(__vs) }`, 'List');
        }
        if (t.ty === 'Value' || t.ty === 'ValRef') {
            if (t.ty === 'Value' && canMoveExpr(t, ctx)) {
                return typed(`{ let __t = ${t.code}; if let Value::Dict(__d) = &__t { let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } Arc::new(__vs) } else if let Value::Arr(__a) = __t { __a } else { List::default() } }`, 'List');
            }
            const refExpr = t.ty === 'ValRef' ? t.code : `&(${t.code})`;
            return typed(`{ let __t: &Value = ${refExpr}; if let Value::Dict(__d) = __t { let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } Arc::new(__vs) } else if let Value::Arr(__a) = __t { Arc::clone(__a) } else { List::default() } }`, 'List');
        }
        return typed(`{ let __t = ${coerce(t, 'Value', ctx)}; if let Value::Dict(__d) = &__t { let mut __vs: Vec<Value> = Vec::with_capacity(__d.len()); for __v in __d.values() { __vs.push(__v.clone()); } Arc::new(__vs) } else if let Value::Arr(__a) = __t { __a } else { List::default() } }`, 'List');
    }
    case 'dictDelete':
        return typed('true', 'bool');
    case 'jsonParse': {
        const s = printExpr(ctx, expr.arg);
        return typed(`crate::serde_json::from_str::<crate::serde_json::Value>(${toStrArg(s)}).map(Value::from).unwrap_or(Value::Null)`, 'Value');
    }
    case 'jsonStringify': {
        const a = printExpr(ctx, expr.arg);
        if (a.ty === 'ValRef') return typed(`json_stringify(${a.code})`, 'Value');
        if (a.ty === 'Value') return typed(`json_stringify(&(${a.code}))`, 'Value');
        return typed(`json_stringify(&(${coerce(a, 'Value', ctx)}))`, 'Value');
    }
    case 'promiseAll':
        return printPromiseAll(ctx, expr.arg);
    case 'mathUnary':
        return printMathUnary(ctx, expr.op, expr.arg);
    case 'mathBinary':
        return printMathBinary(ctx, expr.op, expr.left, expr.right);
    case 'parseInt': {
        const sb = bindAsStr(ctx, printExpr(ctx, expr.arg), '__so');
        if (expr.radix) {
            const rad = coerce(printExpr(ctx, expr.radix), 'i64', ctx);
            return typed(`{ ${sb.bind}let __s: &str = ${sb.ref}; let __r = (${rad}) as u32; i64::from_str_radix(__s.trim().trim_start_matches("0x").trim_start_matches("0X"), __r).ok() }`, 'OptI64');
        }
        return typed(`{ ${sb.bind}let __t: &str = (${sb.ref}).trim(); if let Ok(__i) = __t.parse::<i64>() { Some(__i) } else if let Ok(__f) = __t.parse::<f64>() { Some(__f as i64) } else { None } }`, 'OptI64');
    }
    case 'parseFloat': {
        const sb = bindAsStr(ctx, printExpr(ctx, expr.arg), '__so');
        return typed(sb.bind ? `{ ${sb.bind}(${sb.ref}).trim().parse::<f64>().ok() }` : `(${sb.ref}).trim().parse::<f64>().ok()`, 'OptF64');
    }
    case 'dateNow':
        return typed(`if let Ok(__d) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) { __d.as_millis() as i64 } else { 0i64 }`, 'i64');
    case 'numberIsInteger': {
        const a = printExpr(ctx, expr.arg);
        if (a.ty === 'i64') return typed(a.place ? 'true' : `{ let _ = ${a.code}; true }`, 'bool');
        if (a.ty === 'OptI64') return typed(`(${a.code}).is_some()`, 'bool');
        if (a.ty === 'f64') return typed(`{ let __f = ${a.code}; __f.is_finite() && __f.fract() == 0.0 }`, 'bool');
        if (a.ty === 'OptF64') return typed(`matches!(${a.code}, Some(__f) if __f.is_finite() && __f.fract() == 0.0)`, 'bool');
        if (a.ty === 'ValRef') return typed(`{ let __v: &Value = ${a.code}; matches!(__v, Value::Int(_)) || matches!(__v, Value::Float(__f) if __f.is_finite() && __f.fract() == 0.0) }`, 'bool');
        if (a.ty === 'Value') return typed(`{ let __v = &(${a.code}); matches!(__v, Value::Int(_)) || matches!(__v, Value::Float(__f) if __f.is_finite() && __f.fract() == 0.0) }`, 'bool');
        return typed(`{ let __v = ${coerce(a, 'Value', ctx)}; matches!(&__v, Value::Int(_)) || matches!(&__v, Value::Float(__f) if __f.is_finite() && __f.fract() == 0.0) }`, 'bool');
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
        const lOwned = toOwnedTy(l.ty);
        const rOwned = toOwnedTy(r.ty);
        const targetTy: RustTy = l.ty === r.ty ? (isCopyTy(l.ty) ? l.ty : lOwned)
            : lOwned === rOwned ? lOwned
            : (unwrapOptionalTy(lOwned) === rOwned ? rOwned : 'Value');
        const borrowsSelf = isRefTy(targetTy) && Boolean(l.borrowsSelf || r.borrowsSelf);
        if (expr.op === 'or' && isOptionalTy(lOwned) && unwrapOptionalTy(lOwned) === rOwned) {
            const innerTy = rOwned;
            return {
                code: `{ let __l = ${coerce(l, lOwned, ctx)}; if ${truthyExpr({ code: '__l', ty: lOwned, place: true })} { ${coerce({ code: '__l', ty: lOwned, canMove: true }, innerTy, ctx)} } else { ${coerce(r, innerTy, ctx)} } }`,
                ty: innerTy,
            };
        }
        const lc = coerce(l, targetTy, ctx);
        const rc = coerce(r, targetTy, ctx);
        if (expr.op === 'and') {
            return {
                code: `{ let __l = ${lc}; if ${truthyExpr({ code: '__l', ty: targetTy, place: true })} { ${rc} } else { __l } }`,
                ty: targetTy,
                ...(borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return {
            code: `{ let __l = ${lc}; if ${truthyExpr({ code: '__l', ty: targetTy, place: true })} { __l } else { ${rc} } }`,
            ty: targetTy,
            ...(borrowsSelf ? { borrowsSelf: true } : {}),
        };
    }
    case 'truthy':
        return typed(truthyExpr(printExpr(ctx, expr.expr)), 'bool');
    case 'nullishCoalesce': {
        const l = printExpr(ctx, expr.left);
        const r = printExpr(ctx, expr.right);
        const lOwned = toOwnedTy(l.ty);
        const rOwned = toOwnedTy(r.ty);
        if (isOptionalTy(l.ty) && unwrapOptionalTy(l.ty) === r.ty) {
            const borrowsSelf = isRefTy(r.ty) && Boolean(l.borrowsSelf || r.borrowsSelf);
            return {
                code: `(if let Some(__l) = ${owned(ctx, l)} { __l } else { ${owned(ctx, r)} })`,
                ty: r.ty,
                ...(borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        if (isOptionalTy(lOwned) && unwrapOptionalTy(lOwned) === rOwned) {
            return typed(`(if let Some(__l) = ${coerce(l, lOwned, ctx)} { __l } else { ${coerce(r, rOwned, ctx)} })`, rOwned);
        }
        if (l.ty === r.ty && isOptionalTy(l.ty)) {
            const borrowsSelf = isRefTy(l.ty) && Boolean(l.borrowsSelf || r.borrowsSelf);
            return {
                code: `(if let Some(__l) = ${owned(ctx, l)} { Some(__l) } else { ${owned(ctx, r)} })`,
                ty: l.ty,
                ...(borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        if (lOwned === rOwned && isOptionalTy(lOwned)) {
            return typed(`(if let Some(__l) = ${coerce(l, lOwned, ctx)} { Some(__l) } else { ${coerce(r, rOwned, ctx)} })`, lOwned);
        }
        return typed(`{ let __l = ${coerce(l, 'Value', ctx)}; if matches!(&__l, Value::Null) { ${coerce(r, 'Value', ctx)} } else { __l } }`, 'Value');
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
                return {
                    code: `(if ${cond} { ${owned(ctx, t)} } else { None })`,
                    ty: t.ty,
                    ...(isRefTy(t.ty) && t.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            if (t.ty !== 'Value' && t.ty !== 'ValRef' && t.ty !== 'Void') {
                const mOpt = makeOpt(t.ty);
                if (mOpt !== t.ty) {
                    return typed(`(if ${cond} { ${coerce(t, mOpt, ctx)} } else { None })`, mOpt);
                }
            }
        }
        if (isNullLit(expr.thenExpr)) {
            const e = printExpr(ctx, expr.elseExpr);
            if (isOptionalTy(e.ty)) {
                return {
                    code: `(if ${cond} { None } else { ${owned(ctx, e)} })`,
                    ty: e.ty,
                    ...(isRefTy(e.ty) && e.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            if (e.ty !== 'Value' && e.ty !== 'ValRef' && e.ty !== 'Void') {
                const mOpt = makeOpt(e.ty);
                if (mOpt !== e.ty) {
                    return typed(`(if ${cond} { None } else { ${coerce(e, mOpt, ctx)} })`, mOpt);
                }
            }
        }
        const t = printExpr(ctx, expr.thenExpr);
        const e = printExpr(ctx, expr.elseExpr);
        const unifiedTy = unifyBranchTypes(t.ty, e.ty);
        const borrowsSelf = isRefTy(unifiedTy) && Boolean(t.borrowsSelf || e.borrowsSelf);
        const result: TypedExpr = {
            code: `(if ${cond} { ${coerce(t, unifiedTy, ctx)} } else { ${coerce(e, unifiedTy, ctx)} })`,
            ty: unifiedTy,
            ...(borrowsSelf ? { borrowsSelf: true } : {}),
        };
        // Propagate a common projection through conditional endpoint selection, including a missing arm.
        const shape = t.endpoint?.shape ?? e.endpoint?.shape;
        if (shape && (t.endpoint?.shape === shape || isNullLit(expr.thenExpr)) && (e.endpoint?.shape === shape || isNullLit(expr.elseExpr))) {
            result.endpoint = { shape, code: `(if ${cond} { ${t.endpoint?.code ?? 'None'} } else { ${e.endpoint?.code ?? 'None'} })` };
        }
        return result;
    }
    case 'cast':
        return printExpr(ctx, expr.expr);
    case 'paren': {
        const inner = printExpr(ctx, expr.expr);
        return { ...inner, code: `(${inner.code})` };
    }
    case 'lambda':
        return typed('Value::Null', 'Value');
    default:
        return assertNever(expr, 'printExpr');
    }
}

function bindAsStr(ctx: RustMethodContext, expr: TypedExpr, varBase: string): { bind: string; ref: string } {
    if (expr.ty === 'StrRef') return { bind: '', ref: expr.code };
    if (expr.ty === 'OptStrRef') return { bind: '', ref: `(${expr.code}).unwrap_or("")` };
    if (expr.ty === 'String' && expr.place) return { bind: '', ref: `(${expr.code}).as_str()` };
    if (expr.ty === 'OptString' && expr.place) return { bind: '', ref: `(${expr.code}).as_deref().unwrap_or("")` };
    if (expr.ty === 'String') return { bind: `let ${varBase} = ${expr.code}; `, ref: `${varBase}.as_str()` };
    if (expr.ty === 'OptString') return { bind: `let ${varBase} = ${expr.code}; `, ref: `${varBase}.as_deref().unwrap_or("")` };
    return { bind: `let ${varBase} = ${coerce(expr, 'String', ctx)}; `, ref: `${varBase}.as_str()` };
}

function bindAsSlice(ctx: RustMethodContext, expr: TypedExpr, varBase: string): { bind: string; ref: string } {
    if (expr.ty === 'ListRef') return { bind: '', ref: `(${expr.code}).as_slice()` };
    if ((expr.ty === 'List' || expr.ty === 'VecValue') && expr.place) return { bind: '', ref: `(${expr.code}).as_slice()` };
    if (expr.ty === 'OptListRef') return { bind: '', ref: `(if let Some(__a) = ${expr.code} { __a.as_slice() } else { &[][..] })` };
    if (expr.ty === 'OptList' && expr.place) return { bind: '', ref: `(if let Some(__a) = (${expr.code}).as_ref() { __a.as_slice() } else { &[][..] })` };
    if (expr.ty === 'ValRef') return { bind: '', ref: `(if let Some(__a) = (${expr.code}).as_array() { __a.as_slice() } else { &[][..] })` };
    if (expr.ty === 'Value' && expr.place) return { bind: '', ref: `(if let Some(__a) = (${expr.code}).as_array() { __a.as_slice() } else { &[][..] })` };
    if (expr.ty === 'Bytes' && expr.place) return { bind: '', ref: `(${expr.code}).0.as_slice()` };
    if (expr.ty === 'OptBytes' && expr.place) return { bind: '', ref: `(if let Some(__b) = (${expr.code}).as_ref() { __b.0.as_slice() } else { &[][..] })` };
    return { bind: `let ${varBase} = ${coerce(expr, 'List', ctx)}; `, ref: `${varBase}.as_slice()` };
}

function makeOpt(ty: RustTy): RustTy {
    switch (ty) {
    case 'String': case 'StrRef': return 'OptString';
    case 'i64': return 'OptI64';
    case 'f64': return 'OptF64';
    case 'bool': return 'OptBool';
    case 'Dict': case 'DictRef': case 'IndexMap': return 'OptDict';
    case 'List': case 'ListRef': case 'VecValue': return 'OptList';
    case 'VecString': return 'OptVecString';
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
    if ((a === 'Dict' || a === 'DictRef' || a === 'IndexMap') && (b === 'Dict' || b === 'DictRef' || b === 'IndexMap')) return 'Dict';
    if ((a === 'Dict' || a === 'DictRef' || a === 'OptDict' || a === 'OptDictRef' || a === 'IndexMap') && (b === 'Dict' || b === 'DictRef' || b === 'OptDict' || b === 'OptDictRef' || b === 'IndexMap')) return 'OptDict';
    if ((a === 'List' || a === 'ListRef' || a === 'VecValue') && (b === 'List' || b === 'ListRef' || b === 'VecValue')) return 'List';
    if ((a === 'List' || a === 'ListRef' || a === 'OptList' || a === 'OptListRef' || a === 'VecValue') && (b === 'List' || b === 'ListRef' || b === 'OptList' || b === 'OptListRef' || b === 'VecValue')) return 'OptList';
    if ((a === 'Market' || a === 'OptMarket' || a === 'MarketRef' || a === 'OptMarketRef') && (b === 'Market' || b === 'OptMarket' || b === 'MarketRef' || b === 'OptMarketRef')) return 'OptMarket';
    if ((a === 'Currency' || a === 'OptCurrency' || a === 'CurrencyRef' || a === 'OptCurrencyRef') && (b === 'Currency' || b === 'OptCurrency' || b === 'CurrencyRef' || b === 'OptCurrencyRef')) return 'OptCurrency';
    if ((a === 'Cache' || a === 'OptCache') && (b === 'Cache' || b === 'OptCache')) return 'OptCache';
    if ((a === 'Book' || a === 'OptBook') && (b === 'Book' || b === 'OptBook')) return 'OptBook';
    return 'Value';
}

// ---------------------------------------------------------------------------
// Property, Dict, and Array Indexing
// ---------------------------------------------------------------------------

function printRecordFieldAccess(target: TypedExpr, prop: string): TypedExpr | null {
    if (target.ty === 'Market' || target.ty === 'MarketRef') {
        const mf = MARKET_FIELDS[prop];
        if (!mf) return null;
        if (isCopyTy(mf.ty)) {
            return typed(`(${target.code}).${mf.rustField}`, mf.ty);
        }
        if (target.place || target.ty === 'MarketRef') {
            return {
                code: `(${target.code}).${mf.rustField}`,
                ty: mf.ty,
                place: true,
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`(${target.code}).${mf.rustField}`, mf.ty);
    }
    if (target.ty === 'OptMarket' || target.ty === 'OptMarketRef') {
        const mf = MARKET_FIELDS[prop];
        if (!mf) return null;
        const canBorrow = Boolean(target.place) || target.ty === 'OptMarketRef';
        const optRef = target.ty === 'OptMarketRef' ? target.code : `(${target.code}).as_ref()`;
        if (isCopyTy(mf.ty)) {
            const optTy = makeOpt(mf.ty);
            return isOptionalTy(mf.ty)
                ? typed(`(if let Some(__m) = ${optRef} { __m.${mf.rustField} } else { None })`, optTy)
                : typed(`(if let Some(__m) = ${optRef} { Some(__m.${mf.rustField}) } else { None })`, optTy);
        }
        if (canBorrow) {
            const proj = mf.ty === 'String' ? `Some(__m.${mf.rustField}.as_str())` : `__m.${mf.rustField}.as_deref()`;
            return {
                code: `(if let Some(__m) = ${optRef} { ${proj} } else { None })`,
                ty: 'OptStrRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        const proj = mf.ty === 'String' ? `Some(__m.${mf.rustField})` : `__m.${mf.rustField}`;
        return typed(`(if let Some(__m) = ${target.code} { ${proj} } else { None })`, 'OptString');
    }
    if (target.ty === 'Currency' || target.ty === 'CurrencyRef') {
        const cf = CURRENCY_FIELDS[prop];
        if (!cf) return null;
        if (isCopyTy(cf.ty)) {
            return typed(`(${target.code}).${cf.rustField}`, cf.ty);
        }
        if (target.place || target.ty === 'CurrencyRef') {
            return {
                code: `(${target.code}).${cf.rustField}`,
                ty: cf.ty,
                place: true,
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`(${target.code}).${cf.rustField}`, cf.ty);
    }
    if (target.ty === 'OptCurrency' || target.ty === 'OptCurrencyRef') {
        const cf = CURRENCY_FIELDS[prop];
        if (!cf) return null;
        const canBorrow = Boolean(target.place) || target.ty === 'OptCurrencyRef';
        const optRef = target.ty === 'OptCurrencyRef' ? target.code : `(${target.code}).as_ref()`;
        if (isCopyTy(cf.ty)) {
            const optTy = makeOpt(cf.ty);
            return isOptionalTy(cf.ty)
                ? typed(`(if let Some(__c) = ${optRef} { __c.${cf.rustField} } else { None })`, optTy)
                : typed(`(if let Some(__c) = ${optRef} { Some(__c.${cf.rustField}) } else { None })`, optTy);
        }
        if (canBorrow) {
            const proj = cf.ty === 'String' ? `Some(__c.${cf.rustField}.as_str())` : `__c.${cf.rustField}.as_deref()`;
            return {
                code: `(if let Some(__c) = ${optRef} { ${proj} } else { None })`,
                ty: 'OptStrRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        const proj = cf.ty === 'String' ? `Some(__c.${cf.rustField})` : `__c.${cf.rustField}`;
        return typed(`(if let Some(__c) = ${target.code} { ${proj} } else { None })`, 'OptString');
    }
    return null;
}

function printPropGet(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'propGet' }>): TypedExpr {
    if (expr.target.kind === 'thisRef') {
        if (expr.isMethodRef || ctx.ownMethods.has(expr.prop)) {
            return typed(escapeRustString(rustMethodIdent(expr.prop)), 'StrRef');
        }
        const field = exchangeField(ctx, expr.prop);
        if (field) {
            switch (field.kind) {
            case 'value': return { code: `self.${field.rustField}`, ty: 'Value', place: true, borrowsSelf: true };
            case 'opt_string': return { code: `self.${field.rustField}`, ty: 'OptString', place: true, borrowsSelf: true };
            case 'dict':
                return ctx.localOptions && expr.prop === 'options'
                    ? typed('self.shared_options_dict()', 'Dict')
                    : { code: `self.${field.rustField}`, ty: 'Dict', place: true, borrowsSelf: true };
            case 'opt_dict': return { code: `self.${field.rustField}`, ty: 'OptDict', place: true, borrowsSelf: true };
            case 'list': return { code: `self.${field.rustField}`, ty: 'List', place: true, borrowsSelf: true };
            case 'book_map': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'cache_map': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'cache_shelf': return typed(`Value::from(&self.${field.rustField})`, 'Value');
            case 'opt_cache': return { code: `self.${field.rustField}`, ty: 'OptCache', place: true, borrowsSelf: true };
            default: return assertNever(field.kind, 'printPropGet.field');
            }
        }
        return { code: `self.${rustIdent(expr.prop)}`, ty: 'Value', place: true, borrowsSelf: true };
    }

    const target = printExpr(ctx, expr.target);
    if (ctx.base && target.ty === 'RestInstance') {
        const field = EXCHANGE_FIELDS[expr.prop];
        if (expr.prop === 'options') return typed(`${target.code}.shared_options_dict()`, 'Dict');
        const ty = field?.kind === 'opt_dict' ? 'OptDict' : field?.kind === 'dict' ? 'Dict' : field?.kind === 'list' ? 'List' : 'Value';
        const fName = field?.rustField ?? rustIdent(expr.prop);
        if (target.place) {
            return {
                code: `${target.code}.${fName}`,
                ty,
                place: true,
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`${target.code}.${fName}.clone()`, ty);
    }
    if ((target.ty === 'Book' || target.ty === 'OptBook') && expr.prop === 'cache') {
        // The property is a handle to the live buffer. Take a snapshot before
        // TS clears the book's cache and replays the buffered messages.
        return typed(`(${target.code}).cache_items()`, 'List');
    }
    if (target.ty === 'Precise') {
        if (expr.prop === 'decimals') return typed(`(${target.code}).decimals`, 'i64');
        if (expr.prop === 'integer') {
            if (target.place) {
                return {
                    code: `(${target.code}).integer`,
                    ty: 'String',
                    place: true,
                    ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            return typed(`(${target.code}).integer`, 'String');
        }
    }
    if (target.ty === 'ClientHandle' || target.ty === 'ClientHandleRef') {
        if (expr.prop === 'url') return typed(`(${target.code}).url()`, 'OptString');
        if (expr.prop === 'subscriptions') {
            if (target.place || target.ty === 'ClientHandleRef') {
                return {
                    code: `(${target.code}).subscriptions`,
                    ty: 'Dict',
                    place: true,
                    ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            return typed(`(${target.code}).subscriptions`, 'Dict');
        }
        if (expr.prop === 'futures') {
            if (target.place || target.ty === 'ClientHandleRef') {
                return {
                    code: `(${target.code}).futures`,
                    ty: 'Value',
                    place: true,
                    ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            return typed(`(${target.code}).futures`, 'Value');
        }
    }
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        if (expr.prop === 'hashmap') return typed(`(${target.code}).hashmap()`, 'Dict');
    }
    const recAccess = printRecordFieldAccess(target, expr.prop);
    if (recAccess) return recAccess;
    const canBorrow = Boolean(target.place) || isRefTy(target.ty);
    if (target.ty === 'Dict' || target.ty === 'DictRef' || target.ty === 'IndexMap') {
        if (canBorrow) {
            return {
                code: `(${target.code}).get(${escapeRustString(expr.prop)}).unwrap_or(&NULL)`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`(${target.code}).get(${escapeRustString(expr.prop)}).cloned().unwrap_or(Value::Null)`, 'Value');
    }
    if ((target.ty === 'OptDict' || target.ty === 'OptDictRef') && canBorrow) {
        const optRef = target.ty === 'OptDictRef' ? target.code : `(${target.code}).as_ref()`;
        return {
            code: `(if let Some(__d) = ${optRef} { __d.get(${escapeRustString(expr.prop)}).unwrap_or(&NULL) } else { &NULL })`,
            ty: 'ValRef',
            ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
        };
    }
    return typed(`KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(expr.prop)})`, 'Value');
}

function printDictGet(ctx: RustMethodContext, targetExpr: IRExpr, keyExpr: IRExpr): TypedExpr {
    if (ctx.base && targetExpr.kind === 'thisRef') {
        const k = printExpr(ctx, keyExpr);
        const kRef = k.ty === 'ValRef' ? k.code : k.ty === 'Value' ? `&(${k.code})` : `&(${coerce(k, 'Value', ctx)})`;
        return typed(`self.prop(${kRef})`, 'Value');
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
            const keyMutatesSelf = needsMutableReceiver(ctx, keyExpr);
            if (field.kind === 'dict') {
                if (ctx.localOptions && targetExpr.prop === 'options') {
                    return typed(`self.shared_options_get(${toStrArg(k)})`, 'Value');
                }
                if (keyMutatesSelf) {
                    return typed(`{ let __k = ${coerce(k, 'String', ctx)}; self.${field.rustField}.get(__k.as_str()).cloned().unwrap_or(Value::Null) }`, 'Value');
                }
                return {
                    code: `self.${field.rustField}.get(${toStrArg(k)}).unwrap_or(&NULL)`,
                    ty: 'ValRef',
                    borrowsSelf: true,
                };
            }
            if (field.kind === 'opt_dict') {
                if (keyMutatesSelf) {
                    return typed(`{ let __k = ${coerce(k, 'String', ctx)}; if let Some(__d) = self.${field.rustField}.as_ref() { __d.get(__k.as_str()).cloned().unwrap_or(Value::Null) } else { Value::Null } }`, 'Value');
                }
                return {
                    code: `(if let Some(__d) = self.${field.rustField}.as_ref() { __d.get(${toStrArg(k)}).unwrap_or(&NULL) } else { &NULL })`,
                    ty: 'ValRef',
                    borrowsSelf: true,
                };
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
        const handle = clientHandleExpr(ctx, recv);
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
            return typed(`Side::of((${target.code}).book_field(${escapeRustString(keyExpr.value)}))`, 'Side');
        }
        return typed(`(${target.code}).book_field(${escapeRustString(keyExpr.value)})`, 'Value');
    }
    // Market & Currency struct field direct access
    if (keyExpr.kind === 'strLit') {
        const recAccess = printRecordFieldAccess(target, keyExpr.value);
        if (recAccess) return recAccess;
        if (target.ty === 'Market' || target.ty === 'MarketRef' || target.ty === 'OptMarket' || target.ty === 'OptMarketRef'
            || target.ty === 'Currency' || target.ty === 'CurrencyRef' || target.ty === 'OptCurrency' || target.ty === 'OptCurrencyRef') {
            return typed(`KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
        }
    }
    // Cache indexing
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        if (keyExpr.kind === 'strLit') {
            return typed(`(${target.code}).dict_at(${escapeRustString(keyExpr.value)})`, 'OptDict');
        }
        return typed(`(${target.code}).row(${coerce(printExpr(ctx, keyExpr), 'i64', ctx)})`, 'Value');
    }
    const canBorrow = (Boolean(target.place) || isRefTy(target.ty)) && !(target.borrowsSelf && needsMutableReceiver(ctx, keyExpr));
    // Dict / DictRef / IndexMap indexing
    if (keyExpr.kind === 'strLit') {
        if (target.ty === 'Dict' || target.ty === 'DictRef' || target.ty === 'IndexMap') {
            if (canBorrow) {
                return {
                    code: `(${target.code}).get(${escapeRustString(keyExpr.value)}).unwrap_or(&NULL)`,
                    ty: 'ValRef',
                    ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
                };
            }
            return typed(`(${target.code}).get(${escapeRustString(keyExpr.value)}).cloned().unwrap_or(Value::Null)`, 'Value');
        }
        if ((target.ty === 'OptDict' || target.ty === 'OptDictRef') && canBorrow) {
            const optRef = target.ty === 'OptDictRef' ? target.code : `(${target.code}).as_ref()`;
            return {
                code: `(if let Some(__d) = ${optRef} { __d.get(${escapeRustString(keyExpr.value)}).unwrap_or(&NULL) } else { &NULL })`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`KeyRead::key_read(&(${toKeyReadArg(target)}), ${escapeRustString(keyExpr.value)})`, 'Value');
    }
    const k = printExpr(ctx, keyExpr);
    if (target.ty === 'Dict' || target.ty === 'DictRef' || target.ty === 'IndexMap') {
        if (canBorrow) {
            return {
                code: `(${target.code}).get(${toStrArg(k)}).unwrap_or(&NULL)`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        if (target.borrowsSelf && needsMutableReceiver(ctx, keyExpr)) {
            return typed(`{ let __k = ${coerce(k, 'String', ctx)}; (${target.code}).get(__k.as_str()).cloned().unwrap_or(Value::Null) }`, 'Value');
        }
        return typed(`(${target.code}).get(${toStrArg(k)}).cloned().unwrap_or(Value::Null)`, 'Value');
    }
    if ((target.ty === 'OptDict' || target.ty === 'OptDictRef') && canBorrow) {
        const optRef = target.ty === 'OptDictRef' ? target.code : `(${target.code}).as_ref()`;
        return {
            code: `(if let Some(__d) = ${optRef} { __d.get(${toStrArg(k)}).unwrap_or(&NULL) } else { &NULL })`,
            ty: 'ValRef',
            ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
        };
    }
    const kValRef = k.ty === 'ValRef' ? k.code : k.ty === 'Value' ? `&(${k.code})` : `&(${coerce(k, 'Value', ctx)})`;
    return typed(`KeyRead::read(&(${toKeyReadArg(target)}), ${kValRef})`, 'Value');
}

function printArrGet(ctx: RustMethodContext, targetExpr: IRExpr, indexExpr: IRExpr): TypedExpr {
    const target = printExpr(ctx, targetExpr);
    const idx = printExpr(ctx, indexExpr);
    if (target.ty === 'Cache' || target.ty === 'OptCache') {
        return typed(`(${target.code}).row(${coerce(idx, 'i64', ctx)})`, 'Value');
    }
    const canBorrow = (Boolean(target.place) || isRefTy(target.ty)) && !(target.borrowsSelf && needsMutableReceiver(ctx, indexExpr));
    if (target.ty === 'List' || target.ty === 'ListRef' || target.ty === 'VecValue') {
        if (canBorrow && indexExpr.kind === 'intLit' && indexExpr.value >= 0) {
            return {
                code: `(${target.code}).get(${Math.trunc(indexExpr.value)}usize).unwrap_or(&NULL)`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        const i = coerce(idx, 'i64', ctx);
        if (canBorrow) {
            return {
                code: `{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).unwrap_or(&NULL) } else { &NULL } }`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } }`, 'Value');
    }
    if (target.ty === 'OptList' || target.ty === 'OptListRef') {
        const i = coerce(idx, 'i64', ctx);
        const optExpr = target.ty === 'OptListRef' ? target.code : `(${target.code}).as_ref()`;
        if (canBorrow) {
            return {
                code: `{ let __i = ${i}; if __i >= 0 { if let Some(__a) = ${optExpr} { __a.get(__i as usize).unwrap_or(&NULL) } else { &NULL } } else { &NULL } }`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`{ let __i = ${i}; if __i >= 0 { if let Some(__a) = ${optExpr} { __a.get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } } else { Value::Null } }`, 'Value');
    }
    if (target.ty === 'VecString') {
        const i = coerce(idx, 'i64', ctx);
        if (canBorrow) {
            return {
                code: `{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).map(String::as_str) } else { None } }`,
                ty: 'OptStrRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).get(__i as usize).cloned() } else { None } }`, 'OptString');
    }
    if (target.ty === 'Bytes') {
        const i = coerce(idx, 'i64', ctx);
        if (canBorrow) {
            return {
                code: `{ let __i = ${i}; if __i >= 0 { (${target.code}).0.get(__i as usize).unwrap_or(&NULL) } else { &NULL } }`,
                ty: 'ValRef',
                ...(target.borrowsSelf ? { borrowsSelf: true } : {}),
            };
        }
        return typed(`{ let __i = ${i}; if __i >= 0 { (${target.code}).0.get(__i as usize).cloned().unwrap_or(Value::Null) } else { Value::Null } }`, 'Value');
    }
    if (indexExpr.kind === 'intLit' && (indexExpr.value === 0 || indexExpr.value === 1)) {
        const tupleFirst: Partial<Record<RustTy, RustTy>> = {
            TupleValDict: 'Value',
            TupleOptStrDict: 'OptString',
            TupleStrDict: 'String',
            TupleOptBoolDict: 'OptBool',
            TupleOptI64Dict: 'OptI64',
            TupleDictDict: 'Dict',
        };
        const elem0Ty = tupleFirst[target.ty];
        if (elem0Ty) {
            if (indexExpr.value === 0) {
                return typed(isCopyTy(elem0Ty) ? `(${target.code}).0` : `(${target.code}).0.clone()`, elem0Ty);
            }
            return typed(`(${target.code}).1.clone()`, 'Dict');
        }
    }
    const idxValRef = idx.ty === 'ValRef' ? idx.code : idx.ty === 'Value' ? `&(${idx.code})` : `&(${coerce(idx, 'Value', ctx)})`;
    return typed(`KeyRead::read(&(${toKeyReadArg(target)}), ${idxValRef})`, 'Value');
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
        if (ctx.base && l.ty === 'ValRef') return typed(`match ${l.code} { Value::Int(n) => Value::Int(-*n), Value::Float(n) => Value::Float(-*n), _ => Value::Null }`, 'Value');
        if (ctx.base && l.ty === 'Value') return typed(`match &(${l.code}) { Value::Int(n) => Value::Int(-*n), Value::Float(n) => Value::Float(-*n), _ => Value::Null }`, 'Value');
        return typed(`-(${coerce(l, 'f64', ctx)})`, 'f64');
    }
    if (op === 'pos') {
        if (l.ty === 'i64' || l.ty === 'f64') return l;
        if (l.ty === 'OptI64') return typed(coerce(l, 'i64', ctx), 'i64');
        return typed(coerce(l, 'f64', ctx), 'f64');
    }
    if (op === 'bitNot') {
        return typed(`!(${coerce(l, 'i64', ctx)})`, 'i64');
    }
    const r = printExpr(ctx, rightExpr!);
    if (op === 'bitAnd' || op === 'bitOr' || op === 'bitXor' || op === 'shl' || op === 'shr' || op === 'ushr') {
        const li = coerce(l, 'i64', ctx);
        const ri = coerce(r, 'i64', ctx);
        if (op === 'bitAnd') return typed(`((${li}) & (${ri}))`, 'i64');
        if (op === 'bitOr') return typed(`((${li}) | (${ri}))`, 'i64');
        if (op === 'bitXor') return typed(`((${li}) ^ (${ri}))`, 'i64');
        if (op === 'shl') return typed(`((${li}) << ((${ri}) & 63))`, 'i64');
        if (op === 'shr') return typed(`((${li}) >> ((${ri}) & 63))`, 'i64');
        return typed(`((((${li}) as u64) >> (((${ri}) as u64) & 63)) as i64)`, 'i64');
    }
    if (op === 'pow') {
        return typed(`(${coerce(l, 'f64', ctx)}).powf(${coerce(r, 'f64', ctx)})`, 'f64');
    }
    if (op === 'div') {
        return typed(`((${coerce(l, 'f64', ctx)}) / (${coerce(r, 'f64', ctx)}))`, 'f64');
    }
    if (op === 'sub' || op === 'mul' || op === 'mod') {
        const sym = op === 'sub' ? '-' : op === 'mul' ? '*' : '%';
        if (l.ty === 'i64' && r.ty === 'i64') {
            return typed(`((${l.code}) ${sym} (${r.code}))`, 'i64');
        }
        if ((l.ty === 'i64' || l.ty === 'OptI64') && (r.ty === 'i64' || r.ty === 'OptI64')) {
            return typed(`((${coerce(l, 'i64', ctx)}) ${sym} (${coerce(r, 'i64', ctx)}))`, 'i64');
        }
        return typed(`((${coerce(l, 'f64', ctx)}) ${sym} (${coerce(r, 'f64', ctx)}))`, 'f64');
    }
    return typed('Value::Null', 'Value');
}

function printMathUnary(ctx: RustMethodContext, op: string, argExpr: IRExpr): TypedExpr {
    const a = printExpr(ctx, argExpr);
    switch (op) {
    case 'floor': return typed(`((${coerce(a, 'f64', ctx)}).floor() as i64)`, 'i64');
    case 'ceil': return typed(`((${coerce(a, 'f64', ctx)}).ceil() as i64)`, 'i64');
    case 'round': return typed(`((${coerce(a, 'f64', ctx)}).round() as i64)`, 'i64');
    case 'trunc': return typed(`((${coerce(a, 'f64', ctx)}).trunc() as i64)`, 'i64');
    case 'abs':
        if (unwrapOptionalTy(a.ty) === 'i64') return typed(`(${coerce(a, 'i64', ctx)}}).abs()`.replace('}).abs()', ').abs()'), 'i64');
        return typed(`(${coerce(a, 'f64', ctx)}).abs()`, 'f64');
    case 'log': return typed(`(${coerce(a, 'f64', ctx)}).ln()`, 'f64');
    case 'sqrt': return typed(`(${coerce(a, 'f64', ctx)}).sqrt()`, 'f64');
    default: return typed(coerce(a, 'f64', ctx), 'f64');
    }
}

function printMathBinary(ctx: RustMethodContext, op: string, leftExpr: IRExpr, rightExpr: IRExpr): TypedExpr {
    const l = printExpr(ctx, leftExpr);
    const r = printExpr(ctx, rightExpr);
    if (op === 'min' || op === 'max') {
        const ty = unwrapOptionalTy(l.ty) === 'i64' && unwrapOptionalTy(r.ty) === 'i64' ? 'i64' : 'f64';
        return typed(`(${coerce(l, ty, ctx)}).${op}(${coerce(r, ty, ctx)})`, ty);
    }
    if (op === 'pow') {
        return typed(`(${coerce(l, 'f64', ctx)}).powf(${coerce(r, 'f64', ctx)})`, 'f64');
    }
    return typed('Value::Null', 'Value');
}

function printPromiseAll(ctx: RustMethodContext, arg: IRExpr): TypedExpr {
    if (arg.kind === 'arrayLit') {
        const parts: string[] = ['let mut __res: Vec<Value> = Vec::new();'];
        for (const el of arg.elements) {
            const awaited = printAwaitExpr(ctx, el.expr);
            parts.push(`__res.push(${coerce(awaited, 'Value', ctx)});`);
        }
        return typed(`{ ${parts.join(' ')} Arc::new(__res) }`, 'List');
    }
    return printExpr(ctx, arg);
}

// ---------------------------------------------------------------------------
// Method Calls, Safe Helpers, Super / Static / Dynamic / New / Await
// ---------------------------------------------------------------------------

function canMutateReceiverInPlace(ctx: RustMethodContext, recvExpr: IRExpr, argExprs: readonly IRExpr[]): boolean {
    if (recvExpr.kind === 'varRef' && ctx.vars.has(recvExpr.name)) {
        return !argExprs.some((a) => someIRNode(a, (n) => n.kind === 'varRef' && n.name === recvExpr.name));
    }
    if (recvExpr.kind === 'propGet' && recvExpr.target.kind === 'thisRef' && ctx.mutatesThis) {
        const field = exchangeField(ctx, recvExpr.prop);
        if (field?.kind === 'opt_cache') {
            return !argExprs.some((a) => someIRNode(a, (n) => n.kind === 'thisRef'));
        }
    }
    return false;
}

function printMethodCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited: boolean): TypedExpr {
    if (expr.receiver.kind === 'thisRef') {
        return printThisMethodCall(ctx, expr, awaited);
    }
    const recv = printExpr(ctx, expr.receiver);
    const args = expr.args.map((a) => printExpr(ctx, a));
    const m = expr.method;
    const inPlace = canMutateReceiverInPlace(ctx, expr.receiver, expr.args);

    if (recv.ty === 'RestInstance' && m === 'describe') {
        return typed(`${recv.code}.describe()`, 'Dict');
    }
    // ClientHandle methods (all &self)
    const recvIR = unwrapNullable(expr.receiver.type);
    if (recv.ty === 'ClientHandle' || recv.ty === 'ClientHandleRef' || (recvIR.kind === 'class' && recvIR.name === 'Client')) {
        const handle = clientHandleExpr(ctx, recv);
        if (m === 'resolve') {
            const val = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            const hash = args[1] ? toOptStrArg(args[1]) : 'None::<&str>';
            return typed(`{ ${handle}.resolve(${val}, ${hash}); }`, 'Void');
        }
        if (m === 'reject') {
            const err = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            const hash = args[1] ? toOptStrArg(args[1]) : 'None::<&str>';
            return typed(`{ ${handle}.reject(${err}, ${hash}); }`, 'Void');
        }
        if (m === 'future') {
            const h = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`${handle}.future(${h})`, 'Flight');
        }
        if (m === 'reusableFuture') {
            const h = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`${handle}.reusable_future(${h})`, 'Flight');
        }
        if (m === 'send') {
            const vals = args.map((a) => coerce(a, 'Value', ctx)).join(', ');
            return typed(`${handle}.send(&[${vals}])`, 'Value');
        }
        if (m === 'reset') {
            const err = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`${handle}.reset(${err})`, 'Value');
        }
    }

    // OrderBookSide methods: store(price, size), storeArray(delta)
    if (recv.ty === 'Side' || recv.ty === 'SideRef' || (recvIR.kind === 'class' && recvIR.name === 'OrderBookSide') || m === 'store' || m === 'storeArray') {
        if (m === 'store') {
            const p = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            const a = args[1] ? toIntoValueArg(args[1], ctx) : 'Value::Null';
            if (recv.ty === 'SideRef' || (recv.ty === 'Side' && inPlace)) {
                return typed(`{ (${recv.code}).store(${p}, ${a}); }`, 'Void');
            }
            return typed(`{ let mut __s = ${coerce(recv, 'Side', ctx)}; __s.store(${p}, ${a}); }`, 'Void');
        }
        if (m === 'storeArray') {
            const d = args[0] ? coerce(args[0], 'Value', ctx) : 'Value::Null';
            if (recv.ty === 'SideRef' || (recv.ty === 'Side' && inPlace)) {
                return typed(`{ (${recv.code}).store_array(${d}); }`, 'Void');
            }
            return typed(`{ let mut __s = ${coerce(recv, 'Side', ctx)}; __s.store_array(${d}); }`, 'Void');
        }
    }

    // Book / OptBook methods: limit(), reset(snapshot)
    if (recv.ty === 'Book' || recv.ty === 'OptBook' || (m === 'limit' && (recv.ty === 'Value' || recv.ty === 'ValRef') && (ctx.isWs || ctx.isPrediction)) || (recvIR.kind === 'class' && (recvIR.name === 'OrderBook' || recvIR.name === 'WsOrderBook' || recvIR.name === 'IndexedOrderBook' || recvIR.name === 'CountedOrderBook'))) {
        if (m === 'limit') {
            if (recv.ty === 'Book') {
                if (inPlace) return typed(`(${recv.code}).limit()`, 'Book');
                return typed(`{ let mut __b = ${owned(ctx, recv)}; __b.limit() }`, 'Book');
            }
            if (recv.ty === 'OptBook') {
                if (inPlace) return typed(`BookSlot::limit(&mut ${recv.code})`, 'Value');
                return typed(`{ let mut __b = ${owned(ctx, recv)}; BookSlot::limit(&mut __b) }`, 'Value');
            }
            return typed(`{ let mut __b = Book::from_value(${coerce(recv, 'Value', ctx)}); __b.limit() }`, 'Book');
        }
        if (m === 'reset') {
            const snap = args[0] ? coerce(args[0], 'Value', ctx) : 'Value::Null';
            if (recv.ty === 'Book' || recv.ty === 'OptBook') {
                if (inPlace) return typed(`{ (${recv.code}).reset(${snap}); }`, 'Void');
                return typed(`{ let mut __b = ${owned(ctx, recv)}; __b.reset(${snap}); }`, 'Void');
            }
            return typed(`{ let mut __b = Book::from_value(${coerce(recv, 'Value', ctx)}); __b.reset(${snap}); }`, 'Void');
        }
    }

    // Cache / OptCache methods: append(item), getLimit(symbol, limit), clear() — ZERO closures!
    if (recv.ty === 'Cache' || recv.ty === 'OptCache' || (recvIR.kind === 'class' && recvIR.name.startsWith('ArrayCache')) || m === 'append' || m === 'getLimit' || m === 'clear') {
        if ((recv.ty === 'Cache' || recv.ty === 'OptCache') && inPlace) {
            if (m === 'append') {
                const item = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
                return typed(`{ (${recv.code}).append(${item}); }`, 'Void');
            }
            if (m === 'getLimit') {
                const sym = args[0] ? toOptStrArg(args[0]) : 'None::<&str>';
                const lim = args[1] ? coerce(args[1], 'OptI64', ctx) : 'None::<i64>';
                return typed(`(${recv.code}).get_limit(${sym}, ${lim})`, 'OptI64');
            }
            if (m === 'clear') {
                return typed(`{ (${recv.code}).clear(); }`, 'Void');
            }
        }
        const recvCache = (recv.ty === 'Cache' || recv.ty === 'OptCache') ? owned(ctx, recv) : coerce(recv, 'OptCache', ctx);
        if (m === 'append') {
            const item = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`{ let mut __c = ${recvCache}; __c.append(${item}); }`, 'Void');
        }
        if (m === 'getLimit') {
            const sym = args[0] ? toOptStrArg(args[0]) : 'None::<&str>';
            const lim = args[1] ? coerce(args[1], 'OptI64', ctx) : 'None::<i64>';
            return typed(`{ let mut __c = ${recvCache}; __c.get_limit(${sym}, ${lim}) }`, 'OptI64');
        }
        if (m === 'clear') {
            return typed(`{ let mut __c = ${recvCache}; __c.clear(); }`, 'Void');
        }
    }

    // Precise instance methods
    if (recv.ty === 'Precise') {
        if (m === 'toString') return typed(`(${recv.code}).to_string()`, 'String');
        if (m === 'reduce' && expr.receiver.kind === 'varRef') {
            return typed(`{ ${rustIdent(expr.receiver.name)}.reduce(); }`, 'Void');
        }
    }

    // Flight resolve/reject (all &self)
    if (recv.ty === 'Flight' || m === 'resolve' || m === 'reject') {
        const fl = recv.ty === 'Flight'
            ? `(${recv.code})`
            : recv.ty === 'ValRef'
                ? `Flight::from_value(${recv.code})`
                : recv.ty === 'Value'
                    ? `Flight::from_value(&(${recv.code}))`
                    : `Flight::from_value(&(${coerce(recv, 'Value', ctx)}))`;
        if (m === 'resolve') {
            const val = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`{ ${fl}.resolve(${val}, None::<&str>); }`, 'Void');
        }
        if (m === 'reject') {
            const err = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
            return typed(`{ ${fl}.reject(${err}, None::<&str>); }`, 'Void');
        }
    }

    const recvDiscard = recv.place ? `&(${recv.code})` : recv.code;
    const argDiscards = args.map((a) => (a.place ? `&(${a.code})` : a.code));
    return typed(`{ let _ = (${recvDiscard}${argDiscards.length ? ', ' + argDiscards.join(', ') : ''}); Value::Null }`, 'Value');
}

// ---------------------------------------------------------------------------
// Typed `this.safe*` / `this.extend` / `this.deepExtend` / `this.omit` calls
// ---------------------------------------------------------------------------

const SPECIAL_KEYREAD_KEYS = new Set(['cache', 'hashmap', 'subscriptions', 'futures']);

function isNonNegativeIntString(s: string): boolean {
    return /^\d+$/.test(s);
}

function isPureSafeExpr(expr: IRExpr): boolean {
    switch (expr.kind) {
    case 'strLit':
    case 'intLit':
    case 'floatLit':
    case 'boolLit':
    case 'nullLit':
    case 'varRef':
    case 'thisRef':
        return true;
    case 'paren':
    case 'cast':
        return isPureSafeExpr(expr.expr);
    case 'arith':
        return isPureSafeExpr(expr.left) && (!expr.right || isPureSafeExpr(expr.right));
    case 'arrayLit':
        return expr.elements.every((el) => !el.spread && isPureSafeExpr(el.expr));
    case 'dictLit':
        return expr.entries.every((en) => !en.spread && isPureSafeExpr(en.key) && isPureSafeExpr(en.value));
    case 'propGet':
        return isPureSafeExpr(expr.target);
    case 'dictGet':
        return isPureSafeExpr(expr.target) && isPureSafeExpr(expr.key);
    case 'arrGet':
        return isPureSafeExpr(expr.target) && isPureSafeExpr(expr.index);
    case 'methodCall':
        return expr.receiver.kind === 'thisRef'
            && (expr.method === 'safeDict' || expr.method === 'safeDict2' || expr.method === 'safeDictN'
                || expr.method === 'safeList' || expr.method === 'safeList2' || expr.method === 'safeListN'
                || expr.method === 'safeBool' || expr.method === 'safeBool2' || expr.method === 'safeBoolN')
            && expr.args.every(isPureSafeExpr);
    default:
        return false;
    }
}

type SafeShapeKind = 'bool' | 'dict' | 'list';

function safeExtractFn(kind: SafeShapeKind): string {
    return kind === 'bool' ? 'Value::as_bool' : kind === 'dict' ? 'Value::as_dict' : 'Value::as_list';
}

function safeExtractMeth(kind: SafeShapeKind): string {
    return kind === 'bool' ? 'as_bool()' : kind === 'dict' ? 'as_dict()' : 'as_list()';
}

function isDictLikeTy(ty: RustTy): boolean {
    return ty === 'Dict' || ty === 'DictRef' || ty === 'IndexMap';
}

function isOptDictLikeTy(ty: RustTy): boolean {
    return ty === 'OptDict' || ty === 'OptDictRef';
}

function isListLikeTy(ty: RustTy): boolean {
    return ty === 'List' || ty === 'ListRef' || ty === 'VecValue';
}

function isOptListLikeTy(ty: RustTy): boolean {
    return ty === 'OptList' || ty === 'OptListRef';
}

function isRecordLikeTy(ty: RustTy): boolean {
    return ty === 'Market' || ty === 'MarketRef' || ty === 'Currency' || ty === 'CurrencyRef';
}

function isOptRecordLikeTy(ty: RustTy): boolean {
    return ty === 'OptMarket' || ty === 'OptMarketRef' || ty === 'OptCurrency' || ty === 'OptCurrencyRef';
}

function isKeyReadParamExpr(ctx: RustMethodContext, obj: TypedExpr, objIr: IRExpr): boolean {
    const krs = ctx.base?.keyReadParams;
    if (!krs || krs.size === 0) return false;
    if (obj.varName && krs.has(obj.varName)) return true;
    let cur: IRExpr = objIr;
    while (cur.kind === 'paren' || cur.kind === 'cast') cur = cur.expr;
    return cur.kind === 'varRef' && krs.has(cur.name);
}

function buildNativeSafeLookup(
    ctx: RustMethodContext,
    obj: TypedExpr,
    objIr: IRExpr,
    keyIr: IRExpr,
    kind: SafeShapeKind,
    canBorrowObj: boolean,
): string | null {
    if (isKeyReadParamExpr(ctx, obj, objIr)) return null;
    if (obj.borrowsSelf && needsMutableReceiver(ctx, keyIr)) return null;
    const extractFn = safeExtractFn(kind);
    const extractMeth = safeExtractMeth(kind);
    const ownSuffix = (kind === 'bool' || canBorrowObj) ? '' : '.map(Arc::clone)';

    // Value / ValRef: only non-numeric, non-special string literal keys.
    if (obj.ty === 'Value' || obj.ty === 'ValRef') {
        if (keyIr.kind !== 'strLit') return null;
        if (isNonNegativeIntString(keyIr.value) || SPECIAL_KEYREAD_KEYS.has(keyIr.value)) return null;
        return `(${obj.code}).at(${escapeRustString(keyIr.value)}).${extractMeth}${ownSuffix}`;
    }

    // Dict / DictRef / IndexMap / Market / MarketRef / Currency / CurrencyRef
    if (isDictLikeTy(obj.ty) || isRecordLikeTy(obj.ty)) {
        const isRec = isRecordLikeTy(obj.ty);
        const readOn = (recv: string, keyExpr: string) => isRec
            ? `(${recv}).raw.at(${keyExpr}).${extractMeth}${ownSuffix}`
            : `(${recv}).get(${keyExpr}).and_then(${extractFn})${ownSuffix}`;
        if (keyIr.kind === 'strLit') {
            if (SPECIAL_KEYREAD_KEYS.has(keyIr.value)) return null;
            return readOn(obj.code, escapeRustString(keyIr.value));
        }
        if (keyIr.kind === 'intLit') {
            return readOn(obj.code, escapeRustString(String(Math.trunc(keyIr.value))));
        }
        const k = printExpr(ctx, keyIr);
        if (k.ty === 'StrRef') return readOn(obj.code, k.code);
        if (k.ty === 'String') return readOn(obj.code, `(${k.code}).as_str()`);
        if (k.ty === 'i64') return readOn(obj.code, `(${k.code}).to_string().as_str()`);
        const needBindObj = !canBorrowObj || objIr.kind !== 'varRef';
        const bindObj = needBindObj
            ? `let __o = ${canBorrowObj ? (isRefTy(obj.ty) ? obj.code : `&(${obj.code})`) : obj.code}; `
            : '';
        const recvRef = needBindObj ? '__o' : obj.code;
        const wrapBlock = (body: string) => needBindObj ? `{ ${bindObj}${body} }` : `(${body})`;
        if (k.ty === 'OptStrRef' || k.ty === 'OptString') {
            const kOpt = k.ty === 'OptStrRef' ? k.code : `(${k.code}).as_deref()`;
            return wrapBlock(`if let Some(__k) = ${kOpt} { ${readOn(recvRef, '__k')} } else { None }`);
        }
        if (k.ty === 'OptI64') {
            return wrapBlock(`if let Some(__n) = ${k.code} { ${readOn(recvRef, '__n.to_string().as_str()')} } else { None }`);
        }
        if (k.ty === 'Value' || k.ty === 'ValRef') {
            return wrapBlock(`if let Some(__k) = (${k.code}).as_text() { ${readOn(recvRef, '__k.as_ref()')} } else { None }`);
        }
        return null;
    }

    // OptDict / OptDictRef / OptMarket / OptMarketRef / OptCurrency / OptCurrencyRef
    if (isOptDictLikeTy(obj.ty) || isOptRecordLikeTy(obj.ty)) {
        const isRec = isOptRecordLikeTy(obj.ty);
        const optRef = isRefTy(obj.ty) ? obj.code : `(${obj.code}).as_ref()`;
        const readField = (keyExpr: string) => isRec
            ? `__d.raw.at(${keyExpr}).${extractMeth}${ownSuffix}`
            : `__d.get(${keyExpr}).and_then(${extractFn})${ownSuffix}`;
        if (keyIr.kind === 'strLit') {
            if (SPECIAL_KEYREAD_KEYS.has(keyIr.value)) return null;
            return `(if let Some(__d) = ${optRef} { ${readField(escapeRustString(keyIr.value))} } else { None })`;
        }
        if (keyIr.kind === 'intLit') {
            return `(if let Some(__d) = ${optRef} { ${readField(escapeRustString(String(Math.trunc(keyIr.value))))} } else { None })`;
        }
        const k = printExpr(ctx, keyIr);
        if (k.ty === 'StrRef') {
            return isPureSafeExpr(keyIr)
                ? `(if let Some(__d) = ${optRef} { ${readField(k.code)} } else { None })`
                : `(if let (Some(__d), __k) = (${optRef}, ${k.code}) { ${readField('__k')} } else { None })`;
        }
        if (k.ty === 'String') {
            return isPureSafeExpr(keyIr)
                ? `(if let Some(__d) = ${optRef} { ${readField(`(${k.code}).as_str()`)} } else { None })`
                : `(if let (Some(__d), __k) = (${optRef}, ${k.code}) { ${readField('__k.as_str()')} } else { None })`;
        }
        if (k.ty === 'OptStrRef' || k.ty === 'OptString') {
            const kOpt = k.ty === 'OptStrRef' ? k.code : `(${k.code}).as_deref()`;
            return `(if let (Some(__d), Some(__k)) = (${optRef}, ${kOpt}) { ${readField('__k')} } else { None })`;
        }
        if (k.ty === 'i64') {
            return `(if let (Some(__d), __n) = (${optRef}, ${k.code}) { ${readField('__n.to_string().as_str()')} } else { None })`;
        }
        if (k.ty === 'OptI64') {
            return `(if let (Some(__d), Some(__n)) = (${optRef}, ${k.code}) { ${readField('__n.to_string().as_str()')} } else { None })`;
        }
        if (k.ty === 'Value' || k.ty === 'ValRef') {
            return `(if let (Some(__d), Some(__k)) = (${optRef}, (${k.code}).as_text()) { ${readField('__k.as_ref()')} } else { None })`;
        }
        return null;
    }

    // List / ListRef / VecValue
    if (isListLikeTy(obj.ty)) {
        if (keyIr.kind === 'strLit') return null;
        if (keyIr.kind === 'intLit') {
            const n = Math.trunc(keyIr.value);
            if (n < 0) return null;
            return `(${obj.code}).get(${n}usize).and_then(${extractFn})${ownSuffix}`;
        }
        const k = printExpr(ctx, keyIr);
        const needBindObj = !canBorrowObj || objIr.kind !== 'varRef';
        const bindObj = needBindObj
            ? `let __a = ${canBorrowObj ? (isRefTy(obj.ty) ? obj.code : `&(${obj.code})`) : obj.code}; `
            : '';
        const recvRef = needBindObj ? '__a' : obj.code;
        const wrapBlock = (body: string) => needBindObj ? `{ ${bindObj}${body} }` : `(${body})`;
        const getIdx = (idxExpr: string) => `(${recvRef}).get(${idxExpr}).and_then(${extractFn})${ownSuffix}`;
        if (k.ty === 'i64') {
            return wrapBlock(`if let Ok(__i) = usize::try_from(${k.code}) { ${getIdx('__i')} } else { None }`);
        }
        if (k.ty === 'OptI64') {
            return wrapBlock(`if let Some(__n) = ${k.code} { if let Ok(__i) = usize::try_from(__n) { ${getIdx('__i')} } else { None } } else { None }`);
        }
        if (k.ty === 'StrRef' || k.ty === 'String') {
            const sExpr = k.ty === 'StrRef' ? k.code : `(${k.code}).as_str()`;
            return wrapBlock(`if let Ok(__i) = (${sExpr}).parse::<usize>() { ${getIdx('__i')} } else { None }`);
        }
        if (k.ty === 'OptStrRef' || k.ty === 'OptString') {
            const sOpt = k.ty === 'OptStrRef' ? k.code : `(${k.code}).as_deref()`;
            return wrapBlock(`if let Some(__s) = ${sOpt} { if let Ok(__i) = __s.parse::<usize>() { ${getIdx('__i')} } else { None } } else { None }`);
        }
        return null;
    }

    // OptList / OptListRef
    if (isOptListLikeTy(obj.ty)) {
        if (keyIr.kind === 'strLit') return null;
        const optRef = isRefTy(obj.ty) ? obj.code : `(${obj.code}).as_ref()`;
        if (keyIr.kind === 'intLit') {
            const n = Math.trunc(keyIr.value);
            if (n < 0) return null;
            return `(if let Some(__a) = ${optRef} { __a.get(${n}usize).and_then(${extractFn})${ownSuffix} } else { None })`;
        }
        const k = printExpr(ctx, keyIr);
        if (k.ty === 'i64') {
            return `(if let (Some(__a), Ok(__i)) = (${optRef}, usize::try_from(${k.code})) { __a.get(__i).and_then(${extractFn})${ownSuffix} } else { None })`;
        }
        if (k.ty === 'OptI64') {
            return `(if let (Some(__a), Some(__n)) = (${optRef}, ${k.code}) { if let Ok(__i) = usize::try_from(__n) { __a.get(__i).and_then(${extractFn})${ownSuffix} } else { None } } else { None })`;
        }
        if (k.ty === 'StrRef' || k.ty === 'String') {
            const sExpr = k.ty === 'StrRef' ? k.code : `(${k.code}).as_str()`;
            return `(if let (Some(__a), Ok(__i)) = (${optRef}, (${sExpr}).parse::<usize>()) { __a.get(__i).and_then(${extractFn})${ownSuffix} } else { None })`;
        }
        if (k.ty === 'OptStrRef' || k.ty === 'OptString') {
            const sOpt = k.ty === 'OptStrRef' ? k.code : `(${k.code}).as_deref()`;
            return `(if let (Some(__a), Some(__s)) = (${optRef}, ${sOpt}) { if let Ok(__i) = __s.parse::<usize>() { __a.get(__i).and_then(${extractFn})${ownSuffix} } else { None } } else { None })`;
        }
        return null;
    }

    return null;
}

function buildNativeSafe2Lookup(
    ctx: RustMethodContext,
    obj: TypedExpr,
    objIr: IRExpr,
    k1Ir: IRExpr,
    k2Ir: IRExpr,
    kind: SafeShapeKind,
    canBorrowObj: boolean,
): string | null {
    if (isKeyReadParamExpr(ctx, obj, objIr)) return null;
    if (!isPureSafeExpr(k1Ir) || !isPureSafeExpr(k2Ir)) return null;
    const extractFn = safeExtractFn(kind);
    const extractMeth = safeExtractMeth(kind);
    const ownSuffix = (kind === 'bool' || canBorrowObj) ? '' : '.map(Arc::clone)';
    const ownBind = (kind === 'bool' || canBorrowObj) ? '__v' : 'Arc::clone(__v)';

    const isVal = obj.ty === 'Value' || obj.ty === 'ValRef';
    const isDict = isDictLikeTy(obj.ty);
    const isOptDict = isOptDictLikeTy(obj.ty);
    const isRec = isRecordLikeTy(obj.ty);
    const isOptRec = isOptRecordLikeTy(obj.ty);
    if (!isVal && !isDict && !isOptDict && !isRec && !isOptRec) return null;

    const useAt = isVal || isRec || isOptRec;
    const keyLookup = (recv: string, kIr: IRExpr): string | null => {
        const atRecv = (isRec || isOptRec) ? `(${recv}).raw` : `(${recv})`;
        const read = (kStr: string) => useAt
            ? `${atRecv}.at(${kStr}).${extractMeth}`
            : `(${recv}).get(${kStr}).and_then(${extractFn})`;
        if (kIr.kind === 'strLit') {
            if (SPECIAL_KEYREAD_KEYS.has(kIr.value)) return null;
            if (isVal && isNonNegativeIntString(kIr.value)) return null;
            return read(escapeRustString(kIr.value));
        }
        if (isVal) return null;
        if (kIr.kind === 'intLit') {
            return read(escapeRustString(String(Math.trunc(kIr.value))));
        }
        const k = printExpr(ctx, kIr);
        if (k.ty === 'StrRef') return read(k.code);
        if (k.ty === 'String') return read(`(${k.code}).as_str()`);
        if (k.ty === 'OptStrRef' || k.ty === 'OptString') {
            const kOpt = k.ty === 'OptStrRef' ? k.code : `(${k.code}).as_deref()`;
            return `(if let Some(__k) = ${kOpt} { ${read('__k')} } else { None })`;
        }
        return null;
    };

    if (isOptDict || isOptRec) {
        const e1 = keyLookup('__d', k1Ir);
        const e2 = keyLookup('__d', k2Ir);
        if (!e1 || !e2) return null;
        const optRef = isRefTy(obj.ty) ? obj.code : `(${obj.code}).as_ref()`;
        return `(if let Some(__d) = ${optRef} { if let Some(__v) = ${e1} { Some(${ownBind}) } else { ${e2}${ownSuffix} } } else { None })`;
    }
    const direct = canBorrowObj && objIr.kind === 'varRef';
    const recv = direct ? obj.code : '__o';
    const e1 = keyLookup(recv, k1Ir);
    const e2 = keyLookup(recv, k2Ir);
    if (!e1 || !e2) return null;
    if (direct) {
        return `(if let Some(__v) = ${e1} { Some(__v) } else { ${e2} })`;
    }
    const bindObj = canBorrowObj ? (isRefTy(obj.ty) ? obj.code : `&(${obj.code})`) : obj.code;
    return `{ let __o = ${bindObj}; if let Some(__v) = ${e1} { Some(${ownBind}) } else { ${e2}${ownSuffix} } }`;
}

function buildNativeSafeNLookup(
    ctx: RustMethodContext,
    obj: TypedExpr,
    objIr: IRExpr,
    keysIr: IRExpr,
    kind: SafeShapeKind,
    canBorrowObj: boolean,
): string | null {
    if (isKeyReadParamExpr(ctx, obj, objIr)) return null;
    if (keysIr.kind !== 'arrayLit' || keysIr.elements.length === 0) return null;
    const keyLits: string[] = [];
    const isVal = obj.ty === 'Value' || obj.ty === 'ValRef';
    const isDict = isDictLikeTy(obj.ty);
    const isOptDict = isOptDictLikeTy(obj.ty);
    const isRec = isRecordLikeTy(obj.ty);
    const isOptRec = isOptRecordLikeTy(obj.ty);
    if (!isVal && !isDict && !isOptDict && !isRec && !isOptRec) return null;
    for (const el of keysIr.elements) {
        if (el.spread || el.expr.kind !== 'strLit') return null;
        const s = el.expr.value;
        if (SPECIAL_KEYREAD_KEYS.has(s)) return null;
        if (isVal && isNonNegativeIntString(s)) return null;
        keyLits.push(escapeRustString(s));
    }
    const extractMeth = safeExtractMeth(kind);
    const ownSuffix = (kind === 'bool' || canBorrowObj) ? '' : '.map(Arc::clone)';
    const arr = `[${keyLits.join(', ')}]`;
    const loopBody = (isDict || isOptDict)
        ? `for __k in ${arr} { if let Some(__x) = __o.get(__k) { if !matches!(__x, Value::Null) && __x.as_str() != Some("") { __v = __x; break; } } }`
        : `for __k in ${arr} { let __x = ${(isRec || isOptRec) ? '__o.raw' : '__o'}.at(__k); if !matches!(__x, Value::Null) && __x.as_str() != Some("") { __v = __x; break; } }`;
    if (isOptDict || isOptRec) {
        const optRef = isRefTy(obj.ty) ? obj.code : `(${obj.code}).as_ref()`;
        return `(if let Some(__o) = ${optRef} { let mut __v: &Value = &NULL; ${loopBody} __v.${extractMeth}${ownSuffix} } else { None })`;
    }
    const bindObj = canBorrowObj ? (isRefTy(obj.ty) ? obj.code : `&(${obj.code})`) : obj.code;
    return `{ let __o = ${bindObj}; let mut __v: &Value = &NULL; ${loopBody} __v.${extractMeth}${ownSuffix} }`;
}

// The runtime accepts static fallback keys without allocating a Value list.
function lookupKeys(ctx: RustMethodContext, keys: IRExpr): string {
    if (keys.kind === 'arrayLit' && keys.elements.every(e => !e.spread && e.expr.kind === 'strLit')) {
        return '[' + keys.elements.map(e => printExpr(ctx, e.expr).code).join(', ') + ']';
    }
    return coerce(printExpr(ctx, keys), 'Value', ctx);
}

function tryPrintTypedSafeOrMergeCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>): TypedExpr | null {
    const m = expr.method;
    const rawIrArgs = expr.args;

    // ---- extend / deepExtend / omit ----
    if (m === 'extend' || m === 'deepExtend') {
        if (rawIrArgs.length === 0) return typed('Dict::default()', 'Dict');
        if (ctx.base && m === 'extend' && (ctx.method.name === 'parseTradesHelper' || ctx.method.name === 'parseOrders')
            && rawIrArgs.length === 2 && rawIrArgs[0].kind === 'varRef' && rawIrArgs[0].name === 'parsed'
            && rawIrArgs[1].kind === 'varRef' && rawIrArgs[1].name === 'params') {
            return typed('self.extend_parsed(parsed, &params)', 'Dict');
        }
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        const head = m === 'extend' ? toExtendHeadArg(args[0], ctx) : toIntoValueArg(args[0], ctx);
        const fnName = m === 'extend' ? 'extend_t' : 'deep_extend_t';
        if (args.length === 1) {
            return typed(`self.${fnName}(${head}, &[] as &[Value])`, 'Dict');
        }
        if (args.length === 2) {
            const b = args[1];
            if (b.ty === 'DictRef' || b.ty === 'ValRef') {
                return typed(`self.${fnName}(${head}, &[${b.code}])`, 'Dict');
            }
            if (b.ty === 'Dict' || b.ty === 'OptDict' || b.ty === 'Value' || b.ty === 'IndexMap') {
                return typed(`self.${fnName}(${head}, &[&(${b.code})])`, 'Dict');
            }
            return typed(`self.${fnName}(${head}, &[${coerce(b, 'Value', ctx)}])`, 'Dict');
        }
        const rest = args.slice(1).map((x) => coerce(x, 'Value', ctx)).join(', ');
        return typed(`self.${fnName}(${head}, &[${rest}])`, 'Dict');
    }
    if (m === 'omit') {
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        if (args.length < 2) return typed(args[0] ? coerce(args[0], 'Dict', ctx) : 'Dict::default()', 'Dict');
        const src = toOmitSourceArg(args[0], ctx);
        const rest = args.slice(2).map((x) => coerce(x, 'Value', ctx)).join(', ');
        // Transport-layer parameters may contain a bare batch. The regular
        // omit preserves non-dictionary bodies, whereas omit_t narrows them.
        if ((args[0].ty === 'Value' || args[0].ty === 'ValRef') && ['sign', 'request', 'fetch2'].includes(ctx.method.name)) {
            return typed(`self.omit(${src}, ${coerce(args[1], 'Value', ctx)}, &[${rest}])`, 'Value');
        }
        if (rawIrArgs[1].kind === 'strLit') {
            return typed(`self.omit_t(${src}, &[${escapeRustString(rawIrArgs[1].value)}], &[${rest}])`, 'Dict');
        }
        if (rawIrArgs[1].kind === 'arrayLit' && rawIrArgs[1].elements.every((el) => !el.spread && el.expr.kind === 'strLit')) {
            const ks = rawIrArgs[1].elements.map((el) => escapeRustString((el.expr as Extract<IRExpr, { kind: 'strLit' }>).value)).join(', ');
            return typed(`self.omit_t(${src}, &[${ks}], &[${rest}])`, 'Dict');
        }
        return typed(`self.omit_t(${src}, ${coerce(args[1], 'Value', ctx)}, &[${rest}])`, 'Dict');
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
        if (def.ty === 'StrRef') {
            return typed(`{ let __d: &str = ${def.code}; ${callBase('&[&__d]')}.unwrap_or_default() }`, 'String');
        }
        if (def.ty === 'String') {
            if (def.place) {
                return typed(`{ ${callBase(`&[&(${def.code})]`)}.unwrap_or_default() }`, 'String');
            }
            return typed(`{ let __d = ${def.code}; ${callBase('&[&__d]')}.unwrap_or_default() }`, 'String');
        }
        if (def.ty === 'OptStrRef') {
            return typed(`{ let __d: Option<&str> = ${def.code}; ${callBase('&[&__d]')} }`, 'OptString');
        }
        if (def.ty === 'OptString' && def.place) {
            return typed(`{ ${callBase(`&[&(${def.code})]`)} }`, 'OptString');
        }
        return typed(`{ let __d = ${coerce(def, 'OptString', ctx)}; ${callBase('&[&__d]')} }`, 'OptString');
    }
    if (m === 'safeString2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
        const defIr = rawIrArgs[3];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        if (!def) {
            return typed(`self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[])`, 'OptString');
        }
        if (def.ty === 'StrRef') {
            return typed(`{ let __d: &str = ${def.code}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]).unwrap_or_default() }`, 'String');
        }
        if (def.ty === 'String') {
            if (def.place) {
                return typed(`{ self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&(${def.code})]).unwrap_or_default() }`, 'String');
            }
            return typed(`{ let __d = ${def.code}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]).unwrap_or_default() }`, 'String');
        }
        if (def.ty === 'OptStrRef') {
            return typed(`{ let __d: Option<&str> = ${def.code}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]) }`, 'OptString');
        }
        if (def.ty === 'OptString' && def.place) {
            return typed(`{ self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&(${def.code})]) }`, 'OptString');
        }
        return typed(`{ let __d = ${coerce(def, 'OptString', ctx)}; self.safe_string2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[&__d]) }`, 'OptString');
    }
    if (m === 'safeStringN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const keys = lookupKeys(ctx, rawIrArgs[1]);
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        if (!def) return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptString');
        if (def.ty === 'StrRef' || def.ty === 'String') {
            return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[${coerce(def, 'Value', ctx)}]).unwrap_or_default()`, 'String');
        }
        return typed(`self.safe_string_n_opt(${toKeyReadArg(obj)}, ${keys}, &[${coerce(def, 'Value', ctx)}])`, 'OptString');
    }
    if (m === 'safeStringLower' || m === 'safeStringUpper') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLower' ? 'safe_string_lower' : 'safe_string_upper';
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value', ctx)}]` : '&[]';
        const call = rawIrArgs[1]?.kind === 'strLit'
            ? `self.${stem}_k_opt(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, ${defSlice})`
            : `self.${stem}_opt(${toKeyReadArg(obj)}, ${coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx)}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }
    if (m === 'safeStringLower2' || m === 'safeStringUpper2') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLower2' ? 'safe_string_lower2_opt' : 'safe_string_upper2_opt';
        const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
        const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
        const defIr = rawIrArgs[3];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value', ctx)}]` : '&[]';
        const call = `self.${stem}(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }
    if (m === 'safeStringLowerN' || m === 'safeStringUpperN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const stem = m === 'safeStringLowerN' ? 'safe_string_lower_n_opt' : 'safe_string_upper_n_opt';
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
        const defIr = rawIrArgs[2];
        const def = defIr && !isNullLit(defIr) ? printExpr(ctx, defIr) : null;
        const defSlice = def ? `&[${coerce(def, 'Value', ctx)}]` : '&[]';
        const call = `self.${stem}(${toKeyReadArg(obj)}, ${keys}, ${defSlice})`;
        if (def && (def.ty === 'StrRef' || def.ty === 'String')) {
            return typed(`${call}.unwrap_or_default()`, 'String');
        }
        return typed(call, 'OptString');
    }

    // ---- safeBool / safeBool2 / safeBoolN ----
    if (m === 'safeBool' || m === 'safeBool2' || m === 'safeBoolN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = m === 'safeBool2' ? rawIrArgs[3] : rawIrArgs[2];
        const pureDef = !defIr || isNullLit(defIr) || isPureSafeExpr(defIr);
        const canBorrowObj = (Boolean(obj.place) || isRefTy(obj.ty))
            && !(obj.borrowsSelf && rawIrArgs.slice(1).some((a) => needsMutableReceiver(ctx, a)));
        let nativeOpt: string | null = null;
        if (pureDef) {
            if (m === 'safeBool' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'bool', canBorrowObj);
            } else if (m === 'safeBool2' && rawIrArgs[1] && rawIrArgs[2]) {
                nativeOpt = buildNativeSafe2Lookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], rawIrArgs[2], 'bool', canBorrowObj);
            } else if (m === 'safeBoolN' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeNLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'bool', canBorrowObj);
            }
        }
        let call: string;
        if (nativeOpt !== null) {
            call = nativeOpt;
        } else if (m === 'safeBool') {
            call = rawIrArgs[1]?.kind === 'strLit'
                ? `self.safe_bool_k_opt(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, &[])`
                : `self.safe_bool_opt(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, &[])`;
        } else if (m === 'safeBool2') {
            const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
            call = `self.safe_bool2_opt(${toKeyReadArg(obj)}, ${k1}, ${k2}, &[])`;
        } else {
            const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
            call = `self.safe_bool_n_opt(${toKeyReadArg(obj)}, ${keys}, &[])`;
        }
        if (!defIr || isNullLit(defIr)) {
            return typed(call, 'OptBool');
        }
        const def = printExpr(ctx, defIr);
        if (def.ty === 'bool') {
            return typed(`${call}.unwrap_or(${def.code})`, 'bool');
        }
        return typed(`${call}.or(${coerce(def, 'OptBool', ctx)})`, 'OptBool');
    }

    // ---- safeDict / safeDict2 / safeDictN ----
    if (m === 'safeDict' || m === 'safeDict2' || m === 'safeDictN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = m === 'safeDict2' ? rawIrArgs[3] : rawIrArgs[2];
        const isNoDef = !defIr || isNullLit(defIr);
        const isEmptyDictDef = defIr?.kind === 'dictLit' && defIr.entries.length === 0;
        const pureDef = isNoDef || isEmptyDictDef || isPureSafeExpr(defIr);
        const canBorrowObj = (Boolean(obj.place) || isRefTy(obj.ty))
            && !(obj.borrowsSelf && rawIrArgs.slice(1).some((a) => needsMutableReceiver(ctx, a)));
        let nativeOpt: string | null = null;
        if (pureDef) {
            if (m === 'safeDict' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'dict', canBorrowObj);
            } else if (m === 'safeDict2' && rawIrArgs[1] && rawIrArgs[2]) {
                nativeOpt = buildNativeSafe2Lookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], rawIrArgs[2], 'dict', canBorrowObj);
            } else if (m === 'safeDictN' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeNLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'dict', canBorrowObj);
            }
        }
        if (nativeOpt !== null) {
            if (isNoDef) {
                return canBorrowObj
                    ? { code: nativeOpt, ty: 'OptDictRef', ...(obj.borrowsSelf ? { borrowsSelf: true } : {}) }
                    : typed(nativeOpt, 'OptDict');
            }
            if (isEmptyDictDef) {
                return canBorrowObj
                    ? { code: `${nativeOpt}.unwrap_or(empty_dict())`, ty: 'DictRef', ...(obj.borrowsSelf ? { borrowsSelf: true } : {}) }
                    : typed(`${nativeOpt}.unwrap_or_default()`, 'Dict');
            }
            const def = printExpr(ctx, defIr!);
            if (def.ty === 'Dict' || def.ty === 'DictRef' || def.ty === 'IndexMap') {
                const found = canBorrowObj ? 'Arc::clone(__d)' : '__d';
                return typed(`(if let Some(__d) = ${nativeOpt} { ${found} } else { ${coerce(def, 'Dict', ctx)} })`, 'Dict');
            }
            const found = canBorrowObj ? 'Some(Arc::clone(__d))' : 'Some(__d)';
            return typed(`(if let Some(__d) = ${nativeOpt} { ${found} } else { ${coerce(def, 'OptDict', ctx)} })`, 'OptDict');
        }
        if (m === 'safeDict') {
            const keyLit = rawIrArgs[1]?.kind === 'strLit' ? rawIrArgs[1].value : null;
            if (keyLit !== null) {
                if (isNoDef) return typed(`self.safe_dict_k_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'OptDict');
                if (isEmptyDictDef) return typed(`self.safe_dict_k_t(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'Dict');
                const def = printExpr(ctx, defIr!);
                if (def.ty === 'Dict' || def.ty === 'DictRef' || def.ty === 'IndexMap') return typed(`self.safe_dict_k_or(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value', ctx)})`, 'Dict');
                return typed(`self.safe_dict_k_or_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value', ctx)})`, 'OptDict');
            }
            const k = toScalarArg(printExpr(ctx, rawIrArgs[1]));
            if (isNoDef) return typed(`self.safe_dict_or_o(${toKeyReadArg(obj)}, ${k}, Value::Null)`, 'OptDict');
            if (isEmptyDictDef) return typed(`self.safe_dict_or(${toKeyReadArg(obj)}, ${k}, Value::Null)`, 'Dict');
            const def = printExpr(ctx, defIr!);
            if (def.ty === 'Dict' || def.ty === 'DictRef' || def.ty === 'IndexMap') return typed(`self.safe_dict_or(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value', ctx)})`, 'Dict');
            return typed(`self.safe_dict_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value', ctx)})`, 'OptDict');
        }
        if (m === 'safeDict2') {
            const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
            if (isNoDef) return typed(`self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'OptDict');
            if (isEmptyDictDef) return typed(`self.safe_dict2_t(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'Dict');
            const def = printExpr(ctx, defIr!);
            if (def.ty === 'Dict' || def.ty === 'DictRef' || def.ty === 'IndexMap') {
                return typed(`(if let Some(__d) = self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2}) { __d } else { ${coerce(def, 'Dict', ctx)} })`, 'Dict');
            }
            return typed(`(if let Some(__d) = self.safe_dict2_o(${toKeyReadArg(obj)}, ${k1}, ${k2}) { Some(__d) } else { ${coerce(def, 'OptDict', ctx)} })`, 'OptDict');
        }
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
        if (isNoDef) return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptDict');
        if (isEmptyDictDef) return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[]).unwrap_or_default()`, 'Dict');
        return typed(`self.safe_dict_n(${toKeyReadArg(obj)}, ${keys}, &[${coerce(printExpr(ctx, defIr!), 'Value', ctx)}])`, 'OptDict');
    }

    // ---- safeList / safeList2 / safeListN ----
    if (m === 'safeList' || m === 'safeList2' || m === 'safeListN') {
        const obj = printExpr(ctx, rawIrArgs[0]);
        const defIr = m === 'safeList2' ? rawIrArgs[3] : rawIrArgs[2];
        const isNoDef = !defIr || isNullLit(defIr);
        const isEmptyArrDef = defIr?.kind === 'arrayLit' && defIr.elements.length === 0;
        const pureDef = isNoDef || isEmptyArrDef || isPureSafeExpr(defIr);
        const canBorrowObj = (Boolean(obj.place) || isRefTy(obj.ty))
            && !(obj.borrowsSelf && rawIrArgs.slice(1).some((a) => needsMutableReceiver(ctx, a)));
        let nativeOpt: string | null = null;
        if (pureDef) {
            if (m === 'safeList' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'list', canBorrowObj);
            } else if (m === 'safeList2' && rawIrArgs[1] && rawIrArgs[2]) {
                nativeOpt = buildNativeSafe2Lookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], rawIrArgs[2], 'list', canBorrowObj);
            } else if (m === 'safeListN' && rawIrArgs[1]) {
                nativeOpt = buildNativeSafeNLookup(ctx, obj, rawIrArgs[0], rawIrArgs[1], 'list', canBorrowObj);
            }
        }
        if (nativeOpt !== null) {
            if (isNoDef) {
                return canBorrowObj
                    ? { code: nativeOpt, ty: 'OptListRef', ...(obj.borrowsSelf ? { borrowsSelf: true } : {}) }
                    : typed(nativeOpt, 'OptList');
            }
            if (isEmptyArrDef) {
                return canBorrowObj
                    ? { code: `${nativeOpt}.unwrap_or(empty_list())`, ty: 'ListRef', ...(obj.borrowsSelf ? { borrowsSelf: true } : {}) }
                    : typed(`${nativeOpt}.unwrap_or_default()`, 'List');
            }
            const def = printExpr(ctx, defIr!);
            if (def.ty === 'List' || def.ty === 'ListRef' || def.ty === 'VecValue' || m === 'safeList2') {
                const found = canBorrowObj ? 'Arc::clone(__a)' : '__a';
                return typed(`(if let Some(__a) = ${nativeOpt} { ${found} } else { ${coerce(def, 'List', ctx)} })`, 'List');
            }
            const found = canBorrowObj ? 'Some(Arc::clone(__a))' : 'Some(__a)';
            return typed(`(if let Some(__a) = ${nativeOpt} { ${found} } else { ${coerce(def, 'OptList', ctx)} })`, 'OptList');
        }
        if (m === 'safeList') {
            const keyLit = rawIrArgs[1]?.kind === 'strLit' ? rawIrArgs[1].value : null;
            if (keyLit !== null) {
                if (isNoDef) return typed(`self.safe_list_k_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'OptList');
                if (isEmptyArrDef) return typed(`self.safe_list_k_t(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)})`, 'List');
                const def = printExpr(ctx, defIr!);
                if (def.ty === 'List' || def.ty === 'ListRef' || def.ty === 'VecValue') return typed(`self.safe_list_k_or(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value', ctx)})`, 'List');
                return typed(`self.safe_list_k_or_o(${toKeyReadArg(obj)}, ${escapeRustString(keyLit)}, ${coerce(def, 'Value', ctx)})`, 'OptList');
            }
            const k = toScalarArg(printExpr(ctx, rawIrArgs[1]));
            if (isNoDef) return typed(`self.safe_list_o(${toKeyReadArg(obj)}, ${k})`, 'OptList');
            if (isEmptyArrDef) return typed(`self.safe_list_t(${toKeyReadArg(obj)}, ${k})`, 'List');
            const def = printExpr(ctx, defIr!);
            if (def.ty === 'List' || def.ty === 'ListRef' || def.ty === 'VecValue') return typed(`self.safe_list_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value', ctx)}).unwrap_or_default()`, 'List');
            return typed(`self.safe_list_or_o(${toKeyReadArg(obj)}, ${k}, ${coerce(def, 'Value', ctx)})`, 'OptList');
        }
        if (m === 'safeList2') {
            const k1 = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
            if (isNoDef) return typed(`self.safe_list2_o(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'OptList');
            if (isEmptyArrDef) return typed(`self.safe_list2_t(${toKeyReadArg(obj)}, ${k1}, ${k2})`, 'List');
            return typed(`self.safe_list2_or(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${coerce(printExpr(ctx, defIr!), 'Value', ctx)})`, 'List');
        }
        const keys = coerce(printExpr(ctx, rawIrArgs[1]), 'Value', ctx);
        if (isNoDef) return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[])`, 'OptList');
        if (isEmptyArrDef) return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[]).unwrap_or_default()`, 'List');
        return typed(`self.safe_list_n(${toKeyReadArg(obj)}, ${keys}, &[${coerce(printExpr(ctx, defIr!), 'Value', ctx)}])`, 'OptList');
    }

    // Numeric readers return Option directly. Defaults stay eager and outside the lookup, including omit-zero.
    if (m === 'parseNumber' || /^safe(?:(?:Integer(?:Product)?|Timestamp|Float|Number)[2N]?|(?:Integer|Number)OmitZero)$/.test(m)) {
        const integral = m.startsWith('safeInteger') || m.startsWith('safeTimestamp');
        const scalar = integral ? 'i64' : 'f64';
        const optional = integral ? 'OptI64' : 'OptF64';
        const first = printExpr(ctx, rawIrArgs[0]);
        const parts = [m === 'parseNumber' ? toScalarArg(first) : toKeyReadArg(first)];
        let name = rustMethodIdent(m);
        if (m !== 'parseNumber') {
            const key = rawIrArgs[1];
            if (m.endsWith('N')) {
                parts.push(lookupKeys(ctx, key));
            } else if (m.endsWith('2')) {
                parts.push(coerce(printExpr(ctx, key), 'Value', ctx), coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx));
            } else if (key.kind === 'strLit' && !m.endsWith('OmitZero')) {
                name += '_k';
                parts.push(escapeRustString(key.value));
            } else {
                const k = printExpr(ctx, key);
                parts.push(m === 'safeInteger' ? toScalarArg(k) : coerce(k, 'Value', ctx));
            }
            if (m.startsWith('safeIntegerProduct')) parts.push(coerce(printExpr(ctx, rawIrArgs[parts.length]), 'Value', ctx));
        }
        const call = `self.${name}_${scalar}(${parts.join(', ')})`;
        const defIr = rawIrArgs[parts.length];
        if (!defIr || isNullLit(defIr)) return typed(call, optional);
        const def = printExpr(ctx, defIr);
        if (def.ty === 'i64' || (!integral && def.ty === 'f64')) {
            return typed(`${call}.unwrap_or(${coerce(def, scalar, ctx)})`, scalar);
        }
        return typed(`${call}.or(${coerce(def, optional, ctx)})`, optional);
    }
    if (m === 'safeSymbol') {
        const args = rawIrArgs.map((a) => printExpr(ctx, a));
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(ctx, args[0], 'opt_str', 0, bindings);
        const a1 = convertTypedArgToBaseArg(ctx, args[1], 'opt_market', 1, bindings);
        const rest = args.slice(2).map((x) => coerce(x, 'Value', ctx)).join(', ');
        const call = `self.safe_symbol(${a0}, ${a1}, &[${rest}]).as_text().map(Cow::into_owned)`;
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
            const def = rawIrArgs[2] ? `&[${coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx)}]` : '&[]';
            if (rawIrArgs[1]?.kind === 'strLit') {
                return typed(`self.safe_value_k(${toKeyReadArg(obj)}, ${escapeRustString(rawIrArgs[1].value)}, ${def})`, 'Value');
            }
            return typed(`self.safe_value(${toKeyReadArg(obj)}, ${toScalarArg(printExpr(ctx, rawIrArgs[1]))}, ${def})`, 'Value');
        }
        if (m === 'safeValue2') {
            const k1 = toScalarArg(printExpr(ctx, rawIrArgs[1]));
            const k2 = coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx);
            const def = rawIrArgs[3] ? `&[${coerce(printExpr(ctx, rawIrArgs[3]), 'Value', ctx)}]` : '&[]';
            return typed(`self.safe_value2(${toKeyReadArg(obj)}, ${k1}, ${k2}, ${def})`, 'Value');
        }
        const keys = lookupKeys(ctx, rawIrArgs[1]);
        const def = rawIrArgs[2] ? `&[${coerce(printExpr(ctx, rawIrArgs[2]), 'Value', ctx)}]` : '&[]';
        return typed(`self.safe_value_n(${toKeyReadArg(obj)}, ${keys}, ${def})`, 'Value');
    }

    return null;
}

// ---------------------------------------------------------------------------
// `this.method(...)` dispatch
// ---------------------------------------------------------------------------

function convertTypedArgToUnifiedParam(
    ctx: RustMethodContext,
    arg: TypedExpr,
    rustSigType: string,
    calleeMutSelf: boolean,
): { binding?: string; expr: string } {
    const canBorrowRef = !(calleeMutSelf && arg.borrowsSelf);
    const canBorrowPlace = Boolean(arg.place) && canBorrowRef;
    switch (rustSigType) {
    case 'impl Into<Params> + Send':
        if (arg.ty === 'Value' && arg.code === 'Value::Null') {
            return { expr: 'Params::none()' };
        }
        return { expr: `Params::from(${coerce(arg, 'Value', ctx)})` };
    case 'Option<Vec<String>>':
        return { expr: coerce(arg, 'OptVecString', ctx) };
    case 'Vec<String>':
        return { expr: coerce(arg, 'VecString', ctx) };
    case 'Option<i64>':
        return { expr: coerce(arg, 'OptI64', ctx) };
    case 'i64':
        return { expr: coerce(arg, 'i64', ctx) };
    case 'Option<f64>':
        return { expr: coerce(arg, 'OptF64', ctx) };
    case 'f64':
        return { expr: coerce(arg, 'f64', ctx) };
    case 'Option<bool>':
        return { expr: coerce(arg, 'OptBool', ctx) };
    case 'bool':
        return { expr: coerce(arg, 'bool', ctx) };
    case 'Option<&str>': {
        if (arg.ty === 'Value' && arg.code === 'Value::Null') {
            return { expr: 'None' };
        }
        if ((arg.ty === 'StrRef' || arg.ty === 'OptStrRef') && canBorrowRef) {
            return { expr: toOptStrArg(arg) };
        }
        if (arg.ty === 'String' && canBorrowPlace) {
            return { expr: `Some((${arg.code}).as_str())` };
        }
        if (arg.ty === 'OptString' && canBorrowPlace) {
            return { expr: `(${arg.code}).as_deref()` };
        }
        if ((arg.ty === 'ValRef' && canBorrowRef) || (arg.ty === 'Value' && canBorrowPlace)) {
            return { binding: `(${arg.code}).as_text()`, expr: '__BIND__.as_deref()' };
        }
        return { binding: coerce(arg, 'OptString', ctx), expr: '__BIND__.as_deref()' };
    }
    case '&str': {
        if (arg.ty === 'Value' && arg.code === 'Value::Null') {
            return { expr: '""' };
        }
        if (arg.ty === 'StrRef' && canBorrowRef) {
            return { expr: arg.code };
        }
        if (arg.ty === 'OptStrRef' && canBorrowRef) {
            return { expr: `(${arg.code}).unwrap_or("")` };
        }
        if (arg.ty === 'String' && canBorrowPlace) {
            return { expr: `(${arg.code}).as_str()` };
        }
        if (arg.ty === 'OptString' && canBorrowPlace) {
            return { expr: `(${arg.code}).as_deref().unwrap_or("")` };
        }
        return { binding: coerce(arg, 'String', ctx), expr: '__BIND__.as_str()' };
    }
    default:
        return { expr: coerce(arg, 'Value', ctx) };
    }
}

function defaultForParamTy(ty: RustTy): string {
    switch (ty) {
    case 'OptString': case 'OptStrRef': case 'OptI64': case 'OptF64': case 'OptBool':
    case 'OptDict': case 'OptDictRef': case 'OptList': case 'OptListRef': case 'OptVecString': case 'OptBytes':
    case 'OptMarket': case 'OptMarketRef': case 'OptCurrency': case 'OptCurrencyRef':
    case 'OptCache': case 'OptBook':
        return 'None';
    case 'Dict': return 'Dict::default()';
    case 'DictRef': return 'empty_dict()';
    case 'List': return 'List::default()';
    case 'ListRef': return 'empty_list()';
    case 'String': return 'String::new()';
    case 'StrRef': return '""';
    case 'i64': return '0i64';
    case 'f64': return '0.0f64';
    case 'bool': return 'false';
    case 'ValRef': return '&NULL';
    default: return 'Value::Null';
    }
}

function canDirectlyBorrowIntoRef(a: TypedExpr, pty: RustTy): boolean {
    const isP = Boolean(a.place) || isRefTy(a.ty);
    switch (pty) {
    case 'ValRef':
        return a.ty === 'ValRef'
            || (isP && (a.ty === 'Value' || a.ty === 'Market' || a.ty === 'MarketRef' || a.ty === 'OptMarket' || a.ty === 'OptMarketRef' || a.ty === 'Currency' || a.ty === 'CurrencyRef' || a.ty === 'OptCurrency' || a.ty === 'OptCurrencyRef'));
    case 'DictRef':
    case 'OptDictRef':
        return a.ty === 'DictRef' || a.ty === 'OptDictRef' || a.ty === 'ValRef'
            || (isP && (a.ty === 'Dict' || a.ty === 'OptDict' || a.ty === 'Value'));
    case 'ListRef':
    case 'OptListRef':
        return a.ty === 'ListRef' || a.ty === 'OptListRef' || a.ty === 'ValRef'
            || (isP && (a.ty === 'List' || a.ty === 'OptList' || a.ty === 'Value'));
    case 'MarketRef':
        return a.ty === 'MarketRef' || (isP && a.ty === 'Market');
    case 'OptMarketRef':
        return a.ty === 'MarketRef' || a.ty === 'OptMarketRef' || (isP && (a.ty === 'Market' || a.ty === 'OptMarket'));
    case 'CurrencyRef':
        return a.ty === 'CurrencyRef' || (isP && a.ty === 'Currency');
    case 'OptCurrencyRef':
        return a.ty === 'CurrencyRef' || a.ty === 'OptCurrencyRef' || (isP && (a.ty === 'Currency' || a.ty === 'OptCurrency'));
    case 'ClientHandleRef':
        return a.ty === 'ClientHandleRef' || (isP && a.ty === 'ClientHandle');
    default:
        return false;
    }
}

function coerceCallParam(
    ctx: RustMethodContext,
    arg: TypedExpr,
    pty: RustTy,
    idx: number,
    bindings: string[],
    calleeMutSelf: boolean,
): string {
    let a = arg;
    if (calleeMutSelf && a.borrowsSelf) {
        const ownedTy = toOwnedTy(a.ty);
        const t = `__cp${idx}`;
        bindings.push(`let ${t}: ${rustTyToSyntax(ownedTy)} = ${coerce(a, ownedTy, ctx)};`);
        a = { code: t, ty: ownedTy, place: true, canMove: true };
    }
    if (isRefTy(pty) && pty !== 'SideRef') {
        if (a.ty === 'Value' && a.code === 'Value::Null') {
            return coerce(a, pty, ctx);
        }
        if (pty === 'StrRef') {
            if (a.ty === 'StrRef' || a.ty === 'OptStrRef' || ((a.ty === 'String' || a.ty === 'OptString') && a.place)) {
                return toStrArg(a);
            }
            const t = `__ca${idx}`;
            bindings.push(`let ${t} = ${coerce(a, 'String', ctx)};`);
            return `${t}.as_str()`;
        }
        if (pty === 'OptStrRef') {
            if (a.ty === 'OptStrRef' || a.ty === 'StrRef' || ((a.ty === 'String' || a.ty === 'OptString') && a.place)) {
                return toOptStrArg(a);
            }
            const t = `__ca${idx}`;
            if (a.ty === 'ValRef' || (a.ty === 'Value' && a.place)) {
                bindings.push(`let ${t} = (${a.code}).as_text();`);
                return `${t}.as_deref()`;
            }
            bindings.push(`let ${t} = ${coerce(a, 'OptString', ctx)};`);
            return `${t}.as_deref()`;
        }
        if (!canDirectlyBorrowIntoRef(a, pty)) {
            const ownedTarget = toOwnedTy(pty);
            const t = `__ca${idx}`;
            bindings.push(`let ${t}: ${rustTyToSyntax(ownedTarget)} = ${coerce(a, ownedTarget, ctx)};`);
            return coerce({ code: t, ty: ownedTarget, place: true }, pty, ctx);
        }
    }
    return coerce(a, pty, ctx);
}

function convertTypedArgToBaseArg(
    ctx: RustMethodContext,
    arg: TypedExpr | undefined,
    kind: BaseArgKind,
    idx: number,
    bindings: string[],
    calleeMutSelf = false,
): string {
    let a = arg ?? typed('Value::Null', 'Value');
    if (arg && calleeMutSelf && a.borrowsSelf) {
        const ownedTy = toOwnedTy(a.ty);
        const t = `__bs${idx}`;
        bindings.push(`let ${t}: ${rustTyToSyntax(ownedTy)} = ${coerce(a, ownedTy, ctx)};`);
        a = { code: t, ty: ownedTy, place: true, canMove: true };
    }
    switch (kind) {
    case 'val': return coerce(a, 'Value', ctx);
    case 'into_val': return toIntoValueArg(a, ctx);
    case 'key_read': return toKeyReadArg(a);
    case 'scalar': return toScalarArg(a);
    case 'rows': return toRowsArg(a, ctx);
    case 'extend_head': return toExtendHeadArg(a, ctx);
    case 'omit_source': return toOmitSourceArg(a, ctx);
    case 'encode_op': return toEncodeOperandArg(a, ctx);
    case 'bytes':
        if (a.ty === 'Bytes') return canMoveExpr(a, ctx) ? a.code : `&(${a.code})`;
        return coerce(a, 'Bytes', ctx);
    case 'err_msg': return toErrorMsgArg(a, ctx);
    case 'ws_hash_list':
        if (a.ty === 'ListRef' || a.ty === 'ValRef') return a.code;
        if (a.ty === 'VecValue') return `(${a.code}).as_slice()`;
        if (a.ty === 'List' || a.ty === 'Value') return `&(${a.code})`;
        return coerce(a, 'Value', ctx);
    case 'in_array_needle':
        if (a.ty === 'StrRef' || a.ty === 'ValRef' || a.ty === 'i64' || a.ty === 'OptI64' || a.ty === 'f64' || a.ty === 'bool') {
            return a.code;
        }
        if (a.ty === 'String' || a.ty === 'OptString' || a.ty === 'Value') {
            return `&(${a.code})`;
        }
        return coerce(a, 'Value', ctx);
    case 'container_arg':
        if (a.ty === 'ListRef' || a.ty === 'OptListRef' || a.ty === 'DictRef' || a.ty === 'OptDictRef' || a.ty === 'ValRef') {
            return a.code;
        }
        if (a.ty === 'List' || a.ty === 'OptList' || a.ty === 'Dict' || a.ty === 'OptDict' || a.ty === 'VecValue' || a.ty === 'VecString' || a.ty === 'OptVecString' || a.ty === 'IndexMap' || a.ty === 'Value') {
            return `&(${a.code})`;
        }
        return coerce(a, 'Value', ctx);
    case 'ref_val': {
        if (a.ty === 'Value' && a.code === 'Value::Null') return '&NULL';
        if (a.ty === 'ValRef') return a.code;
        if (a.ty === 'Value' && a.place) return `&(${a.code})`;
        const t = `__ba${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'Value', ctx)};`);
        return `&${t}`;
    }
    case 'str': {
        if (a.ty === 'Value' && a.code === 'Value::Null') return '""';
        if (a.ty === 'StrRef') return a.code;
        if (a.ty === 'OptStrRef') return `(${a.code}).unwrap_or("")`;
        if (a.ty === 'String' && a.place) return `(${a.code}).as_str()`;
        if (a.ty === 'OptString' && a.place) return `(${a.code}).as_deref().unwrap_or("")`;
        const t = `__ba${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'String', ctx)};`);
        return `${t}.as_str()`;
    }
    case 'opt_str': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&str>';
        if (a.ty === 'StrRef') return `Some(${a.code})`;
        if (a.ty === 'OptStrRef') return a.code;
        if (a.ty === 'String' && a.place) return `Some((${a.code}).as_str())`;
        if (a.ty === 'OptString' && a.place) return `(${a.code}).as_deref()`;
        const t = `__ba${idx}`;
        if (a.ty === 'ValRef' || (a.ty === 'Value' && a.place)) {
            bindings.push(`let ${t} = (${a.code}).as_text();`);
            return `${t}.as_deref()`;
        }
        bindings.push(`let ${t} = ${coerce(a, 'OptString', ctx)};`);
        return `${t}.as_deref()`;
    }
    case 'opt_market': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&Market>';
        if (a.ty === 'MarketRef') return `Some(${a.code})`;
        if (a.ty === 'OptMarketRef') return a.code;
        if (a.ty === 'Market') {
            if (a.place) return `Some(&(${a.code}))`;
            const t = `__bm${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        if (a.ty === 'OptMarket') {
            if (a.place) return `(${a.code}).as_ref()`;
            const t = `__bm${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `${t}.as_ref()`;
        }
        const t = `__bm${idx}`;
        bindings.push(`let ${t}: Option<Market> = ${coerce(a, 'OptMarket', ctx)};`);
        return `${t}.as_ref()`;
    }
    case 'opt_currency': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&Currency>';
        if (a.ty === 'CurrencyRef') return `Some(${a.code})`;
        if (a.ty === 'OptCurrencyRef') return a.code;
        if (a.ty === 'Currency') {
            if (a.place) return `Some(&(${a.code}))`;
            const t = `__bc${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        if (a.ty === 'OptCurrency') {
            if (a.place) return `(${a.code}).as_ref()`;
            const t = `__bc${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `${t}.as_ref()`;
        }
        const t = `__bc${idx}`;
        bindings.push(`let ${t}: Option<Currency> = ${coerce(a, 'OptCurrency', ctx)};`);
        return `${t}.as_ref()`;
    }
    case 'bool': return arg ? coerce(a, 'bool', ctx) : 'false';
    case 'i64': return coerce(a, 'i64', ctx);
    case 'opt_i64': return arg ? coerce(a, 'OptI64', ctx) : 'None::<i64>';
    case 'f64': return coerce(a, 'f64', ctx);
    case 'opt_f64': return arg ? coerce(a, 'OptF64', ctx) : 'None::<f64>';
    case 'dict': return coerce(a, 'Dict', ctx);
    case 'opt_dict': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&Dict>';
        if (a.ty === 'DictRef') return `Some(${a.code})`;
        if (a.ty === 'OptDictRef') return a.code;
        if (a.ty === 'Dict') {
            if (a.place) return `Some(&(${a.code}))`;
            const t = `__bd${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `Some(&${t})`;
        }
        if (a.ty === 'OptDict') {
            if (a.place) return `(${a.code}).as_ref()`;
            const t = `__bd${idx}`;
            bindings.push(`let ${t} = ${a.code};`);
            return `${t}.as_ref()`;
        }
        const t = `__bd${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptDict', ctx)};`);
        return `${t}.as_ref()`;
    }
    case 'ref_map': {
        if (a.ty === 'DictRef') return `(${a.code}).as_ref()`;
        if (a.ty === 'IndexMap' && a.place) return `&(${a.code})`;
        if (a.ty === 'Dict' && a.place) return `(${a.code}).as_ref()`;
        const t = `__bd${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'Dict', ctx)};`);
        return `${t}.as_ref()`;
    }
    case 'opt_ref_map': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&IndexMap<String, Value>>';
        if (a.ty === 'DictRef') return `Some((${a.code}).as_ref())`;
        if (a.ty === 'OptDictRef') return `(if let Some(__d) = ${a.code} { Some(__d.as_ref()) } else { None })`;
        if (a.ty === 'IndexMap' && a.place) return `Some(&(${a.code}))`;
        if (a.ty === 'Dict' && a.place) return `Some((${a.code}).as_ref())`;
        if (a.ty === 'OptDict' && a.place) return `(${a.code}).as_deref()`;
        const t = `__bd${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptDict', ctx)};`);
        return `${t}.as_deref()`;
    }
    case 'list': return coerce(a, 'List', ctx);
    case 'opt_vec_val': {
        if (!arg || (a.ty === 'Value' && a.code === 'Value::Null')) return 'None::<&Vec<Value>>';
        if (a.ty === 'ListRef') return `Some((${a.code}).as_ref())`;
        if (a.ty === 'OptListRef') return `(if let Some(__l) = ${a.code} { Some(__l.as_ref()) } else { None })`;
        if (a.ty === 'VecValue' && a.place) return `Some(&(${a.code}))`;
        if (a.ty === 'List' && a.place) return `Some((${a.code}).as_ref())`;
        if (a.ty === 'OptList' && a.place) return `(${a.code}).as_deref()`;
        const t = `__bv${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'OptList', ctx)};`);
        return `${t}.as_deref()`;
    }
    case 'ref_slice': {
        if (a.ty === 'ListRef') return `(${a.code}).as_slice()`;
        if ((a.ty === 'List' || a.ty === 'VecValue') && a.place) return `(${a.code}).as_slice()`;
        if (a.ty === 'ValRef' || (a.ty === 'Value' && a.place)) {
            return `(if let Some(__a) = (${a.code}).as_array() { __a.as_slice() } else { &[][..] })`;
        }
        const t = `__bsl${idx}`;
        bindings.push(`let ${t} = ${coerce(a, 'List', ctx)};`);
        return `${t}.as_slice()`;
    }
    case 'side': return coerce(a, 'Side', ctx);
    case 'mut_side': {
        if (a.ty === 'SideRef') return a.code;
        if (a.ty === 'Side' && a.place && !a.borrowsSelf) return `&mut ${a.code}`;
        const t = `__bsd${idx}`;
        bindings.push(`let mut ${t} = ${coerce(a, 'Side', ctx)};`);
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

export function printRawVecLit(
    ctx: RustMethodContext,
    expr: Extract<IRExpr, { kind: 'arrayLit' }>,
): TypedExpr {
    if (expr.elements.length === 0) {
        return typed('Vec::new()', 'VecValue');
    }
    if (!expr.elements.some((el) => el.spread)) {
        const elems = expr.elements.map((el) => coerce(printExpr(ctx, el.expr), 'Value', ctx));
        return typed(`vec![${elems.join(', ')}]`, 'VecValue');
    }
    const parts: string[] = ['let mut __v: Vec<Value> = Vec::new();'];
    for (const el of expr.elements) {
        if (el.spread) {
            const sp = printExpr(ctx, el.expr);
            if (sp.ty === 'VecValue' && canMoveExpr(sp, ctx)) {
                parts.push(`__v.extend(${sp.code});`);
            } else {
                const sb = bindAsSlice(ctx, sp, '__sp');
                parts.push(`${sb.bind}__v.extend((${sb.ref}).iter().cloned());`);
            }
        } else {
            parts.push(`__v.push(${coerce(printExpr(ctx, el.expr), 'Value', ctx)});`);
        }
    }
    return typed(`{ ${parts.join(' ')} __v }`, 'VecValue');
}

function buildDictLit(
    ctx: RustMethodContext,
    expr: Extract<IRExpr, { kind: 'dictLit' }>,
    extraKeys: readonly string[] | undefined,
    asIndexMap: boolean,
): TypedExpr {
    if (expr.entries.length === 0 && (!extraKeys || extraKeys.length === 0)) {
        return asIndexMap
            ? typed('IndexMap::new()', 'IndexMap')
            : typed('Dict::default()', 'Dict');
    }
    const keys = new Set<string>();
    for (const entry of expr.entries) {
        if (!entry.spread && entry.key.kind === 'strLit') {
            keys.add(entry.key.value);
        }
    }
    if (extraKeys && (keys.size > 0 || asIndexMap)) {
        for (const field of extraKeys) keys.add(field);
    }
    // Three entries already fit in the first allocation of a small map.
    const init = keys.size > 3
        ? `let mut __m = IndexMap::with_capacity(${keys.size});`
        : 'let mut __m = IndexMap::new();';
    const parts: string[] = [init];
    for (const entry of expr.entries) {
        if (entry.spread) {
            const v = printExpr(ctx, entry.value);
            if (v.ty === 'IndexMap' && canMoveExpr(v, ctx)) {
                parts.push(`__m.extend(${v.code});`);
            } else if (v.ty === 'Dict' || v.ty === 'DictRef' || v.ty === 'IndexMap') {
                parts.push(`for (__k, __v) in (${v.code}).iter() { __m.insert(__k.clone(), __v.clone()); }`);
            } else if (v.ty === 'OptDict' || v.ty === 'OptDictRef') {
                const optRef = v.ty === 'OptDictRef' ? v.code : `(${v.code}).as_ref()`;
                parts.push(`if let Some(__sp) = ${optRef} { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
            } else if (v.ty === 'ValRef') {
                parts.push(`if let Value::Dict(__sp) = ${v.code} { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
            } else if (v.ty === 'Value') {
                parts.push(`if let Value::Dict(__sp) = &(${v.code}) { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
            } else {
                parts.push(`if let Value::Dict(__sp) = &(${coerce(v, 'Value', ctx)}) { for (__k, __v) in __sp.iter() { __m.insert(__k.clone(), __v.clone()); } }`);
            }
        } else if (entry.key.kind === 'strLit') {
            const v = coerce(printExpr(ctx, entry.value), 'Value', ctx);
            parts.push(`__m.insert(${escapeRustString(entry.key.value)}.to_string(), ${v});`);
        } else {
            const k = coerce(printExpr(ctx, entry.key), 'String', ctx);
            const v = coerce(printExpr(ctx, entry.value), 'Value', ctx);
            parts.push(`__m.insert(${k}, ${v});`);
        }
    }
    return asIndexMap
        ? typed(`{ ${parts.join(' ')} __m }`, 'IndexMap')
        : typed(`{ ${parts.join(' ')} Arc::new(__m) }`, 'Dict');
}

export function printRawIndexMapLit(
    ctx: RustMethodContext,
    expr: Extract<IRExpr, { kind: 'dictLit' }>,
    extraKeys?: readonly string[],
): TypedExpr {
    return buildDictLit(ctx, expr, extraKeys, true);
}

function printDictLit(
    ctx: RustMethodContext,
    expr: Extract<IRExpr, { kind: 'dictLit' }>,
    extraKeys?: readonly string[],
): TypedExpr {
    return buildDictLit(ctx, expr, extraKeys, false);
}

function ownFixedSlot(ctx: RustMethodContext, method: string, argCount: number) {
    const own = ctx.ownMethods.get(method);
    const slot = DERIVED_EXCHANGE_SLOTS[rustMethodIdent(method)];
    if (!own || ctx.base || !slot || own.isAsync || slot.hasOptionalSlice || TYPED_UNIFIED_METHODS.has(method)) return undefined;
    if (slot.fixedParams.length < own.params.length || argCount > slot.fixedParams.length) return undefined;
    if ((slot.mutSelf && !ctx.mutatesThis) || (method === 'handleErrors' && (ctx.inTrySync || ctx.fallible))) return undefined;
    return slot;
}

export function printThisMethodCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'methodCall' }>, awaited: boolean, discardResult = false): TypedExpr {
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
        const tmpNames: string[] = [];
        const args = expr.args.map((a, idx): IRExpr => {
            if (a.kind === 'strLit' || a.kind === 'boolLit' || a.kind === 'intLit' || isNullLit(a)) return a;
            if (
                a.kind === 'varRef'
                && !(ctx.catchVar && a.name === ctx.catchVar)
                && !expr.args.slice(idx + 1).some((later) => someIRNode(later, (n) =>
                    ((n.kind === 'assign' || n.kind === 'compoundAssign') && n.target.kind === 'varRef' && n.target.name === a.name)
                    || (n.kind === 'update' && n.operand.kind === 'varRef' && n.operand.name === a.name)))
            ) {
                return a;
            }
            const value = printCallArg(a, idx);
            const projectDict = value.endpoint?.shape === 'Dict' && ownFixedSlot(ctx, m, expr.args.length)?.fixedParams[idx] === 'opt_dict_ref';
            const ownedTy = projectDict ? 'OptDict' : toOwnedTy(value.ty);
            const name = freshTmp(ctx, '__arg');
            bindings.push(`let ${name}: ${rustTyToSyntax(ownedTy)} = ${coerce(value, ownedTy, ctx)};`);
            ctx.vars.set(name, ownedTy);
            tmpNames.push(name);
            const synthRef: IRExpr = { kind: 'varRef', name, type: a.type };
            ctx.lastUseNodes?.add(synthRef);
            return synthRef;
        });
        const call = printThisMethodCall(ctx, { ...expr, args }, awaited, discardResult);
        for (const tn of tmpNames) ctx.vars.delete(tn);
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call.code} }` : call.code, call.ty);
    }

    // 0. Native typed safe_* / extend / deepExtend / omit
    const safeRes = tryPrintTypedSafeOrMergeCall(ctx, expr);
    if (safeRes) return safeRes;

    const args = expr.args.map((a, idx) => printCallArg(a, idx));

    if (ctx.base) {
        if (m === 'handleBookDelta') {
            const b0 = (args[0]?.ty === 'OptBook' && args[0].place && !args[0].borrowsSelf)
                ? `&mut ${args[0].code}`
                : `&mut ${coerce(args[0], 'OptBook', ctx)}`;
            return typed(`self.handle_book_delta(${b0}, ${coerce(args[1], 'Value', ctx)})`, 'Void');
        }
        if (m === 'handleDelta' && expr.args[0].kind === 'varRef' && args[0].ty === 'Side') {
            const bindings: string[] = [];
            const a1 = convertTypedArgToBaseArg(ctx, args[1], 'ref_val', 1, bindings, false);
            const call = `self.handle_delta(&mut ${rustIdent(expr.args[0].name)}, ${a1})`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'Void');
        }
        if (snake === 'proxy' || snake.endsWith('_proxy_callback') || snake === 'proxy_url_callback') {
            const bindings: string[] = [];
            const refs = args.map((a, i) => convertTypedArgToBaseArg(ctx, a, 'ref_val', i, bindings, false));
            const call = `self.${snake}_fn(${refs.join(', ')})`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'Value');
        }
    }
    if (m === 'isDictionary') {
        const a0 = args[0];
        if (!a0) return typed('false', 'bool');
        if (a0.ty === 'Dict' || a0.ty === 'DictRef' || a0.ty === 'IndexMap' || a0.ty === 'Market' || a0.ty === 'MarketRef' || a0.ty === 'Currency' || a0.ty === 'CurrencyRef') {
            return typed(a0.place || isRefTy(a0.ty) ? 'true' : `{ let _ = ${a0.code}; true }`, 'bool');
        }
        if (a0.ty === 'OptDict' || a0.ty === 'OptDictRef' || a0.ty === 'OptMarket' || a0.ty === 'OptMarketRef' || a0.ty === 'OptCurrency' || a0.ty === 'OptCurrencyRef') {
            return typed(`(${a0.code}).is_some()`, 'bool');
        }
        if (a0.ty === 'Value' || a0.ty === 'ValRef') {
            return typed(`(${a0.code}).as_map().is_some()`, 'bool');
        }
        return typed(a0.place ? 'false' : `{ let _ = ${a0.code}; false }`, 'bool');
    }
    if (m === 'sum' && args.length && args.every(a => ['i64', 'OptI64', 'f64', 'OptF64'].includes(a.ty))) {
        const integral = args.every(a => unwrapOptionalTy(a.ty) === 'i64');
        const scalar = integral ? 'i64' : 'f64';
        if (!args.some(a => isOptionalTy(a.ty))) {
            return typed(`(${args.map(a => `(${coerce(a, scalar, ctx)})`).join(' + ')})`, scalar);
        }
        const optional = integral ? 'OptI64' : 'OptF64';
        const names = args.map((_, i) => `__n${i}`);
        const operands = args.map(a => coerce(a, optional, ctx)).join(', ');
        return typed(`(if let (${names.map(n => `Some(${n})`).join(', ')},) = (${operands},) { Some(${names.join(' + ')}) } else { None })`, optional);
    }
    // filterByArray is indexed by default. A literal flag selects the runtime's
    // corresponding native container overload; a dynamic flag stays polymorphic.
    if (m === 'filterByArray' && (expr.args.length < 4 || expr.args[3].kind === 'boolLit')) {
        const indexed = expr.args.length < 4 || (expr.args[3].kind === 'boolLit' && expr.args[3].value);
        const values = args[2] ? toIntoValueArg(args[2], ctx) : 'Value::Null';
        return typed(`self.filter_by_array_${indexed ? 'dict' : 'list'}(${toRowsArg(args[0], ctx)}, ${coerce(args[1], 'Value', ctx)}, ${values})`, indexed ? 'Dict' : 'List');
    }
    // 1. Implicit REST API endpoint call. A REST subclass inherits its
    // endpoint wrappers from the concrete REST parent, not ExchangeBase.
    if (expr.isImplicitApi) {
        const argBindings: string[] = [];
        const argRefs: string[] = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a.ty === 'ValRef' && !a.borrowsSelf) {
                argRefs.push(a.code);
            } else if (a.ty === 'Value' && a.place && !a.borrowsSelf) {
                argRefs.push(`&(${a.code})`);
            } else {
                argBindings.push(`let __a${i} = ${coerce(a, 'Value', ctx)};`);
                argRefs.push(`&__a${i}`);
            }
        }
        const bindPrefix = argBindings.length > 0 ? `${argBindings.join(' ')} ` : '';
        if (!ctx.isWs && ctx.parentExchangeId && expr.calleeSig?.declaringClass === ctx.parentExchangeId) {
            const call = `IntoRaw::into_raw(self.parent.${snake}(&[${argRefs.join(', ')}]).await)`;
            return typed(bindPrefix ? `{ ${bindPrefix}${call} }` : call, 'Value');
        }
        const name = escapeRustString(snake);
        const refs = `&[${argRefs.join(', ')}]`;
        const bind = (call: string) => bindPrefix ? `{ ${bindPrefix}${call} }` : call;
        const raw = typed(bind(`self.call_method(Value::Str(${name}.into()), ${refs}).await`), 'Value');
        const declared = expr.calleeSig?.rawReturnTypeName;
        const shape = declared === 'Promise<Dict>' ? 'Dict' : declared === 'Promise<List>' ? 'List' : undefined;
        if (shape) {
            // A materialized request is already owned. Otherwise retain the borrowed argument convention.
            const call = args.length === 1 && argBindings.length === 1
                ? `self.call_method_owned_as::<crate::value::${shape}>(${name}, __a0).await`
                : `self.call_method_as::<crate::value::${shape}>(${name}, ${refs}).await`;
            raw.endpoint = { shape, code: bind(call) };
        }
        return raw;
    }

    // 2. Own method defined on this class
    const own = ctx.ownMethods.get(m);
    if (own) {
        const ownMutSelf = own.isAsync || ctx.mutatingMethods.has(m);
        if (TYPED_UNIFIED_METHODS.has(own.name)) {
            const specs = own.params.map((p, idx) => buildTypedParamSpec(p, idx === own.params.length - 1));
            const bindings: string[] = [];
            const callArgs: string[] = [];
            for (let i = 0; i < specs.length; i++) {
                const a = args[i] ?? typed('Value::Null', 'Value');
                const fromValue = specs[i].fromValue;
                const conv = fromValue
                    ? { expr: fromValue(coerce(a, 'Value', ctx)) }
                    : convertTypedArgToUnifiedParam(ctx, a, specs[i].rustSigType, ownMutSelf);
                if (conv.binding) {
                    const tmp = `__ua${i}`;
                    bindings.push(`let ${tmp} = ${conv.binding};`);
                    callArgs.push(conv.expr.replace('__BIND__', tmp));
                } else {
                    callArgs.push(conv.expr);
                }
            }
            const call = ownCall(ctx, own, callArgs);
            if (own.name === 'market') {
                const unwrapped = `match ${call} { Ok(__v) => __v, Err(__e) => panic!("{}", __e) }`;
                return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${unwrapped} }` : unwrapped, 'Market');
            }
            const wrapped = `IntoRaw::into_raw(${call})`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${wrapped} }` : wrapped, 'Value');
        }
        const sig = ctx.ownMethodSigs.get(m)!;
        if (snake === 'handle_delta') {
            const a0 = args[0] ?? typed('Value::Null', 'Value');
            const bindings: string[] = [];
            const a1 = convertTypedArgToBaseArg(ctx, args[1], 'ref_val', 1, bindings, false);
            const prefix = bindings.length > 0 ? `${bindings.join(' ')} ` : '';
            if (a0.ty === 'SideRef') {
                return typed(`{ ${prefix}self.handle_delta(${a0.code}, ${a1}); }`, 'Void');
            }
            if (a0.ty === 'Side' && a0.place && !(ownMutSelf && a0.borrowsSelf)) {
                return typed(`{ ${prefix}self.handle_delta(&mut ${a0.code}, ${a1}); }`, 'Void');
            }
            return typed(`{ ${prefix}let mut __s = ${coerce(a0, 'Side', ctx)}; self.handle_delta(&mut __s, ${a1}); }`, 'Void');
        }
        const slot = ownFixedSlot(ctx, m, args.length);
        if (slot) {
            const slotKindMap: Record<DerivedTraitParamKind, BaseArgKind> = {
                opt_dict_ref: 'opt_dict',
                opt_market_ref: 'opt_market',
                opt_currency_ref: 'opt_currency',
                into_val: 'val',
                val: 'val',
                str_ref: 'str',
                opt_str_ref: 'opt_str',
                i64: 'i64',
                bool: 'bool',
                ref_hashmap: 'ref_map',
                opt_ref_hashmap: 'opt_ref_map',
            };
            const slotBindings: string[] = [];
            const slotArgs: string[] = [];
            for (let i = 0; i < slot.fixedParams.length; i++) {
                const pDef = own.params[i]?.defaultValue;
                const argExpr = i < args.length && !(isNullLit(expr.args[i]) && pDef && !isNullLit(pDef))
                    ? args[i]
                    : (pDef && !isNullLit(pDef) ? printExpr(ctx, pDef) : undefined);
                slotArgs.push(convertTypedArgToBaseArg(ctx, argExpr, slotKindMap[slot.fixedParams[i]], i, slotBindings, slot.mutSelf));
            }
            const rawCall = `Self::__slot_${snake}(self${slotArgs.length ? ', ' + slotArgs.join(', ') : ''})`;
            const keepDict = slot.slotRetTy === 'OptDict' && (sig.retTy === 'Market' || sig.retTy === 'OptMarket' || sig.retTy === 'Currency' || sig.retTy === 'OptCurrency');
            const outTy: RustTy = keepDict ? 'OptDict' : sig.retTy;
            const resExpr = outTy === 'Void' ? `{ ${rawCall}; }` : (keepDict ? rawCall : coerce(typed(rawCall, slot.slotRetTy), outTy));
            return typed(slotBindings.length > 0 ? `{ ${slotBindings.join(' ')} ${resExpr} }` : resExpr, outTy);
        }
        const bindings: string[] = [];
        const callArgs: string[] = [];
        for (let i = 0; i < sig.paramTys.length; i++) {
            const pty = sig.paramTys[i];
            const pDef = own.params[i]?.defaultValue;
            if (i < args.length && !(isNullLit(expr.args[i]) && pDef && !isNullLit(pDef))) {
                callArgs.push(coerceCallParam(ctx, args[i], pty, i, bindings, ownMutSelf));
            } else if (pDef && !isNullLit(pDef)) {
                callArgs.push(coerceCallParam(ctx, printExpr(ctx, pDef), pty, i, bindings, ownMutSelf));
            } else {
                callArgs.push(defaultForParamTy(pty));
            }
        }
        if (m === 'handleErrors' && !own.isAsync && (ctx.inTrySync || ctx.fallible)) {
            const fail = ctx.inTrySync ? `break '${ctx.tryLabel!} Err(__e)` : 'return Err(__e)';
            const rawCall = `self.try_${snake}(${callArgs.join(', ')})`;
            const call = discardResult
                ? `if let Err(__e) = ${rawCall} { ${fail}; }`
                : `match ${rawCall} { Ok(__v) => __v, Err(__e) => ${fail} }`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, discardResult ? 'Void' : sig.retTy);
        }
        const call = ownCall(ctx, own, callArgs);
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, sig.retTy);
    }

    // 3. Inherited REST or Pro method. Base runtime calls must still go
    // through this receiver so its virtual slots can override the default.
    const declClass = expr.calleeSig?.declaringClass;
    // On Pro -> Pro -> REST the parent does not own the REST parser.
    // The base trait forwards its native signature through derived_parent.
    const virtualParent = ctx.parentIsWs && DERIVED_EXCHANGE_SLOTS[snake] && BASE_CALL_SPECS[m];
    if (!virtualParent && ctx.parentExchangeId && declClass && declClass !== 'Exchange' && declClass !== 'BaseExchange') {
        if (m === 'market') {
            const fail = ctx.inTrySync
                ? `break '${ctx.tryLabel!} Err(__e.to_string())`
                : ctx.fallible
                    ? 'return Err(__e.to_string())'
                    : 'panic!("{}", __e)';
            const bindings: string[] = [];
            const s0 = convertTypedArgToBaseArg(ctx, args[0], 'str', 0, bindings, false);
            const call = `match self.parent.market(${s0}) { Ok(__mk) => __mk, Err(__e) => ${fail} }`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'Market');
        }
        if (TYPED_UNIFIED_METHODS.has(m)) {
            const bindings = args.map((a, i) => `let __pa${i} = ${coerce(a, 'Value', ctx)};`).join(' ');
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
        const parentSlot = DERIVED_EXCHANGE_SLOTS[snake];
        if (!ctx.base && parentSlot && !cs.isAsync && !awaited && !parentSlot.hasOptionalSlice && parentSlot.fixedParams.length >= cs.params.length && args.length <= parentSlot.fixedParams.length && (!parentSlot.mutSelf || ctx.mutatesThis) && !(m === 'handleErrors' && (ctx.inTrySync || ctx.fallible))) {
            const slotKindMap: Record<DerivedTraitParamKind, BaseArgKind> = {
                opt_dict_ref: 'opt_dict',
                opt_market_ref: 'opt_market',
                opt_currency_ref: 'opt_currency',
                into_val: 'val',
                val: 'val',
                str_ref: 'str',
                opt_str_ref: 'opt_str',
                i64: 'i64',
                bool: 'bool',
                ref_hashmap: 'ref_map',
                opt_ref_hashmap: 'opt_ref_map',
            };
            const slotBindings: string[] = [];
            const slotArgs: string[] = [];
            for (let i = 0; i < parentSlot.fixedParams.length; i++) {
                slotArgs.push(convertTypedArgToBaseArg(ctx, args[i], slotKindMap[parentSlot.fixedParams[i]], i, slotBindings, parentSlot.mutSelf));
            }
            const parentRef = parentSlot.mutSelf ? '&mut self.parent' : '&self.parent';
            const rawCall = `crate::exchange::DerivedExchange::${parentSlot.rustName}(${parentRef}${slotArgs.length ? ', ' + slotArgs.join(', ') : ''})`;
            const keepDict = parentSlot.slotRetTy === 'OptDict' && (parentSig.retTy === 'Market' || parentSig.retTy === 'OptMarket' || parentSig.retTy === 'Currency' || parentSig.retTy === 'OptCurrency');
            const outTy: RustTy = keepDict ? 'OptDict' : parentSig.retTy;
            const resExpr = outTy === 'Void' ? `{ ${rawCall}; }` : (keepDict ? rawCall : coerce(typed(rawCall, parentSlot.slotRetTy), outTy));
            return typed(slotBindings.length > 0 ? `{ ${slotBindings.join(' ')} ${resExpr} }` : resExpr, outTy);
        }
        const bindings: string[] = [];
        const callArgs: string[] = [];
        for (let i = 0; i < parentSig.paramTys.length; i++) {
            const pty = parentSig.paramTys[i];
            if (i < args.length) {
                callArgs.push(coerceCallParam(ctx, args[i], pty, i, bindings, true));
            } else {
                callArgs.push(defaultForParamTy(pty));
            }
        }
        const isAsync = Boolean(cs.isAsync) || awaited;
        if (m === 'handleErrors' && !isAsync && (ctx.inTrySync || ctx.fallible)) {
            const fail = ctx.inTrySync ? `break '${ctx.tryLabel!} Err(__e)` : 'return Err(__e)';
            const rawCall = `self.parent.try_${snake}(${callArgs.join(', ')})`;
            const call = discardResult
                ? `if let Err(__e) = ${rawCall} { ${fail}; }`
                : `match ${rawCall} { Ok(__v) => __v, Err(__e) => ${fail} }`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, discardResult ? 'Void' : parentSig.retTy);
        }
        const call = `self.parent.${snake}(${callArgs.join(', ')})${isAsync ? '.await' : ''}`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, parentSig.retTy);
    }

    // 4. Special-case loadMarkets(reload, params)
    if (m === 'loadMarkets') {
        const reloadExpr = args[0] ? coerce(args[0], 'bool', ctx) : 'false';
        const paramsExpr = args[1] && !(args[1].ty === 'Value' && args[1].code === 'Value::Null')
            ? `Params::from(${coerce(args[1], 'Value', ctx)})`
            : 'Params::none()';
        return typed(`IntoRaw::into_raw(self.load_markets(${reloadExpr}, ${paramsExpr}).await)`, 'Value');
    }

    // 5. Known ExchangeBase / ExchangeRuntime / ExchangeStubs method
    const spec: BaseCallSpec | undefined = m === 'hash' && expr.args[2]?.kind === 'strLit' && expr.args[2].value === 'binary'
        ? { rustName: 'hash_binary', fixedArgs: ['into_val', 'str'], retTy: 'Bytes' } : ctx.base?.calls.get(m) ?? BASE_CALL_SPECS[m];
    if (spec) {
        const tryHelper = (ctx.inTrySync || ctx.fallible) && spec.tryHelper;
        const rustFn = (tryHelper ? 'try_' : '') + (spec.rustName ?? snake);
        const isAsync = Boolean(spec.isAsync) || awaited;
        const calleeMutSelf = isAsync || BASE_MUT_SELF_METHODS.has(m) || ctx.mutatingMethods.has(m) || m === 'featuresMapper';
        const bindings: string[] = [];
        const callParts: string[] = [];
        for (let i = 0; i < spec.fixedArgs.length; i++) {
            callParts.push(convertTypedArgToBaseArg(ctx, args[i], spec.fixedArgs[i], i, bindings, calleeMutSelf));
        }
        if (spec.restKind === 'slice_val') {
            const rest = args.slice(spec.fixedArgs.length).map((x) => coerce(x, 'Value', ctx));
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
                const rj = rest[j];
                if (rj.ty === 'ValRef' && !(calleeMutSelf && rj.borrowsSelf)) {
                    rRefs.push(rj.code);
                } else if (rj.ty === 'Value' && rj.place && !(calleeMutSelf && rj.borrowsSelf)) {
                    rRefs.push(`&(${rj.code})`);
                } else {
                    bindings.push(`let __br${j} = ${coerce(rj, 'Value', ctx)};`);
                    rRefs.push(`&__br${j}`);
                }
            }
            callParts.push(`&[${rRefs.join(', ')}]`);
        }
        let call = ctx.base ? ctx.base.qualify(rustFn, callParts) : `self.${rustFn}(${callParts.join(', ')})`;
        // delay only queues a timer and never suspends.
        if (m === 'delay' && !ctx.isAsync) call = `FutureExt::now_or_never(${call}).expect("queue timer")`;
        else if (isAsync) call += '.await';
        if (tryHelper) {
            const fail = ctx.inTrySync ? `break '${ctx.tryLabel!} Err(__e)` : 'return Err(__e)';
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
        const bindings = args.map((a, i) => `let __da${i} = ${coerce(a, 'Value', ctx)};`).join(' ');
        const argList = args.map((_, i) => `__da${i}`).join(', ');
        return typed(`{ ${bindings} self.call_dynamic(${escapeRustString(snake)}, &[${argList}]).await }`, 'Value');
    }
    const rawArgs = args.map((a) => coerce(a, 'Value', ctx));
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
            return typed(`self.parent.${snake}(&[${args.map(a => coerce(a, 'Value', ctx)).join(', ')}])`, 'Value');
        }
        if (m === 'loadMarkets') {
            const reload = args[0] ? coerce(args[0], 'bool', ctx) : 'false';
            const params = args[1] ? coerce(args[1], 'Value', ctx) : 'Value::Null';
            return typed(`IntoRaw::into_raw(self.parent.load_markets(${reload}, ${params}).await)`, 'Value');
        }
        const cs = expr.calleeSig;
        if (!cs) throw new Error(`Missing parent signature for ${m}`);
        const sig = deriveNonUnifiedSig(cs.params, cs.returnType, cs.rawReturnTypeName, m, ctx.parentIsWs);
        const superSlot = DERIVED_EXCHANGE_SLOTS[snake];
        if (!ctx.base && superSlot && !cs.isAsync && !superSlot.hasOptionalSlice && superSlot.fixedParams.length >= cs.params.length && args.length <= superSlot.fixedParams.length && (!superSlot.mutSelf || ctx.mutatesThis) && !(m === 'handleErrors' && (ctx.inTrySync || ctx.fallible))) {
            const slotKindMap: Record<DerivedTraitParamKind, BaseArgKind> = {
                opt_dict_ref: 'opt_dict',
                opt_market_ref: 'opt_market',
                opt_currency_ref: 'opt_currency',
                into_val: 'val',
                val: 'val',
                str_ref: 'str',
                opt_str_ref: 'opt_str',
                i64: 'i64',
                bool: 'bool',
                ref_hashmap: 'ref_map',
                opt_ref_hashmap: 'opt_ref_map',
            };
            const slotBindings: string[] = [];
            const slotArgs: string[] = [];
            for (let i = 0; i < superSlot.fixedParams.length; i++) {
                slotArgs.push(convertTypedArgToBaseArg(ctx, args[i], slotKindMap[superSlot.fixedParams[i]], i, slotBindings, superSlot.mutSelf));
            }
            const parentRef = superSlot.mutSelf ? '&mut self.parent' : '&self.parent';
            const rawCall = `crate::exchange::DerivedExchange::${superSlot.rustName}(${parentRef}${slotArgs.length ? ', ' + slotArgs.join(', ') : ''})`;
            const keepDict = superSlot.slotRetTy === 'OptDict' && (sig.retTy === 'Market' || sig.retTy === 'OptMarket' || sig.retTy === 'Currency' || sig.retTy === 'OptCurrency');
            const outTy: RustTy = keepDict ? 'OptDict' : sig.retTy;
            const resExpr = outTy === 'Void' ? `{ ${rawCall}; }` : (keepDict ? rawCall : coerce(typed(rawCall, superSlot.slotRetTy), outTy));
            return typed(slotBindings.length > 0 ? `{ ${slotBindings.join(' ')} ${resExpr} }` : resExpr, outTy);
        }
        const bindings: string[] = [];
        const parts = sig.paramTys.map((ty, i) => args[i] ? coerceCallParam(ctx, args[i], ty, i, bindings, true) : defaultForParamTy(ty));
        if (m === 'handleErrors' && !cs.isAsync && (ctx.inTrySync || ctx.fallible)) {
            const fail = ctx.inTrySync ? `break '${ctx.tryLabel!} Err(__e)` : 'return Err(__e)';
            const call = `match self.parent.try_${snake}(${parts.join(', ')}) { Ok(__v) => __v, Err(__e) => ${fail} }`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, sig.retTy);
        }
        const call = `self.parent.${snake}(${parts.join(', ')})${cs.isAsync ? '.await' : ''}`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, sig.retTy);
    }
    if (m === 'describe' && ctx.isPrediction && !ctx.base) return typed('PredictionBase::describe(self)', 'Dict');
    const spec = SUPER_CALL_SPECS[m];
    if (!spec) throw new Error(`Missing base super shim for ${m}`);
    const calleeMutSelf = Boolean(spec.isAsync) || BASE_MUT_SELF_METHODS.has(m);
    const bindings: string[] = [];
    const parts = spec.fixedArgs.map((kind, i) => convertTypedArgToBaseArg(ctx, args[i], kind, i, bindings, calleeMutSelf));
    const call = `self.super_${snake}(${parts.join(', ')})${spec.isAsync ? '.await' : ''}`;
    return typed(bindings.length ? `{ ${bindings.join(' ')} ${call} }` : call, spec.retTy);
}

function printStaticCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'staticCall' }>): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    if (expr.className === 'Precise') {
        const isDivPrec = expr.method === 'stringDiv' && args.length === 3;
        const refs: string[] = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (isDivPrec && i === 2) {
                refs.push(a.ty === 'ValRef' ? a.code : a.ty === 'Value' ? `&(${a.code})` : `&(${coerce(a, 'Value', ctx)})`);
            } else {
                refs.push(toPreciseArgRef(a, ctx));
            }
        }
        const method = isDivPrec ? 'stringDivPrec' : expr.method;
        const call = `Precise::${method}(${refs.join(', ')})`;
        if (expr.method === 'stringEq' || expr.method === 'stringEquals' || expr.method === 'stringGt' || expr.method === 'stringGe' || expr.method === 'stringLt' || expr.method === 'stringLe') {
            return typed(`(${call}).as_bool().unwrap_or(false)`, 'bool');
        }
        return typed(`(if let Value::Str(__s) = ${call} { Some(__s.into_owned()) } else { None })`, 'OptString');
    }
    return typed('Value::Null', 'Value');
}

function printFuncCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'funcCall' }>): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    const fnName = expr.name;
    if (fnName === 'ecdsa') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(ctx, args[0], 'str', 0, bindings);
        const a1 = convertTypedArgToBaseArg(ctx, args[1], 'str', 1, bindings);
        const a2 = convertTypedArgToBaseArg(ctx, args[2], 'str', 2, bindings);
        const a3 = convertTypedArgToBaseArg(ctx, args[3], 'opt_str', 3, bindings);
        const call = `self.ecdsa(${a0}, ${a1}, ${a2}, ${a3})`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'Dict');
    }
    if (fnName === 'hash') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(ctx, args[0], 'into_val', 0, bindings);
        const a1 = convertTypedArgToBaseArg(ctx, args[1], 'str', 1, bindings);
        if (expr.args[2]?.kind === 'strLit' && expr.args[2].value === 'binary') {
            const call = `self.hash_binary(${a0}, ${a1})`;
            return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'Bytes');
        }
        const rest = args.slice(2).map((x) => coerce(x, 'Value', ctx)).join(', ');
        const call = `self.hash(${a0}, ${a1}, &[${rest}])`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'String');
    }
    if (fnName === 'hmac') {
        const bindings: string[] = [];
        const a0 = convertTypedArgToBaseArg(ctx, args[0], 'into_val', 0, bindings);
        const a1 = convertTypedArgToBaseArg(ctx, args[1], 'into_val', 1, bindings);
        const a2 = convertTypedArgToBaseArg(ctx, args[2], 'str', 2, bindings);
        const rest = args.slice(3).map((x) => coerce(x, 'Value', ctx)).join(', ');
        const call = `self.hmac(${a0}, ${a1}, ${a2}, &[${rest}])`;
        return typed(bindings.length > 0 ? `{ ${bindings.join(' ')} ${call} }` : call, 'String');
    }
    if (fnName === 'parseInt') {
        if (!args[0]) return typed('None::<i64>', 'OptI64');
        const sb = bindAsStr(ctx, args[0], '__so');
        return typed(sb.bind ? `{ ${sb.bind}(${sb.ref}).trim().parse::<i64>().ok() }` : `(${sb.ref}).trim().parse::<i64>().ok()`, 'OptI64');
    }
    if (fnName === 'parseFloat') {
        if (!args[0]) return typed('None::<f64>', 'OptF64');
        const sb = bindAsStr(ctx, args[0], '__so');
        return typed(sb.bind ? `{ ${sb.bind}(${sb.ref}).trim().parse::<f64>().ok() }` : `(${sb.ref}).trim().parse::<f64>().ok()`, 'OptF64');
    }
    const rawArgs = args.map((a) => coerce(a, 'Value', ctx)).join(', ');
    return typed(`self.${rustMethodIdent(fnName)}(${rawArgs})`, 'Value');
}

function printDynamicCall(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'dynamicCall' }>, awaited: boolean): TypedExpr {
    const args = expr.args.map((a) => printExpr(ctx, a));
    // `this[method](...)` dispatches by method name, unlike a property read.
    const callee = printExpr(ctx, ctx.base && expr.callee.kind === 'dictGet' && expr.callee.target.kind === 'thisRef'
        ? expr.callee.key : expr.callee);
    if ((ctx.isWs || ctx.isPrediction) && !awaited) {
        const bindings: string[] = [];
        const refs: string[] = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a.ty === 'ValRef' && !a.borrowsSelf) {
                refs.push(a.code);
            } else if (a.ty === 'Value' && a.place && !a.borrowsSelf) {
                refs.push(`&(${a.code})`);
            } else {
                bindings.push(`let __da${i} = ${coerce(a, 'Value', ctx)};`);
                refs.push(`&__da${i}`);
            }
        }
        const mRef = (callee.ty === 'ValRef' && !callee.borrowsSelf)
            ? callee.code
            : (callee.ty === 'Value' && callee.place && !callee.borrowsSelf)
                ? `&(${callee.code})`
                : null;
        if (mRef) {
            const prefix = bindings.length > 0 ? `${bindings.join(' ')} ` : '';
            return typed(`{ ${prefix}self.dispatch_ws_handler(${mRef}, &[${refs.join(', ')}]); }`, 'Void');
        }
        const prefix = bindings.length > 0 ? ` ${bindings.join(' ')}` : '';
        return typed(`{ let __m = ${coerce(callee, 'Value', ctx)};${prefix} self.dispatch_ws_handler(&__m, &[${refs.join(', ')}]); }`, 'Void');
    }
    const vals = args.map((a) => coerce(a, 'Value', ctx)).join(', ');
    if (ctx.base) return typed(`self.call_dynamic_checked(${coerce(callee, 'Value', ctx)}, vec![${vals}]).await`, 'Value');
    if ((callee.ty === 'StrRef' || (callee.ty === 'String' && callee.place) || (callee.ty === 'OptString' && callee.place) || callee.ty === 'OptStrRef') && !callee.borrowsSelf) {
        return typed(`self.call_dynamic_checked(${toStrArg(callee)}, &[${vals}]).await`, 'Value');
    }
    return typed(`{ let __m = ${coerce(callee, 'String', ctx)}; self.call_dynamic_checked(__m.as_str(), &[${vals}]).await }`, 'Value');
}

function printNewExpr(ctx: RustMethodContext, expr: Extract<IRExpr, { kind: 'newExpr' }>): TypedExpr {
    const cls = expr.className;
    const args = expr.args.map((a) => printExpr(ctx, a));
    const rest = ctx.restExchangeImports.get(cls);
    if (rest) {
        const config = args.length ? `Some(${coerce(args[0], 'Value', ctx)})` : 'None';
        return typed(`${rest}::new(${config})`, 'RestInstance');
    }
    if (ERROR_CONSTRUCTORS[cls]) {
        const msg = args[0] ? toErrorMsgArg(args[0], ctx) : '""';
        return typed(`${ERROR_CONSTRUCTORS[cls]}(${msg})`, 'ExchangeError');
    }
    if (cls === 'ArrayCache' || cls === 'ArrayCacheByTimestamp' || cls === 'ArrayCacheBySymbolById' || cls === 'ArrayCacheBySymbolBySide' || cls === 'ArrayCacheByOutcomeById') {
        const cap = args[0] ? toIntoValueArg(args[0], ctx) : 'Value::Null';
        return typed(`${cls}::new(${cap})`, 'Cache');
    }
    if (cls === 'Precise') {
        const v = args[0] ? coerce(args[0], 'Value', ctx) : 'Value::Str("0".into())';
        return typed(`Precise::new(${v})`, 'Precise');
    }
    if (cls === 'OrderBook' || cls === 'IndexedOrderBook' || cls === 'CountedOrderBook') {
        const snap = args[0] ? coerce(args[0], 'Value', ctx) : 'Value::Null';
        const depth = args[1] ? coerce(args[1], 'Value', ctx) : 'Value::Null';
        return typed(`Book::from_value(crate::pro::order_book::${cls}::new(${snap}, ${depth}))`, 'Book');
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
    if (e.ty !== 'Value' && e.ty !== 'ValRef' && e.ty !== 'Flight') return e;
    if (e.ty === 'Flight') {
        const fl = canMoveExpr(e, ctx) ? e.code : `&(${e.code})`;
        return typed(`ws_await_flight(${fl}).await`, 'Value');
    }
    if (e.ty === 'ValRef') {
        return typed(`ws_await_flight(${e.code}).await`, 'Value');
    }
    return typed(`ws_await_flight(&(${e.code})).await`, 'Value');
}

export function printThrowExpr(ctx: RustMethodContext, expr: IRExpr): string {
    if (expr.kind === 'varRef' && ctx.catchVar && expr.name === ctx.catchVar) {
        return `${rustIdent(expr.name)}.message()`;
    }
    if (expr.kind === 'newExpr' && ERROR_CONSTRUCTORS[expr.className]) {
        const fnName = ERROR_CONSTRUCTORS[expr.className];
        const msgArg = expr.args[0] ? toErrorMsgArg(printExpr(ctx, expr.args[0]), ctx) : '""';
        return `${fnName}(${msgArg})`;
    }
    return coerce(printExpr(ctx, expr), 'String', ctx);
}
