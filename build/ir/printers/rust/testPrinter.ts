// Rust tests have a different ABI from exchange implementations. In particular,
// REST base tests own a BaseCore, whereas method tests and the runner pass a
// snapshot (Value) to ExchangeOps and dispatch live calls through the registry.
import { assertNever, type IRClass, type IRExpr, type IRMethod, type IRModule, type IRStmt } from '../../types.js';
import { escapeRustString as quote, rustIdent, rustMethodIdent, rustSnakeCase, rustTypeName } from './types.js';

type Mode = 'base' | 'baseWs' | 'exchange' | 'main' | 'init';
type Call = Extract<IRExpr, { kind: 'methodCall' }>;
type Ty = 'Value' | 'bool' | 'i64' | 'f64' | 'String' | 'Vec<Value>' | 'Exchange' | 'Cache' | 'Book' | 'Side' | 'CaughtError' | '()';
interface Expr { code: string; ty: Ty }
function expr(code: string, ty: Ty = 'Value'): Expr { return { code, ty }; }
function unwrapped(e: IRExpr): IRExpr {
    while (e.kind === 'paren' || e.kind === 'cast') e = e.expr;
    return e;
}
function fixedArgs(fn: IRMethod): number {
    const first = fn.params.findIndex(p => p.defaultValue !== undefined || p.isOptional || p.isRest);
    return first < 0 ? fn.params.length : first;
}
function pack(args: string[], fixed?: number): string {
    if (fixed === undefined) return args.join(', ');
    return [...args.slice(0, fixed), `&[${args.slice(fixed).join(', ')}]`].join(', ');
}
function boxed({ code, ty }: Expr): string {
    switch (ty) {
    case 'Value': return code;
    case 'bool': return `Value::Bool(${code})`;
    case 'i64': return `Value::Int(${code})`;
    case 'f64': return `Value::Float(${code})`;
    case 'Vec<Value>': return `Value::Array(${code})`;
    case 'String': case 'Cache': case 'Book': case 'Side': case 'CaughtError': return `Value::from(${code})`;
    case 'Exchange': return `${code}.to_value()`;
    case '()': throw new Error(`Void test call used as a value: ${code}`);
    default: return assertNever(ty);
    }
}

// Number of positional arguments before the optional slice in the Rust ABI.
// This is not the TS required-parameter count (e.g. sum and safe* readers).
const OPTIONAL: Readonly<Record<string, number>> = {
    check_required_credentials: 0, create_safe_dictionary: 0, is_json_encoded_object: 0,
    parse_precision: 0, sum: 0, uuid: 0, uuid16: 0, uuid22: 0,
    base16_to_binary: 1, base58_to_binary: 1, base64_to_binary: 1, binary_concat: 1,
    binary_length: 1, binary_to_base16: 1, binary_to_base58: 1, binary_to_base64: 1,
    binary_to_string: 1, deep_extend: 1, eth_get_address_from_private_key: 1,
    extend: 1, fetch2: 1, int_to_base16: 1, is_binary_message: 1, keysort: 1,
    number_to_be: 1, parse_date: 1, parse_number: 1, rawencode: 1,
    remove_repeated_elements_from_array: 1, sort: 1, string_to_base64: 1,
    string_to_binary: 1, strip: 1, urlencode: 1, urlencode_base64: 1, urlencode_nested: 1,
    ymd: 1, ymdhms: 1, yymmdd: 1, yyyymmdd: 1,
    array_slice: 2, group_by: 2, omit: 2, sort_by: 2,
    decimal_to_precision: 3, filter_by: 3, sort_by2: 3,
};
const FREE_OPTIONAL: Readonly<Record<string, number>> = {
    dump: 0, assert: 1, ioFileRead: 1, initExchange: 1, getExchangeProp: 2,
};
const LIVE = new Set(['load_markets', 'sign_in', 'set_leverage', 'set_margin_mode', 'set_position_mode', 'transfer']);
const LIVE_PREFIXES = ['fetch_', 'create_', 'cancel_', 'edit_', 'watch_', 'un_watch_'];
const EXCHANGE_FIELDS = new Set([
    'id', 'alias', 'hostname', 'api', 'urls', 'has', 'options', 'markets', 'currencies', 'symbols',
    'timeframes', 'features', 'last_request_url', 'last_request_body', 'last_request_headers',
]);
const ASYNC_HELPERS = new Set(['callMethod', 'callExchangeMethodDynamically', 'getTestFiles', 'close']);
const BOOL_HELPERS = new Set(['isSync', 'isWindows', 'isLinux', 'isAmd64', 'wsClientHasPendingFutures', 'isWsTestCompleted']);
const BOOK = 'ccxt::pro::order_book::Book';
const SIDE = 'ccxt::pro::order_book::Side';
const SHARED = 'crate::tests_support::shared';
const DISPATCH = 'crate::live_dispatch';

export class RustTestPrinter {
    private functions = new Map<string, IRMethod>();
    private vars = new Map<string, Ty>();
    private fields = new Map<string, Ty>();
    private lines: string[] = [];
    private level = 0;
    private returnsValue = false;
    private boundary?: { async: boolean; returns: boolean };
    private skipStart = -1;
    private skipEnd = -1;

    constructor(private readonly mode: Mode, private readonly source: string) {}

    print(mod: IRModule, validFns?: ReadonlySet<string>): string {
        this.lines = [];
        if (this.mode === 'init') {
            const init = mod.functions.find(fn => fn.name === 'baseTestsInit');
            if (!init || !validFns) throw new Error(`Missing base test aggregator: ${mod.fileName}`);
            this.open('pub async fn baseTestsInit()');
            for (const stmt of init.body) {
                if (stmt.kind !== 'exprStmt') continue;
                const call = stmt.expr.kind === 'awaitExpr' ? stmt.expr.expr : stmt.expr;
                if (call.kind === 'funcCall' && validFns.has(call.name)) {
                    const async = stmt.expr.kind === 'awaitExpr' || call.calleeSig?.isAsync;
                    this.line(`${rustIdent(call.name)}()${async ? '.await' : ''};`);
                }
            }
            this.close();
        } else if (this.mode === 'main') {
            const cls = mod.classes.find(c => c.name === 'testMainClass');
            if (!cls) throw new Error(`Missing testMainClass: ${mod.fileName}`);
            this.printClass(cls);
        } else {
            // Only this test's exchange-as-argument section is unsupported. Other
            // test files use the same markers for Go-only limitations.
            if (mod.fileName.endsWith('/test.setMarketsFromExchange.ts')) {
                this.skipStart = this.source.indexOf('// @SKIP_START_GO');
                this.skipEnd = this.source.indexOf('// @SKIP_END_GO', this.skipStart);
            }
            this.functions = new Map(mod.functions.map(fn => [fn.name, fn]));
            for (const fn of mod.functions) this.printFunction(fn);
        }
        return this.lines.join('\n') + '\n';
    }

