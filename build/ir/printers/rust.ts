// Thin modular orchestrator for the shared CCXT TS6 Typed IR -> Rust printer.
// Delegates type coercion, contracts, context, expressions, and statements to ./rust/*.

import {
    assertNever,
    type IRClass,
    type IRExpr,
    type IRMethod,
    type IRModule,
    type IRStmt,
} from '../types.js';
import {
    type IRPrinter,
    type IRPrintOptions,
} from '../printer.js';
import { forEachIRChild, type IRNode } from '../walk.js';
import {
    BASE_MUT_SELF_METHODS,
    DERIVED_EXCHANGE_SLOTS,
    TYPED_UNIFIED_METHODS,
    buildTypedParamSpec,
    defaultDerivedTraitArg,
    deriveNonUnifiedSig,
    derivedTraitParamSyntax,
    dynArgExtract,
    formatRustParamDecl,
    inherentArgToTraitArg,
    tsReturnToRustResultType,
    type DerivedSlotSpec,
    type NonUnifiedMethodSig,
} from './rust/contracts.js';
import { freshTmp, type RustMethodContext } from './rust/context.js';
import { isNullLit, printExpr } from './rust/expr.js';
import { printStmts, readsIndexedRow } from './rust/stmt.js';
import {
    coerce,
    escapeRustString,
    isOptionalTy,
    isRefTy,
    rustIdent,
    rustMethodIdent,
    rustTypeName,
    rustTyToSyntax,
    toOwnedTy,
    typed,
    type RustTy,
} from './rust/types.js';

export { escapeRustString, rustIdent, rustMethodIdent, rustSnakeCase, rustTypeName } from './rust/types.js';

// ---------------------------------------------------------------------------
// Call-graph pass to determine `&self` vs `&mut self` for own methods
// ---------------------------------------------------------------------------

function collectCalledThisMethods(stmts: IRStmt[], out: { own: Set<string>; hasMutBase: boolean; hasApi: boolean; writesOptions: boolean }, parentId: string): void {
    const walkExpr = (e: IRExpr | undefined): void => {
        if (!e) return;
        if (e.kind === 'methodCall' && e.receiver.kind === 'thisRef') {
            if (e.isImplicitApi) {
                out.hasMutBase = true;
                out.hasApi = true;
            } else {
                out.own.add(e.method);
                if (e.method === 'watch' || e.method === 'watchMultiple') out.hasApi = true;
                if (BASE_MUT_SELF_METHODS.has(e.method) || TYPED_UNIFIED_METHODS.has(e.method) || (parentId && e.calleeSig?.declaringClass === parentId)) {
                    out.hasMutBase = true;
                }
            }
        }
        if (e.kind === 'dictSet' && e.target.kind === 'propGet' && e.target.target.kind === 'thisRef' && e.target.prop === 'options') {
            out.writesOptions = true;
        }
        if (e.kind === 'superCall' && BASE_MUT_SELF_METHODS.has(e.method)) {
            out.hasMutBase = true;
        }
        forEachIRChild(e, walkExpr as (c: IRNode) => void);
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
        case 'assign': case 'compoundAssign': {
            const t = s.target;
            if (t.kind === 'dictGet' && t.target.kind === 'propGet' && t.target.target.kind === 'thisRef' && t.target.prop === 'options') {
                out.writesOptions = true;
            }
            walkExpr(t); walkExpr(s.value); break;
        }
        case 'returnStmt': walkExpr(s.value); break;
        case 'throwStmt': walkExpr(s.expr); break;
        case 'exprStmt': walkExpr(s.expr); break;
        case 'breakStmt': case 'continueStmt': case 'commentStmt': break;
        default: assertNever(s, 'collectCalledThisMethods');
        }
    };
    stmts.forEach(walkStmt);
}

function methodReferencesParam(m: IRMethod, paramName: string): boolean {
    let used = false;
    const visit = (n: IRNode): void => {
        if (used) return;
        if (n.kind === 'varRef' && n.name === paramName) {
            used = true;
            return;
        }
        forEachIRChild(n, visit);
    };
    for (const p of m.params) {
        if (p.defaultValue) visit(p.defaultValue);
    }
    for (const s of m.body) visit(s);
    return used;
}

function methodAssignsParam(m: IRMethod, paramName: string): boolean {
    let assigned = false;
    const visit = (n: IRNode): void => {
        if (assigned) return;
        if ((n.kind === 'assign' || n.kind === 'compoundAssign') && n.target.kind === 'varRef' && n.target.name === paramName) {
            assigned = true;
            return;
        }
        forEachIRChild(n, visit);
    };
    for (const s of m.body) visit(s);
    return assigned;
}

function rootVarName(e: IRExpr): string | undefined {
    let cur: IRExpr = e;
    while (cur.kind === 'dictGet' || cur.kind === 'arrGet' || cur.kind === 'propGet' || cur.kind === 'paren' || cur.kind === 'cast') {
        cur = (cur.kind === 'paren' || cur.kind === 'cast') ? cur.expr : cur.target;
    }
    return cur.kind === 'varRef' ? cur.name : undefined;
}

function methodMutatesParam(m: IRMethod, paramName: string): boolean {
    let mutated = false;
    const visit = (n: IRNode): void => {
        if (mutated) return;
        if ((n.kind === 'dictSet' || n.kind === 'propSet' || n.kind === 'dictDelete'
            || n.kind === 'arrSet' || n.kind === 'arrPush' || n.kind === 'arrPop'
            || n.kind === 'arrShift' || n.kind === 'arrReverse')
            && rootVarName(n.target) === paramName) {
            mutated = true;
            return;
        }
        if ((n.kind === 'assign' || n.kind === 'compoundAssign') && rootVarName(n.target) === paramName) {
            mutated = true;
            return;
        }
        forEachIRChild(n, visit);
    };
    for (const s of m.body) visit(s);
    return mutated;
}

function defaultReturnForTy(ty: RustTy): string {
    if (isOptionalTy(ty)) return 'None';
    switch (ty) {
    case 'Dict': return 'Dict::default()';
    case 'List': return 'List::default()';
    case 'String': return 'String::new()';
    case 'Currency': case 'Market': return `${rustTyToSyntax(ty)}::default()`;
    case 'i64': return '0i64';
    case 'f64': return '0.0f64';
    case 'bool': return 'false';
    case 'Void': return '()';
    default: return 'Value::Null';
    }
}

