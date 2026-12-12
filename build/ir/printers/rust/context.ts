// Method-scoped typing & control-flow context for the Rust Typed IR printer.

import type { IRMethod } from '../../types.js';
import type { NonUnifiedMethodSig } from './contracts.js';
import type { RustTy } from './types.js';

export interface RustMethodContext {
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
    /** True while emitting inside an async `catch_unwind(async { ... })` block. */
    inTryAsync: boolean;
    /** Catch variable name when inside a catch block. */
    catchVar?: string;
}

export function freshTmp(ctx: RustMethodContext, prefix = '__t'): string {
    ctx.tmpCounter += 1;
    return `${prefix}_${ctx.tmpCounter}`;
}

export function lookupVarTy(ctx: RustMethodContext, name: string): RustTy {
    return ctx.vars.get(name) ?? ctx.params.get(name) ?? 'Value';
}
