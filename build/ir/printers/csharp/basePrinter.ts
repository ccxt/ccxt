import { resolve } from 'node:path';
import { createIRProgram } from '../../program.js';
import { lowerSourceFile } from '../../lower.js';
import type { IRExpr, IRMethod, IRStmt } from '../../types.js';
import { CSharpPrinter, csharpIdent, dictionaryPair, getBaseContracts, type CSharpCoreConfig, type MethodSignature } from '../csharp.js';
import { baseSignature } from './baseSignatures.js';

const handWritten = new Set(['checkRequiredCredentials', 'throwExactlyMatchedException', 'throwBroadlyMatchedException', 'sign', 'loadOrderBook']);
const predictionFields = [
    '    public PredictionExchange(object args = null) : base(args) {}', '',
    '    public Dictionary<string, object> outcomes { get; set; } = null;',
    '    public IDictionary<string, object> outcomes_by_id { get; set; } = null;',
    '    public IDictionary<string, object> events { get; set; } = null;',
    '    public IDictionary<string, object> events_by_slug { get; set; } = null;',
    '    public bool reloadingEvents { get; set; } = false;',
    '    public Task<object> eventsLoading { get; set; } = null;',
];

export class CSharpBasePrinter extends CSharpPrinter {
    protected override readonly multiline = true;
    protected override get isBaseClass(): boolean { return true; }
    private readonly methods = new Map<string, IRMethod[]>();
    private readonly signatures = new Map<IRMethod, MethodSignature>();

    constructor(cores: Pick<CSharpCoreConfig, 'base' | 'prediction' | 'snapshot' | 'sync'>, exchange: string, prediction?: string) {
        const config = { ...cores, venue: {}, venueParents: {} };
        super(config);
        this.baseContracts = getBaseContracts(process.cwd(), true);
        const files = [resolve(exchange)];
        if (prediction) files.push(resolve(prediction));
        const { program, checker } = createIRProgram(files);
        for (const file of files) {
            const source = program.getSourceFile(file);
            const marker = source?.text.indexOf('METHODS BELOW THIS LINE ARE TRANSPILED FROM TYPESCRIPT') ?? -1;
            if (!source || marker < 0) throw new Error(`Missing base method marker: ${file}`);
            const mod = lowerSourceFile(source, checker, { strict: true, isWs: false, isPrediction: file === files[1], minStartPos: marker });
            for (const cls of mod.classes) {
                const methods = cls.methods.filter(m => !handWritten.has(m.name));
                this.methods.set(cls.name, methods);
                for (const m of methods) this.signatures.set(m, baseSignature(m, cls.name, config));
            }
        }
    }

    printAliases(ids: string[], header: string): string {
        const lines = ['namespace ccxt;', '', header, '// class wrappers'];
        for (const id of ids) {
            const name = id[0].toUpperCase() + id.slice(1);
            lines.push(`public class  ${name}: ${id} { public ${name}(object args = null) : base(args) { } }`);
        }
        return lines.join('\n') + '\n';
    }