// ---------------------------------------------------------------------------
// Exchange-specific base subclasses (mirrors ts/src/base/exchanges/)
// ---------------------------------------------------------------------------

interface ExchangeBaseSubclass {
    structName: string;
    traitName: string;
    accessor: string;
}

const EXCHANGE_BASE_SUBCLASSES: Record<string, ExchangeBaseSubclass> = {
    dydx: { structName: 'DydxExchange', traitName: 'DydxExchangeBase', accessor: 'dydx_exchange' },
    mexc: { structName: 'MexcExchange', traitName: 'MexcExchangeBase', accessor: 'mexc_exchange' },
    paradex: { structName: 'StarknetExchange', traitName: 'StarknetExchangeBase', accessor: 'starknet_exchange' },
    extended: { structName: 'StarknetExchange', traitName: 'StarknetExchangeBase', accessor: 'starknet_exchange' },
    apex: { structName: 'ZklinkExchange', traitName: 'ZklinkExchangeBase', accessor: 'zklink_exchange' },
};

// ---------------------------------------------------------------------------
// RustPrinter
// ---------------------------------------------------------------------------

export class RustPrinter implements IRPrinter {
    readonly lang = 'rust' as const;

    private indentUnit = '    ';
    private cls!: IRClass;
    private isWs = false;
    private isPrediction = false;
    private parentIsWs = false;
    private structName = '';
    private parentExchangeId = '';
    private baseSubclass: ExchangeBaseSubclass | undefined = undefined;
    private restExchangeImports = new Map<string, string>();
    private ownMethods = new Map<string, IRMethod>();
    private ownMethodSigs = new Map<string, NonUnifiedMethodSig>();
    private mutatingMethods = new Set<string>();
    private localOptions = new Set<string>();
    private recursiveCalls = new Map<string, Set<string>>();

    printModule(mod: IRModule, opts?: IRPrintOptions): string {
        this.indentUnit = opts?.indentUnit ?? '    ';
        this.isWs = mod.isWs;
        const cls = mod.classes[0];
        if (!cls) return '';
        this.cls = { ...cls, methods: [...cls.methods] };
        this.structName = rustTypeName(cls.name);

        // Abstract modules are named after the child, not its parent. Only
        // a direct Pro -> REST import can identify the parent by file name.
        const meta = mod.metadata;
        const superClass = cls.superClass ?? meta.superClass ?? '';
        const directRest = this.isWs && meta.superClassModule?.match(/^\.\.\/([a-z0-9_]+)\.[jt]s$/);
        this.isPrediction = mod.isPrediction;
        this.parentIsWs = this.isWs && !directRest && !superClass.endsWith('Rest');
        this.parentExchangeId = this.isPrediction || meta.superClassIsExchangeBase
            ? '' : directRest ? directRest[1] : superClass.replace(/Rest$/, '');
        this.baseSubclass = this.isPrediction
            ? undefined
            : EXCHANGE_BASE_SUBCLASSES[this.parentExchangeId || cls.name];
        this.restExchangeImports = new Map(meta.restExchangeImports.map(({ localName, exchangeId }) =>
            [localName, `crate::exchanges::${exchangeId}::${rustTypeName(exchangeId)}`]));

        this.ownMethods = new Map();
        this.ownMethodSigs = new Map();
        for (const m of cls.methods) {
            this.ownMethods.set(m.name, m);
            const sig = deriveNonUnifiedSig(m.params, m.returnType, m.rawReturnTypeName, m.name, this.isWs || this.isPrediction, m.body);
            // Some venues declare a dictionary but parse positional rows. Keep
            // the virtual slot's input intact until the parser reads the row.
            if (m.name === 'parseMarket' && (sig.paramTys[0] === 'Dict' || sig.paramTys[0] === 'DictRef') && readsIndexedRow(m.body, m.params[0].name)) {
                sig.paramTys[0] = sig.paramTys[0] === 'DictRef' ? 'ValRef' : 'Value';
            }
            this.ownMethodSigs.set(m.name, sig);
        }
        this.mutatingMethods = this.computeMutatingMethods(this.cls);

        const lines: string[] = [];
        if (opts?.includeHeader ?? true) {
            lines.push('// PLEASE DO NOT EDIT THIS FILE, IT IS GENERATED AND WILL BE OVERWRITTEN:');
            lines.push('// https://github.com/ccxt/ccxt/blob/master/CONTRIBUTING.md#how-to-contribute-code');
            lines.push('');
        }
        lines.push('#![allow(unused, non_snake_case, clippy::all)]');
        lines.push('use std::borrow::Cow;');
        lines.push('use std::future::Future;');
        lines.push('use std::ops::{Deref, DerefMut};');
        lines.push('use std::panic::AssertUnwindSafe;');
        lines.push('use std::pin::Pin;');
        lines.push('use std::sync::{Arc, LazyLock};');
        lines.push('use futures::FutureExt;');
        lines.push('use indexmap::IndexMap;');
        lines.push('use crate::{Config, ExchangeError, Params, Result};');
        lines.push('use crate::error::CaughtError;');
        lines.push('use crate::exchange::{CallDynamicChecked, Exchange, ExchangeRuntime};');
        lines.push('use crate::exchange_generated::ExchangeBase;');
        lines.push('use crate::exchange_stubs::enqueue_spawn_refs;');
        if (this.isWs || this.isPrediction) {
            lines.push('use crate::pro::cache::{Cache, CacheKey};');
        } else {
            lines.push('use crate::pro::cache::{ArrayCache, Cache, CacheKey};');
        }
        lines.push('use crate::pro::order_book::{Book, Side};');
        lines.push('use crate::pro::ws_client::{ClientHandle, Flight, ws_await_flight};');
        lines.push('use crate::runtime::*;');
        lines.push('use crate::types::*;');
        lines.push('use crate::value::*;');
        if (this.isWs || this.isPrediction) {
            lines.push('use crate::pro::*;');
            lines.push('use crate::types::OrderBook;');
        }
        if (this.isPrediction) {
            lines.push('use crate::prediction_exchange::{PredictionExchange, PredictionRuntime};');
            lines.push('use crate::prediction_exchange_generated::PredictionBase;');
        }
        if (this.baseSubclass) {
            lines.push(`use crate::base::exchanges::{${this.baseSubclass.structName}, ${this.baseSubclass.traitName}};`);
        }
        lines.push('');

        this.emitStructAndCtor(lines);
        this.emitDerivedExchangeImpl(lines);
        this.emitExchangeBaseImpl(lines);
        if (this.isPrediction) {
            lines.push(`impl PredictionBase for ${this.structName} {`);
            lines.push('    fn pred(&self) -> &PredictionExchange { &self.exchange }');
            lines.push('    fn pred_mut(&mut self) -> &mut PredictionExchange { &mut self.exchange }');
            lines.push('}');
            lines.push('');
        }
        if (this.baseSubclass) {
            const { structName, traitName, accessor } = this.baseSubclass;
            const body = this.parentExchangeId ? `self.parent.${accessor}()` : '&self.exchange';
            const bodyMut = this.parentExchangeId ? `self.parent.${accessor}_mut()` : '&mut self.exchange';
            lines.push(`impl ${traitName} for ${this.structName} {`);
            lines.push(`    fn ${accessor}(&self) -> &${structName} { ${body} }`);
            lines.push(`    fn ${accessor}_mut(&mut self) -> &mut ${structName} { ${bodyMut} }`);
            lines.push('}');
            lines.push('');
        }
        this.emitDerefImpls(lines);
        this.emitMethodsImpl(lines);

        return lines.join('\n') + '\n';
    }