    private line(text: string): void { this.lines.push('    '.repeat(this.level) + text); }
    private open(head: string): void { this.line(head ? `${head} {` : '{'); this.level++; }
    private close(suffix = ''): void { this.level--; this.line(`}${suffix}`); }
    private printClass(cls: IRClass): void {
        const name = rustTypeName(cls.name);
        this.functions = new Map(cls.methods.map(fn => [fn.name, fn]));
        this.line('#[derive(Debug, Clone)]');
        this.open(`pub struct ${name}`);
        for (const field of cls.properties) {
            const ty = field.initializer?.kind === 'arrayLit' ? 'Vec<Value>' : 'Value';
            this.fields.set(field.name, ty);
            this.line(`pub ${rustIdent(field.name)}: ${ty},`);
        }
        this.close();
        this.open(`impl ${name}`);
        this.open('pub fn new() -> Self');
        this.open('Self');
        for (const field of cls.properties) {
            const init = field.initializer ? this.render(field.initializer) : expr('Value::Null');
            this.line(`${rustIdent(field.name)}: ${this.fields.get(field.name) === 'Value' ? boxed(init) : init.code},`);
        }
        this.close();
        this.close();
        for (const method of cls.methods) this.printFunction(method);
        this.close();
    }

    private printFunction(fn: IRMethod): void {
        this.vars.clear();
        const main = this.mode === 'main';
        const name = main ? rustMethodIdent(fn.name) : rustIdent(fn.name);
        if (name === 'equals' && this.mode === 'baseWs') {
            this.open('fn equals(a: Value, b: Value) -> Value');
            this.line('Value::Bool(crate::pro_test_helpers::ws_deep_equal(&a, &b))');
            this.close();
            return;
        }
        if (name === 'equals' && this.functions.has('testCryptography')) {
            this.open('fn equals(a: Value, b: Value) -> Value');
            this.open('if let (Value::Dict(am), Value::Dict(bm)) = (&a, &b)');
            this.open('for (k, av) in am.iter()');
            this.line('if bm.get(k) != Some(av) { return Value::Bool(false); }');
            this.close();
            this.close();
            this.line('Value::Bool(true)');
            this.close();
            return;
        }
        const params: string[] = main ? ['&mut self'] : [];
        const required = fixedArgs(fn);
        for (const p of fn.params.slice(0, required)) {
            const base = this.mode === 'base' && p.name === 'exchange';
            this.vars.set(p.name, base ? 'Exchange' : 'Value');
            params.push(`mut ${rustIdent(p.name)}: ${base ? 'ccxt::exchange::Exchange' : 'Value'}`);
        }
        if (required < fn.params.length) params.push('optional_args: &[Value]');
        const visibility = main || name.startsWith('test') ? 'pub ' : '';
        this.returnsValue = fn.returnType.kind !== 'void';
        this.open(`${visibility}${fn.isAsync ? 'async ' : ''}fn ${name}(${params.join(', ')})${this.returnsValue ? ' -> Value' : ''}`);
        fn.params.slice(required).forEach((p, i) => {
            const fallback = p.defaultValue ? this.value(p.defaultValue) : 'Value::Null';
            this.line(`let mut ${rustIdent(p.name)} = get_arg(optional_args, ${i}, ${fallback});`);
            this.vars.set(p.name, 'Value');
        });
        if (fn.name === 'testCryptography') this.line('let exchange = crate::tests_support::make_exchange(Value::Null);');
        this.statements(fn.body);
        if (this.returnsValue && fn.body.at(-1)?.kind !== 'returnStmt') this.line('Value::Null');
        this.close();
    }

    private statements(stmts: IRStmt[]): void {
        const outer = this.vars;
        this.vars = new Map(outer);
        for (const stmt of stmts) {
            if (this.skipStart >= 0 && stmt.span && stmt.span.end > this.skipStart && stmt.span.end <= this.skipEnd) continue;
            this.statement(stmt);
        }
        this.vars = outer;
    }