    printBase(owner: string, header: string): string {
        const methods = this.methods.get(owner);
        if (!methods) throw new Error(`Missing base IR: ${owner}`);
        this.className = owner;
        this.isPrediction = owner === 'PredictionExchange';
        this.classMethodSignatures.clear();
        const contracts = this.isPrediction ? this.baseContracts!.predictionVirtuals : this.baseContracts!.exchangeVirtuals;
        for (const m of [...this.methods.get('BaseExchange')!, ...methods]) {
            const sig = this.signatures.get(m)!;
            this.classMethodSignatures.set(m.name, sig);
            contracts.set(m.name, [{ ...sig, params: sig.resolvedParams, returnType: sig.returnCs }]);
        }
        const parent = this.isPrediction ? ' : BaseExchange' : '';
        const lines = ['namespace ccxt;', header, `public partial class ${owner}${parent}`, '{'];
        if (this.isPrediction) lines.push(...predictionFields);
        for (const m of methods) {
            lines.push('');
            this.printMethod(m, lines);
            const sig = this.signatures.get(m)!;
            const pair = dictionaryPair(m.name);
            if (pair) {
                // Dictionary callers retain a typed bag; object callers still dispatch the virtual list-capable method.
                const params = sig.resolvedParams.map((p, i) => `${i ? p.type : 'IDictionary<string, object>'} ${p.name}${p.defaultVal ? ' = ' + p.defaultVal : ''}`);
                const args = sig.resolvedParams.map((p, i) => i ? p.name : `(object)${p.name}`);
                lines.push('', `    internal ${pair} ${sig.csName}(${params.join(', ')})`, '    {',
                    `        var (value, remaining) = this.${sig.csName}(${args.join(', ')});`,
                    '        return (value, (IDictionary<string, object>)remaining);', '    }');
            } else if (m.name === 'fetchWebEndpoint') {
                this.printAdapter(sig, 'fetchWebEndpointDict', 'Dictionary<string, object>', lines);
                this.printAdapter(sig, 'fetchWebEndpointString', 'string?', lines);
            } else if (m.name === 'request' || m.name === 'ethRpc') {
                this.printAdapter(sig, m.name + 'Typed', 'T', lines);
                if (m.name === 'ethRpc') {
                    lines.push('', '    protected async Task<T> fetchTyped<T>(object url2, object method2 = null, object headers2 = null, object body2 = null)',
                        '    {', '        return (T)(await this.fetch(url2, method2, headers2, body2));', '    }');
                }
            }
        }
        if (owner === 'BaseExchange') {
            lines.push(
                '',
                '    protected List<ccxt.Order> filterOrdersByStatus(IList<ccxt.Order> orders, object value)',
                '    {',
                '        var outList = new List<ccxt.Order>();',
                '        if (orders == null)',
                '        {',
                '            return outList;',
                '        }',
                '        string? target = value?.ToString();',
                '        foreach (var elem in orders)',
                '        {',
                '            if (elem.status == target)',
                '            {',
                '                outList.Add(elem);',
                '            }',
                '        }',
                '        return outList;',
                '    }',
            );
        }
        return [...lines, '}', ''].join('\n');
    }

    private get genericRows(): boolean {
        return this.currentMethodReturnCs.endsWith('List<T>') || this.currentMethodReturnCs === 'Task<List<T>>';
    }