    private computeMutatingMethods(cls: IRClass): Set<string> {
        const mutating = new Set<string>();
        const callees = new Map<string, Set<string>>();
        const shared = new Set<string>();
        const writesOptions = new Set<string>();
        const asyncMethods = new Set<string>();
        this.recursiveCalls.clear();
        this.localOptions.clear();
        for (const m of cls.methods) {
            const snake = rustMethodIdent(m.name);
            if (m.name === 'describe' || snake === 'handle_delta') continue;
            const slot = DERIVED_EXCHANGE_SLOTS[snake];
            const info = { own: new Set<string>(), hasMutBase: false, hasApi: false, writesOptions: false };
            collectCalledThisMethods(m.body, info, this.parentExchangeId);
            callees.set(m.name, info.own);
            if (info.writesOptions) writesOptions.add(m.name);
            if (m.isAsync || info.hasApi) asyncMethods.add(m.name);
            if (slot && !slot.mutSelf) {
                shared.add(m.name);
                continue;
            }
            if (TYPED_UNIFIED_METHODS.has(m.name) || BASE_MUT_SELF_METHODS.has(m.name) || m.isAsync || m.mutatesThis || slot?.mutSelf || info.hasMutBase) {
                mutating.add(m.name);
            }
        }
        // A non-async TS wrapper can still call an implicit REST endpoint.
        // Mark its callers too, without modifying the shared IR module.
        for (const name of asyncMethods) {
            for (const [caller, called] of callees) {
                if (called.has(name)) asyncMethods.add(caller);
            }
        }
        cls.methods = cls.methods.map(m => {
            if (m.isAsync || !asyncMethods.has(m.name)) return m;
            const promoted = { ...m, isAsync: true };
            this.ownMethods.set(m.name, promoted);
            return promoted;
        });
        // Only back edges need a boxed future, including indirect recursion.
        const active = new Set<string>();
        const visited = new Set<string>();
        const visit = (name: string): void => {
            if (visited.has(name)) return;
            visited.add(name);
            active.add(name);
            const back = new Set<string>();
            for (const next of callees.get(name) ?? []) {
                if (!asyncMethods.has(next)) continue;
                if (active.has(next)) back.add(next);
                else visit(next);
            }
            this.recursiveCalls.set(name, back);
            active.delete(name);
        };
        for (const name of asyncMethods) visit(name);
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
        // Parsers have a shared receiver in DerivedExchange. Their lookup
        // helpers may populate optional memo tables through `&self`, so route
        // `this.options` reads/writes through Exchange's safe interior-mutable
        // `shared_options` overlay rather than a throwaway COW shadow clone.
        for (const name of shared) {
            for (const next of callees.get(name) ?? []) {
                if (this.ownMethods.has(next) && !asyncMethods.has(next)) shared.add(next);
            }
            if (writesOptions.has(name)) this.localOptions.add(name);
            mutating.delete(name);
        }
        return mutating;
    }

    private emitStructAndCtor(lines: string[]): void {
        const name = this.structName;
        const parent = this.parentExchangeId;
        const field = parent ? 'parent' : 'exchange';
        const base = parent ? `crate::${this.parentIsWs ? 'pro' : 'exchanges'}::${parent}::${rustTypeName(parent)}`
            : this.isPrediction ? 'PredictionExchange'
            : this.baseSubclass ? this.baseSubclass.structName
            : 'Exchange';
        lines.push(`pub struct ${name} {`);
        lines.push(`    pub ${field}: ${base},`);
        lines.push('}');
        lines.push('');
        lines.push(`impl ${name} {`);
        lines.push('    pub fn new(config: impl Into<Config>) -> Self {');
        lines.push('        let config: Config = config.into();');
        lines.push(`        let mut s = Self { ${field}: ${base}::new(${parent ? 'config' : 'config.into_option()'}) };`);
        lines.push('        s.init();');
        lines.push('        s');
        lines.push('    }');
        lines.push('');
        lines.push('    pub fn with_config(config: Config) -> Self {');
        lines.push('        Self::new(config)');
        lines.push('    }');
        lines.push('');
        lines.push('    pub fn init(&mut self) {');
        lines.push(`        let described = ${name}::describe(self);`);
        lines.push('        self.initialize_properties(described);');
        lines.push('        let user_config = [std::mem::take(&mut self.userConfig)];');
        lines.push('        <Self as ExchangeBase>::after_construct(self, &user_config);');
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
        if (this.parentExchangeId) {
            lines.push('    fn derived_parent(&self) -> Option<&impl ExchangeBase> { Some(&self.parent) }');
            lines.push('    fn derived_parent_mut(&mut self) -> Option<&mut impl ExchangeBase> { Some(&mut self.parent) }');
        }
        for (const m of this.cls.methods) {
            const snake = rustMethodIdent(m.name);
            const slot = DERIVED_EXCHANGE_SLOTS[snake];
            if (!slot) continue;
            const isUnified = TYPED_UNIFIED_METHODS.has(m.name);
            if (isUnified) {
                const selfRef = slot.mutSelf ? '&mut self' : '&self';
                const paramsPart = slot.paramsSig ? `, ${slot.paramsSig}` : '';
                lines.push(`    fn ${slot.rustName}(${selfRef}${paramsPart}) -> ${slot.retType} {`);
                const callArgs = slot.traitArgs.slice(0, m.params.length).map((a) => a.code);
                const call = `${name}::${snake}(self${callArgs.length ? ', ' + callArgs.join(', ') : ''})`;
                lines.push(`        ${slot.wrapReturn(call, 'Value')}`);
                lines.push('    }');
                continue;
            }
            if (m.isAsync) continue;
            const selfRef = slot.mutSelf ? '&mut self' : '&self';
            const traitParams = slot.fixedParams.map((kind, idx) => `a${idx}: ${derivedTraitParamSyntax(kind)}`);
            if (slot.hasOptionalSlice) traitParams.push('optional_args: &[Value]');
            const fwdArgs = slot.fixedParams.map((kind, idx) => kind === 'into_val' ? `a${idx}.into()` : `a${idx}`);
            if (slot.hasOptionalSlice) fwdArgs.push('optional_args');
            const paramsPart = traitParams.length ? `, ${traitParams.join(', ')}` : '';
            lines.push('    #[inline]');
            lines.push(`    fn ${slot.rustName}(${selfRef}${paramsPart}) -> ${slot.retType} {`);
            lines.push(`        Self::__slot_${snake}(self${fwdArgs.length ? ', ' + fwdArgs.join(', ') : ''})`);
            lines.push('    }');
        }
        lines.push('}');
        lines.push('');
    }

