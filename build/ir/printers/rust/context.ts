// Method-scoped typing & control-flow context for the Rust Typed IR printer.

import type { IRExpr, IRMethod, IRStmt } from '../../types.js';
import type { RustTy } from './types.js';
import { EXCHANGE_FIELDS, type BaseCallSpec, type NonUnifiedMethodSig } from './contracts.js';

// Only trait defaults have a second receiver (pred), supertrait name
// collisions and methods whose TS arguments are packed into a slice.
export interface RustBaseContext {
    calls: ReadonlyMap<string, BaseCallSpec>;
    qualify: (name: string, args: string[]) => string;
    fallible: boolean;
    keyReadParams?: ReadonlySet<string>;
}

export function exchangeField(ctx: RustMethodContext, name: string, write = false) {
    if (ctx.base && name === 'features') return { rustField: name, kind: 'value' as const };
    const field = EXCHANGE_FIELDS[name];
    if (ctx.base && ctx.isPrediction && field?.rustField.startsWith('exchange.')) {
        return { ...field, rustField: `${write ? 'pred_mut' : 'pred'}().${name}` };
    }
    return field;
}

export interface RustMethodContext {
    readonly base?: RustBaseContext;
    readonly method: IRMethod;
    readonly isWs: boolean;
    readonly isPrediction: boolean;
    readonly parentExchangeId: string;
    readonly parentIsWs: boolean;
    readonly restExchangeImports: ReadonlyMap<string, string>;
    readonly isTypedUnified: boolean;
    readonly isDescribe: boolean;
    readonly isAsync: boolean;
    readonly mutatesThis: boolean;
    readonly localOptions: boolean;
    readonly fallible?: boolean;
    readonly mutatingMethods: ReadonlySet<string>;
    readonly recursiveCalls: ReadonlySet<string>;
    readonly retTy: RustTy;
    readonly ownMethods: Map<string, IRMethod>;
    readonly ownMethodSigs: Map<string, NonUnifiedMethodSig>;
    readonly indentUnit: string;

    /** Declared local variables & parameters -> their concrete RustTy. */
    vars: Map<string, RustTy>;
    /** Write-through target for a row obtained from a shared WS cache. */
    cacheRows: Map<string, { cache: string; symbol: string }>;
    /** Parameter names -> their concrete RustTy in the body. */
    params: Map<string, RustTy>;
    /** Counter for fresh temporary names. */
    tmpCounter: number;
    /** True while emitting inside a sync `try` labeled block (`'__try: { ... }`). */
    inTrySync: boolean;
    /** Label name for the active sync `try` block. */
    tryLabel?: string;
    /** Loop exits crossing an async try boundary, with their result flag. */
    loopExitFlags?: ReadonlyMap<IRStmt, string>;
    /** True while emitting inside an async `catch_unwind(async { ... })` block. */
    inTryAsync: boolean;
    /** Catch variable name when inside a catch block. */
    catchVar?: string;
    /** Specific `varRef` AST nodes proven dead after this evaluation point (safe to move). */
    lastUseNodes?: Set<IRExpr>;
    /** Borrowed locals whose reference lifetime derives from `self`. */
    varBorrowsSelf?: Set<string>;
    /** Borrowed locals -> the root variable name they borrow from. */
    varBorrowRoot?: Map<string, string>;
}

export function freshTmp(ctx: RustMethodContext, prefix = '__t'): string {
    ctx.tmpCounter += 1;
    return `${prefix}_${ctx.tmpCounter}`;
}

export function lookupVarTy(ctx: RustMethodContext, name: string): RustTy {
    return ctx.vars.get(name) ?? ctx.params.get(name) ?? 'Value';
}