    protected override printStmt(stmt: IRStmt, level: number, lines: string[]): void {
        const ind = '    '.repeat(level);
        const method = this.currentMethod!.name;
        const output = this.currentMethodReturnCs;
        // A request body can be a list. The option helpers pass its second slot through unchanged.
        if (stmt.kind === 'arrayDestructure' && stmt.init.kind === 'methodCall' && stmt.isConst && stmt.targets.length === 2 && stmt.targets[1]) {
            const [first, body] = stmt.targets;
            if (method === 'fetch2' && stmt.init.method === 'handleOptionIntegerAndParams' && first) {
                const retries = csharpIdent(first.name);
                const payload = csharpIdent(body.name);
                this.defineVar(retries, 'Int64?');
                this.defineVar(payload, 'object');
                lines.push(`${ind}(Int64? ${retries}, object ${payload}) = ${this.printExpr(stmt.init)};`);
                return;
            }
            if ((method === 'handleOptionAndParams' && stmt.init.method === 'handleParamString')
                || (method === 'handleOptionIntegerAndParams' && stmt.init.method === 'handleOptionAndParams')) {
                return super.printStmt({ ...stmt, targets: [first, { ...body, type: { kind: 'any' } }] }, level, lines);
            }
        }
        if (stmt.kind === 'varDecl') {
            const name = csharpIdent(stmt.name);
            const { init } = stmt;
            const bind = (type: string, value: string) => {
                this.defineVar(name, type);
                lines.push(`${ind}${type} ${name} = ${value};`);
            };
            if (init?.kind === 'awaitExpr' && init.expr.kind === 'methodCall' && init.expr.receiver.kind === 'thisRef'
                && init.expr.method === 'ethRpc' && init.expr.args[1]?.kind === 'strLit') {
                // Only literal RPC methods have a known response contract.
                const rpc = init.expr.args[1].value;
                const type = rpc === 'eth_getTransactionReceipt' ? 'Dictionary<string, object>'
                    : rpc === 'eth_getTransactionCount' || rpc === 'eth_gasPrice' ? 'string?' : undefined;
                if (type) {
                    const { paramTypes } = this.classMethodSignatures.get('ethRpc')!;
                    const args = init.expr.args.map((arg, i) => this.coerceExpr(arg, paramTypes[i]));
                    return bind(type, `await this.ethRpcTyped<${type}>(${args.join(', ')})`);
                }
            }
            if (method === 'checkProxySettings' && init?.kind === 'nullLit' && name.endsWith('Proxy')) return bind('object', 'null');
            if (init?.kind === 'varRef' && init.name === 'params' && (method === 'fetch2' || method === 'handleParamString')) {
                return bind('object', this.printExpr(init));
            }
            if (method === 'featuresMapper' && init?.kind === 'dictGet' && stmt.isMutated) {
                return bind('IDictionary<string, object>', `${this.printExpr(init)} as IDictionary<string, object>`);
            }
            if (method === 'createOHLCVObject' && init?.kind === 'dictLit' && !init.entries.length) {
                const type = name === 'inner' ? 'Dictionary<string, List<ccxt.OHLCV>>' : output;
                return bind(type, `new ${type}()`);
            }
            if (method === 'setMarkets' && name === 'marketsById' && init?.kind === 'dictLit' && !init.entries.length) {
                return bind('IDictionary<string, List<object>>', 'new Dictionary<string, List<object>>()');
            }
            if (init?.kind === 'strSplit' && this.localFlow(stmt.name)?.reads.every(({ parent }) => parent.kind === 'arrGet' || parent.kind === 'arrLen')) {
                const target = this.coerceExpr(init.target, 'string');
                const sep = this.coerceExpr(init.sep, 'string');
                return bind('List<string>', `new List<string>((${target}).Split(new string[] { ${sep} }, StringSplitOptions.None))`);
            }
            if (init?.kind === 'dictKeys' && this.localFlow(stmt.name)?.reads.every(({ parent }) => parent.kind === 'arrGet' || parent.kind === 'arrLen')) {
                const target = this.inferExprCsType(init.target);
                if (target.includes('Dictionary<') || target.startsWith('OwnedTable<')) return bind('List<string>', `new List<string>(${this.printExpr(init.target)}.Keys)`);
            }
            if (init?.kind === 'dictValues' && this.inferExprCsType(init.target) === 'IDictionary<string, WebSocketClient>') {
                return bind('List<WebSocketClient>', `new List<WebSocketClient>(${this.printExpr(init.target)}.Values)`);
            }
            if (init?.kind === 'arrGet' && this.inferExprCsType(init.target) === 'List<WebSocketClient>') return bind('WebSocketClient', this.printExpr(init));
            if (init?.kind === 'parseFloat' && method === 'parseToInt') {
                const temp = this.nextTemp('_parsed');
                return bind('double?', `double.TryParse(${this.printExpr(init.arg)}, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out double ${temp}) ? ${temp} : null`);
            }
            if (init?.kind === 'arrayLit' && !init.elements.length) {
                if (this.genericRows && (name === 'result' || name === 'uniqueResult')) return bind('List<T>', 'new List<T>()');
                if ((output.startsWith('List<ccxt.') || output.startsWith('List<Dictionary<')) && this.currentMethod!.body.includes(stmt)) {
                    return bind(output, `new ${output}()`);
                }
                if (method === 'parseTradesHelper') return bind('List<object>', 'new List<object>()');
            }
            if ((this.genericRows || method === 'filterByArray') && init?.kind === 'methodCall' && init.method === 'toArray') {
                const src = this.printExpr(init.args[0]);
                // The filter array is guarded by Array.isArray and is distinct from the row cache.
                if (method === 'filterByArray' && src === 'values') return bind('IList<object>', '(IList<object>)values');
                const row = this.genericRows ? 'T' : 'object';
                return bind(`IList<${row}>`, `${src} is ccxt.pro.SlimConcurrentList<${row}> live ? live.ToArray() : ${src}`);
            }
            if (this.genericRows && init) {
                if (init.kind === 'varRef' && (name === 'result' || name === 'uniqueResults')) return bind('IList<T>', this.printExpr(init));
                if (init.kind === 'arrGet') return bind('T', this.printExpr(init));
                if (init.kind === 'awaitExpr' && init.expr.kind === 'dynamicCall') return bind('List<T>', this.printExpr(init));
                if (init.kind === 'awaitExpr' && init.expr.kind === 'promiseAll') return bind('List<T>[]', `await Task.WhenAll(${this.printExpr(init.expr.arg)})`);
                if (name === 'cursorValue') return bind('object', 'null');
                if (name === 'response' && init.kind === 'nullLit') return bind('IList<T>', 'null');
                if (init.kind === 'methodCall' && init.method === 'safeDict' && this.inferExprCsType(init.args[0]).endsWith('List<T>')) {
                    const list = this.printExpr(init.args[0]);
                    const index = this.coerceExpr(init.args[1], 'int');
                    if (method === 'sortCursorPaginatedResult') return bind('T', `${list} != null && ${list}.Count != 0 ? ${list}[${index}] : default`);
                    return bind('T', `${list}[${index}]`);
                }
            }
            if (init?.kind === 'methodCall') {
                const type = this.inferExprCsType(init);
                if (type.endsWith('List<T>') || type.startsWith('List<ccxt.') || type.startsWith('List<Dictionary<')) return bind(type, this.printExpr(init));
            }
        }
        if (method === 'createOHLCVObject' && stmt.kind === 'exprStmt' && stmt.expr.kind === 'dictSet') {
            const { target, key, value } = stmt.expr;
            const raw = this.printExpr(value);
            const rows = this.inferExprCsType(value) === 'IList<object>' ? `ccxt.BaseExchange.ToOHLCVList(${raw})` : raw;
            lines.push(`${ind}${this.printExpr(target)}[${this.printExpr(key)}] = ${rows};`);
            return;
        }
        if (stmt.kind === 'ifStmt' && method === 'checkProxyUrlSettings' && stmt.cond.kind === 'compare' && stmt.cond.left.kind === 'typeCheck'
            && stmt.cond.right.kind === 'strLit' && stmt.cond.right.value === 'function') {
            for (const s of stmt.elseBody ?? []) this.printStmt(s, level, lines);
            return;
        }
        if (stmt.kind === 'assign' && method === 'fetchPaginatedCallCursor' && stmt.value.kind === 'awaitExpr') {
            const call = stmt.value.expr;
            const target = this.printExpr(stmt.target);
            if (call.kind === 'methodCall' && call.method === 'fetchAccounts') {
                lines.push(`${ind}${target} = await acctEp(${this.printExpr(call.args[0])});`);
                return;
            }
            if (call.kind === 'dynamicCall' && call.args.length === 2) {
                const [symbol, params] = call.args.map(arg => this.printExpr(arg));
                lines.push(`${ind}${target} = symEp != null ? await symEp((IList<object>)${symbol}, ${params})`,
                    `${ind}    : (IList<T>)(object)await symObjEp((string)${symbol}, ${params});`);
                return;
            }
        }
        if (stmt.kind === 'assign' && this.genericRows && stmt.value.kind === 'methodCall' && stmt.value.method === 'arrayConcat') {
            const target = this.printExpr(stmt.target);
            const items = stmt.value.args[1];
            const list = this.printExpr(items);
            lines.push(`${ind}${items.kind === 'arrGet' ? `if (${list} != null) ` : ''}${target}.AddRange(${list});`);
            return;
        }
        if (stmt.kind === 'returnStmt' && stmt.value && method === 'applyEventFetchParams') {
            const src = this.printExpr(stmt.value);
            lines.push(`${ind}List<ccxt.PredictionEvent> typed = new List<ccxt.PredictionEvent>();`,
                `${ind}for (int i = 0; i < (${src}?.Count ?? 0); i++)`, `${ind}{`,
                `${ind}    typed.Add(new ccxt.PredictionEvent(${src}[i]));`, `${ind}}`, `${ind}return typed;`);
            return;
        }
        super.printStmt(stmt, level, lines);
    }