    private emitDirectDerivedSlot(lines: string[], m: IRMethod, slot: DerivedSlotSpec, fallible = false): void {
        const snake = rustMethodIdent(m.name);
        const sig = this.ownMethodSigs.get(m.name)!;
        const selfRef = slot.mutSelf ? '&mut self' : '&self';
        const headerParams: string[] = [];
        const prologue: string[] = [];
        const paramMap = new Map<string, RustTy>();

        for (let i = 0; i < slot.fixedParams.length; i++) {
            const kind = slot.fixedParams[i];
            const syntax = kind === 'into_val' ? 'Value' : derivedTraitParamSyntax(kind);
            if (i >= m.params.length) {
                headerParams.push(`_arg${i}: ${syntax}`);
                continue;
            }
            const p = m.params[i];
            const rn = rustIdent(p.name);
            const pty = sig.paramTys[i];
            const ownedPty = toOwnedTy(pty);
            const used = methodReferencesParam(m, p.name);
            const assigned = used && methodAssignsParam(m, p.name);

            switch (kind) {
            case 'opt_market_ref':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    if (assigned) {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(rn, 'OptMarketRef'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    } else {
                        paramMap.set(p.name, 'OptMarketRef');
                    }
                }
                break;
            case 'opt_currency_ref':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    if (assigned) {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(rn, 'OptCurrencyRef'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    } else {
                        paramMap.set(p.name, 'OptCurrencyRef');
                    }
                }
                break;
            case 'str_ref':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    if (assigned) {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(rn, 'StrRef'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    } else {
                        paramMap.set(p.name, 'StrRef');
                    }
                }
                break;
            case 'opt_str_ref':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    if (assigned) {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(rn, 'OptStrRef'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    } else {
                        paramMap.set(p.name, 'OptStrRef');
                    }
                }
                break;
            case 'i64':
                headerParams.push(`${assigned ? 'mut ' : ''}${rn}: ${syntax}`);
                if (used) paramMap.set(p.name, 'i64');
                break;
            case 'bool':
                headerParams.push(`${assigned ? 'mut ' : ''}${rn}: ${syntax}`);
                if (used) paramMap.set(p.name, 'bool');
                break;
            case 'opt_dict_ref':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    if (!assigned && !methodMutatesParam(m, p.name) && (ownedPty === 'Dict' || ownedPty === 'OptDict')) {
                        paramMap.set(p.name, 'OptDictRef');
                    } else if (ownedPty === 'Dict') {
                        prologue.push(`let mut ${rn}: Dict = ExtendHead::into_dict_head(${rn});`);
                        paramMap.set(p.name, 'Dict');
                    } else if (ownedPty === 'OptDict') {
                        prologue.push(`let mut ${rn}: Option<Dict> = ${rn}.map(Arc::clone);`);
                        paramMap.set(p.name, 'OptDict');
                    } else {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(`Value::from(${rn})`, 'Value'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    }
                }
                break;
            case 'into_val':
            case 'val':
                if (used && ownedPty === 'Value') {
                    headerParams.push(`mut ${rn}: ${syntax}`);
                    paramMap.set(p.name, 'Value');
                } else {
                    headerParams.push(`${rn}: ${syntax}`);
                    if (used) {
                        prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(rn, 'Value'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    }
                }
                break;
            case 'ref_hashmap':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    const dictExpr = `Arc::new(${rn}.clone())`;
                    prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${ownedPty === 'Dict' ? dictExpr : coerce(typed(dictExpr, 'Dict'), ownedPty)};`);
                    paramMap.set(p.name, ownedPty);
                }
                break;
            case 'opt_ref_hashmap':
                headerParams.push(`${rn}: ${syntax}`);
                if (used) {
                    const optExpr = `if let Some(__h) = ${rn} { Some(Arc::new(__h.clone())) } else { None }`;
                    prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${ownedPty === 'OptDict' ? optExpr : coerce(typed(`(${optExpr})`, 'OptDict'), ownedPty)};`);
                    paramMap.set(p.name, ownedPty);
                }
                break;
            }
        }