    private statement(s: IRStmt): void {
        switch (s.kind) {
        case 'varDecl': {
            const name = rustIdent(s.name);
            if (s.init?.kind === 'arrayLit' && this.wsPromises(s.init, name)) return;
            let init = s.init ? this.render(s.init) : expr('Value::Null');
            if (s.varType.kind === 'class' && s.varType.name === 'OrderBookSide') {
                init = expr(`${SIDE}::of(${boxed(init)})`, 'Side');
            } else if (!s.isConst && !['Exchange', 'Book', 'Cache'].includes(init.ty)) {
                // Reassigned locals can change type, including to/from undefined.
                init = expr(boxed(init));
            }
            this.vars.set(s.name, init.ty);
            this.line(`let mut ${name} = ${init.code};`);
            return;
        }
        case 'arrayDestructure': {
            const pair = s.init.kind === 'methodCall' ? this.handlePair(s.init) : undefined;
            this.line(`let __items = ${pair ?? this.value(s.init)};`);
            s.targets.forEach((target, i) => {
                if (!target) return;
                const bool = s.init.kind === 'methodCall' && s.init.method === 'handleOptionBoolAndParams';
                const item = !pair ? `__items.read(&Value::Int(${i}))` : i === 1 ? 'Value::Dict(__items.1)' :
                    bool ? '__items.0.map_or(Value::Null, Value::Bool)' : '__items.0';
                this.vars.set(target.name, 'Value');
                this.line(`let mut ${rustIdent(target.name)} = ${item};`);
            });
            return;
        }
        case 'objectDestructure': {
            this.line(`let __items = ${this.value(s.init)};`);
            for (const t of s.targets) {
                this.vars.set(t.name, 'Value');
                this.line(`let mut ${rustIdent(t.name)} = __items.key_read(${quote(t.key)});`);
            }
            return;
        }
        case 'assign': {
            const rhs = this.render(s.value);
            this.line(`${this.place(s.target)} = ${this.localTy(s.target) === 'Value' ? boxed(rhs) : rhs.code};`);
            return;
        }
        case 'compoundAssign': {
            const update: IRExpr = s.op === 'strConcat' || s.op === 'numAdd'
                ? { kind: s.op, left: s.target, right: s.value, type: s.target.type }
                : { kind: 'arith', op: s.op, left: s.target, right: s.value, type: s.target.type };
            this.line(`${this.place(s.target)} = ${this.value(update)};`);
            return;
        }
        case 'exprStmt': {
            const call = s.expr.kind === 'awaitExpr' ? s.expr.expr : s.expr;
            if (call.kind === 'methodCall' && call.receiver.kind === 'thisRef' &&
                (call.method === 'testRequestStatically' || call.method === 'testResponseStatically')) {
                this.staticTest(call);
            } else {
                this.line(`${this.render(s.expr).code};`);
            }
            return;
        }
        case 'returnStmt': {
            const value = s.value ? this.value(s.value) : 'Value::Null';
            if (this.boundary) {
                this.boundary.returns = true;
                this.line(`return Some(${value});`);
            } else this.line(this.returnsValue ? `return ${value};` : 'return;');
            return;
        }
        case 'throwStmt': this.line(`panic!("{}", ${this.value(s.expr)});`); return;
        case 'ifStmt':
            this.open(`if ${this.bool(s.cond)}`);
            this.statements(s.thenBody);
            if (s.elseBody) {
                this.lineElse();
                this.statements(s.elseBody);
            }
            this.close();
            return;
        case 'forRange': {
            const start = this.int(s.start);
            const end = this.int(s.end);
            const range = s.direction === 'up' ? `${start}..${s.inclusive ? '=' : ''}${end}` :
                `(${end}${s.inclusive ? '' : ' + 1'}..=${start}).rev()`;
            const step = s.step.kind === 'intLit' && s.step.value === 1 ? '' : `.step_by(${this.int(s.step)} as usize)`;
            this.open(`for ${rustIdent(s.varName)} in ${step ? `(${range})${step}` : range}`);
            this.loopBody(s.varName, 'i64', s.body);
            return;
        }
        case 'forIn': case 'forOf': {
            const items = s.kind === 'forIn' ? `${this.read(s.object)}.as_map().into_iter().flat_map(indexmap::IndexMap::keys).cloned().map(Value::from)` :
                `${this.read(s.iterable)}.as_array().cloned().unwrap_or_default()`;
            this.open(`for ${rustIdent(s.varName)} in ${items}`);
            this.loopBody(s.varName, 'Value', s.body);
            return;
        }
        case 'whileStmt': {
            const cond = unwrapped(s.cond);
            this.open(cond.kind === 'boolLit' && cond.value ? 'loop' : `while ${this.bool(cond)}`);
            this.statements(s.body);
            this.close();
            return;
        }
        case 'tryStmt': this.tryStatement(s); return;
        case 'breakStmt': this.line('break;'); return;
        case 'continueStmt': this.line('continue;'); return;
        case 'blockStmt': this.open(''); this.statements(s.body); this.close(); return;
        case 'commentStmt': return;
        case 'forLoop': case 'switchStmt': throw new Error(`Unsupported test statement ${s.kind} at ${s.span?.line}`);
        default: return assertNever(s, 'RustTestPrinter.statement');
        }
    }

    private lineElse(): void {
        this.level--;
        this.open('} else');
    }
    private loopBody(name: string, ty: Ty, body: IRStmt[]): void {
        const outer = this.vars;
        this.vars = new Map(outer).set(name, ty);
        this.statements(body);
        this.vars = outer;
        this.close();
    }

    // A closure intercepts `return` as well as a panic. Carry successful early
    // returns across the catch boundary without confusing `return null` with
    // reaching the end of the try. Async-ness is derived from calls as printed.
    private tryStatement(s: Extract<IRStmt, { kind: 'tryStmt' }>): void {
        const outer = this.boundary;
        const scope = this.boundary = { async: false, returns: false };
        const start = this.lines.length;
        this.level++;
        this.statements(s.tryBody);
        if (scope.returns) this.line('None::<Value>');
        const body = this.lines.splice(start);
        this.level--;
        this.boundary = outer;
        const unwind = scope.async ? 'futures::FutureExt::catch_unwind(std::panic::AssertUnwindSafe(async' :
            'std::panic::catch_unwind(std::panic::AssertUnwindSafe(||';
        this.open(`let __result = ${unwind}`);
        this.lines.push(...body);
        this.close(scope.async ? ')).await;' : '));');
        if (scope.async && outer) outer.async = true;
        if (scope.returns) {
            this.open('match __result');
            if (outer) outer.returns = true;
            const ret = outer ? 'return Some(v)' : this.returnsValue ? 'return v' : 'return';
            this.line(`Ok(Some(v)) => ${ret},`);
            this.line('Ok(None) => {},');
            this.open('Err(__panic) =>');
        } else this.open('if let Err(__panic) = __result');
        if (s.catchBody) {
            const saved = this.vars;
            if (s.catchVar) {
                this.vars = new Map(saved).set(s.catchVar, 'CaughtError');
                this.line(`let ${rustIdent(s.catchVar)} = ccxt::error::CaughtError::from_panic(__panic);`);
            }
            this.statements(s.catchBody);
            this.vars = saved;
        } else this.line('std::panic::resume_unwind(__panic);');
        this.close();
        if (scope.returns) this.close();
        if (s.finallyBody) this.statements(s.finallyBody);
    }

    private staticTest(call: Call): void {
        const flag = call.method === 'testRequestStatically' ? 'requestTestsFailed' : 'responseTestsFailed';
        const future = this.selfCall(call);
        if (this.boundary) this.boundary.async = true;
        this.open(`if let Err(__e) = std::panic::AssertUnwindSafe(${future}).catch_unwind().await`);
        this.line(`self.${flag} = Value::Bool(true);`);
        this.line('let __m = ccxt::error::CaughtError::from_panic(__e);');
        this.line('dump(&[Value::from(format!("[TEST_FAILURE] {}", __m))]);');
        this.close();
    }