    private integerOperation(expr: IRExpr) {
        if (expr.kind !== 'numAdd' && !(expr.kind === 'arith' && (expr.op === 'sub' || expr.op === 'mul'))
            && !(expr.kind === 'mathBinary' && expr.op !== 'pow')) return;
        const { left, right } = expr;
        if (!right) return;
        const types = [this.inferExprCsType(left), this.inferExprCsType(right)];
        if (!types.every(t => t === 'int' || t === 'Int64' || t === 'Int64?')) return;
        const op = expr.kind === 'numAdd' ? '+' : expr.kind === 'arith' ? (expr.op === 'sub' ? '-' : '*')
            : expr.op === 'min' ? 'Math.Min' : 'Math.Max';
        return { left, right, op, nullable: types.includes('Int64?') };
    }

    protected override inferExprCsType(expr: IRExpr): string {
        const integer = this.integerOperation(expr);
        if (integer) return integer.nullable ? 'Int64?' : 'Int64';
        if (expr.kind === 'arrGet' && this.inferExprCsType(expr.target) === 'List<string>') return 'string';
        if (expr.kind === 'propGet' && expr.target.kind === 'thisRef') {
            if (['minFundingAddressLength', 'fetchHistoryCacheSize'].includes(expr.prop)) return 'int';
            if (['proxyUrl', 'proxy_url', 'http_proxy', 'https_proxy', 'socksProxy', 'socks_proxy'].includes(expr.prop)) return 'object';
        }
        if (expr.kind === 'dynamicCall') return this.genericRows ? 'Task<List<T>>' : 'Task<object>';
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.args.length) {
            if (expr.method === 'mapToSafeMap' && this.inferExprCsType(expr.args[0]) === 'IDictionary<string, List<object>>') {
                return 'IDictionary<string, List<object>>';
            }
            if (['arraySlice', 'arrayConcat', 'sortBy2'].includes(expr.method)) {
                const input = this.inferExprCsType(expr.args[0]);
                if (input.endsWith('List<T>') || input.startsWith('List<ccxt.')) return input.startsWith('IList<') ? input.slice(1) : input;
            }
            if (expr.method === 'toArray' && expr.args[0].kind === 'methodCall' && expr.args[0].method === 'filterByArray') return this.currentMethodReturnCs;
        }
        return super.inferExprCsType(expr);
    }

    protected override coerceRaw(raw: string, src: string, target: string): string {
        if (target === 'Dictionary<string, ccxt.Ticker>' && src === 'object') return `new ccxt.Tickers(${raw}).tickers`;
        if (target === 'List<T>' && src === 'IList<T>') return `(${raw} == null ? null : ${raw} as List<T> ?? new List<T>(${raw}))`;
        if (target === 'IList<T>' && src === 'List<T>') return raw;
        if (target === 'Dictionary<string, object>' && src === 'object') return `(${raw} as ${target})`;
        if (target === 'List<object>' && src === 'object' && this.currentMethod!.name.startsWith('safeList')) return `(${raw} as ${target})`;
        if (target === 'IDictionary<string, object>' && src === 'object' && this.currentMethod!.name.startsWith('safeDict')) return `(${raw} as ${target})`;
        if (target === 'double?' && src === 'object') return `((double?)${raw})`;
        if (target.startsWith('ccxt.') && this.baseContracts!.structFields.has(target) && (src === 'object' || src.endsWith('Dictionary<string, object>'))) {
            return `new ${target}(${raw})`;
        }
        return super.coerceRaw(raw, src, target);
    }

    protected override coerceExpr(expr: IRExpr, target: string, src?: string): string {
        // Generic maps are invariant. Select the destination value type when
        // allocating, rather than casting a dictionary of object afterwards.
        const prefix = 'IDictionary<string, ';
        if (target.startsWith(prefix) && target !== 'IDictionary<string, object>') {
            if (expr.kind === 'dictLit' && !expr.entries.length) return `new ${target.slice(1)}() {}`;
            if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef' && expr.method === 'createSafeDictionary') {
                const value = target.slice(prefix.length, -1);
                return `this.createSafeDictionary<${value}>(${expr.args.map(a => this.printExpr(a)).join(', ')})`;
            }
        }
        if (expr.kind === 'arrayLit' && !expr.elements.length && target === 'IList<T>') return 'new List<T>()';
        if (expr.kind === 'cast' && expr.expr.kind === 'methodCall' && expr.expr.method === 'toArray' && target === this.currentMethodReturnCs) return this.printExpr(expr.expr);
        return super.coerceExpr(expr, target, src);
    }

    protected override printExpr(expr: IRExpr, expected?: string, feeTiers = false): string {
        const method = this.currentMethod?.name;
        const integer = this.integerOperation(expr);
        if (integer?.nullable) {
            // Lift arithmetic over nullable counters. Math.Min/Max have no
            // nullable overload, so capture each operand once before calling.
            const { left, right, op } = integer;
            if (expr.kind !== 'mathBinary') return `(${this.coerceExpr(left, 'Int64?')} ${op} ${this.coerceExpr(right, 'Int64?')})`;
            const guards: string[] = [];
            const args = [left, right].map(arg => {
                if (this.inferExprCsType(arg) !== 'Int64?') return this.coerceExpr(arg, 'Int64');
                const value = this.nextTemp('_value');
                guards.push(`${this.printExpr(arg)} is Int64 ${value}`);
                return value;
            });
            return `(${guards.join(' && ')} ? (Int64?)${op}(${args.join(', ')}) : null)`;
        }
        if (expr.kind === 'parseInt' && method === 'parseToInt') {
            const n = this.printExpr(expr.arg.kind === 'cast' ? expr.arg.expr : expr.arg);
            return `(${n} >= (double)Int64.MinValue && ${n} < 9223372036854775808.0 ? (Int64?)Math.Floor(${n}.Value) : null)`;
        }
        if (expr.kind === 'parseInt' && method === 'parseToNumeric') {
            const s = this.coerceExpr(expr.arg, 'string');
            const temp = this.nextTemp('_parsed');
            return `(Int64.TryParse(${s}, System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out Int64 ${temp}) ? (Int64?)${temp} : null)`;
        }
        if (expr.kind === 'parseFloat' && method === 'parseToNumeric') {
            const s = this.coerceExpr(expr.arg, 'string');
            const temp = this.nextTemp('_parsed');
            return `(double.TryParse(${s}, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out double ${temp}) ? (double?)${temp} : null)`;
        }
        if (method === 'fetchPaginatedCallCursor') {
            if (expr.kind === 'compare' && expr.right.kind === 'strLit' && expr.right.value === 'fetchAccounts') return '(acctEp != null)';
            if (expr.kind === 'logical' && expr.left.kind === 'compare' && expr.left.right.kind === 'strLit' && expr.left.right.value === 'getLeverageTiersPaginated') {
                return '(symEp != null || symObjEp != null)';
            }
        }
        if (expr.kind === 'dictHasKey' && method === 'sortCursorPaginatedResult') {
            const target = this.printExpr(expr.target);
            const key = this.printExpr(expr.key);
            const map = this.nextTemp('_row');
            return `(${target} is IDictionary<string, object> ${map} ? ${map}.ContainsKey(${key}) : this.safeValue(${target}, ${key}) != null)`;
        }
        if ((expr.kind === 'dictHasKey' || expr.kind === 'dictGet') && this.inferExprCsType(expr.key) === 'object') {
            const type = this.inferExprCsType(expr.target);
            if (type.includes('Dictionary<string,') || type.startsWith('OwnedTable<')) {
                const target = this.printExpr(expr.target);
                const key = this.printExpr(expr.key);
                const temp = this.nextTemp('_name');
                const read = this.nextTemp('_entry');
                if (expr.kind === 'dictHasKey') return `(${key} is string ${temp} && ${target}?.ContainsKey(${temp}) == true)`;
                return `(${key} is string ${temp} && ${target}?.TryGetValue(${temp}, out var ${read}) == true ? ${read} : null)`;
            }
        }
        if (expr.kind === 'methodCall' && expr.method === 'safeValue' && expr.args.length === 2) {
            const [source, key] = expr.args;
            const type = this.inferExprCsType(source);
            const index = this.inferExprCsType(key);
            if (source.kind === 'varRef' && type.endsWith('List<object>') && (index === 'int' || index === 'Int64')) {
                const list = this.printExpr(source);
                const i = this.coerceExpr(key, 'int');
                return `(${list} != null && ${i} >= 0 && ${i} < ${list}.Count ? ${list}[${i}] : null)`;
            }
            if (type.endsWith('Dictionary<string, object>') && ['object', 'string', 'string?'].includes(index)) {
                const k = this.nextTemp('_name');
                const v = this.nextTemp('_entry');
                return `(${this.printExpr(key)} is string ${k} && ${this.printExpr(source)}?.TryGetValue(${k}, out var ${v}) == true ? ${v} : null)`;
            }
        }
        if (expr.kind === 'dynamicCall') {
            const args = expr.args.map(a => this.printExpr(a));
            if (method === 'fetchWebEndpoint') return `endpointMethod(${args.join(', ')})`;
            if (!this.genericRows) throw new Error(`Unknown delegate in ${method}`);
            const [symbol, ...rest] = args;
            if (method === 'fetchPaginatedCallCursor') {
                const params = rest.join(', ');
                if (args.length === 2) return `(symEp != null ? symEp((IList<object>)${symbol}, ${params}) : symObjEp((string)${symbol}, ${params}))`;
                if (args.length === 5) return `tfEp((string)${symbol}, ${params})`;
                return `(tfEp != null ? tfEp(null, (string)${symbol}, ${params}) : symPagedEp != null ? symPagedEp((IList<object>)${symbol}, ${params}) : pagedEp((string)${symbol}, ${params}))`;
            }
            const delegate = args.length === 5 ? 'methodTimeframeEndpoint' : 'methodEndpoint';
            if (this.inferExprCsType(expr.args[0]) === 'object') args[0] = `(string)${symbol}`;
            return `${delegate}(${args.join(', ')})`;
        }
        if (expr.kind === 'arrLen') {
            const t = this.inferExprCsType(expr.target);
            if (t.endsWith('[]') || t.startsWith('List<') || t.startsWith('IList<') || t.startsWith('IReadOnlyList<')) {
                return `(${this.printExpr(expr.target)}?.${t.endsWith('[]') ? 'Length' : 'Count'} ?? 0)`;
            }
        }
        if (expr.kind === 'arrGet' && this.inferExprCsType(expr.target) === 'List<T>[]') return `${this.printExpr(expr.target)}[${this.coerceExpr(expr.index, 'int')}]`;
        if (expr.kind === 'methodCall' && expr.method === 'describe' && expr.receiver.kind === 'varRef' && this.inferExprCsType(expr.receiver) === 'object') {
            return `((Exchange)${this.printExpr(expr.receiver)}).describe()`;
        }
        if (expr.kind === 'methodCall' && expr.receiver.kind === 'thisRef') {
            if (expr.method === 'setMarkets' && this.inferExprCsType(expr.args[0]) === 'IDictionary<string, object>') {
                return `this.setMarkets(${expr.args.map(a => this.printExpr(a)).join(', ')})`;
            }
            if (expr.method === 'sign' && expr.args.length === 4) {
                const args = expr.args.map((a, i) => i === 2 ? this.coerceExpr(a, 'string') : this.printExpr(a));
                return `this.sign(${args.join(', ')})`;
            }
            if (expr.method === 'safeDeterministicCall') {
                const sig = this.classMethodSignatures.get(expr.method)!;
                const args = expr.args.map((a, i) => this.coerceExpr(a, sig.paramTypes[i === 0 ? i : i + 2]));
                args.splice(1, 0, 'methodEndpoint', 'methodTimeframeEndpoint');
                return `this.safeDeterministicCall(${args.join(', ')})`;
            }
            if (expr.method === 'toArray' && expr.args[0].kind === 'methodCall' && expr.args[0].method === 'filterByArray') {
                const filter = expr.args[0];
                const args = filter.args.map(a => this.printExpr(a));
                if (method === 'parseDepositAddresses') return `new ${this.currentMethodReturnCs}(this.indexBy(${args[0]}, ${args[1]}).Values)`;
                if (method === 'filterByArrayADLRanks') return `this.filterByArrayPositions(${args.slice(0, 3).join(', ')})`;
                return this.printExpr(filter);
            }
        }
        return super.printExpr(expr, expected, feeTiers);
    }

    private printAdapter(sig: MethodSignature, name: string, type: string, lines: string[]): void {
        const params = sig.resolvedParams.map(p => `${p.type} ${p.name}${p.defaultVal ? ' = ' + p.defaultVal : ''}`);
        const args = sig.resolvedParams.map(p => p.name);
        lines.push('', `    protected async Task<${type}> ${name}<T>(${params.join(', ')})`, '    {',
            `        return (${type})(await this.${sig.csName}(${args.join(', ')}));`, '    }');
    }
}