        if (slot.hasOptionalSlice) {
            headerParams.push('optional_args: &[Value]');
            for (let i = slot.fixedParams.length; i < m.params.length; i++) {
                const p = m.params[i];
                const used = methodReferencesParam(m, p.name);
                if (!used) continue;
                const rn = rustIdent(p.name);
                const pty = sig.paramTys[i];
                const ownedPty = toOwnedTy(pty);
                const optIdx = i - slot.fixedParams.length;
                const assigned = methodAssignsParam(m, p.name);
                const strDefault = p.defaultValue?.kind === 'strLit' ? escapeRustString(p.defaultValue.value) : null;
                if (slot.rustName === 'sign' && optIdx === 0) {
                    if (pty === 'ListRef') {
                        prologue.push(`let ${rn}: &List = arg_list_borrow(optional_args, 0);`);
                        paramMap.set(p.name, 'ListRef');
                    } else if (ownedPty === 'List') {
                        prologue.push(`let mut ${rn}: List = arg_list(optional_args, 0);`);
                        paramMap.set(p.name, 'List');
                    } else if (ownedPty === 'String' && !assigned) {
                        prologue.push(`let ${rn}: &str = arg_ref(optional_args, 0).as_str().unwrap_or(${strDefault ?? '"public"'});`);
                        paramMap.set(p.name, 'StrRef');
                    } else {
                        const valExpr = `{ let __a = arg_val(optional_args, 0); if matches!(&__a, Value::Null) { Value::from(${strDefault ?? '"public"'}) } else { __a } }`;
                        prologue.push(ownedPty === 'Value' ? `let mut ${rn} = ${valExpr};` : `let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${coerce(typed(valExpr, 'Value'), ownedPty)};`);
                        paramMap.set(p.name, ownedPty);
                    }
                } else if (ownedPty === 'String' && strDefault !== null) {
                    if (!assigned) {
                        prologue.push(`let ${rn}: &str = arg_ref(optional_args, ${optIdx}).as_str().unwrap_or(${strDefault});`);
                        paramMap.set(p.name, 'StrRef');
                    } else {
                        prologue.push(`let mut ${rn}: String = arg_ref(optional_args, ${optIdx}).as_str().unwrap_or(${strDefault}).to_string();`);
                        paramMap.set(p.name, 'String');
                    }
                } else if (slot.rustName === 'sign' && optIdx === 2 && ownedPty === 'Value') {
                    prologue.push(`let mut ${rn} = arg_val(optional_args, 2);`);
                    if (!p.defaultValue || isNullLit(p.defaultValue)) {
                        prologue.push(`if matches!(&${rn}, Value::Null) { ${rn} = Value::Dict(Default::default()); }`);
                    }
                    paramMap.set(p.name, 'Value');
                } else if (pty === 'ValRef') {
                    prologue.push(`let ${rn}: &Value = arg_ref(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'ValRef');
                } else if (pty === 'DictRef') {
                    prologue.push(`let ${rn}: &Dict = arg_dict_borrow(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'DictRef');
                } else if (pty === 'OptDictRef') {
                    prologue.push(`let ${rn}: Option<&Dict> = arg_opt_dict_borrow(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'OptDictRef');
                } else if (pty === 'ListRef') {
                    prologue.push(`let ${rn}: &List = arg_list_borrow(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'ListRef');
                } else if (pty === 'OptListRef') {
                    prologue.push(`let ${rn}: Option<&List> = arg_opt_list_borrow(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'OptListRef');
                } else if (pty === 'StrRef') {
                    prologue.push(`let __oa${optIdx} = arg_ref(optional_args, ${optIdx}).as_text();`);
                    prologue.push(`let ${rn}: &str = __oa${optIdx}.as_deref().unwrap_or("");`);
                    paramMap.set(p.name, 'StrRef');
                } else if (pty === 'OptStrRef') {
                    prologue.push(`let __oa${optIdx} = arg_ref(optional_args, ${optIdx}).as_text();`);
                    prologue.push(`let ${rn}: Option<&str> = __oa${optIdx}.as_deref();`);
                    paramMap.set(p.name, 'OptStrRef');
                } else if (ownedPty === 'Value') {
                    prologue.push(`let mut ${rn} = arg_val(optional_args, ${optIdx});`);
                    paramMap.set(p.name, 'Value');
                } else if (ownedPty === 'OptI64') {
                    prologue.push(`let mut ${rn}: Option<i64> = { let __v = arg_ref(optional_args, ${optIdx}); if let Some(__i) = __v.as_i64() { Some(__i) } else if let Some(__f) = __v.as_f64() { Some(__f as i64) } else { None } };`);
                    paramMap.set(p.name, 'OptI64');
                } else {
                    prologue.push(`let mut ${rn}: ${rustTyToSyntax(ownedPty)} = ${dynArgExtract(ownedPty, optIdx, false, 'optional_args')};`);
                    paramMap.set(p.name, ownedPty);
                }
            }
        }

        const paramsPart = headerParams.length ? `, ${headerParams.join(', ')}` : '';
        if (fallible) {
            const fwdParams = headerParams.map((hp) => hp.replace(/^mut\s+/, ''));
            const fwdParamsPart = fwdParams.length ? `, ${fwdParams.join(', ')}` : '';
            const fwdNames = fwdParams.map((hp) => hp.split(':')[0].trim());
            lines.push('    #[inline]');
            lines.push(`    fn __slot_${snake}(${selfRef}${fwdParamsPart}) -> ${slot.retType} {`);
            lines.push(`        match Self::__slot_try_${snake}(self${fwdNames.length ? ', ' + fwdNames.join(', ') : ''}) { Ok(__v) => __v, Err(__e) => panic!("{}", __e) }`);
            lines.push('    }');
            lines.push('');
        }
        lines.push('    #[inline]');
        const slotFnName = fallible ? `__slot_try_${snake}` : `__slot_${snake}`;
        const slotRetSyntax = fallible ? `std::result::Result<${slot.retType}, String>` : slot.retType;
        lines.push(`    fn ${slotFnName}(${selfRef}${paramsPart}) -> ${slotRetSyntax} {`);
        const ctx = this.makeCtx(m, false, false, slot.mutSelf, slot.slotRetTy, paramMap, fallible);
        for (const bind of prologue) lines.push(`        ${bind}`);
        this.emitParamDefaults(ctx, lines, m, 2);
        printStmts(ctx, lines, m.body, 2);
        if (!this.endsWithReturn(m.body)) {
            let defVal = defaultReturnForTy(slot.slotRetTy);
            if (!isOptionalTy(sig.retTy) && sig.retTy !== 'Void') {
                if (slot.slotRetTy === 'OptDict') defVal = 'Some(Dict::default())';
                else if (slot.slotRetTy === 'OptList') defVal = 'Some(List::default())';
                else if (slot.slotRetTy === 'OptI64') defVal = 'Some(0i64)';
                else if (slot.slotRetTy === 'OptBool') defVal = 'Some(false)';
            }
            lines.push(`        ${fallible ? `Ok(${defVal})` : defVal}`);
        }
        lines.push('    }');
        lines.push('');
    }

    private emitExchangeBaseImpl(lines: string[]): void {
        const name = this.structName;
        lines.push(`impl ExchangeBase for ${name} {`);
        lines.push(`    fn call_dynamic<'a>(&'a mut self, method: &'a str, args: &'a [Value])`);
        lines.push(`        -> Pin<Box<dyn Future<Output = Value> + Send + 'a>>`);
        lines.push('    {');
        // Select the asynchronous operation before constructing its future.
        // One large async match reserves the largest venue method's frame at
        // every nested dispatch (e.g. fetchOHLCV -> loadMarkets -> fetchMarkets).
        const syncArms: string[] = [];
        const asyncArms: string[] = [];
        for (const m of this.cls.methods) {
            if (m.name === 'describe') continue;
            const snake = rustMethodIdent(m.name);
            const isUnified = TYPED_UNIFIED_METHODS.has(m.name);
            let body: string;
            if (isUnified) {
                const specs = m.params.map((p, idx) => buildTypedParamSpec(p, idx === m.params.length - 1));
                const dynArgs = specs.map((s, idx) => s.fromDynArg(idx));
                const call = `self.${snake}(${dynArgs.join(', ')})${m.isAsync ? '.await' : ''}`;
                body = `IntoRaw::into_raw(${call})`;
            } else if (snake === 'handle_delta') {
                body = '{ self.handle_delta(&mut Side::of(arg_val(args, 0)), arg_ref(args, 1)); Value::Null }';
            } else {
                const sig = this.ownMethodSigs.get(m.name)!;
                body = this.emitDynNonUnifiedCall(sig, snake, m.isAsync, false, false);
            }
            if (m.isAsync) asyncArms.push(`            "${snake}" => return Box::pin(async move { ${body} }),`);
            else syncArms.push(`                "${snake}" => ${body},`);
        }
        if (asyncArms.length) lines.push('        match method {', ...asyncArms, '            _ => {}', '        }');
        lines.push('        Box::pin(async move {', '            match method {', ...syncArms);
        if (this.isWs) {
            // these base wrappers call a pro override, so they can't run on the REST parent
            for (const wrapper of [ 'watchADLEvent', 'watchMyADLEvent', 'watchPositionADLRank' ]) {
                if (!this.ownMethods.has(wrapper)) lines.push(`                "${rustMethodIdent(wrapper)}" => self.call_dynamic_base(method, args).await,`);
            }
        }
        if (this.parentExchangeId) {
            lines.push('                _ => ExchangeBase::call_dynamic(&mut self.parent, method, args).await,');
        } else if (this.isPrediction) {
            lines.push('                _ => self.call_dynamic_prediction_base(method, args).await,');
        } else {
            lines.push('                _ => self.call_dynamic_base(method, args).await,');
        }
        lines.push('            }');
        lines.push('        })');
        lines.push('    }');
        if (this.ownMethods.has('handleDelta')) {
            lines.push('    fn handle_delta(&self, bookside: &mut Side, delta: &Value) {');
            lines.push(`        ${name}::handle_delta(self, bookside, delta);`);
            lines.push('    }');
        }
        // the base trait method takes &self, so an override that needs &mut self can't be reached from it
        if (this.ownMethods.has('handleBookDelta') && !this.mutatingMethods.has('handleBookDelta')) {
            const delta = (this.ownMethodSigs.get('handleBookDelta')!.paramTys[1] === 'ValRef') ? '&delta' : 'delta';
            lines.push('    fn handle_book_delta(&self, orderbook: &mut Option<Book>, delta: Value) {');
            lines.push(`        ${name}::handle_book_delta(self, orderbook.clone(), ${delta});`);
            lines.push('    }');
        }
        lines.push('}');
        lines.push('');
    }

    private emitDerefImpls(lines: string[]): void {
        const name = this.structName;
        const field = this.parentExchangeId ? 'self.parent' : 'self.exchange';
        const indirect = this.parentExchangeId || this.isPrediction || Boolean(this.baseSubclass);
        const deref = indirect ? `Deref::deref(&${field})` : `&${field}`;
        const derefMut = indirect ? `DerefMut::deref_mut(&mut ${field})` : `&mut ${field}`;
        lines.push(`impl Deref for ${name} {`);
        lines.push('    type Target = Exchange;');
        lines.push(`    fn deref(&self) -> &Self::Target { ${deref} }`);
        lines.push('}');
        lines.push('');
        lines.push(`impl DerefMut for ${name} {`);
        lines.push(`    fn deref_mut(&mut self) -> &mut Self::Target { ${derefMut} }`);
        lines.push('}');
        lines.push('');
    }

    private emitMethodsImpl(lines: string[]): void {
        const name = this.structName;
        lines.push(`impl ${name} {`);
        if (this.isWs || this.isPrediction) {
            this.emitDispatchWsHandler(lines);
        }
        for (const m of this.cls.methods) {
            this.emitMethod(lines, m);
        }
        lines.push('}');
        lines.push('');
    }

    private emitDispatchWsHandler(lines: string[]): void {
        lines.push('    pub fn dispatch_ws_handler(&mut self, __name: &impl CacheKey, args: &[&Value]) {');
        lines.push('        let __n = match __name.strict() { Some(s) => s, None => return };');
        lines.push('        match __n {');
        for (const m of this.cls.methods) {
            if (m.name === 'describe') continue;
            const snake = rustMethodIdent(m.name);
            if (m.isAsync) {
                lines.push(`            "${snake}" => enqueue_spawn_refs("${snake}", args),`);
            } else if (snake === 'handle_delta') {
                lines.push(`            "handle_delta" => { self.handle_delta(&mut Side::of(arg_val_ref(args, 0)), arg_ref_ref(args, 1)); },`);
            } else {
                const sig = this.ownMethodSigs.get(m.name)!;
                lines.push(`            "${snake}" => ${this.emitDynNonUnifiedCall(sig, snake, false, true, true)},`);
            }
        }
        lines.push(this.parentIsWs ? '            _ => self.parent.dispatch_ws_handler(__name, args),' : '            _ => {}');
        lines.push('        }');
        lines.push('    }');
        lines.push('');
    }

    private emitDynNonUnifiedCall(sig: NonUnifiedMethodSig, snake: string, isAsync: boolean, copiedRef: boolean, discardRet: boolean): string {
        const sfx = copiedRef ? '_ref' : '';
        const bindings: string[] = [];
        const dynArgs: string[] = [];
        for (let i = 0; i < sig.paramTys.length; i++) {
            const pty = sig.paramTys[i];
            if (pty === 'OptStrRef') {
                bindings.push(`let __da${i} = arg_ref${sfx}(args, ${i}).as_text();`);
                dynArgs.push(`__da${i}.as_deref()`);
            } else if (pty === 'StrRef') {
                bindings.push(`let __da${i} = arg_ref${sfx}(args, ${i}).as_text();`);
                dynArgs.push(`__da${i}.as_deref().unwrap_or("")`);
            } else if (pty === 'ValRef') {
                dynArgs.push(`arg_ref${sfx}(args, ${i})`);
            } else if (pty === 'DictRef') {
                dynArgs.push(`arg_dict_borrow${sfx}(args, ${i})`);
            } else if (pty === 'OptDictRef') {
                dynArgs.push(`arg_opt_dict_borrow${sfx}(args, ${i})`);
            } else if (pty === 'ListRef') {
                dynArgs.push(`arg_list_borrow${sfx}(args, ${i})`);
            } else if (pty === 'OptListRef') {
                dynArgs.push(`arg_opt_list_borrow${sfx}(args, ${i})`);
            } else if (pty === 'MarketRef') {
                bindings.push(`let __da${i} = ${dynArgExtract('Market', i, copiedRef)};`);
                dynArgs.push(`&__da${i}`);
            } else if (pty === 'OptMarketRef') {
                bindings.push(`let __da${i} = ${dynArgExtract('OptMarket', i, copiedRef)};`);
                dynArgs.push(`__da${i}.as_ref()`);
            } else if (pty === 'CurrencyRef') {
                bindings.push(`let __da${i} = ${dynArgExtract('Currency', i, copiedRef)};`);
                dynArgs.push(`&__da${i}`);
            } else if (pty === 'OptCurrencyRef') {
                bindings.push(`let __da${i} = ${dynArgExtract('OptCurrency', i, copiedRef)};`);
                dynArgs.push(`__da${i}.as_ref()`);
            } else if (pty === 'ClientHandleRef') {
                bindings.push(`let __da${i} = ${dynArgExtract('ClientHandle', i, copiedRef)};`);
                dynArgs.push(`&__da${i}`);
            } else {
                dynArgs.push(dynArgExtract(pty, i, copiedRef));
            }
        }
        const call = `self.${snake}(${dynArgs.join(', ')})${isAsync ? '.await' : ''}`;
        if (discardRet) {
            return `{ ${bindings.join(' ')}${bindings.length ? ' ' : ''}${call}; }`;
        }
        const ret = sig.retTy === 'Void' ? `${call}; Value::Null` : coerce(typed(call, sig.retTy), 'Value');
        return bindings.length > 0 || sig.retTy === 'Void' ? `{ ${bindings.join(' ')}${bindings.length ? ' ' : ''}${ret} }` : ret;
    }

    private emitMethod(lines: string[], m: IRMethod): void {
        const snake = rustMethodIdent(m.name);
        const isDescribe = m.name === 'describe';
        const isUnified = TYPED_UNIFIED_METHODS.has(m.name);
        const isHandleDelta = snake === 'handle_delta';
        const mutatesThis = this.mutatingMethods.has(m.name);
        const sig = this.ownMethodSigs.get(m.name)!;

        if (isDescribe) {
            const ctx = this.makeCtx(m, false, true, false, 'Dict', new Map());
            lines.push('    pub fn describe(&self) -> Dict {');
            printStmts(ctx, lines, m.body, 2);
            lines.push('    }');
            lines.push('');
            return;
        }

        if (isUnified) {
            const specs = m.params.map((p, idx) => buildTypedParamSpec(p, idx === m.params.length - 1));
            const retInner = tsReturnToRustResultType(m.rawReturnTypeName ?? m.baseRawReturnTypeName, m.returnType, m.name);
            const paramsSig = specs.map((s) => `${s.rustName}: ${s.rustSigType}`).join(', ');
            const asyncKw = m.isAsync ? 'async ' : '';
            const paramMap = new Map<string, RustTy>();
            for (let i = 0; i < m.params.length; i++) {
                paramMap.set(m.params[i].name, specs[i].bodyTy);
            }
            const ctx = this.makeCtx(m, true, false, mutatesThis, 'Value', paramMap);
            const receiver = mutatesThis ? '&mut self' : '&self';
            lines.push(`    pub ${asyncKw}fn ${snake}(${receiver}${paramsSig ? ', ' + paramsSig : ''}) -> Result<${retInner}> {`);
            for (const s of specs) {
                if (s.prologueBind) {
                    lines.push(`        ${s.prologueBind}`);
                }
            }
            if (m.isAsync) {
                lines.push('        Ok(FromRaw::from_raw(call_typed(async move {');
            } else {
                lines.push('        Ok(FromRaw::from_raw(FutureExt::now_or_never(call_typed(async move {');
            }
            this.emitParamDefaults(ctx, lines, m, 3);
            printStmts(ctx, lines, m.body, 3);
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
            const p0 = m.params[0]?.name ?? 'bookside';
            const p1 = m.params[1]?.name ?? 'delta';
            const paramMap = new Map<string, RustTy>([[p0, 'SideRef'], [p1, 'ValRef']]);
            const ctx = this.makeCtx(m, false, false, false, 'Void', paramMap);
            lines.push(`    pub fn handle_delta(&self, ${rustIdent(p0)}: &mut Side, ${rustIdent(p1)}: &Value) {`);
            printStmts(ctx, lines, m.body, 2);
            lines.push('    }');
            lines.push('');
            return;
        }

        const slot = DERIVED_EXCHANGE_SLOTS[snake];
        if (slot && !m.isAsync) {
            const fallibleSlot = m.name === 'handleErrors';
            this.emitDirectDerivedSlot(lines, m, slot, fallibleSlot);
            const selfSig = slot.mutSelf ? '&mut self' : '&self';
            const paramsSig = m.params.map((p, i) => `${rustIdent(p.name)}: ${rustTyToSyntax(sig.paramTys[i])}`).join(', ');
            const retSig = sig.retTy === 'Void' ? '' : ` -> ${rustTyToSyntax(sig.retTy)}`;
            const traitArgs: string[] = [];
            for (let i = 0; i < slot.fixedParams.length; i++) {
                const kind = slot.fixedParams[i];
                if (i < m.params.length) {
                    traitArgs.push(inherentArgToTraitArg(kind, rustIdent(m.params[i].name), sig.paramTys[i]));
                } else {
                    traitArgs.push(defaultDerivedTraitArg(kind));
                }
            }
            if (slot.hasOptionalSlice) {
                const optItems = m.params.slice(slot.fixedParams.length).map((p, idx) =>
                    coerce(typed(rustIdent(p.name), sig.paramTys[slot.fixedParams.length + idx]), 'Value'),
                );
                traitArgs.push(`&[${optItems.join(', ')}]`);
            }
            if (fallibleSlot) {
                const trySlotCall = `Self::__slot_try_${snake}(self${traitArgs.length ? ', ' + traitArgs.join(', ') : ''})`;
                const tryRet = `std::result::Result<${sig.retTy === 'Void' ? '()' : rustTyToSyntax(sig.retTy)}, String>`;
                const mapped = sig.retTy === 'Void'
                    ? `${trySlotCall}.map(|_| ())`
                    : sig.retTy === slot.slotRetTy
                        ? trySlotCall
                        : `${trySlotCall}.map(|__v| ${coerce(typed('__v', slot.slotRetTy), sig.retTy)})`;
                lines.push(`    pub fn try_${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''}) -> ${tryRet} {`);
                lines.push(`        ${mapped}`);
                lines.push('    }');
                lines.push('');
                const fwdArgs = m.params.map((p) => rustIdent(p.name)).join(', ');
                lines.push(`    pub fn ${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''})${retSig} {`);
                lines.push(`        match self.try_${snake}(${fwdArgs}) { Ok(__v) => __v, Err(__e) => panic!("{}", __e) }`);
                lines.push('    }');
                lines.push('');
                return;
            }
            const slotCall = `Self::__slot_${snake}(self${traitArgs.length ? ', ' + traitArgs.join(', ') : ''})`;
            lines.push(`    pub fn ${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''})${retSig} {`);
            lines.push(`        ${sig.retTy === 'Void' ? `${slotCall};` : coerce(typed(slotCall, slot.slotRetTy), sig.retTy)}`);
            lines.push('    }');
            lines.push('');
            return;
        }

        const paramMap = new Map<string, RustTy>();
        for (let i = 0; i < m.params.length; i++) {
            paramMap.set(m.params[i].name, sig.paramTys[i]);
        }
        const selfSig = mutatesThis ? '&mut self' : '&self';
        const paramsSig = m.params.map((p, i) => formatRustParamDecl(p.name, sig.paramTys[i])).join(', ');
        const retSig = sig.retTy === 'Void' ? '' : ` -> ${rustTyToSyntax(sig.retTy)}`;
        const asyncKw = m.isAsync ? 'async ' : '';
        const ctx = this.makeCtx(m, false, false, mutatesThis, sig.retTy, paramMap);
        lines.push(`    pub ${asyncKw}fn ${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''})${retSig} {`);
        this.emitParamDefaults(ctx, lines, m, 2);
        printStmts(ctx, lines, m.body, 2);
        if (sig.retTy !== 'Void' && !this.endsWithReturn(m.body)) {
            lines.push(`        ${defaultReturnForTy(sig.retTy)}`);
        }
        lines.push('    }');
        lines.push('');
    }

    private makeCtx(
        m: IRMethod,
        isTypedUnified: boolean,
        isDescribe: boolean,
        mutatesThis: boolean,
        retTy: RustTy,
        params: Map<string, RustTy>,
        fallible = false,
    ): RustMethodContext {
        return {
            method: m,
            isWs: this.isWs,
            isPrediction: this.isPrediction,
            parentExchangeId: this.parentExchangeId,
            parentIsWs: this.parentIsWs,
            restExchangeImports: this.restExchangeImports,
            isTypedUnified,
            isDescribe,
            isAsync: m.isAsync,
            mutatesThis,
            localOptions: this.localOptions.has(m.name),
            fallible,
            mutatingMethods: this.mutatingMethods,
            recursiveCalls: this.recursiveCalls.get(m.name) ?? new Set(),
            retTy,
            ownMethods: this.ownMethods,
            ownMethodSigs: this.ownMethodSigs,
            indentUnit: this.indentUnit,
            vars: new Map(),
            cacheRows: new Map(),
            params,
            tmpCounter: 0,
            inTrySync: false,
            inTryAsync: false,
        };
    }

    private emitParamDefaults(ctx: RustMethodContext, lines: string[], m: IRMethod, level: number): void {
        const pad = this.indentUnit.repeat(level);
        for (const p of m.params) {
            if (!p.defaultValue || isNullLit(p.defaultValue) || !ctx.params.has(p.name)) continue;
            const ty = ctx.params.get(p.name)!;
            const rn = rustIdent(p.name);
            if (ty === 'Value') {
                const def = coerce(printExpr(ctx, p.defaultValue), 'Value');
                lines.push(`${pad}if matches!(&${rn}, Value::Null) { ${rn} = ${def}; }`);
            } else if (ty === 'ValRef') {
                const def = coerce(printExpr(ctx, p.defaultValue), 'Value');
                const slot = freshTmp(ctx, '__def');
                lines.push(`${pad}let ${slot}: Value;`);
                lines.push(`${pad}let ${rn}: &Value = if matches!(${rn}, Value::Null) { ${slot} = ${def}; &${slot} } else { ${rn} };`);
            } else if (ty === 'OptStrRef' && p.defaultValue.kind === 'strLit') {
                lines.push(`${pad}let ${rn}: Option<&str> = if ${rn}.is_none() { Some(${escapeRustString(p.defaultValue.value)}) } else { ${rn} };`);
            } else if (isOptionalTy(ty) && isRefTy(ty)) {
                const ownedTy = toOwnedTy(ty);
                const def = coerce(printExpr(ctx, p.defaultValue), ownedTy);
                const slot = freshTmp(ctx, '__def');
                lines.push(`${pad}let ${slot}: ${rustTyToSyntax(ownedTy)};`);
                lines.push(`${pad}let ${rn}: ${rustTyToSyntax(ty)} = if ${rn}.is_none() { ${slot} = ${def}; ${coerce({ code: slot, ty: ownedTy, place: true }, ty)} } else { ${rn} };`);
            } else if (isOptionalTy(ty)) {
                const def = coerce(printExpr(ctx, p.defaultValue), ty);
                lines.push(`${pad}if ${rn}.is_none() { ${rn} = ${def}; }`);
            }
        }
    }

    private endsWithReturn(stmts: IRStmt[]): boolean {
        if (stmts.length === 0) return false;
        const last = stmts[stmts.length - 1];
        return last.kind === 'returnStmt' || last.kind === 'throwStmt';
    }
}