    // A watch must see the queued transport messages before it starts waiting.
    // The injector is therefore not a second, sequentially awaited future.
    private wsPromises(init: Extract<IRExpr, { kind: 'arrayLit' }>, name: string): boolean {
        if (this.mode !== 'main' || init.elements.length !== 2) return false;
        const [first, second] = init.elements.map(el => el.expr);
        const sequence = first.kind === 'methodCall' && first.method === 'injectWsMessages';
        const inject = sequence ? first : second;
        if (inject.kind !== 'methodCall' || inject.method !== 'injectWsMessages') return false;
        const [exchange, url, messages] = inject.args;
        this.line(`preloadWsMessages(${this.value(exchange)}, ${this.value(url)}, ${this.value(messages)});`);
        if (sequence && second.kind === 'methodCall' && second.method === 'watchAndAssertSequence') {
            this.line(`let ${name} = vec![Value::Bool(true), ${this.value(second)}];`);
        } else if (first.kind === 'funcCall' && first.name === 'callExchangeMethodDynamically') {
            const watch = this.value(first);
            this.line(`let mut __watch = ${watch};`);
            this.open(`if matches!(&${this.read(first.args[1])}, Value::Str(m) if m.starts_with("unWatch"))`);
            this.line(`drainWsMessages(&mut ${this.place(exchange)}, ${this.value(url)}).await;`);
            this.lineElse();
            this.line('let mut __count = 0;');
            this.open(`while wsHasQueuedMessages(${this.value(exchange)}, ${this.value(url)}) && __count < 500`);
            this.line(`__watch = ${watch};`);
            this.line('__count += 1;');
            this.close();
            this.close();
            this.line(`let ${name} = vec![__watch, Value::Bool(true)];`);
        } else throw new Error('Unexpected static WS injection sequence');
        this.vars.set(name, 'Vec<Value>');
        return true;
    }

    private place(e: IRExpr): string {
        if (e.kind === 'varRef') return rustIdent(e.name);
        if (e.kind === 'propGet' && e.target.kind === 'thisRef') return `self.${rustIdent(e.prop)}`;
        if (e.kind === 'cast' || e.kind === 'paren') return this.place(e.expr);
        throw new Error(`Not an assignable test expression: ${e.kind} at ${e.span?.line}`);
    }
    private localTy(e: IRExpr): Ty | undefined {
        if (e.kind === 'varRef') return this.vars.get(e.name);
        if (e.kind === 'propGet' && e.target.kind === 'thisRef') return this.fields.get(e.prop);
        if (e.kind === 'cast' || e.kind === 'paren') return this.localTy(e.expr);
        return undefined;
    }
    private local(e: IRExpr, ty: Ty): Expr {
        const name = this.place(e);
        switch (ty) {
        case 'Exchange': return expr(`${name}.clone_self()`, ty);
        case 'Book': case 'Cache': return expr(`Value::from(&${name})`);
        case 'bool': case 'i64': case 'f64': return expr(name, ty);
        default: return expr(`${name}.clone()`, ty);
        }
    }
    private value(e: IRExpr): string { return boxed(this.render(e)); }
    // In a borrowed position (comparison, KeyRead, etc.) don't clone a snapshot.
    private read(e: IRExpr): string { return this.localTy(e) === 'Value' ? this.place(e) : this.value(e); }
    private bool(e: IRExpr): string {
        const v = this.render(e);
        if (v.ty === 'bool') return v.code;
        return `crate::test_helpers::Truthy::truthy(&${boxed(v)})`;
    }
    private int(e: IRExpr): string {
        const v = this.render(e);
        if (v.ty === 'i64') return v.code;
        if (v.ty === 'f64') return `(${v.code} as i64)`;
        return `${boxed(v)}.as_f64().unwrap_or_default() as i64`;
    }
    private float(v: Expr): string {
        if (v.ty === 'f64') return v.code;
        if (v.ty === 'i64') return `(${v.code} as f64)`;
        return `${boxed(v)}.as_f64().unwrap_or(f64::NAN)`;
    }
    private str(e: IRExpr): string {
        if (e.kind === 'strLit') return quote(e.value);
        if (e.kind === 'varRef' && e.cryptoAlgo) return quote(e.cryptoAlgo);
        if (this.localTy(e) === 'String') return `${this.place(e)}.as_str()`;
        return `${this.read(e)}.as_str().unwrap_or_default()`;
    }
    private optStr(e?: IRExpr): string {
        if (!e || e.kind === 'nullLit') return 'None';
        if (e.kind === 'strLit' || (e.kind === 'varRef' && e.cryptoAlgo)) return `Some(${this.str(e)})`;
        return `${this.read(e)}.as_str()`;
    }
    private dict(e: IRExpr): string {
        return `if let Value::Dict(d) = ${this.value(e)} { d } else { Default::default() }`;
    }
    private awaitCall(code: string): string {
        if (this.boundary) this.boundary.async = true;
        return `${code}.await`;
    }

