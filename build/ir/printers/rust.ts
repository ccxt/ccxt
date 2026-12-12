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
import {
    BASE_MUT_SELF_METHODS,
    DERIVED_EXCHANGE_SLOTS,
    TYPED_UNIFIED_METHODS,
    buildTypedParamSpec,
    deriveNonUnifiedSig,
    dynArgExtract,
    formatRustParamDecl,
    tsReturnToRustResultType,
    type NonUnifiedMethodSig,
} from './rust/contracts.js';
import type { RustMethodContext } from './rust/context.js';
import { isNullLit, printExpr } from './rust/expr.js';
import { printStmts, readsIndexedRow } from './rust/stmt.js';
import {
    coerce,
    isOptionalTy,
    rustIdent,
    rustMethodIdent,
    rustTypeName,
    rustTyToSyntax,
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

function defaultReturnForTy(ty: RustTy): string {
    if (isOptionalTy(ty)) return 'None';
    switch (ty) {
    case 'Dict': return 'crate::value::Dict::default()';
    case 'List': return 'crate::value::List::default()';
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
        this.restExchangeImports = new Map(meta.restExchangeImports.map(({ localName, exchangeId }) =>
            [localName, `crate::exchanges::${exchangeId}::${rustTypeName(exchangeId)}`]));

        this.ownMethods = new Map();
        this.ownMethodSigs = new Map();
        for (const m of cls.methods) {
            this.ownMethods.set(m.name, m);
            const sig = deriveNonUnifiedSig(m.params, m.returnType, m.rawReturnTypeName, m.name, this.isWs || this.isPrediction);
            // Some venues declare a dictionary but parse positional rows. Keep
            // the virtual slot's input intact until the parser reads the row.
            if (m.name === 'parseMarket' && sig.paramTys[0] === 'Dict' && readsIndexedRow(m.body, m.params[0].name)) {
                sig.paramTys[0] = 'Value';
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
        lines.push('use crate::Value;');
        lines.push('use crate::runtime::*;');
        lines.push('use crate::exchange_generated::ExchangeBase;');
        lines.push('use crate::exchange::ExchangeRuntime;');
        lines.push('use crate::exchange::CallDynamicChecked;');
        if (this.isWs || this.isPrediction) {
            lines.push('use crate::pro::*;');
            lines.push('use crate::pro::cache::{CacheSlot, CacheStore, CacheShelves};');
            lines.push('use crate::pro::order_book::BookSlot;');
        }
        if (this.isPrediction) {
            lines.push('use crate::prediction_exchange_generated::PredictionBase;');
            lines.push('use crate::prediction_exchange::PredictionRuntime;');
        }
        lines.push('');

        this.emitStructAndCtor(lines);
        this.emitDerivedExchangeImpl(lines);
        this.emitExchangeBaseImpl(lines);
        if (this.isPrediction) {
            lines.push(`impl crate::prediction_exchange_generated::PredictionBase for ${this.structName} {`);
            lines.push('    fn pred(&self) -> &crate::prediction_exchange::PredictionExchange { &self.exchange }');
            lines.push('    fn pred_mut(&mut self) -> &mut crate::prediction_exchange::PredictionExchange { &mut self.exchange }');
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
        // helpers may populate optional memo tables but cannot mutate the
        // caller's Exchange through a shared reference. Use copy-on-write
        // options for those lookups rather than casting &self to &mut self.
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
            : this.isPrediction ? 'crate::prediction_exchange::PredictionExchange' : 'crate::exchange::Exchange';
        lines.push(`pub struct ${name} {`);
        lines.push(`    pub ${field}: ${base},`);
        lines.push('}');
        lines.push('');
        lines.push(`impl ${name} {`);
        lines.push('    pub fn new(config: impl Into<crate::Config>) -> Self {');
        lines.push('        let config: crate::Config = config.into();');
        lines.push(`        let mut s = Self { ${field}: ${base}::new(${parent ? 'config' : 'config.into_option()'}) };`);
        lines.push('        s.init();');
        lines.push('        s');
        lines.push('    }');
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
        if (this.parentExchangeId) {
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
            const isUnified = TYPED_UNIFIED_METHODS.has(m.name);
            if (isUnified) {
                const callArgs = slot.traitArgs.slice(0, m.params.length).map((a) => a.code);
                const call = `${name}::${snake}(self${callArgs.length ? ', ' + callArgs.join(', ') : ''})`;
                lines.push(`        ${slot.wrapReturn(call, 'Value')}`);
                lines.push('    }');
                continue;
            }
            const sig = this.ownMethodSigs.get(m.name)!;
            const callArgs: string[] = [];
            for (let i = 0; i < sig.paramTys.length; i++) {
                const targetTy = sig.paramTys[i];
                if (i < slot.traitArgs.length) {
                    const ta = slot.traitArgs[i];
                    callArgs.push(coerce(typed(ta.code, ta.ty), targetTy));
                } else {
                    callArgs.push(defaultReturnForTy(targetTy));
                }
            }
            const call = `${name}::${snake}(self${callArgs.length ? ', ' + callArgs.join(', ') : ''})`;
            lines.push(`        ${slot.wrapReturn(call, sig.retTy)}`);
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
                body = `crate::types::IntoRaw::into_raw(${call})`;
            } else if (snake === 'handle_delta') {
                body = '{ self.handle_delta(&mut crate::pro::order_book::Side::of(args.get(0).cloned().unwrap_or(crate::Value::Null)), args.get(1).cloned().unwrap_or(crate::Value::Null)); crate::Value::Null }';
            } else {
                const sig = this.ownMethodSigs.get(m.name)!;
                const dynArgs = sig.paramTys.map((pty, idx) => dynArgExtract(pty, idx, false));
                const call = `self.${snake}(${dynArgs.join(', ')})${m.isAsync ? '.await' : ''}`;
                body = sig.retTy === 'Void' ? `{ ${call}; crate::Value::Null }` : coerce(typed(call, sig.retTy), 'Value');
            }
            if (m.isAsync) asyncArms.push(`            "${snake}" => return Box::pin(async move { ${body} }),`);
            else syncArms.push(`                "${snake}" => ${body},`);
        }
        if (asyncArms.length) lines.push('        match method {', ...asyncArms, '            _ => {}', '        }');
        lines.push('        Box::pin(async move {', '            match method {', ...syncArms);
        if (this.parentExchangeId) {
            lines.push('                _ => crate::exchange_generated::ExchangeBase::call_dynamic(&mut self.parent, method, args).await,');
        } else if (this.isPrediction) {
            lines.push('                _ => self.call_dynamic_prediction_base(method, args).await,');
        } else {
            lines.push('                _ => self.call_dynamic_base(method, args).await,');
        }
        lines.push('            }');
        lines.push('        })');
        lines.push('    }');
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
        const field = this.parentExchangeId ? 'self.parent' : 'self.exchange';
        const indirect = this.parentExchangeId || this.isPrediction;
        const deref = indirect ? `std::ops::Deref::deref(&${field})` : `&${field}`;
        const derefMut = indirect ? `std::ops::DerefMut::deref_mut(&mut ${field})` : `&mut ${field}`;
        lines.push(`impl std::ops::Deref for ${name} {`);
        lines.push('    type Target = crate::exchange::Exchange;');
        lines.push(`    fn deref(&self) -> &Self::Target { ${deref} }`);
        lines.push('}');
        lines.push('');
        lines.push(`impl std::ops::DerefMut for ${name} {`);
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
                const sig = this.ownMethodSigs.get(m.name)!;
                const dynArgs = sig.paramTys.map((pty, idx) => dynArgExtract(pty, idx, true));
                lines.push(`            "${snake}" => { self.${snake}(${dynArgs.join(', ')}); },`);
            }
        }
        lines.push(this.parentIsWs ? '            _ => self.parent.dispatch_ws_handler(__name, args),' : '            _ => {}');
        lines.push('        }');
        lines.push('    }');
        lines.push('');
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
            lines.push('    pub fn describe(&self) -> crate::value::Dict {');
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
            lines.push(`    pub ${asyncKw}fn ${snake}(${receiver}${paramsSig ? ', ' + paramsSig : ''}) -> crate::Result<${retInner}> {`);
            for (const s of specs) {
                if (s.prologueBind) {
                    lines.push(`        ${s.prologueBind}`);
                }
            }
            if (m.isAsync) {
                lines.push('        Ok(crate::types::FromRaw::from_raw(crate::runtime::call_typed(async move {');
            } else {
                lines.push('        Ok(crate::types::FromRaw::from_raw(futures::FutureExt::now_or_never(crate::runtime::call_typed(async move {');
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
            const paramMap = new Map<string, RustTy>([[p0, 'SideRef'], [p1, 'Value']]);
            const ctx = this.makeCtx(m, false, false, false, 'Void', paramMap);
            lines.push(`    pub fn handle_delta(&self, ${rustIdent(p0)}: &mut crate::pro::order_book::Side, mut ${rustIdent(p1)}: Value) {`);
            printStmts(ctx, lines, m.body, 2);
            lines.push('    }');
            lines.push('');
            return;
        }

        const paramMap = new Map<string, RustTy>();
        for (let i = 0; i < m.params.length; i++) {
            paramMap.set(m.params[i].name, sig.paramTys[i]);
        }
        const ctx = this.makeCtx(m, false, false, mutatesThis, sig.retTy, paramMap);
        const selfSig = mutatesThis ? '&mut self' : '&self';
        const paramsSig = m.params.map((p, i) => formatRustParamDecl(p.name, sig.paramTys[i])).join(', ');
        const retSig = sig.retTy === 'Void' ? '' : ` -> ${rustTyToSyntax(sig.retTy)}`;
        const asyncKw = m.isAsync ? 'async ' : '';
        lines.push(`    pub ${asyncKw}fn ${snake}(${selfSig}${paramsSig ? ', ' + paramsSig : ''})${retSig} {`);
        if (ctx.localOptions) lines.push('        let mut __options = self.options.clone();');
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
            if (!p.defaultValue || isNullLit(p.defaultValue)) continue;
            const ty = ctx.params.get(p.name) ?? 'Value';
            const rn = rustIdent(p.name);
            if (ty === 'Value') {
                const def = coerce(printExpr(ctx, p.defaultValue), 'Value');
                lines.push(`${pad}if matches!(&${rn}, Value::Null) { ${rn} = ${def}; }`);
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