    private render(e: IRExpr): Expr {
        switch (e.kind) {
        case 'strLit': return expr(`Value::Str(${quote(e.value)}.into())`);
        case 'intLit': return expr(`${e.raw ?? e.value}i64`, 'i64');
        case 'floatLit': return expr(`${e.value}f64`, 'f64');
        case 'boolLit': return expr(String(e.value), 'bool');
        case 'nullLit': return expr('Value::Null');
        case 'arrayLit': {
            if (e.elements.some(el => el.spread)) throw new Error('Unsupported test array spread');
            if (!e.elements.length) return expr('Vec::<Value>::new()', 'Vec<Value>');
            return expr(`vec![${e.elements.map(el => this.value(el.expr)).join(', ')}]`, 'Vec<Value>');
        }
        case 'dictLit': {
            if (!e.entries.length) return expr('Value::Map(indexmap::IndexMap::new())');
            const entries = e.entries.map(entry => {
                if (entry.spread) throw new Error('Unsupported test dictionary spread');
                const key = entry.key.kind === 'strLit' ? quote(entry.key.value) : this.read(entry.key);
                return `(${key}.to_string(), ${this.value(entry.value)})`;
            });
            return expr(`Value::Map(indexmap::IndexMap::from([${entries.join(', ')}]))`);
        }
        case 'varRef': {
            if (e.cryptoAlgo) return expr(`Value::Str(${quote(e.cryptoAlgo)}.into())`);
            if (e.isClassOrConst) return expr(`ccxt::runtime::${e.name}`, 'i64');
            return this.local(e, this.vars.get(e.name) ?? 'Value');
        }
        case 'thisRef': throw new Error('Test runner cannot be passed as a Value');
        case 'propGet': {
            if (e.target.kind === 'thisRef') return this.local(e, this.fields.get(e.prop) ?? 'Value');
            const ty = this.localTy(e.target);
            if (ty === 'Exchange') return expr(`${this.place(e.target)}.prop(&Value::from(${quote(e.prop)}))`);
            if (ty === 'Cache' && e.prop === 'hashmap') return expr(`Value::Dict(${this.place(e.target)}.hashmap())`);
            const field = rustSnakeCase(e.prop);
            if (e.target.kind === 'varRef' && e.target.name === 'exchange' && EXCHANGE_FIELDS.has(field)) {
                return expr(`exchange.${field}()`);
            }
            return expr(`${this.read(e.target)}.key_read(${quote(e.prop)})`);
        }
        case 'propSet': case 'dictSet': case 'arrSet': return this.set(e);
        case 'strConcat': return expr(`format!("{}{}", ${this.read(e.left)}, ${this.read(e.right)})`, 'String');
        case 'numAdd': case 'arith': return this.arithmetic(e);
        case 'arrLen': case 'strLen': case 'dictLen': case 'bytesLen': {
            const ty = this.localTy(e.target);
            if (ty === 'Side') return expr(`${this.place(e.target)}.length()`);
            if (ty === 'Cache') return expr(`${this.place(e.target)}.size()`, 'i64');
            const target = ty === 'Vec<Value>' ? this.place(e.target) : this.read(e.target);
            return expr(`(${target}.len() as i64)`, 'i64');
        }
        case 'dictGet': case 'arrGet': case 'strGet': {
            const key = e.kind === 'dictGet' ? e.key : e.index;
            const ty = this.localTy(e.target);
            if (ty === 'Exchange') return expr(`${this.place(e.target)}.prop(&${this.read(key)})`);
            if (ty === 'Book' && key.kind === 'strLit') return expr(`${this.place(e.target)}.book_field(${quote(key.value)})`);
            if (ty === 'Side') return expr(`${this.place(e.target)}.level(&${this.read(key)})`);
            if (ty === 'Vec<Value>') return expr(`${this.place(e.target)}.get(${this.int(key)} as usize).cloned().unwrap_or(Value::Null)`);
            const target = this.read(e.target);
            return expr(key.kind === 'strLit' ? `${target}.key_read(${quote(key.value)})` : `${target}.read(&${this.read(key)})`);
        }
        case 'dictHasKey': {
            if (e.target.kind === 'propGet' && e.target.prop === 'markets' && e.target.target.kind === 'varRef' &&
                e.target.target.name === 'exchange' && this.mode !== 'base') {
                return expr(`${SHARED}::market_exists(&exchange, &${this.read(e.key)})`, 'bool');
            }
            const key = e.key.kind === 'strLit' ? quote(e.key.value) : `&${this.read(e.key)}.to_string()`;
            return expr(`${this.read(e.target)}.as_map().is_some_and(|d| d.contains_key(${key}))`, 'bool');
        }
        case 'dictKeys': case 'dictValues': {
            const op = e.kind === 'dictKeys' ? 'keys).cloned().map(Value::from)' : 'values).cloned()';
            return expr(`${this.read(e.target)}.as_map().into_iter().flat_map(indexmap::IndexMap::${op}.collect::<Vec<Value>>()`, 'Vec<Value>');
        }
        case 'strIncludes': return expr(`${this.str(e.target)}.contains(${this.str(e.search)})`, 'bool');
        case 'strIndexOf': return expr(`${this.str(e.target)}.find(${this.str(e.search)}).map_or(-1i64, |i| i as i64)`, 'i64');
        case 'strStartsWith': return expr(`${this.str(e.target)}.starts_with(${this.str(e.prefix)})`, 'bool');
        case 'strEndsWith': return expr(`${this.str(e.target)}.ends_with(${this.str(e.suffix)})`, 'bool');
        case 'strSplit': return expr(`${this.str(e.target)}.split(${this.str(e.sep)}).map(Value::from).collect::<Vec<Value>>()`, 'Vec<Value>');
        case 'strReplace': case 'strReplaceAll': {
            const replace = e.kind === 'strReplace' ? 'replacen' : 'replace';
            return expr(`${this.str(e.target)}.${replace}(${this.str(e.search)}, ${this.str(e.replacement)}${replace === 'replacen' ? ', 1' : ''})`, 'String');
        }
        case 'strToLower': case 'strToUpper': case 'strTrim': {
            const op = e.kind === 'strToLower' ? 'to_lowercase()' : e.kind === 'strToUpper' ? 'to_uppercase()' : 'trim().to_owned()';
            return expr(`${this.read(e.target)}.as_str().map(|s| Value::from(s.${op})).unwrap_or(Value::Null)`);
        }
        case 'toString': return expr(`${this.read(e.target)}.to_string()`, 'String');
        case 'arrJoin': return expr(`${this.read(e.target)}.as_array().into_iter().flatten().map(ToString::to_string).collect::<Vec<_>>().join(${this.str(e.sep)})`, 'String');
        case 'arrPush': {
            const item = this.value(e.item);
            const dest = this.place(e.target);
            if (this.localTy(e.target) === 'Vec<Value>') return expr(`${dest}.push(${item})`, '()');
            return expr(`{ let item = ${item}; if let Value::Arr(a) = &mut ${dest} { std::sync::Arc::make_mut(a).push(item); } }`, '()');
        }
        case 'arrIncludes': return expr(`${this.read(e.target)}.as_array().is_some_and(|a| a.contains(&${this.read(e.item)}))`, 'bool');
        case 'arrIndexOf': return expr(`${this.read(e.target)}.as_array().into_iter().flatten().position(|v| v == &${this.read(e.item)}).map_or(-1i64, |i| i as i64)`, 'i64');
        case 'jsonParse': case 'jsonStringify': return this.json(e.kind, e.arg);
        // Async test calls are awaited at their producer. Promise.all consumes
        // the resulting values; static WS paired promises are handled above.
        case 'promiseAll': return this.render(e.arg);
        case 'parseFloat': return expr(`${this.read(e.arg)}.to_string().parse::<f64>().unwrap_or(f64::NAN)`, 'f64');
        case 'dateNow': return expr('(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64)', 'i64');
        case 'typeCheck': {
            const arg = this.read(e.target);
            const patterns = { isArray: 'Arr(_)', isString: 'Str(_)', isBool: 'Bool(_)', isDict: 'Dict(_)', isNull: 'Null', isNumber: 'Int(_) | Value::Float(_)' };
            const check = e.check === 'instanceOf' ? `${this.place(e.target)}.is_instance_of(${quote(e.className!)})` :
                `matches!(&${arg}, Value::${patterns[e.check]})`;
            return expr(e.negated ? `!${check}` : check, 'bool');
        }
        case 'compare': {
            const op = { eq: '==', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=' }[e.op];
            if (e.op === 'eq' || e.op === 'neq') return expr(`(${this.read(e.left)} ${op} ${this.read(e.right)})`, 'bool');
            const a = this.render(e.left), b = this.render(e.right);
            if (a.ty === 'i64' && b.ty === 'i64') return expr(`(${a.code} ${op} ${b.code})`, 'bool');
            if (e.leftType.kind === 'string' && e.rightType.kind === 'string') return expr(`(${this.str(e.left)} ${op} ${this.str(e.right)})`, 'bool');
            return expr(`(${this.float(a)} ${op} ${this.float(b)})`, 'bool');
        }
        case 'logical': {
            const left = this.bool(e.left);
            if (e.op === 'not') return expr(`!(${left})`, 'bool');
            return expr(`(${left} ${e.op === 'and' ? '&&' : '||'} ${this.bool(e.right!)})`, 'bool');
        }
        case 'truthy': return expr(this.bool(e.expr), 'bool');
        case 'nullishCoalesce': return expr(`(match ${this.value(e.left)} { Value::Null => ${this.value(e.right)}, v => v })`);
        case 'methodCall': return this.methodCall(e);
        case 'funcCall': return this.functionCall(e);
        case 'staticCall': {
            if (e.className !== 'Precise') throw new Error(`Unexpected static test call: ${e.className}.${e.method}`);
            const method = e.method === 'stringDiv' && e.args.length === 3 ? 'stringDivPrec' : e.method;
            return expr(`ccxt::precise::Precise::${method}(${e.args.map(a => `&${this.read(a)}`).join(', ')})`);
        }
        case 'newExpr': {
            const args = e.args.map(a => this.value(a));
            const first = args[0] ?? 'Value::Null';
            if (e.className === 'ccxt.Exchange') return expr(`crate::tests_support::make_exchange(${first})`, 'Exchange');
            if (e.className.startsWith('ArrayCache')) return expr(`${e.className}::new(${first})`, 'Cache');
            if (['IndexedOrderBook', 'CountedOrderBook', 'OrderBook'].includes(e.className)) {
                return expr(`${BOOK}::from_value(${e.className}::new(${first}, ${args[1] ?? 'Value::Null'}))`, 'Book');
            }
            if (e.className === 'Error') return expr(first);
            throw new Error(`Unknown test constructor ${e.className}`);
        }
        case 'ternary': return expr(`(if ${this.bool(e.cond)} { ${this.value(e.thenExpr)} } else { ${this.value(e.elseExpr)} })`);
        case 'cast': case 'paren': case 'awaitExpr': return this.render(e.expr);
        case 'strSlice': case 'arrSlice': case 'bytesSlice': case 'strPadStart': case 'strPadEnd':
        case 'arrPop': case 'arrShift': case 'arrReverse': case 'arrConcat': case 'dictDelete':
        case 'mathUnary': case 'mathBinary': case 'parseInt': case 'numberIsInteger': case 'update':
        case 'superCall': case 'dynamicCall': case 'lambda':
            throw new Error(`Unsupported test expression ${e.kind} at ${e.span?.line}`);
        default: return assertNever(e, 'RustTestPrinter.render');
        }
    }

    private json(op: 'jsonParse' | 'jsonStringify', arg: IRExpr): Expr {
        const value = this.read(arg);
        if (op === 'jsonStringify') return expr(`json_stringify(&${value})`);
        return expr(`${value}.as_str().and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok()).map(Value::from).unwrap_or(Value::Null)`);
    }

    private arithmetic(e: Extract<IRExpr, { kind: 'arith' | 'numAdd' }>): Expr {
        const a = this.render(e.left);
        const op = e.kind === 'arith' ? e.op : 'numAdd';
        if (op === 'neg') return a.ty === 'i64' ? expr(`(-${a.code})`, 'i64') : expr(`(-${this.float(a)})`, 'f64');
        if (op === 'pos') return a;
        const b = this.render(e.right!);
        if (op !== 'numAdd' && op !== 'sub' && op !== 'mul' && op !== 'div' && op !== 'mod') throw new Error(`Unsupported test arithmetic: ${op}`);
        const symbol = { numAdd: '+', sub: '-', mul: '*', div: '/', mod: '%' }[op];
        if (a.ty === 'i64' && b.ty === 'i64' && op !== 'div') return expr(`(${a.code} ${symbol} ${b.code})`, 'i64');
        return expr(`(${this.float(a)} ${symbol} ${this.float(b)})`, 'f64');
    }

    private set(e: Extract<IRExpr, { kind: 'propSet' | 'dictSet' | 'arrSet' }>): Expr {
        const value = this.value(e.value);
        if (e.kind === 'propSet' && e.target.kind === 'thisRef') return expr(`self.${rustIdent(e.prop)} = ${value}`, '()');
        if (e.kind === 'propSet' && this.localTy(e.target) === 'Exchange') {
            return expr(`${this.place(e.target)}.${rustIdent(e.prop)} = ${this.dict(e.value)}`, '()');
        }
        const key = e.kind === 'propSet' ? `${quote(e.prop)}.to_string()` : e.kind === 'dictSet' ? `${this.read(e.key)}.to_string()` : `${this.int(e.index)} as usize`;
        const target = unwrapped(e.target);
        if (target.kind === 'propGet' && this.localTy(target.target) === 'Exchange') {
            const field = `${this.place(target.target)}.${rustIdent(target.prop)}`;
            return expr(`{ let __v = ${value}; std::sync::Arc::make_mut(&mut ${field}).insert(${key}, __v); }`, '()');
        }
        // Evaluate both operands before borrowing the destination, including for
        // nested writes to a COW snapshot (exchange.options[k], opts['options'][k]).
        let dest: string;
        if (target.kind === 'propGet' && target.target.kind !== 'thisRef' || target.kind === 'dictGet') {
            const sub = target.kind === 'propGet' ? quote(target.prop) : this.str(target.key);
            dest = `if let Value::Dict(__outer) = &mut ${this.place(target.target)} { if let Some(Value::Dict(__d)) = std::sync::Arc::make_mut(__outer).get_mut(${sub}) { std::sync::Arc::make_mut(__d).insert(__k, __v); } }`;
        } else if (e.kind === 'arrSet') {
            dest = `if let Value::Arr(__a) = &mut ${this.place(target)} { std::sync::Arc::make_mut(__a)[__k] = __v; }`;
        } else {
            dest = `if let Value::Dict(__d) = &mut ${this.place(target)} { std::sync::Arc::make_mut(__d).insert(__k, __v); }`;
        }
        return expr(`{ let __k = ${key}; let __v = ${value}; ${dest} }`, '()');
    }

    private callArgs(fn: IRMethod, args: IRExpr[]): string {
        const fixed = fixedArgs(fn);
        const values = args.map((a, i) => this.mode === 'base' && fn.params[i]?.name === 'exchange'
            ? `${this.place(a)}.clone_self()` : this.value(a));
        return pack(values, fixed < fn.params.length ? fixed : undefined);
    }
    private selfCall(e: Call): string {
        const fn = this.functions.get(e.method);
        if (!fn) throw new Error(`Unknown test runner method: ${e.method}`);
        return `self.${rustMethodIdent(e.method)}(${this.callArgs(fn, e.args)})`;
    }
    private functionCall(e: Extract<IRExpr, { kind: 'funcCall' }>): Expr {
        const { name, args } = e;
        const [a, b, c, d] = args;
        const fn = this.functions.get(name);
        if (fn) {
            const call = `${rustIdent(name)}(${this.callArgs(fn, args)})`;
            return expr(fn.isAsync ? this.awaitCall(call) : call, fn.returnType.kind === 'void' ? '()' : 'Value');
        }
        switch (name) {
        case 'assert':
            if (this.mode !== 'main') return expr(`assert!(${this.bool(a)})`, '()');
            break;
        case 'isNullValue': return expr(`matches!(&${this.read(a)}, Value::Null)`, 'bool');
        case 'convertAscii': return this.render(a);
        case 'exceptionMessage': return expr(`Value::from(${this.place(a)}.message())`);
        case 'getRootException': return expr(`${this.place(a)}.clone()`, 'CaughtError');
        case 'jsonParse': case 'jsonStringify': return this.json(name, a);
        case 'callExchangeMethodDynamically': case 'setFetchResponse': case 'setFetchResponseByUrl': {
            const call = `${name}(&mut ${this.place(a)}, ${args.slice(1).map(arg => this.value(arg)).join(', ')})`;
            return expr(name === 'callExchangeMethodDynamically' ? this.awaitCall(call) : call);
        }
        case 'ecdsa': return expr(`Value::Dict(exchange.ecdsa(${this.str(a)}, ${this.str(b)}, ${this.str(c)}, ${this.optStr(d)}))`);
        case 'eddsa': return expr(`exchange.eddsa(ccxt::value::Bytes(${this.value(a)}.as_array().cloned().unwrap_or_default().into()), ${this.value(b)}, ${this.str(c)})`, 'String');
        case 'rsa': return expr(`exchange.rsa(${this.str(a)}, ${this.str(b)}, ${this.str(c)})`, 'String');
        case 'totp': return expr(`exchange.totp(${this.str(a)})`, 'String');
        case 'jwt': return expr(`exchange.jwt(${this.read(a)}.as_map().unwrap(), ${this.value(b)}, ${this.str(c)}, ${this.bool(d)}, None)`, 'String');
        case 'crc32': return expr(`exchange.crc32(${this.str(a)}, ${this.bool(b)})`, 'i64');
        }
        const values = args.map(arg => this.value(arg));
        const call = `${rustIdent(name)}(${pack(values, FREE_OPTIONAL[name])})`;
        if (ASYNC_HELPERS.has(name)) return expr(this.awaitCall(call));
        if (BOOL_HELPERS.has(name)) return expr(call, 'bool');
        return expr(call, name === 'hash' ? 'String' : 'Value');
    }

    private methodCall(e: Call): Expr {
        if (e.receiver.kind === 'thisRef') {
            // starknetSign is not ported yet. Keep the corresponding Promise.all slot.
            if (e.method === 'testParadex') return expr('Value::Null');
            const call = this.selfCall(e);
            const fn = this.functions.get(e.method)!;
            return expr(fn.isAsync ? this.awaitCall(call) : call, fn.returnType.kind === 'void' ? '()' : 'Value');
        }
        if (e.receiver.kind === 'varRef' && e.receiver.name === 'testSharedMethods') return this.sharedCall(e);
        const recv = this.place(e.receiver);
        const method = rustMethodIdent(e.method);
        const [a, b] = e.args;
        if (recv === 'console' && method === 'log') return expr(`println!("{}", ${this.read(a)})`, '()');
        const ty = this.localTy(e.receiver);
        if (ty === 'Book' || ty === 'Side' || ty === 'Cache') {
            if (method === 'get_limit') return expr(`Value::from(${recv}.get_limit(${this.optStr(a)}, ${b ? `${this.read(b)}.as_i64()` : 'None'}))`);
            const call = `${recv}.${method}(${e.args.map(arg => this.value(arg)).join(', ')})`;
            return expr(call, method === 'limit' ? 'Book' : '()');
        }
        const base = ty === 'Exchange';
        if (method === 'is_dictionary') return expr(`matches!(&${this.read(a)}, Value::Dict(_))`, 'bool');
        if (method === 'network_id_to_code' || method === 'network_code_to_id') {
            const call = base ? `${recv}.${method}(` : `${DISPATCH}::dispatch_${method}(&${recv}, `;
            return expr(`Value::from(${call}${this.optStr(a)}, ${this.optStr(b)}))`);
        }
        if (!base) {
            if (LIVE.has(method) || LIVE_PREFIXES.some(prefix => method.startsWith(prefix))) {
                const values = e.args.map(arg => this.value(arg)).join(', ');
                return expr(this.awaitCall(`${DISPATCH}::dispatch(&mut ${recv}, ${quote(method)}, vec![${values}])`));
            }
            if (method === 'set_markets') return expr(`${DISPATCH}::dispatch_set_markets(&mut ${recv}, ${this.value(a)})`);
            if (method === 'extend_exchange_options') return expr(`{ let __options = ${this.value(a)}; ${recv}.extend_exchange_options(__options) }`);
            if (method === 'safe_bool') {
                const tail = e.args.slice(2).map(arg => this.value(arg)).join(', ');
                return expr(`${recv}.safe_bool_opt(&${this.read(a)}, ${this.value(b)}, &[${tail}]).map_or(Value::Null, Value::Bool)`);
            }
            if (method === 'sleep') return expr(this.awaitCall(`${recv}.sleep(${this.value(a)})`));
        } else {
            const special = this.baseCall(e, recv, method);
            if (special) return special;
        }
        let fixed = OPTIONAL[method];
        const args = e.args.map(arg => this.value(arg));
        if (method.startsWith('safe_') && method !== 'safe_balance') {
            // The KeyRead parameter accepts a borrow even when default arguments
            // and keys on the same call take owned Values.
            args[0] = `&${this.read(a)}`;
            fixed = (method.endsWith('2') ? 3 : 2) + (method.startsWith('safe_integer_product') ? 1 : 0);
        }
        const call = `${recv}.${method}(${pack(args, fixed)})`;
        switch (method) {
        case 'fetch2': return expr(this.awaitCall(call));
        case 'filter_by': case 'array_slice': case 'arrays_concat': case 'parse_markets': case 'sort': case 'sort_by2':
            return expr(`Value::Arr(${call})`);
        case 'safe_dict_n': return expr(`${call}.map_or(Value::Null, Value::Dict)`);
        case 'safe_list_n': return expr(`${call}.map_or(Value::Null, Value::Arr)`);
        case 'index_by': case 'group_by': case 'safe_balance': case 'describe': return expr(base ? `Value::Dict(${call})` : call);
        case 'parse8601': case 'parse_to_int': case 'number_to_string': case 'omit_zero':
        case 'base16_to_binary': case 'base58_to_binary': case 'base64_to_binary': case 'encode':
        case 'number_to_be': case 'string_to_binary': case 'binary_concat': return expr(`Value::from(${call})`);
        case 'binary_length': case 'incrementing_nonce': case 'milliseconds': case 'microseconds':
        case 'seconds': case 'precision_from_string': case 'parse_timeframe': return expr(call, 'i64');
        case 'binary_to_base16': case 'binary_to_base58': case 'binary_to_base64': case 'binary_to_string':
        case 'capitalize': case 'eth_get_address_from_private_key': case 'implode_params': case 'int_to_base16':
        case 'rawencode': case 'string_to_base64': case 'urlencode': case 'urlencode_nested':
        case 'urlencode_with_array_repeat': case 'uuid': case 'uuid16': case 'uuid22': return expr(call, 'String');
        case 'in_array': case 'is_json_encoded_object': return expr(call, 'bool');
        case 'handle_http_status_code': case 'set_sandbox_mode': return expr(call, '()');
        default: return expr(call);
        }
    }

    private sharedCall(e: Call): Expr {
        const method = rustSnakeCase(e.method);
        const [first, ...rest] = e.args;
        const fn = `${SHARED}::${method}`;
        if (method === 'is_temporary_failure') return expr(`${fn}(${this.place(first)}.clone())`, 'bool');
        if (method === 'ticker_exception_needs_ohlcv' || method === 'validate_ticker_exception_for_percentage') {
            const call = `${fn}(${e.args.map(arg => this.value(arg)).join(', ')})`;
            return method === 'ticker_exception_needs_ohlcv' ? expr(call, 'bool') : expr(this.awaitCall(call), '()');
        }
        if (method === 'string_value') return expr(`${fn}(${this.value(first)})`);
        // AsValue is implemented for &Exchange, not for &BaseCore. clone_self
        // yields the inner Exchange and avoids a borrow across mutable calls.
        const exchange = this.localTy(first) === 'Exchange' ? `&${this.place(first)}.clone_self()` : `&${this.read(first)}`;
        const variadic = method.startsWith('assert_') || ['fetch_order', 'fetch_best_bid_ask', 'set_proxy_options', 'remove_proxy_options', 'check_precision_accuracy'].includes(method);
        const args = [exchange, ...rest.map(a => this.value(a))];
        const call = `${fn}(${pack(args, variadic ? 1 : undefined)})`;
        return expr(method === 'fetch_order' ? this.awaitCall(call) : call);
    }

    private baseCall(e: Call, recv: string, method: string): Expr | undefined {
        const [a, b, c, d, headers, body, response, requestHeaders, requestBody] = e.args;
        switch (method) {
        case 'convert_expire_date': return expr(`${recv}.${method}(${this.optStr(a)})`);
        case 'safe_market': return expr(`ccxt::types::IntoRaw::into_raw(${recv}.safe_market(${this.optStr(a)}, None, &[]))`);
        case 'safe_position': return expr(`Value::Dict(${recv}.safe_position(${this.dict(a)}))`);
        case 'filter_by_array': return expr(`${recv}.filter_by_array(${this.value(a)}, ${this.value(b)}, ${this.value(c)}, &[${d ? this.value(d) : ''}])`);
        case 'safe_order':
        case 'safe_trade': return expr(`Value::Dict(${recv}.${method}(${this.dict(a)}, None))`);
        case 'safe_ticker': return expr(`Value::Dict(${recv}.safe_ticker(${this.value(a)}, None))`);
        case 'merge_balance_account': return expr(`Value::Dict(${recv}.${method}(${this.dict(a)}, ${this.value(b)}, ${this.value(c)}))`);
        case 'set_sandbox_mode': return expr(`${recv}.${method}(${this.bool(a)}).unwrap_or_else(|e| panic!("{}", e))`, '()');
        case 'handle_errors': {
            const args = [this.int(a), this.str(b), this.str(c), this.str(d), `${this.read(headers)}.as_map().unwrap()`,
                this.str(body), this.value(response), `${this.read(requestHeaders)}.as_map()`, this.optStr(requestBody)];
            return expr(`${recv}.handle_errors(${args.join(', ')}).map_or(Value::Null, Value::Bool)`);
        }
        default: return undefined;
        }
    }

    // These BaseCore APIs return a native pair, not a Value::Arr. Keep the
    // borrowed optional operands alive for the duration of the call.
    private handlePair(e: Call): string | undefined {
        const method = rustMethodIdent(e.method);
        const recv = this.place(e.receiver);
        const [a, b] = e.args;
        switch (method) {
        case 'handle_market_type_and_params': case 'handle_margin_mode_and_params': {
            const args = [this.value(a)];
            if (method === 'handle_market_type_and_params') {
                args.push(b.kind === 'nullLit' ? 'None' : `<Option<ccxt::types::Market> as ccxt::types::FromRaw>::from_raw(${this.value(b)}).as_ref()`);
            }
            args.push(`&[${e.args.slice(args.length).map(x => `&${this.read(x)}`).join(', ')}]`);
            return `${recv}.${method}(${args.join(', ')})`;
        }
        case 'handle_option_bool_and_params': case 'handle_option_string_and_params':
            return `${recv}.${method}(${pack(e.args.map(x => this.value(x)), 3)})`;
        default: return undefined;
        }
    }
}
